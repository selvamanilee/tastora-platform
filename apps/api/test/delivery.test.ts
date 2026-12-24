import type { AddressInfo } from 'node:net';
import type {
  AdminDeliveryPartner,
  AuthResult,
  DeliveryDocumentType,
  DeliveryJob,
  Earnings,
  GeoPoint,
  NotificationList,
  RestaurantOrder,
  RiderLocation,
  Tracking,
} from '@tastora/types';
import { io, type Socket } from 'socket.io-client';
import { DispatchService } from '../src/delivery/dispatch.service';
import { startOfWeek } from '../src/delivery/jobs.service';
import { CHARGES, errorCode, eventually, HOME, north, orderingTools } from './ordering-support';
import { PDF, upload } from './restaurant-support';
import { startApp, type TestApp } from './support';

let t: TestApp;
const tools = orderingTools(() => t);
const PAY = { payBasePaise: 3500, payIncludedMeters: 3000, payPerKmPaise: 800 };
const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE);
const AT_HOME = { latitude: HOME.latitude, longitude: HOME.longitude };

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
  await t.prisma.deliverySettings.update({ where: { id: 1 }, data: PAY });
});
afterAll(() => t.close());

const dispatch = () => t.app.get(DispatchService).run();
type Sender = Pick<ReturnType<TestApp['client']>, 'send'>;

let riders = 0;
/** An approved partner, online at a place. */
async function rider(at: GeoPoint = north(0.1), name = 'Kiran Shetty') {
  const n = riders++;
  const email = `rider-${n}@example.com`;
  const browser = t.client('delivery');
  const { user } = await browser.register(email, name);
  await t.giveRoles(user.id, ['delivery_partner']);
  await t.prisma.user.update({
    where: { id: user.id },
    data: { phone: `+9197${String(n).padStart(8, '0')}` },
  });
  const { id } = await t.prisma.deliveryPartner.create({
    data: {
      userId: user.id,
      status: 'approved',
      vehicle: 'motorbike',
      vehicleNumber: 'KA01AB1234',
      isOnline: true,
    },
  });
  await browser.login(email);
  const { send } = browser;
  const locate = (point: GeoPoint) => send('post', '/delivery/location', point).expect(204);
  await locate(at);
  const job = async (): Promise<DeliveryJob | null> =>
    (await send('get', '/delivery/jobs').expect(200)).body.job;
  const act = (action: string, id: string, body?: object) =>
    send('post', `/delivery/jobs/${id}/${action}`, body);
  return { ...browser, userId: user.id, partnerId: id, locate, job, act };
}
type Rider = Awaited<ReturnType<typeof rider>>;

/** An order that the kitchen is making or has made. */
async function cooked(
  { provider = 'cash', ready = true }: { provider?: 'cash' | 'razorpay'; ready?: boolean } = {},
  place?: Awaited<ReturnType<typeof tools.kitchen>>,
) {
  const kitchen = place ?? (await tools.kitchen());
  const asha = await tools.buyer(kitchen);
  if (provider === 'cash') await asha.pay('cash').expect(200);
  else await asha.verify(t.razorpay.pay(await asha.startOnline())).expect(200);
  const portal = await kitchen.portal();
  const path = `/restaurant/orders/${asha.order.id}`;
  await portal.send('post', `${path}/accept`, { prepMinutes: 10 }).expect(200);
  await portal.send('post', `${path}/status`, { status: 'preparing' }).expect(200);
  const markReady = () => portal.send('post', `${path}/status`, { status: 'ready' }).expect(200);
  if (ready) await markReady();
  return {
    place: kitchen,
    asha,
    portal,
    id: asha.order.id,
    markReady,
    stop: () => portal.send('post', `${path}/cancel`, { reason: 'sold_out' }).expect(200),
    atKitchen: async (): Promise<RestaurantOrder> => (await portal.send('get', path)).body,
    tracking: async (): Promise<Tracking> =>
      (await asha.send('get', `/orders/${asha.order.id}/tracking`).expect(200)).body,
  };
}

/** Offers the order and has it accepted. */
async function accepted(who: Rider): Promise<string> {
  await dispatch();
  const { id } = (await who.job())!;
  await who.act('accept', id).expect(200);
  return id;
}

async function collected(options: Parameters<typeof cooked>[0] = {}) {
  const [kiran, order] = [await rider(), await cooked(options)];
  const jobId = await accepted(kiran);
  await kiran.act('pickup', jobId).expect(200);
  return { ...order, kiran, jobId, code: (await order.tracking()).code! };
}

const refused = async (sent: ReturnType<Rider['act']>, status: number, code: string) =>
  expect(errorCode(await sent.expect(status))).toBe(code);
const wrongFor = (code: string) => (code === '0000' ? '1111' : '0000');
const news = async (person: Sender): Promise<string[]> =>
  ((await person.send('get', '/notifications')).body as NotificationList).items.map(
    ({ message }) => message,
  );

describe('becoming a delivery partner', () => {
  const BIKE = { vehicle: 'motorbike', vehicleNumber: 'ka 01 ab-1234' };

  async function applicant() {
    const browser = t.client('delivery');
    const { user } = await browser.register('kiran@example.com', 'Kiran Shetty');
    const { body } = await browser.send('post', '/delivery/onboarding', BIKE).expect(201);
    const addDocument = async (type: DeliveryDocumentType) => {
      const uploadId = await upload(browser, 'document', 'application/pdf', PDF);
      return browser.send('put', `/delivery/documents/${type}`, {
        uploadId,
        fileName: `${type}.pdf`,
      });
    };
    return { ...browser, user, profile: body, addDocument };
  }

  it('goes from an application to work', async () => {
    const kiran = await applicant();
    expect(kiran.profile).toMatchObject({
      status: 'draft',
      vehicleNumber: 'KA01AB1234',
      missing: ['photo_id', 'driving_licence', 'vehicle_registration'],
    });
    const submit = () => kiran.send('post', '/delivery/submit');
    await refused(submit(), 409, 'CONTACT_REQUIRED');
    await t.prisma.user.update({
      where: { id: kiran.user.id },
      data: { phone: '+919700000001' },
    });
    await refused(submit(), 409, 'SETUP_INCOMPLETE');
    for (const type of ['photo_id', 'driving_licence', 'vehicle_registration'] as const) {
      expect((await kiran.addDocument(type)).status).toBe(200);
    }
    await refused(
      kiran.send('patch', '/delivery/availability', { isOnline: true }),
      409,
      'NOT_APPROVED',
    );
    expect((await submit().expect(200)).body).toMatchObject({ status: 'in_review', missing: [] });
    // What is being reviewed stays as it is.
    expect((await kiran.addDocument('photo_id')).status).toBe(409);
    await refused(kiran.send('put', '/delivery/profile', BIKE), 409, 'DETAILS_LOCKED');

    const admin = await t.staff('admin');
    const { body: list } = await admin
      .send('get', '/admin/delivery-partners?status=in_review&search=kiran')
      .expect(200);
    expect(list.items).toMatchObject([{ name: 'Kiran Shetty', contact: '+919700000001' }]);
    const path = `/admin/delivery-partners/${kiran.profile.id}`;
    await refused(admin.send('post', `${path}/approve`), 409, 'DOCUMENTS_NOT_VERIFIED');
    const { body: detail } = await admin.send('get', path).expect(200);
    const documents = (detail as AdminDeliveryPartner).documents;
    const { body: link } = await admin
      .send('post', `${path}/documents/${documents[0]!.id}/open`)
      .expect(200);
    expect((await fetch(link.url)).status).toBe(200);
    for (const { id } of documents) {
      await admin.send('put', `${path}/documents/${id}/review`, { status: 'verified' }).expect(200);
    }
    await admin.send('post', `${path}/approve`).expect(200);
    const { body } = await kiran
      .send('patch', '/delivery/availability', { isOnline: true })
      .expect(200);
    expect(body).toMatchObject({ status: 'approved', isOnline: true });
    const actions = (await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } })).map(
      ({ action }) => action,
    );
    expect(actions).toEqual(
      expect.arrayContaining(['delivery_partner.document_opened', 'delivery_partner.approved']),
    );
  });

  it('sends an application back with a reason, to be put right', async () => {
    const kiran = await applicant();
    await t.prisma.deliveryPartner.updateMany({ data: { status: 'in_review' } });
    const admin = await t.staff('admin');
    await admin
      .send('post', `/admin/delivery-partners/${kiran.profile.id}/reject`, { reason: 'Blurred.' })
      .expect(200);
    const { body } = await kiran.send('get', '/delivery/profile').expect(200);
    expect(body).toMatchObject({ status: 'rejected', statusReason: 'Blurred.' });
    const bicycle = await kiran
      .send('put', '/delivery/profile', { vehicle: 'bicycle' })
      .expect(200);
    expect(bicycle.body).toMatchObject({ vehicleNumber: null, missing: ['photo_id'] });
  });

  it('checks the vehicle, and allows one profile for each account', async () => {
    const kiran = await applicant();
    const start = (body: object) => kiran.send('post', '/delivery/onboarding', body);
    await start({ vehicle: 'motorbike', vehicleNumber: '1234' }).expect(400);
    await start({ vehicle: 'rocket' }).expect(400);
    await refused(start(BIKE), 409, 'PARTNER_EXISTS');
  });

  it('keeps other people out', async () => {
    const asha = await tools.customer();
    await asha.send('get', '/delivery/jobs').expect(403);
    await asha.send('get', '/admin/delivery-partners').expect(403);
    await t.client().send('get', '/delivery/jobs').expect(401);
    const support = await t.staff('support_agent');
    await support.send('get', '/admin/delivery-partners').expect(200);
    const { partnerId } = await rider();
    await support
      .send('post', `/admin/delivery-partners/${partnerId}/suspend`, { reason: 'x' })
      .expect(403);
    await support.send('get', '/admin/delivery-pay').expect(403);
  });
});

describe('finding a partner', () => {
  it('asks the nearest, and says little about the customer until they accept', async () => {
    const far = await rider(north(3));
    const near = await rider(north(0.5));
    await cooked();
    await dispatch();
    expect(await far.job()).toBeNull();
    const offer = (await near.job())!;
    expect(offer).toMatchObject({
      status: 'offered',
      payPaise: 3500,
      area: 'Bengaluru 560038',
      customer: null,
      restaurant: { name: 'Paradise' },
    });
    expect(JSON.stringify(offer)).not.toMatch(/12th Main|Flat 4B|Rao|\+9198000/);
    expect(offer.collectPaise).toBeGreaterThan(0);

    const { body } = await near.act('accept', offer.id).expect(200);
    expect(body.job).toMatchObject({
      status: 'accepted',
      customer: { name: 'Asha Rao', phone: null },
    });
    expect(body.job.customer.address).toContain('12th Main');
  });

  it('asks nobody who is offline, far away, out of touch, not approved or involved', async () => {
    const order = await cooked();
    const [offline, , silent, suspended, blocked] = [
      await rider(),
      await rider(north(9)),
      await rider(),
      await rider(),
      await rider(),
    ];
    const change = (who: Rider, data: object) =>
      t.prisma.deliveryPartner.update({ where: { id: who.partnerId }, data });
    await change(offline, { isOnline: false });
    await change(silent, { locatedAt: ago(4) });
    await change(suspended, { status: 'suspended' });
    await t.prisma.user.update({ where: { id: blocked.userId }, data: { status: 'suspended' } });
    // The customer and the owner, who would confirm their own delivery.
    for (const userId of [order.asha.id, order.place.ownerId]) {
      await t.prisma.deliveryPartner.create({
        data: {
          userId,
          status: 'approved',
          vehicle: 'bicycle',
          isOnline: true,
          ...north(0),
          locatedAt: new Date(),
        },
      });
    }
    await dispatch();
    expect(await t.prisma.deliveryAssignment.count()).toBe(0);
    const free = await rider();
    await dispatch();
    expect(await free.job()).not.toBeNull();
  });

  it('waits until the food is nearly done', async () => {
    const kiran = await rider();
    const order = await cooked({ ready: false });
    const due = (minutes: number) =>
      t.prisma.order.update({ where: { id: order.id }, data: { readyBy: ago(-minutes) } });
    await due(30);
    await dispatch();
    expect(await kiran.job()).toBeNull();
    await due(14);
    await dispatch();
    expect(await kiran.job()).toMatchObject({ orderStatus: 'preparing' });
  });

  it('gives each partner one order at a time, and each order one partner', async () => {
    const [kiran, meena] = [await rider(north(0.1)), await rider(north(0.2))];
    const place = await tools.kitchen();
    await cooked({}, place);
    await cooked({}, place);
    await cooked({}, place);
    await Promise.all([dispatch(), dispatch()]);
    const [a, b] = [(await kiran.job())!, (await meena.job())!];
    expect(a.orderNumber).not.toBe(b.orderNumber);
    expect(await t.prisma.deliveryAssignment.count()).toBe(2);
  });

  it('asks someone else after no, and after no answer', async () => {
    const [kiran, meena] = [await rider(north(0.1)), await rider(north(0.2))];
    await cooked();
    await dispatch();
    await kiran.act('reject', (await kiran.job())!.id).expect(200);
    await dispatch();
    const offer = (await meena.job())!;
    await t.prisma.deliveryAssignment.update({
      where: { id: offer.id },
      data: { expiresAt: ago(0.01) },
    });
    // Too late, even before anything has noticed.
    expect(await meena.job()).toBeNull();
    await refused(meena.act('accept', offer.id), 409, 'OFFER_GONE');
    await dispatch();
    expect(await kiran.job()).toBeNull();
    expect(await meena.job()).toBeNull();
    // After a while the first is asked again.
    await t.prisma.$executeRaw`ALTER TABLE delivery_assignments DISABLE TRIGGER USER`;
    await t.prisma.deliveryAssignment.updateMany({ data: { endedAt: ago(11) } });
    await t.prisma.$executeRaw`ALTER TABLE delivery_assignments ENABLE TRIGGER USER`;
    await dispatch();
    expect(await kiran.job()).not.toBeNull();
  });

  it('takes a partner offline after three offers without an answer', async () => {
    const kiran = await rider();
    const place = await tools.kitchen();
    for (let i = 0; i < 3; i++) {
      await cooked({}, place);
      await dispatch();
      await t.prisma.deliveryAssignment.updateMany({
        where: { status: 'offered' },
        data: { expiresAt: ago(0.01) },
      });
    }
    await dispatch();
    expect((await kiran.send('get', '/delivery/profile')).body.isOnline).toBe(false);
    expect(await news(kiran)).toEqual(['You missed 3 offers in a row, so we took you offline.']);
    // Where they are is forgotten with it.
    const row = await t.prisma.deliveryPartner.findUniqueOrThrow({
      where: { id: kiran.partnerId },
    });
    expect(row).toMatchObject({ latitude: null, longitude: null, locatedAt: null });
  });

  it('gives the job to someone else when a partner lets it go or disappears', async () => {
    const kiran = await rider(north(0.1));
    await cooked();
    const first = await accepted(kiran);
    const meena = await rider(north(0.2));
    await kiran.act('reject', first).expect(200);
    const second = await accepted(meena);
    await t.prisma.deliveryPartner.update({
      where: { id: meena.partnerId },
      data: { updatedAt: ago(11) },
    });
    await t.prisma.deliveryAssignment.update({
      where: { id: second },
      data: { acceptedAt: ago(11) },
    });
    const ravi = await rider(north(0.3));
    await dispatch();
    expect(await meena.job()).toBeNull();
    await refused(meena.act('pickup', second), 409, 'JOB_GONE');
    expect(await ravi.job()).toMatchObject({ status: 'offered' });
  });

  it('stops asking when the partner goes offline or is suspended', async () => {
    const [kiran, order] = [await rider(), await cooked()];
    await dispatch();
    const offer = (await kiran.job())!;
    await kiran.send('patch', '/delivery/availability', { isOnline: false }).expect(200);
    await refused(kiran.act('accept', offer.id), 409, 'OFFER_GONE');

    const meena = await rider();
    const jobId = await accepted(meena);
    const admin = await t.staff('admin');
    await admin
      .send('post', `/admin/delivery-partners/${meena.partnerId}/suspend`, { reason: 'Reports.' })
      .expect(200);
    await refused(meena.act('pickup', jobId), 409, 'JOB_GONE');
    expect((await order.tracking()).rider).toBeNull();
  });
});

describe('claiming a job', () => {
  it('lets only the person who was asked take it, once', async () => {
    const [kiran, meena] = [await rider(north(0.1)), await rider(north(0.2))];
    await cooked();
    await dispatch();
    const { id } = (await kiran.job())!;
    for (const action of ['accept', 'reject', 'pickup']) await meena.act(action, id).expect(404);
    await meena.act('complete', id, { code: '1234' }).expect(404);
    await meena.act('fail', id, { reason: 'other' }).expect(404);
    const answers = await Promise.all([1, 2, 3, 4].map(() => kiran.act('accept', id)));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(await t.prisma.deliveryAssignment.count({ where: { status: 'accepted' } })).toBe(1);
  });

  it('is guarded by the database as well', async () => {
    const [kiran, meena] = [await rider(north(0.1)), await rider(north(0.2))];
    const { id: orderId } = await cooked();
    await accepted(kiran);
    await expect(
      t.prisma.deliveryAssignment.create({
        data: {
          orderId,
          partnerId: meena.partnerId,
          payPaise: 1,
          code: '1234',
          expiresAt: ago(-1),
        },
      }),
    ).rejects.toThrow(/Unique constraint/);
  });

  it('never leaves an order both taken and cancelled', async () => {
    const [kiran, order] = [await rider(), await cooked()];
    await dispatch();
    const { id } = (await kiran.job())!;
    const [answer] = await Promise.all([kiran.act('accept', id), order.stop()]);
    expect([200, 409]).toContain(answer.status);
    const { status } = await t.prisma.deliveryAssignment.findUniqueOrThrow({ where: { id } });
    expect(status).toBe('cancelled');
    expect(await kiran.job()).toBeNull();
    expect(await news(kiran)).toHaveLength(answer.status === 200 ? 1 : 0);
  });
});

describe('collecting and handing over', () => {
  it('takes cash and pays the partner', async () => {
    const [kiran, order] = [await rider(), await cooked({ ready: false })];
    expect(await order.tracking()).toMatchObject({ rider: null, code: null, location: null });
    const jobId = await accepted(kiran);
    expect((await order.atKitchen()).rider).toEqual({
      name: 'Kiran',
      vehicle: 'motorbike',
      vehicleNumber: 'KA01AB1234',
    });
    expect(await order.tracking()).toMatchObject({
      rider: { name: 'Kiran', phone: null },
      code: null,
      location: null,
    });
    await refused(kiran.act('pickup', jobId), 409, 'NOT_READY');
    await order.markReady();
    await refused(kiran.act('complete', jobId, { code: '1234' }), 409, 'NOT_COLLECTED');
    const { body } = await kiran.act('pickup', jobId).expect(200);
    expect(body.job).toMatchObject({
      status: 'picked_up',
      collectPaise: order.asha.totalPaise,
      customer: { phone: order.asha.order.contactPhone },
    });
    await refused(kiran.act('reject', jobId), 409, 'ALREADY_COLLECTED');
    await order.portal
      .send('post', `/restaurant/orders/${order.id}/cancel`, { reason: 'sold_out' })
      .expect(409);

    const { code, rider: seen } = await order.tracking();
    expect(code).toMatch(/^\d{4}$/);
    expect(seen!.phone).toMatch(/^\+9197/);
    await refused(kiran.act('complete', jobId, { code: wrongFor(code!) }), 400, 'WRONG_CODE');
    expect((await kiran.act('complete', jobId, { code }).expect(200)).body).toEqual({ job: null });
    // Pressing again changes nothing.
    await kiran.act('complete', jobId, { code }).expect(200);

    const done = await order.asha.read();
    expect(done).toMatchObject({ status: 'delivered', payment: { provider: 'cash' } });
    expect(done.payment.paidAt).not.toBeNull();
    expect(done.timeline.slice(-2).map(({ status, actor }) => [status, actor])).toEqual([
      ['picked_up', 'rider'],
      ['delivered', 'rider'],
    ]);
    expect(await news(order.asha)).toContain('Your order from Paradise was delivered.');
    expect(await order.tracking()).toMatchObject({
      rider: { name: 'Kiran', phone: null },
      code: null,
      location: null,
    });
    const { body: history } = await kiran.send('get', '/delivery/history').expect(200);
    expect(history.items).toMatchObject([
      { status: 'delivered', payPaise: 3500, collectedPaise: order.asha.totalPaise },
    ]);
    expect(JSON.stringify(history)).not.toMatch(/Main|Asha|\+91/);
  });

  it('takes nothing for an order that is paid', async () => {
    const { kiran, jobId, code } = await collected({ provider: 'razorpay' });
    expect(await kiran.job()).toMatchObject({ collectPaise: 0 });
    await kiran.act('complete', jobId, { code }).expect(200);
    const { body } = await kiran.send('get', '/delivery/earnings').expect(200);
    expect(body.today).toEqual({ payPaise: 3500, deliveries: 1, collectedPaise: 0 });
  });

  it('allows a few wrong codes', async () => {
    const { kiran, jobId, code } = await collected();
    const wrong = { code: wrongFor(code) };
    for (let i = 0; i < 5; i++) await kiran.act('complete', jobId, wrong).expect(400);
    await kiran.act('complete', jobId, { code }).expect(429);
    await kiran.act('complete', jobId, { code: '12' }).expect(400);
  });

  it('records why an order could not be handed over', async () => {
    const { kiran, jobId, id, asha } = await collected();
    await kiran.act('fail', jobId, { reason: 'bored' }).expect(400);
    await refused(kiran.act('fail', jobId, { reason: 'unreachable' }), 409, 'NOT_THERE_YET');
    await kiran.locate(AT_HOME);
    await kiran.act('fail', jobId, { reason: 'unreachable' }).expect(200);
    const order = await asha.read();
    expect(order).toMatchObject({ status: 'undelivered', payment: { paidAt: null } });
    expect(order.timeline.at(-1)).toMatchObject({ actor: 'rider', reason: 'unreachable' });
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { orderId: id } });
    expect(payment.status).toBe('cancelled');
    const { body } = await kiran.send('get', '/delivery/earnings').expect(200);
    expect(body.today).toEqual({ payPaise: 3500, deliveries: 0, collectedPaise: 0 });
  });

  it('does not pay for a trip that ended before the door', async () => {
    const { kiran, jobId } = await collected();
    await kiran.act('fail', jobId, { reason: 'other' }).expect(200);
    const { body } = await kiran.send('get', '/delivery/earnings').expect(200);
    expect(body.allTime).toEqual({ payPaise: 0, deliveries: 0, collectedPaise: 0 });
  });
});

describe('earnings', () => {
  it('pays by the settings at the time of the offer', async () => {
    const admin = await t.staff('admin');
    const rate = { payBasePaise: 4000, payIncludedMeters: 0, payPerKmPaise: 1000 };
    await admin.send('put', '/admin/delivery-pay', { ...rate, payBasePaise: -1 }).expect(400);
    await admin.send('put', '/admin/delivery-pay', rate).expect(200);
    const { kiran, jobId, code } = await collected();
    await admin.send('put', '/admin/delivery-pay', PAY).expect(200);
    await kiran.act('complete', jobId, { code }).expect(200);
    const { body } = await kiran.send('get', '/delivery/earnings').expect(200);
    // One kilometre in a straight line, give or take a few metres.
    expect([5000, 6000]).toContain(body.today.payPaise);
  });

  it('adds up days and weeks in India, for this partner only', async () => {
    const [kiran, meena] = [await rider(), await rider()];
    const { id: orderId } = await cooked();
    const midnight = new Date(
      `${new Date(Date.now() + 5.5 * 60 * MINUTE).toISOString().slice(0, 10)}T00:00:00+05:30`,
    );
    const week = startOfWeek(midnight);
    const before = (at: Date) => new Date(at.getTime() - 1);
    const trips: [Rider, Date, number][] = [
      [kiran, midnight, 1],
      [kiran, week, 10],
      [kiran, before(week), 100],
      [meena, midnight, 1000],
    ];
    await t.prisma.deliveryAssignment.createMany({
      data: trips.map(([{ partnerId }, endedAt, pay]) => ({
        orderId,
        partnerId,
        endedAt,
        status: 'delivered' as const,
        payPaise: pay,
        earnedPaise: pay,
        collectedPaise: pay * 2,
        code: '1234',
        expiresAt: endedAt,
      })),
    });
    const body: Earnings = (await kiran.send('get', '/delivery/earnings').expect(200)).body;
    const isMonday = week.getTime() === midnight.getTime();
    expect(body.today.payPaise).toBe(isMonday ? 11 : 1);
    expect(body.thisWeek).toEqual({ payPaise: 11, deliveries: 2, collectedPaise: 22 });
    expect(body.allTime).toEqual({ payPaise: 111, deliveries: 3, collectedPaise: 222 });
  });

  it('starts weeks on Monday', () => {
    const at = (day: string) => new Date(`${day}T00:00:00+05:30`);
    expect(startOfWeek(at('2026-12-21'))).toEqual(at('2026-12-21'));
    expect(startOfWeek(at('2026-12-27'))).toEqual(at('2026-12-21'));
  });

  it('cannot be rewritten', async () => {
    const { kiran, jobId, code } = await collected();
    const raise = () =>
      t.prisma.deliveryAssignment.update({ where: { id: jobId }, data: { payPaise: 99_999 } });
    await expect(raise()).rejects.toThrow('cannot be changed');
    await kiran.act('complete', jobId, { code }).expect(200);
    await expect(
      t.prisma.deliveryAssignment.update({ where: { id: jobId }, data: { earnedPaise: 1 } }),
    ).rejects.toThrow('cannot be changed');
  });
});

describe('sharing a location', () => {
  const sockets: Socket[] = [];
  afterEach(() => sockets.splice(0).forEach((socket) => socket.close()));

  /** Connects, and tries to follow an order with a token. */
  async function follow(orderId: string, accessToken: string) {
    const { port } = t.app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    const seen: { orderId: string; location: RiderLocation }[] = [];
    socket.on('delivery.location', (event) => seen.push(event));
    const { ok } = await socket.timeout(5000).emitWithAck('order.track', { orderId, accessToken });
    return { ok: ok as boolean, seen, socket };
  }
  const tokenOf = async (person: { login: (email: string) => Promise<AuthResult> }, id: string) => {
    const { email } = await t.prisma.user.findUniqueOrThrow({ where: { id } });
    return (await person.login(email!)).accessToken;
  };

  it('shows a customer the way of their own order, from collecting to handing over', async () => {
    const [kiran, order] = [await rider(), await cooked()];
    const stranger = await tools.customer();
    const mine = await follow(order.id, await tokenOf(order.asha, order.asha.id));
    const theirs = await follow(order.id, await tokenOf(stranger, stranger.id));
    const nobody = await follow(order.id, 'nonsense');
    expect([mine.ok, theirs.ok, nobody.ok]).toEqual([true, false, false]);
    await stranger.send('get', `/orders/${order.id}/tracking`).expect(404);

    const jobId = await accepted(kiran);
    await kiran.locate(north(0.2));
    expect((await order.tracking()).location).toBeNull();
    await kiran.act('pickup', jobId).expect(200);
    // The place from before collecting is not shown either.
    expect((await order.tracking()).location).toBeNull();
    await kiran.locate(north(0.5));
    await eventually(async () => mine.seen.length > 0);
    expect(mine.seen).toEqual([
      { orderId: order.id, location: { ...north(0.5), at: expect.any(String) } },
    ]);
    const tracking = await order.tracking();
    expect(tracking.location).toEqual(mine.seen[0]!.location);

    await kiran.act('complete', jobId, { code: tracking.code }).expect(200);
    await kiran.locate(north(0.9));
    // Anything sent to the page would have arrived before this answer.
    await mine.socket.timeout(5000).emitWithAck('order.track', {});
    expect(mine.seen).toHaveLength(1);
    expect(theirs.seen).toEqual([]);
    expect(nobody.seen).toEqual([]);
  });

  it('stores nothing about a partner who is not working, and trails for a week', async () => {
    const { kiran, jobId, code } = await collected();
    await kiran.locate(north(0.5));
    expect(await t.prisma.deliveryLocation.count()).toBe(1);
    await kiran.send('patch', '/delivery/availability', { isOnline: false }).expect(200);
    // Still delivering, so still followed.
    await kiran.locate(north(0.6));
    expect(await t.prisma.deliveryLocation.count()).toBe(2);
    await kiran.act('complete', jobId, { code }).expect(200);
    await dispatch();
    await kiran.locate(north(0.7));
    const where = { id: kiran.partnerId };
    expect((await t.prisma.deliveryPartner.findUniqueOrThrow({ where })).latitude).toBeNull();

    await t.prisma.deliveryLocation.updateMany({ data: { at: ago(8 * 24 * 60) } });
    await dispatch();
    expect(await t.prisma.deliveryLocation.count()).toBe(0);
    await kiran.send('post', '/delivery/location', { latitude: 91, longitude: 0 }).expect(400);
  });
});
