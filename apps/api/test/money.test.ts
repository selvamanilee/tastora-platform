import { randomUUID } from 'node:crypto';
import type {
  Dashboard,
  FinanceReport,
  PartnerAccount,
  RestaurantAnalytics,
  RestaurantDue,
  Settlement,
} from '@tastora/types';
import { dayInIndia } from '../src/common/india';
import { deliveryTools } from './delivery-support';
import { CHARGES, errorCode, orderingTools } from './ordering-support';
import { startApp, type TestApp } from './support';

let t: TestApp;
const tools = orderingTools(() => t);
const { rider, cooked, collected } = deliveryTools(() => t, tools);
type Place = Awaited<ReturnType<typeof tools.kitchen>>;
type Options = Parameters<typeof collected>[0];

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterAll(() => t.close());

const DAY_MS = 24 * 60 * 60_000;
const TODAY = dayInIndia(new Date());
const YESTERDAY = dayInIndia(new Date(Date.now() - DAY_MS));
const REASON = { reason: 'Checked with the owner.' };

/** Naan for ₹50 with ₹20 for packaging, less 20% of the food. */
const EARNED = 6000;

/** Records never change once written, so the clock is turned back underneath them. */
async function aDayPasses(): Promise<void> {
  await t.prisma.$transaction([
    t.prisma.$executeRaw`ALTER TABLE commissions DISABLE TRIGGER commissions_keep`,
    t.prisma.$executeRaw`UPDATE commissions SET completed_at = completed_at - interval '1 day'`,
    t.prisma.$executeRaw`ALTER TABLE commissions ENABLE TRIGGER commissions_keep`,
    t.prisma
      .$executeRaw`ALTER TABLE restaurant_adjustments DISABLE TRIGGER restaurant_adjustments_keep`,
    t.prisma
      .$executeRaw`UPDATE restaurant_adjustments SET created_at = created_at - interval '1 day'`,
    t.prisma
      .$executeRaw`ALTER TABLE restaurant_adjustments ENABLE TRIGGER restaurant_adjustments_keep`,
  ]);
}

async function delivered(options: Options = {}, place?: Place) {
  const order = await collected(options, place);
  await order.kiran.act('complete', order.jobId, { code: order.code }).expect(200);
  // Goes home, so that the next order finds its own partner.
  await order.kiran.send('patch', '/delivery/availability', { isOnline: false });
  return order;
}

type Staff = Awaited<ReturnType<TestApp['staff']>>;
const due = async (staff: Staff, until = YESTERDAY): Promise<RestaurantDue[]> =>
  (await staff.send('get', `/admin/settlements/due?until=${until}`).expect(200)).body;
const settle = (staff: Staff, ...restaurantIds: string[]) =>
  staff.send('post', '/admin/settlements', { until: YESTERDAY, restaurantIds });
const adjust = (staff: Staff, restaurantId: string, amountPaise: number, more: object = {}) =>
  staff.send('post', `/admin/restaurants/${restaurantId}/adjustments`, {
    id: randomUUID(),
    amountPaise,
    note: 'Goodwill',
    ...more,
  });

describe('commission', () => {
  it('keeps the rate an order was made with', async () => {
    const finance = await t.staff('admin');
    const place = await tools.kitchen();
    await finance
      .send('put', `/admin/restaurants/${place.id}/commission`, { basisPoints: 1250 })
      .expect(200);
    const order = await collected({}, place);
    await finance.send('put', '/admin/commission-settings', { basisPoints: 3000 }).expect(200);
    await finance
      .send('put', `/admin/restaurants/${place.id}/commission`, { basisPoints: null })
      .expect(200);
    await order.kiran.act('complete', order.jobId, { code: order.code }).expect(200);
    const { body } = await finance.send('get', '/admin/commissions').expect(200);
    expect(body.items).toMatchObject([
      {
        orderNumber: order.asha.order.number,
        foodPaise: 5000,
        packagingFeePaise: 2000,
        basisPoints: 1250,
        commissionPaise: 625,
        earningPaise: 6375,
        isSettled: false,
      },
    ]);
    const account = await order.portal.send('get', '/restaurant/account').expect(200);
    expect(account.body).toEqual({ unsettledPaise: 6375, basisPoints: 3000 });
    await finance.send('put', '/admin/commission-settings', { basisPoints: 9000 }).expect(400);
  });
});

describe('settlements', () => {
  it('pays a restaurant for its delivered orders, once', async () => {
    const finance = await t.staff('finance_manager');
    const place = await tools.kitchen();
    const { portal } = await delivered({}, place);
    await delivered({ provider: 'razorpay' }, place);
    await cooked({}, place);
    expect(await due(finance)).toEqual([]);
    const today = await finance.send('get', `/admin/settlements/due?until=${TODAY}`).expect(400);
    expect(errorCode(today)).toBe('DAY_NOT_OVER');

    await adjust(finance, place.id, -500).expect(200);
    await aDayPasses();
    expect(await due(finance)).toEqual([
      {
        restaurantId: place.id,
        restaurantName: 'Paradise',
        orderCount: 2,
        earningPaise: 2 * EARNED,
        adjustmentsPaise: -500,
        heldCount: 0,
        amountPaise: 2 * EARNED - 500,
      },
    ]);

    const sent = await Promise.all([settle(finance, place.id), settle(finance, place.id)]);
    expect(sent.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await due(finance)).toEqual([]);
    const [made] = sent.find(({ status }) => status === 201)!.body;
    expect(made).toMatchObject({ status: 'pending', amountPaise: 2 * EARNED - 500, orderCount: 2 });

    const pay = () =>
      finance.send('post', `/admin/settlements/${made.id}/pay`, { reference: 'UTR123' });
    const paid = await Promise.all([pay(), pay()]);
    expect(paid.map(({ status }) => status).sort()).toEqual([200, 409]);
    const late = await finance
      .send('post', `/admin/settlements/${made.id}/cancel`, REASON)
      .expect(409);
    expect(errorCode(late)).toBe('SETTLEMENT_CLOSED');

    const { body } = await portal.send('get', `/restaurant/settlements/${made.id}`).expect(200);
    const settlement = body as Settlement;
    expect(settlement).toMatchObject({ status: 'paid', reference: 'UTR123', until: YESTERDAY });
    const parts = [...settlement.orders, ...settlement.adjustments];
    expect(parts.reduce((sum, { amountPaise }) => sum + amountPaise, 0)).toBe(
      settlement.amountPaise,
    );
    const log = await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(log.map(({ action }) => action)).toEqual([
      'restaurant.adjusted',
      'settlement.created',
      'settlement.paid',
    ]);
  });

  it('gives back what a cancelled settlement covered', async () => {
    const finance = await t.staff('finance_manager');
    const { place, portal } = await delivered();
    await aDayPasses();
    const before = await due(finance);
    const { body } = await settle(finance, place.id).expect(201);
    const cancelled = await finance
      .send('post', `/admin/settlements/${body[0].id}/cancel`, REASON)
      .expect(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', orders: [] });
    expect(await due(finance)).toEqual(before);
    expect((await portal.send('get', '/restaurant/settlements')).body.total).toBe(0);
    await portal.send('get', `/restaurant/settlements/${body[0].id}`).expect(404);
    await settle(finance, place.id).expect(201);
  });

  it('waits for an answer about an order, and for a debt to be earned back', async () => {
    const finance = await t.staff('finance_manager');
    const agent = await t.staff('support_agent');
    const { asha, id, place } = await delivered();
    const other = await tools.kitchen('Debtor');
    await adjust(finance, other.id, -9000).expect(200);
    const { body } = await asha
      .send('post', '/support/tickets', {
        topic: 'order',
        orderId: id,
        subject: 'Wrong dish',
        message: 'Not what I ordered.',
      })
      .expect(201);
    await aDayPasses();
    expect(await due(finance)).toMatchObject([
      { restaurantId: place.id, orderCount: 0, heldCount: 1, amountPaise: 0 },
      { restaurantId: other.id, amountPaise: -9000 },
    ]);
    expect(errorCode(await settle(finance, place.id, other.id).expect(409))).toBe('NOTHING_DUE');

    await agent
      .send('patch', `/admin/support/tickets/${body.id}`, { status: 'resolved' })
      .expect(200);
    const made = await settle(finance, place.id, other.id).expect(201);
    expect(made.body).toMatchObject([{ restaurantName: 'Paradise', amountPaise: EARNED }]);
  });

  it('leaves out an order whose money is not there', async () => {
    const finance = await t.staff('finance_manager');
    const { id } = await delivered();
    await t.prisma.$executeRaw`
      UPDATE payments SET status = 'cancelled', paid_at = NULL WHERE order_id = ${id}::uuid`;
    await aDayPasses();
    expect(await due(finance)).toEqual([]);
  });

  it('shows owners only their own', async () => {
    const finance = await t.staff('finance_manager');
    const { place } = await delivered();
    await aDayPasses();
    const { body } = await settle(finance, place.id).expect(201);
    const stranger = await (await tools.kitchen('Other')).portal();
    await stranger.send('get', `/restaurant/settlements/${body[0].id}`).expect(404);
    expect((await stranger.send('get', '/restaurant/settlements')).body.items).toEqual([]);
    expect((await stranger.send('get', '/restaurant/account')).body.unsettledPaise).toBe(0);
  });

  it('records an adjustment once, about an order of that restaurant', async () => {
    const finance = await t.staff('finance_manager');
    const { place, id } = await cooked();
    const other = await tools.kitchen('Other');
    const again = { id: randomUUID(), orderId: id };
    await adjust(finance, place.id, 700, again).expect(200);
    await adjust(finance, place.id, 700, again).expect(200);
    expect(errorCode(await adjust(finance, place.id, 800, again).expect(409))).toBe(
      'ADJUSTMENT_EXISTS',
    );
    await adjust(finance, other.id, 700, { orderId: id }).expect(404);
    await adjust(finance, place.id, 0).expect(400);
    expect(await t.prisma.restaurantAdjustment.count()).toBe(1);
  });
});

describe('what delivery partners and Tastora owe each other', () => {
  it('takes cash in and pays earnings out, never more than there is', async () => {
    const finance = await t.staff('finance_manager');
    const { kiran, asha } = await delivered();
    const account = async (): Promise<PartnerAccount> =>
      (await kiran.send('get', '/delivery/earnings').expect(200)).body.account;
    const { earnedPaise } = await t.prisma.deliveryAssignment.findFirstOrThrow({
      where: { status: 'delivered' },
    });
    expect((await account()).balancePaise).toBe(earnedPaise - asha.totalPaise);

    const transfer = (kind: string, amountPaise: number, id = randomUUID()) =>
      finance.send('post', `/admin/delivery-partners/${kiran.partnerId}/transfers`, {
        id,
        kind,
        amountPaise,
        reference: 'Receipt 12',
      });
    expect(errorCode(await transfer('paid_out', 100).expect(409))).toBe('TRANSFER_TOO_LARGE');
    await transfer('cash_in', asha.totalPaise + 100).expect(409);
    const id = randomUUID();
    const sent = await Promise.all([
      transfer('cash_in', asha.totalPaise, id),
      transfer('cash_in', asha.totalPaise, id),
      transfer('cash_in', asha.totalPaise),
    ]);
    expect(sent.map(({ status }) => status).sort()).toEqual([200, 200, 409]);
    expect((await account()).balancePaise).toBe(earnedPaise);

    const owed = await finance.send('get', '/admin/partner-balances?show=owed').expect(200);
    expect(owed.body.items).toMatchObject([
      { partnerId: kiran.partnerId, balancePaise: earnedPaise },
    ]);
    const payouts = await Promise.all([
      transfer('paid_out', earnedPaise),
      transfer('paid_out', earnedPaise),
    ]);
    expect(payouts.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await account()).toMatchObject({
      balancePaise: 0,
      transfers: [{ kind: 'paid_out' }, { kind: 'cash_in', reference: 'Receipt 12' }],
    });
    expect(await t.prisma.auditLog.count()).toBe(2);
    await finance
      .send('post', `/admin/delivery-partners/${randomUUID()}/transfers`, {
        id: randomUUID(),
        kind: 'cash_in',
        amountPaise: 100,
        reference: 'x',
      })
      .expect(404);
  });
});

describe('reports', () => {
  /** Orders that ended in every way, with refunds, a coupon and corrections. */
  async function busyDay() {
    const admin = await t.staff('admin');
    const place = await tools.kitchen();
    await admin
      .send('put', `/admin/restaurants/${place.id}/commission`, { basisPoints: 1333 })
      .expect(200);
    await delivered({}, place);
    const online = await delivered({ provider: 'razorpay' }, place);
    const { id: attemptId, paymentId } = await t.prisma.paymentAttempt.findFirstOrThrow({
      where: { payment: { orderId: online.id } },
    });
    await admin
      .send('post', `/payments/${paymentId}/refund`, {
        id: randomUUID(),
        attemptId,
        amountPaise: 1500,
        note: 'Cold',
      })
      .expect(200);

    const stopped = await cooked({ provider: 'razorpay' }, place);
    await admin.send('post', `/admin/orders/${stopped.id}/cancel`, REASON).expect(200);
    for (const provider of ['cash', 'razorpay'] as const) {
      const lost = await collected({ provider }, place);
      await admin
        .send('post', `/admin/orders/${lost.id}/finish`, {
          outcome: 'undelivered',
          payPartner: true,
          ...REASON,
        })
        .expect(200);
      await lost.kiran.send('patch', '/delivery/availability', { isOnline: false });
    }
    await adjust(admin, place.id, 2500).expect(200);
    return { admin, place, online, portal: await place.portal() };
  }
  const finance = async (admin: Staff, from = TODAY, to = TODAY): Promise<FinanceReport> =>
    (await admin.send('get', `/admin/finance?from=${from}&to=${to}`).expect(200)).body;
  const total = (rows: object[], name: string) =>
    rows.reduce((sum, row) => sum + ((row as Record<string, number | null>)[name] ?? 0), 0);

  it('reconcile with the records of payments, refunds, trips and commission', async () => {
    const { admin } = await busyDay();
    const report = await finance(admin);
    const { money, income, owed } = report;

    const attempts = await t.prisma.paymentAttempt.findMany({ where: { status: 'captured' } });
    const cash = await t.prisma.payment.findMany({ where: { provider: 'cash', status: 'paid' } });
    const refunds = await t.prisma.refund.findMany({ where: { status: { not: 'failed' } } });
    const commissions = await t.prisma.commission.findMany();
    const trips = await t.prisma.deliveryAssignment.findMany();
    const done = await t.prisma.order.findMany({ where: { status: 'delivered' } });

    expect(report.orders).toEqual({ delivered: 2, undelivered: 2, stopped: 1 });
    expect(money).toMatchObject({
      onlinePaise: total(attempts, 'amountPaise'),
      cashPaise: total(cash, 'amountPaise'),
      refundsPaise: total(refunds, 'amountPaise'),
      restaurantsPaise: total(commissions, 'earningPaise') + 2500,
      partnersPaise: total(trips, 'earnedPaise'),
      taxPaise: total(done, 'foodTaxPaise') + total(done, 'serviceTaxPaise'),
      gatewayPaise: total(attempts, 'feePaise'),
    });
    expect(money.receivedPaise).toBe(money.onlinePaise + money.cashPaise);
    expect(money.receivedPaise).toBe(
      money.refundsPaise +
        money.restaurantsPaise +
        money.partnersPaise +
        money.taxPaise +
        money.gatewayPaise +
        money.tastoraPaise,
    );
    expect(Object.values(income).reduce((sum, value) => sum + value, 0)).toBe(money.tastoraPaise);
    expect(income.refundsPaise).toBe(-1500);
    expect(owed).toMatchObject({
      restaurantsPaise: money.restaurantsPaise,
      settlementsPaise: 0,
    });
    expect(owed.partnersPaise - owed.cashHeldPaise).toBe(
      total(trips, 'earnedPaise') - total(trips, 'collectedPaise'),
    );
    for (const { check, expectedPaise, actualPaise } of report.checks) {
      expect([check, actualPaise]).toEqual([check, expectedPaise]);
    }
    expect((await finance(admin, YESTERDAY, YESTERDAY)).money.receivedPaise).toBe(0);
  });

  it('notice when records disagree', async () => {
    const { admin, online } = await busyDay();
    const differing = async () =>
      (await finance(admin)).checks
        .filter(({ expectedPaise, actualPaise }) => expectedPaise !== actualPaise)
        .map(({ check }) => check);
    expect(await differing()).toEqual([]);
    await t.prisma.$executeRaw`
      UPDATE payments SET status = 'pending', paid_at = NULL WHERE order_id = ${online.id}::uuid`;
    expect(await differing()).toEqual(['bills_paid']);
    await t.prisma.commission.deleteMany({ where: { orderId: online.id } });
    expect(await differing()).toEqual(['bills_paid', 'commission_recorded']);
  });

  it('download to files that add up to the report', async () => {
    const { admin, place } = await busyDay();
    const download = async (name: string) => {
      const response = await admin
        .send('get', `/admin/exports/${name}?from=${TODAY}&to=${TODAY}`)
        .expect(200);
      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(response.headers['content-disposition']).toContain(`tastora-${name}-`);
      const [heading, ...lines] = response.text.replace('\uFEFF', '').trimEnd().split('\r\n');
      const names = heading!.split(',');
      return {
        lines: lines.length,
        text: response.text,
        sum: (column: string) => {
          const at = names.indexOf(`${column} (INR)`);
          expect(at).toBeGreaterThan(-1);
          return Math.round(
            lines.reduce((sum, line) => sum + Number(line.split(',')[at]), 0) * 100,
          );
        },
      };
    };
    const { money, income } = await finance(admin);
    const orders = await download('orders');
    expect(orders.lines).toBe(5);
    expect(orders.sum('Paid online')).toBe(money.onlinePaise);
    expect(orders.sum('Paid in cash')).toBe(money.cashPaise);
    expect(orders.sum('Refunded')).toBe(money.refundsPaise);
    expect(orders.sum('Commission')).toBe(income.commissionPaise);
    expect(orders.sum('Delivery partner earned')).toBe(money.partnersPaise);
    expect(orders.sum('Razorpay fee')).toBe(money.gatewayPaise);
    expect(orders.text).not.toContain('+91');
    const payments = await download('payments');
    expect(payments.sum('Amount')).toBe(money.receivedPaise);
    expect((await download('refunds')).sum('Amount')).toBe(money.refundsPaise);
    expect((await download('transfers')).lines).toBe(0);
    await aDayPasses();
    await settle(admin, place.id).expect(201);
    expect((await download('settlements')).sum('Amount')).toBe(money.restaurantsPaise);
    const downloads = await t.prisma.auditLog.count({ where: { action: 'report.downloaded' } });
    expect(downloads).toBe(5);
    await admin.send('get', '/admin/exports/passwords?from=2026-01-01&to=2026-01-02').expect(400);
    await admin.send('get', '/admin/exports/orders?from=2020-01-01&to=2026-01-02').expect(400);
  });

  it('show each restaurant its own days', async () => {
    const { portal } = await busyDay();
    const path = `/restaurant/analytics?from=${YESTERDAY}&to=${TODAY}`;
    const { body } = await portal.send('get', path).expect(200);
    const commissionPaise = 2 * Math.round(5000 * 0.1333);
    expect(body as RestaurantAnalytics).toMatchObject({
      days: [
        { day: YESTERDAY, delivered: 0, foodPaise: 0 },
        { day: TODAY, delivered: 2, foodPaise: 10_000 },
      ],
      delivered: 2,
      stopped: 0,
      foodPaise: 10_000,
      packagingFeePaise: 4000,
      commissionPaise,
      adjustmentsPaise: 2500,
      earningPaise: 14_000 - commissionPaise + 2500,
      topDishes: [{ name: 'Naan', quantity: 2, salesPaise: 10_000 }],
    });
    const stranger = await (await tools.kitchen('Other')).portal();
    expect((await stranger.send('get', path).expect(200)).body).toMatchObject({
      delivered: 0,
      foodPaise: 0,
      topDishes: [],
    });
  });

  it('show how the platform is doing', async () => {
    const { admin, place } = await busyDay();
    const { body } = await admin
      .send('get', `/admin/analytics?from=${YESTERDAY}&to=${TODAY}`)
      .expect(200);
    const sales = await t.prisma.order.aggregate({
      where: { status: 'delivered' },
      _sum: { totalPaise: true },
    });
    const salesPaise = sales._sum.totalPaise;
    expect(body).toMatchObject({
      days: [
        { day: YESTERDAY, placed: 0 },
        { day: TODAY, placed: 5, delivered: 2, salesPaise },
      ],
      activeCustomers: 2,
      averageMinutes: 0,
      topRestaurants: [{ id: place.id, delivered: 2, salesPaise }],
    });
    expect(total(body.outcomes, 'count')).toBe(5);

    await rider();
    await cooked({}, place);
    const board = (await admin.send('get', '/admin/dashboard').expect(200)).body as Dashboard;
    expect(board).toMatchObject({
      now: { activeOrders: 1, partnersOnline: 1, restaurantsOpen: 1 },
      today: { placed: 6, delivered: 2, salesPaise },
      yesterday: { placed: 0, delivered: 0, salesPaise: 0 },
    });
    expect(board.work).toContainEqual({ kind: 'orders_undelivered', count: 2 });

    const agent = await t.staff('support_agent');
    await t.allow('support_agent', ['support:work']);
    expect((await agent.send('get', '/admin/dashboard').expect(200)).body).toEqual({
      work: [{ kind: 'tickets_open', count: 0 }],
      now: null,
      today: null,
      yesterday: null,
    });
  });
});
