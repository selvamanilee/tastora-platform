import { randomUUID } from 'node:crypto';
import type { AdminOrder, AdminTicket, AuditEntry, Ticket } from '@tastora/types';
import { deliveryTools } from './delivery-support';
import { CHARGES, errorCode, orderingTools } from './ordering-support';
import { startApp, type TestApp } from './support';

let t: TestApp;
const tools = orderingTools(() => t);
const { dispatch, rider, cooked, accepted, collected } = deliveryTools(() => t, tools);

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterAll(() => t.close());

const REASON = { reason: 'The customer called.' };
const actions = async () =>
  (await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } })).map(({ action }) => action);
type Staff = Awaited<ReturnType<TestApp['staff']>>;
const orderFor = async (staff: Staff, id: string): Promise<AdminOrder> =>
  (await staff.send('get', `/admin/orders/${id}`).expect(200)).body;

describe('orders for staff', () => {
  it('finds orders by number, restaurant, person and state', async () => {
    const ops = await t.staff('operations_manager');
    const { asha, id } = await cooked();
    await cooked({ ready: false });
    const find = async (query: string): Promise<string[]> =>
      (await ops.send('get', `/admin/orders?${query}`).expect(200)).body.items.map(
        (order: { id: string }) => order.id,
      );
    const spaced = String(asha.order.number).replace(/(\d{4})/, '$1%20');
    expect(await find(`search=${asha.order.number}`)).toEqual([id]);
    expect(await find(`search=${spaced}`)).toEqual([id]);
    expect(await find('search=paradise')).toHaveLength(2);
    expect(await find('status=ready')).toEqual([id]);
    expect(await find('view=active')).toHaveLength(2);
    expect(await find('view=late')).toEqual([]);
    await t.prisma.order.update({
      where: { id },
      data: { readyBy: new Date(Date.now() - 61 * 60_000) },
    });
    expect(await find('view=late')).toEqual([id]);
    expect(await find('from=2020-01-01&to=2020-01-02')).toEqual([]);
    expect(await find('search=nobody')).toEqual([]);
  });

  it('finds an order by its customer when hundreds of others match too', async () => {
    const ops = await t.staff('operations_manager');
    const { id } = await cooked();
    const { customerId } = await t.prisma.order.findUniqueOrThrow({ where: { id } });
    await t.prisma.user.update({ where: { id: customerId }, data: { name: 'Crowded 0' } });
    const find = async () =>
      (await ops.send('get', '/admin/orders?search=crowded').expect(200)).body.total;
    expect(await find()).toBe(1);
    await t.prisma.user.createMany({
      data: Array.from({ length: 501 }, (_, i) => ({
        name: `Crowded ${i + 1}`,
        email: `crowded-${i}@example.com`,
      })),
    });
    expect(await find()).toBe(1);
  });

  it('cancels an order that is being made, and gives the money back', async () => {
    const ops = await t.staff('operations_manager');
    const { asha, id } = await cooked({ provider: 'razorpay' });
    const before = await orderFor(ops, id);
    expect(before).toMatchObject({ canStop: true, canFinish: false, canRelease: false });

    const stop = () => ops.send('post', `/admin/orders/${id}/cancel`, REASON).expect(200);
    const [first] = await Promise.all([stop(), stop()]);
    expect(first.body).toMatchObject({
      status: 'cancelled',
      canStop: false,
      payments: [{ status: 'paid', refundedPaise: asha.totalPaise }],
    });
    expect(await t.prisma.refund.count()).toBe(1);
    expect((await asha.read()).timeline.at(-1)).toMatchObject({
      status: 'cancelled',
      actor: 'staff',
    });
    expect(await actions()).toEqual(['order.stopped']);
  });

  it('takes an order from a partner who does not come, and asks someone else', async () => {
    const ops = await t.staff('operations_manager');
    const kiran = await rider();
    const { id } = await cooked();
    await accepted(kiran);
    expect((await orderFor(ops, id)).canRelease).toBe(true);
    await ops.send('post', `/admin/orders/${id}/release-partner`, REASON).expect(200);
    expect(await kiran.job()).toBeNull();
    const news = await kiran.send('get', '/notifications').expect(200);
    expect(news.body.items[0].message).toContain('went to someone else');

    const meera = await rider(undefined, 'Meera');
    await dispatch();
    expect(await meera.job()).toMatchObject({ status: 'offered' });
    const again = await ops.send('post', `/admin/orders/${id}/release-partner`, REASON).expect(409);
    expect(errorCode(again)).toBe('NOT_ACCEPTED');
  });

  it('finishes a delivered order for a partner who fell silent', async () => {
    const ops = await t.staff('operations_manager');
    const { id, asha, kiran, jobId, code } = await collected();
    const { body } = await ops
      .send('post', `/admin/orders/${id}/finish`, {
        outcome: 'delivered',
        payPartner: true,
        ...REASON,
      })
      .expect(200);
    expect(body).toMatchObject({
      status: 'delivered',
      payments: [{ provider: 'cash', status: 'paid' }],
      deliveries: [{ status: 'delivered', collectedPaise: asha.totalPaise }],
      commission: { basisPoints: 2000, commissionPaise: 1000, earningPaise: 6000 },
    });
    expect(body.deliveries[0].earnedPaise).toBeGreaterThan(0);
    // The partner reports it after all. That changes nothing.
    await kiran.act('complete', jobId, { code }).expect(200);
    expect(await t.prisma.commission.count()).toBe(1);
    expect(await actions()).toEqual(['order.finished']);
  });

  it('finishes an order that never arrived, without paying for the trip', async () => {
    const ops = await t.staff('operations_manager');
    const { id } = await collected();
    const { body } = await ops
      .send('post', `/admin/orders/${id}/finish`, {
        outcome: 'undelivered',
        payPartner: false,
        ...REASON,
      })
      .expect(200);
    expect(body).toMatchObject({
      status: 'undelivered',
      commission: null,
      payments: [{ status: 'cancelled' }],
      deliveries: [{ status: 'undelivered', earnedPaise: 0, collectedPaise: 0 }],
    });
  });

  it('refuses steps that do not fit', async () => {
    const ops = await t.staff('operations_manager');
    const way = await collected();
    const { id } = await cooked();
    const finish = { outcome: 'delivered', payPartner: true, ...REASON };
    expect(
      errorCode(await ops.send('post', `/admin/orders/${id}/finish`, finish).expect(409)),
    ).toBe('NOT_ON_THE_WAY');
    await ops.send('post', `/admin/orders/${id}/cancel`, {}).expect(400);
    await ops.send('post', `/admin/orders/${randomUUID()}/cancel`, REASON).expect(404);
    expect(
      errorCode(await ops.send('post', `/admin/orders/${way.id}/cancel`, REASON).expect(409)),
    ).toBe('ORDER_MOVED_ON');
    expect(await actions()).toEqual([]);
  });
});

describe('people', () => {
  it('shows what someone did here', async () => {
    const agent = await t.staff('support_agent');
    const { asha, id, place } = await collected();
    const { body } = await agent.send('get', `/admin/users/${asha.id}`).expect(200);
    expect(body).toMatchObject({
      name: 'Asha Rao',
      orders: { placed: 1, delivered: 0, spentPaise: 0, latest: [{ id }] },
      restaurant: null,
      deliveryPartnerId: null,
      openTickets: 0,
    });
    const owner = await agent.send('get', `/admin/users/${place.ownerId}`).expect(200);
    expect(owner.body.restaurant).toMatchObject({ id: place.id, status: 'approved' });
    const riders = await agent.send('get', '/admin/users?role=delivery_partner').expect(200);
    expect(riders.body.total).toBe(1);
    await agent.send('get', `/admin/users/${randomUUID()}`).expect(404);
  });

  it('takes orders that were not collected away from a suspended partner', async () => {
    const admin = await t.staff('admin');
    const kiran = await rider();
    const { id } = await cooked();
    await accepted(kiran);
    await admin.send('post', `/admin/users/${kiran.userId}/suspend`, REASON).expect(200);
    expect(await orderFor(admin, id)).toMatchObject({
      partnerName: null,
      deliveries: [{ status: 'released' }],
    });
  });
});

describe('branches', () => {
  it('stops new orders at a branch', async () => {
    const ops = await t.staff('operations_manager');
    const place = await tools.kitchen('Meghana');
    await tools.kitchen('Other');
    const { body } = await ops.send('get', '/admin/branches?search=meghana').expect(200);
    expect(body).toMatchObject({
      total: 1,
      items: [{ restaurantName: 'Meghana', isOpen: true, activeOrders: 0 }],
    });
    const path = `/admin/branches/${place.branchId}/accepting-orders`;
    await ops.send('put', path, { isAcceptingOrders: false }).expect(400);
    const paused = await ops.send('put', path, { isAcceptingOrders: false, ...REASON }).expect(200);
    expect(paused.body).toMatchObject({ isAcceptingOrders: false, isOpen: false });
    await ops.send('put', path, { isAcceptingOrders: true }).expect(200);
    expect(await actions()).toEqual(['branch.paused', 'branch.resumed']);
  });
});

describe('reviews', () => {
  it('hides a review from the page and the rating, and puts it back', async () => {
    const agent = await t.staff('support_agent');
    const { asha, place, kiran, jobId, code } = await collected();
    await kiran.act('complete', jobId, { code }).expect(200);
    const mine = `/restaurants/${place.id}/my-review`;
    await asha.send('put', mine, { rating: 1, comment: 'Call me on 98765' }).expect(200);
    const rating = async () =>
      (await t.prisma.restaurant.findUniqueOrThrow({ where: { id: place.id } })).slug &&
      (await asha.send('get', `/restaurants/${place.id}/reviews`).expect(200)).body.total;
    expect(await rating()).toBe(1);

    const { body } = await agent.send('get', '/admin/reviews?search=98765').expect(200);
    const id = body.items[0].id;
    await agent.send('post', `/admin/reviews/${id}/hide`, REASON).expect(200);
    expect(await rating()).toBe(0);
    expect((await asha.send('get', mine)).body.hiddenReason).toBe(REASON.reason);
    expect((await agent.send('get', '/admin/reviews?isHidden=true')).body.total).toBe(1);
    await agent.send('post', `/admin/reviews/${id}/show`).expect(200);
    expect(await rating()).toBe(1);
    expect(await actions()).toEqual(['review.hidden', 'review.shown']);
  });
});

describe('support', () => {
  const QUESTION = { topic: 'order', subject: 'Cold food', message: 'It came cold.' };

  it('goes from a question to an answer and back', async () => {
    const agent = await t.staff('support_agent');
    const { asha, id } = await cooked();
    const { body } = await asha
      .send('post', '/support/tickets', { ...QUESTION, orderId: id })
      .expect(201);
    const ticket = body as Ticket;
    expect(ticket).toMatchObject({ status: 'open', orderNumber: asha.order.number });

    const path = `/admin/support/tickets/${ticket.id}`;
    const list = await agent
      .send('get', `/admin/support/tickets?status=open&search=${asha.order.number}`)
      .expect(200);
    expect(list.body.items).toMatchObject([{ id: ticket.id, audience: 'customer' }]);
    await agent
      .send('post', `${path}/messages`, { message: 'Known kitchen.', isInternal: true })
      .expect(201);
    expect((await asha.send('get', `/support/tickets/${ticket.id}`)).body).toEqual(ticket);

    const answered = await agent
      .send('post', `${path}/messages`, { message: 'Sorry about that.' })
      .expect(201);
    expect(answered.body as AdminTicket).toMatchObject({
      status: 'answered',
      isMine: true,
      person: { id: asha.id },
    });
    expect(answered.body.messages).toHaveLength(3);
    const seen = await asha.send('get', `/support/tickets/${ticket.id}`).expect(200);
    expect(seen.body.messages.map(({ body: text }: { body: string }) => text)).toEqual([
      QUESTION.message,
      'Sorry about that.',
    ]);
    expect(seen.text).not.toContain('Known kitchen');

    const news = async () =>
      (await asha.send('get', '/notifications')).body.items.find(
        ({ ticketId }: { ticketId: string | null }) => ticketId === ticket.id,
      );
    expect(await news()).toMatchObject({
      isRead: false,
      orderId: null,
      message: expect.stringContaining('Cold food'),
    });
    await asha.send('post', `/support/tickets/${ticket.id}/read`).expect(204);
    expect(await news()).toMatchObject({ isRead: true });

    await agent.send('patch', path, { status: 'resolved' }).expect(200);
    const reopened = await asha
      .send('post', `/support/tickets/${ticket.id}/messages`, { message: 'Still waiting.' })
      .expect(201);
    expect(reopened.body.status).toBe('open');
    expect(await actions()).toEqual(['ticket.resolved']);
  });

  it('keeps questions private, and orders with the people in them', async () => {
    const { asha, id, portal } = await cooked();
    const ravi = await tools.customer();
    const ask = (person: Pick<typeof ravi, 'send'>, orderId: string | null) =>
      person.send('post', '/support/tickets', { ...QUESTION, orderId });
    await ask(ravi, id).expect(404);
    const { body } = await ask(asha, id).expect(201);
    await ask(portal, id).expect(201);
    await ravi.send('get', `/support/tickets/${body.id}`).expect(404);
    await ravi.send('post', `/support/tickets/${body.id}/messages`, { message: 'Hi' }).expect(404);
    await portal.send('get', `/support/tickets/${body.id}`).expect(404);
    expect((await asha.send('get', '/support/tickets')).body.total).toBe(1);

    const kiran = await rider();
    await ask(kiran, id).expect(404);
    await accepted(kiran);
    await ask(kiran, id).expect(201);
  });

  it('limits open questions, and lets staff take and leave them', async () => {
    const agent = await t.staff('support_agent');
    const ravi = await tools.customer();
    for (let n = 0; n < 10; n++) await ravi.send('post', '/support/tickets', QUESTION).expect(201);
    expect(errorCode(await ravi.send('post', '/support/tickets', QUESTION).expect(409))).toBe(
      'TOO_MANY_QUESTIONS',
    );
    const mine = '/admin/support/tickets?assignee=me';
    const { body } = await agent.send('get', '/admin/support/tickets?assignee=nobody');
    expect(body.total).toBe(10);
    const path = `/admin/support/tickets/${body.items[0].id}`;
    await agent.send('patch', path, { isMine: true }).expect(200);
    expect((await agent.send('get', mine)).body.total).toBe(1);
    await agent.send('patch', path, { isMine: false }).expect(200);
    expect((await agent.send('get', mine)).body.total).toBe(0);
  });
});

describe('the audit log', () => {
  it('filters by person, thing and day, and cannot be rewritten', async () => {
    const admin = await t.staff('admin', 'boss@example.com');
    const ops = await t.staff('operations_manager');
    const place = await tools.kitchen();
    await admin.send('put', '/admin/commission-settings', { basisPoints: 1500 }).expect(200);
    await ops
      .send('put', `/admin/branches/${place.branchId}/accepting-orders`, {
        isAcceptingOrders: false,
        ...REASON,
      })
      .expect(200);
    const find = async (query = ''): Promise<AuditEntry[]> =>
      (await admin.send('get', `/admin/audit-log?${query}`).expect(200)).body.items;
    expect((await find()).map(({ action }) => action)).toEqual([
      'branch.paused',
      'commission.updated',
    ]);
    expect(await find('search=boss@example.com')).toMatchObject([
      {
        actorName: 'admin',
        details: { before: { basisPoints: 2000 }, after: { basisPoints: 1500 } },
      },
    ]);
    expect(await find(`entityType=branch&entityId=${place.branchId}`)).toHaveLength(1);
    expect(await find('from=2020-01-01&to=2020-01-31')).toEqual([]);
    await expect(t.prisma.auditLog.updateMany({ data: { action: 'nothing' } })).rejects.toThrow();
  });
});
