import type { ContactSettings, NotificationList, OutgoingMessage } from '@tastora/types';
import { MESSAGES_QUEUE } from '@tastora/types';
import { Queue } from 'bullmq';
import { MessageQueueService } from '../src/notifications/message-queue.service';
import { deliveryTools } from './delivery-support';
import { CHARGES, errorCode, orderingTools } from './ordering-support';
import { startApp, type TestApp } from './support';

let t: TestApp;
const tools = orderingTools(() => t);
const { rider, dispatch, cooked } = deliveryTools(() => t, tools);

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterAll(() => t.close());

type Person = Pick<Awaited<ReturnType<typeof tools.customer>>, 'send'>;
const deviceAt = (path: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${path}`,
  keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
});
const allow = (person: Person, path: string) =>
  person.send('post', '/notifications/devices', deviceAt(path)).expect(204);
const settings = async (person: Person): Promise<ContactSettings> =>
  (await person.send('get', '/notifications/settings').expect(200)).body;
const confirm = async (userId: string) =>
  t.prisma.user.update({ where: { id: userId }, data: { emailConfirmedAt: new Date() } });
/** What waits to be sent to someone, as “kind channel”. */
const outgoing = async (userId: string) => {
  const rows = await t.prisma.outgoingMessage.findMany({
    where: { notification: { userId } },
    include: { notification: true },
    orderBy: [{ createdAt: 'asc' }, { channel: 'asc' }],
  });
  return rows.map(({ channel, notification }) => `${notification.kind} ${channel}`);
};

/** An order that waits for its kitchen. */
async function placed() {
  const place = await tools.kitchen();
  const asha = await tools.buyer(place);
  const portal = await place.portal();
  await asha.pay('cash').expect(200);
  const post = (action: string, body: object) =>
    portal.send('post', `/restaurant/orders/${asha.order.id}/${action}`, body).expect(200);
  return { place, asha, portal, post };
}

describe('messages outside the app', () => {
  it('go where the person can be reached, in the ways chosen for each kind', async () => {
    const { place, asha, portal, post } = await placed();
    await allow(asha, 'phone');
    await allow(asha, 'laptop');
    await confirm(asha.id);
    // The owner has neither a phone number, a device nor a confirmed address.
    expect(await outgoing(place.ownerId)).toEqual([]);
    await post('accept', { prepMinutes: 10 });
    await post('cancel', { reason: 'sold_out' });
    expect(await outgoing(asha.id)).toEqual([
      'order_accepted push',
      'order_accepted push',
      'order_cancelled push',
      'order_cancelled push',
      'order_cancelled email',
      'order_cancelled sms',
    ]);
    const { body } = await asha.send('get', '/notifications').expect(200);
    expect((body as NotificationList).items[0]).toMatchObject({
      title: 'Order cancelled',
      message: 'Paradise had to cancel your order.',
    });
    expect(await outgoing(place.ownerId)).toEqual([]);
    expect(portal).toBeDefined();
  });

  it('leave out what someone switched off, and a browser they signed out of', async () => {
    const { asha, post } = await placed();
    await confirm(asha.id);
    await allow(asha, 'phone');
    const { body } = await asha
      .send('patch', '/notifications/settings', { sms: false })
      .expect(200);
    expect(body).toMatchObject({ sms: { isOn: false }, email: { isOn: true } });
    await asha.send('patch', '/notifications/settings', { sms: 'no' }).expect(400);
    await t.prisma.session.updateMany({
      where: { userId: asha.id },
      data: { revokedAt: new Date() },
    });
    await post('reject', { reason: 'too_busy' });
    expect(await outgoing(asha.id)).toEqual(['order_turned_down email']);
  });

  it('ask a rider by push, and not once they have answered', async () => {
    const [kiran, order] = [await rider(), await cooked()];
    await allow(kiran, 'phone');
    await dispatch();
    expect(await outgoing(kiran.userId)).toEqual(['delivery_offer push']);
    const read = () =>
      t.prisma.notification.findFirstOrThrow({ where: { kind: 'delivery_offer' } });
    expect(await read()).toMatchObject({
      title: 'New delivery',
      message: 'Collect from Paradise and earn ₹35. Answer within 45 seconds.',
      readAt: null,
    });
    // The page shows the offer itself.
    expect((await kiran.send('get', '/notifications').expect(200)).body.items).toEqual([]);
    await kiran.act('accept', (await kiran.job())!.id).expect(200);
    expect((await read()).readAt).not.toBeNull();
    await order.stop();
    expect(await outgoing(kiran.userId)).toEqual([
      'delivery_offer push',
      'delivery_cancelled push',
      'delivery_cancelled sms',
    ]);
  });
});

describe('the queue', () => {
  const run = () => t.app.get(MessageQueueService).run();
  let queue: Queue;
  beforeAll(() => {
    queue = new Queue(MESSAGES_QUEUE, { connection: { url: process.env.REDIS_URL! } });
  });
  afterAll(() => queue.close());

  it('gets each message once, and again only when it was lost', async () => {
    const { asha, post } = await placed();
    await post('reject', { reason: 'too_busy' });
    const [message] = await t.prisma.outgoingMessage.findMany();
    await run();
    await run();
    const jobs = async () => (await queue.getJobs(['waiting'])).map(({ id, data }) => [id, data]);
    // Nothing in it says who or what.
    expect(await jobs()).toEqual([[message!.id, { messageId: message!.id }]]);

    await queue.drain();
    await run();
    expect(await jobs()).toEqual([]);
    const long = new Date(Date.now() - 16 * 60_000);
    await t.prisma.outgoingMessage.updateMany({ data: { queuedAt: long } });
    await run();
    expect(await jobs()).toHaveLength(1);

    // Twice in the queue is still one message.
    await t.prisma.outgoingMessage.updateMany({ data: { queuedAt: null } });
    await run();
    expect(await jobs()).toHaveLength(1);
    expect(asha.order.id).toBeDefined();
  });

  it('forgets messages after 90 days', async () => {
    const { post } = await placed();
    await post('reject', { reason: 'too_busy' });
    const old = new Date(Date.now() - 91 * 24 * 60 * 60_000);
    await t.prisma.outgoingMessage.updateMany({ data: { createdAt: old } });
    await run();
    expect(await t.prisma.outgoingMessage.count()).toBe(0);
  });
});

describe('browsers that get news', () => {
  it('are only those of real push services', async () => {
    const asha = await tools.customer();
    const { keys } = deviceAt('');
    for (const endpoint of [
      'http://fcm.googleapis.com/a',
      'https://169.254.169.254/latest',
      'https://fcm.googleapis.com.evil.example/a',
      'https://evil.example/fcm.googleapis.com',
      'https://user@fcm.googleapis.com/a',
      'https://fcm.googleapis.com:8443/a',
      'https://evilnotify.windows.com/a',
    ]) {
      await asha.send('post', '/notifications/devices', { endpoint, keys }).expect(400);
    }
    for (const endpoint of [
      'https://updates.push.services.mozilla.com/wpush/v2/a',
      'https://wns2-by3p.notify.windows.com/w/?token=a',
      'https://web.push.apple.com/a',
    ]) {
      await asha.send('post', '/notifications/devices', { endpoint, keys }).expect(204);
    }
  });

  it('belong to whoever is signed in there', async () => {
    const [asha, ravi] = [await tools.customer(), await tools.customer()];
    await allow(asha, 'shared');
    await allow(ravi, 'shared');
    const devices = await t.prisma.pushDevice.findMany();
    expect(devices.map(({ userId }) => userId)).toEqual([ravi.id]);
    // Nobody can switch off someone else's.
    const { endpoint } = deviceAt('shared');
    await asha.send('delete', '/notifications/devices', { endpoint }).expect(204);
    expect(await t.prisma.pushDevice.count()).toBe(1);
    await ravi.send('delete', '/notifications/devices', { endpoint }).expect(204);
    expect(await t.prisma.pushDevice.count()).toBe(0);
  });

  it('are at most ten for each person', async () => {
    const asha = await tools.customer();
    for (let n = 0; n < 12; n++) await allow(asha, `browser-${n}`);
    const devices = await t.prisma.pushDevice.findMany();
    expect(devices).toHaveLength(10);
    expect(devices.some(({ endpoint }) => endpoint.endsWith('-0'))).toBe(false);
  });
});

describe('confirming an email address', () => {
  const code = () => /\d{6}/.exec(t.email.messages.at(-1)!.text)![0];

  it('takes the code that was sent there', async () => {
    const asha = await tools.customer();
    const { address, isConfirmed } = (await settings(asha)).email!;
    expect(isConfirmed).toBe(false);
    await asha.send('post', '/auth/me/email-code', { email: address }).expect(200);
    expect(t.email.messages.at(-1)!.to).toBe(address);
    const wrong = code() === '000000' ? '111111' : '000000';
    const put = (value: string) =>
      asha.send('put', '/auth/me/email', { email: address, code: value });
    expect(errorCode(await put(wrong).expect(400))).toBe('OTP_INCORRECT');
    await put(code()).expect(200);
    expect((await settings(asha)).email).toEqual({ address, isConfirmed: true, isOn: true });
    expect(errorCode(await put(code()).expect(400))).toBe('OTP_EXPIRED');
  });

  it('gives an account without an address its first one, unless it is taken', async () => {
    const asha = await tools.customer();
    await t.prisma.user.update({ where: { id: asha.id }, data: { email: null } });
    const email = 'new@example.com';
    await asha.send('post', '/auth/me/email-code', { email }).expect(200);
    await asha.send('put', '/auth/me/email', { email, code: code() }).expect(200);
    expect((await settings(asha)).email).toMatchObject({ address: email, isConfirmed: true });
    const other = await asha.send('post', '/auth/me/email-code', { email: 'other@example.com' });
    expect([other.status, errorCode(other)]).toEqual([409, 'EMAIL_FIXED']);

    const ravi = await tools.customer();
    await t.prisma.user.update({ where: { id: ravi.id }, data: { email: null } });
    await t.redis.del(`limit:otp-resend:${email}`);
    await ravi.send('post', '/auth/me/email-code', { email }).expect(200);
    // Someone else's code for the same address does not work either.
    const taken = await ravi.send('put', '/auth/me/email', { email, code: code() });
    expect([taken.status, errorCode(taken)]).toEqual([409, 'EMAIL_TAKEN']);
  });
});

describe('messages for staff', () => {
  /** A text that Tastora could not send. */
  async function failed(): Promise<{ id: string; asha: Person }> {
    const { asha, post } = await placed();
    await post('reject', { reason: 'too_busy' });
    const [message] = await t.prisma.outgoingMessage.findMany({ where: { channel: 'sms' } });
    await t.prisma.outgoingMessage.update({
      where: { id: message!.id },
      data: {
        status: 'failed',
        problem: 'Twilio refused it with error 21608.',
        finishedAt: new Date(),
        expiresAt: new Date(0),
      },
    });
    return { id: message!.id, asha };
  }

  it('show what became of each, and count them', async () => {
    const { id, asha } = await failed();
    const staff = await t.staff('operations_manager');
    const { body } = await staff.send('get', '/admin/messages?status=failed').expect(200);
    expect(body.items).toEqual([
      expect.objectContaining({
        id,
        kind: 'order_turned_down',
        channel: 'sms',
        message: 'Paradise couldn’t take your order.',
        problem: 'Twilio refused it with error 21608.',
      }) as OutgoingMessage,
    ]);
    // The list is about messages. Phone numbers are on the page of the person.
    expect(JSON.stringify(body)).not.toContain('+91');
    const { body: health } = await staff.send('get', '/admin/messages/health').expect(200);
    expect(health).toMatchObject({
      channels: [{ channel: 'push' }, { channel: 'email' }, { channel: 'sms', failed: 1 }],
      waitingSeconds: null,
    });
    await asha.send('get', '/admin/messages').expect(403);
    await (await t.staff('support_agent')).send('get', '/admin/messages').expect(403);
  });

  it('send a failed one again, once, and leave a trace', async () => {
    const { id } = await failed();
    const staff = await t.staff('operations_manager');
    const { body } = await staff.send('post', `/admin/messages/${id}/retry`).expect(200);
    expect(body).toMatchObject({ status: 'pending', problem: null, finishedAt: null });
    const row = await t.prisma.outgoingMessage.findUniqueOrThrow({ where: { id } });
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 59 * 60_000);
    expect(row.queuedAt).toBeNull();
    const again = await staff.send('post', `/admin/messages/${id}/retry`);
    expect([again.status, errorCode(again)]).toEqual([409, 'NOT_FAILED']);
    expect(await t.prisma.auditLog.findMany()).toMatchObject([
      { action: 'message.retried', entityId: id, actorId: staff.id },
    ]);
  });

  it('can be reworded, with only the words that will be filled in', async () => {
    const staff = await t.staff('operations_manager');
    const before = (await staff.send('get', '/admin/messages/templates').expect(200)).body;
    expect(before).toHaveLength(19);
    const put = (kind: string, body: object) =>
      staff.send('put', `/admin/messages/templates/${kind}`, body);
    const input = { title: 'Yes!', message: '{restaurant} is on it.', channels: ['sms'] };
    try {
      await put('order_accepted', input).expect(200);
      const wrong = await put('order_accepted', { ...input, message: '{phone} is on it.' });
      expect([wrong.status, errorCode(wrong)]).toEqual([400, 'UNKNOWN_FIELD']);
      expect((await put('order_accepted', { ...input, message: '{restaurant' })).status).toBe(400);
      await put('nonsense', input).expect(404);

      const { asha, post } = await placed();
      await post('accept', { prepMinutes: 10 });
      expect(await outgoing(asha.id)).toEqual(['order_accepted sms']);
      const { body } = await asha.send('get', '/notifications').expect(200);
      expect(body.items[0]).toMatchObject({ title: 'Yes!', message: 'Paradise is on it.' });
      expect(await t.prisma.auditLog.count({ where: { entityType: 'message' } })).toBe(1);
    } finally {
      const { title, message, channels } = before[0];
      await put('order_accepted', { title, message, channels }).expect(200);
    }
  });
});
