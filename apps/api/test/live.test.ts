import type { AddressInfo } from 'node:net';
import { type AuthResult, LIVE_EVENTS, type LiveEvent, type LiveEventName } from '@tastora/types';
import { io, type Socket } from 'socket.io-client';
import { LiveRelay } from '../src/realtime/live-relay.service';
import { deliveryTools } from './delivery-support';
import { CHARGES, eventually, orderingTools } from './ordering-support';
import { startApp, type TestApp } from './support';

let t: TestApp;
const tools = orderingTools(() => t);
const { rider, dispatch, cooked, collected } = deliveryTools(() => t, tools);
const sockets: Socket[] = [];

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterEach(() => sockets.splice(0).forEach((socket) => socket.close()));
afterAll(() => t.close());

const relay = () => t.app.get(LiveRelay).run();

/** A page of an app that stays open. */
async function listen(accessToken: unknown, app: TestApp = t) {
  const { port } = app.app.getHttpServer().address() as AddressInfo;
  const socket = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
  sockets.push(socket);
  const seen: (LiveEvent & { name: LiveEventName })[] = [];
  for (const name of LIVE_EVENTS) socket.on(name, (event) => seen.push({ name, ...event }));
  const start = (token: unknown): Promise<{ ok: boolean }> =>
    socket.timeout(5000).emitWithAck('live.start', { accessToken: token });
  const { ok } = await start(accessToken);
  return {
    ok,
    socket,
    start,
    seen,
    names: () => seen.map(({ name }) => name).filter((name) => name !== 'notification.created'),
    /** Anything already sent would arrive before this answer. */
    settled: () => start('nonsense'),
  };
}
const tokenOf = async (person: { login: (email: string) => Promise<AuthResult> }, id: string) => {
  const { email } = await t.prisma.user.findUniqueOrThrow({ where: { id } });
  return (await person.login(email!)).accessToken;
};

describe('live events', () => {
  it('tell customer, kitchen and rider of every step, and nobody else', async () => {
    const place = await tools.kitchen();
    const [asha, kiran, stranger] = [
      await tools.buyer(place),
      await rider(),
      await tools.customer(),
    ];
    const portal = await place.portal();
    const pages = {
      customer: await listen(await tokenOf(asha, asha.id)),
      kitchen: await listen(await tokenOf(portal, place.ownerId)),
      rider: await listen(await tokenOf(kiran, kiran.userId)),
      stranger: await listen(await tokenOf(stranger, stranger.id)),
      // The owner's own shopping has nothing to do with their restaurant.
      ownerAsCustomer: await listen(await tokenOf(t.client(), place.ownerId)),
    };
    const order = await cookedBy(asha, portal);
    await dispatch();
    const job = (await kiran.job())!;
    await kiran.act('accept', job.id).expect(200);
    await kiran.act('pickup', job.id).expect(200);
    const { body: tracking } = await asha.send('get', `/orders/${order}/tracking`).expect(200);
    await kiran.act('complete', job.id, { code: tracking.code }).expect(200);
    await relay();
    await eventually(async () => pages.rider.names().includes('order.delivered'));
    await Promise.all(Object.values(pages).map((page) => page.settled()));

    const all = [
      'order.created',
      'order.accepted',
      'order.preparing',
      'order.ready',
      'delivery.assigned',
      'order.picked_up',
      'order.delivered',
    ];
    expect(pages.customer.names()).toEqual(all);
    expect(pages.kitchen.names()).toEqual(all);
    expect(pages.rider.names()).toEqual(['delivery.offered', ...all.slice(4)]);
    expect(pages.stranger.seen).toEqual([]);
    expect(pages.ownerAsCustomer.seen).toEqual([]);
    // Only what is needed to ask the API: no names, prices or places.
    expect(pages.customer.seen[0]).toEqual({
      name: 'order.created',
      id: expect.stringMatching(/^\d+$/),
      orderId: order,
      at: expect.any(String),
    });
    expect(await t.prisma.liveEvent.count()).toBe(0);
  });

  async function cookedBy(
    asha: Awaited<ReturnType<typeof tools.buyer>>,
    portal: { send: typeof asha.send },
  ): Promise<string> {
    await asha.pay('cash').expect(200);
    const path = `/restaurant/orders/${asha.order.id}`;
    await portal.send('post', `${path}/accept`, { prepMinutes: 10 }).expect(200);
    await portal.send('post', `${path}/status`, { status: 'preparing' }).expect(200);
    await portal.send('post', `${path}/status`, { status: 'ready' }).expect(200);
    return asha.order.id;
  }

  it('need a valid session, whatever else is asked for', async () => {
    const asha = await tools.buyer();
    const token = await tokenOf(asha, asha.id);
    expect((await listen(token)).ok).toBe(true);
    for (const wrong of ['nonsense', '', null, { userId: asha.id }]) {
      expect((await listen(wrong)).ok).toBe(false);
    }
    // There is no way to name what to listen to.
    const page = await listen('nonsense');
    const answer = await page.socket
      .timeout(5000)
      .emitWithAck('live.start', { accessToken: token, room: 'person:someone' });
    expect(answer).toEqual({ ok: false });
    await asha.send('post', '/auth/logout').expect(204);
    expect((await listen(token)).ok).toBe(false);
  });

  it('follow whoever is signed in on the page now', async () => {
    const [asha, ravi] = [await tools.buyer(), await tools.buyer()];
    const page = await listen(await tokenOf(asha, asha.id));
    expect((await page.start(await tokenOf(ravi, ravi.id))).ok).toBe(true);
    await asha.pay('cash').expect(200);
    await ravi.pay('cash').expect(200);
    await relay();
    await eventually(async () => page.names().length > 0);
    await page.settled();
    expect(page.seen.map(({ orderId }) => orderId)).toEqual([ravi.order.id]);
  });

  it('are not sent for a change that did not happen', async () => {
    const asha = await tools.buyer();
    await asha.pay('cash').expect(200);
    await relay();
    const page = await listen(await tokenOf(asha, asha.id));
    // Placed already, so nothing changes.
    await asha.pay('cash');
    await asha.send('get', `/orders/${asha.order.id}`).expect(200);
    await relay();
    await page.settled();
    expect(page.seen).toEqual([]);
  });

  it('miss nothing that a page cannot read again after it was away', async () => {
    const { asha, portal, id } = await cooked({ ready: false });
    const token = await tokenOf(asha, asha.id);
    const page = await listen(token);
    page.socket.disconnect();
    await portal.send('post', `/restaurant/orders/${id}/status`, { status: 'ready' }).expect(200);
    await relay();
    page.socket.connect();
    expect((await page.start(token)).ok).toBe(true);
    // The event is gone. What it was about is not.
    expect(page.seen).toEqual([]);
    expect((await asha.read()).status).toBe('ready');
  });

  it('drop what is too old to be news', async () => {
    const asha = await tools.buyer();
    const page = await listen(await tokenOf(asha, asha.id));
    await asha.pay('cash').expect(200);
    await t.prisma.liveEvent.updateMany({ data: { createdAt: new Date(Date.now() - 61_000) } });
    await relay();
    await page.settled();
    expect(page.seen).toEqual([]);
    expect(await t.prisma.liveEvent.count()).toBe(0);
  });

  it('say when a rider is gone, to those who counted on them', async () => {
    const [kiran, order] = [await rider(), await cooked()];
    await dispatch();
    const { id } = (await kiran.job())!;
    await kiran.act('accept', id).expect(200);
    await t.prisma.liveEvent.deleteMany();
    await kiran.act('reject', id).expect(200);
    const events = await t.prisma.liveEvent.findMany({ orderBy: { audience: 'asc' } });
    expect(events.map(({ name, userId, orderId }) => [name, userId, orderId])).toEqual([
      ['delivery.released', order.asha.id, order.id],
      ['delivery.released', order.place.ownerId, order.id],
      ['delivery.released', kiran.userId, order.id],
    ]);
  });
});

describe('several API processes', () => {
  it('reach a page that is connected to another one, and share rate limits', async () => {
    const other = await startApp();
    try {
      const { asha, kiran, jobId, code } = await collected();
      await relay();
      const page = await listen(await tokenOf(asha, asha.id), other);
      expect(page.ok).toBe(true);
      await kiran.act('complete', jobId, { code }).expect(200);
      await relay();
      await eventually(async () => page.names().includes('order.delivered'));

      const from = (app: TestApp) =>
        app.client().send('get', '/restaurants?pageSize=1').set('x-forwarded-for', '203.0.113.9');
      const used = (response: { headers: Record<string, string> }) =>
        Number(response.headers['x-ratelimit-remaining']);
      const first = used(await from(t));
      expect(used(await from(other))).toBe(first - 1);
    } finally {
      await other.close();
    }
  });
});
