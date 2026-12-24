import { randomUUID } from 'node:crypto';
import type { FakeEvent, FakePayment } from '@tastora/fake-razorpay';
import type { AdminPayment, Order, PaymentStart, Reconciliation } from '@tastora/types';
import request from 'supertest';
import { PaymentJobsService } from '../src/payments/payment-jobs.service';
import { dayInIndia } from '../src/payments/reconciliation.service';
import { CHARGES, errorCode, orderingTools } from './ordering-support';
import { startApp, type TestApp } from './support';

let t: TestApp;
const tools = orderingTools(() => t);

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.place.deleteMany();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterAll(() => t.close());

const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE);

/** A customer with one order that waits for payment. */
async function buyer(place?: Awaited<ReturnType<typeof tools.kitchen>>) {
  const { naan } = place ?? (await tools.kitchen());
  const person = await tools.customer();
  await person.add(naan).expect(201);
  const address = await person.address();
  const { bill } = await person.quote(address);
  const { body } = await person.order(address, bill!.totalPaise).expect(201);
  const order = body as Order;
  const { send } = person;
  return {
    ...person,
    /** Orders what is in the cart now. */
    placeOrder: person.order,
    order,
    totalPaise: order.bill.totalPaise,
    pay: (provider: 'razorpay' | 'cash') =>
      send('post', '/payments/create', { orderId: order.id, provider }),
    /** Opens the online checkout, and returns Razorpay's id for the order. */
    startOnline: async (): Promise<string> => {
      const response = await send('post', '/payments/create', {
        orderId: order.id,
        provider: 'razorpay',
      }).expect(200);
      return (response.body as PaymentStart).checkout!.providerOrderId;
    },
    verify: (payment: FakePayment, changes: object = {}) => {
      const signed = t.razorpay.signCheckout(payment);
      return send('post', '/payments/verify', {
        providerOrderId: signed.razorpay_order_id,
        providerPaymentId: signed.razorpay_payment_id,
        signature: signed.razorpay_signature,
        ...changes,
      });
    },
    read: async (): Promise<Order> => (await send('get', `/orders/${order.id}`).expect(200)).body,
  };
}

const deliver = ({ headers, body }: FakeEvent, changes: Record<string, string> = {}) =>
  request(t.app.getHttpServer())
    .post('/api/v1/payments/webhook/razorpay')
    .set({ ...headers, ...changes })
    .send(body);

const jobs = () => t.app.get(PaymentJobsService).run();

/** Waits for what happens after an answer was sent. */
async function eventually<T>(read: () => Promise<T | null | undefined | false>): Promise<T> {
  for (let tries = 0; tries < 100; tries++) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('It never happened');
}

const refunds = () => t.prisma.refund.findMany({ orderBy: { createdAt: 'asc' } });
const settled = () =>
  eventually(async () => (await refunds()).find((r) => r.status === 'processed'));

describe('paying online', () => {
  it('places the order once Razorpay confirms the payment', async () => {
    const asha = await buyer();
    expect(asha.order).toMatchObject({
      status: 'awaiting_payment',
      payment: { due: { canPayOnline: true, cashProblem: null }, provider: null, attempts: [] },
    });
    const { body } = await asha.pay('razorpay').expect(200);
    const { checkout } = body as PaymentStart;
    expect(checkout).toMatchObject({
      keyId: 'rzp_test_fake',
      amountPaise: asha.totalPaise,
      prefill: { name: 'Asha Rao' },
    });
    // The amount is the order's. The request has no way to name one.
    expect(t.razorpay.orders.get(checkout!.providerOrderId)?.amount).toBe(asha.totalPaise);

    const payment = t.razorpay.pay(checkout!.providerOrderId);
    const paid = (await asha.verify(payment).expect(200)).body as Order;
    expect(paid).toMatchObject({
      status: 'placed',
      payment: {
        due: null,
        provider: 'razorpay',
        paidAt: expect.any(String),
        attempts: [{ reference: payment.id, status: 'captured', method: 'upi', refunds: [] }],
      },
    });
    const row = await t.prisma.payment.findFirstOrThrow({ include: { attempts: true } });
    expect(row).toMatchObject({ status: 'paid', amountPaise: asha.totalPaise });
    expect(row.attempts[0]!.feePaise).toBe(payment.fee);
    // Razorpay sent a UPI address too.
    expect(JSON.stringify(row)).not.toContain('examplebank');

    // It can be looked up by its owner only.
    const own = await asha.send('get', `/payments/${row.id}`).expect(200);
    expect(own.body).toMatchObject({ status: 'paid', attempts: [{ reference: payment.id }] });
    const other = await tools.customer();
    await other.send('get', `/payments/${row.id}`).expect(404);
  });

  it('never makes two Razorpay orders that can both be paid', async () => {
    const asha = await buyer();
    const answers = await Promise.all([1, 2, 3].map(() => asha.pay('razorpay').expect(200)));
    const ids = answers.map(({ body }) => (body as PaymentStart).checkout!.providerOrderId);
    expect(new Set(ids).size).toBe(1);
    expect(await asha.startOnline()).toBe(ids[0]);
    expect(await t.prisma.payment.count()).toBe(1);
  });

  it('believes only what Razorpay signed, about the right order', async () => {
    const asha = await buyer();
    const payment = t.razorpay.pay(await asha.startOnline());
    const forged = await asha.verify(payment, { signature: 'a'.repeat(64) }).expect(400);
    expect(errorCode(forged)).toBe('PAYMENT_NOT_VERIFIED');

    // A real, signed payment for a cheaper order does not pay for this one.
    const other = await buyer();
    const theirs = t.razorpay.signCheckout(t.razorpay.pay(await other.startOnline()));
    await asha
      .verify(payment, {
        providerPaymentId: theirs.razorpay_payment_id,
        signature: theirs.razorpay_signature,
      })
      .expect(400);
    expect((await asha.read()).status).toBe('awaiting_payment');
    // Nor may anyone else report on it.
    await other.verify(payment).expect(404);
  });

  it('does not count a signed payment whose money has not come yet', async () => {
    const asha = await buyer();
    const providerOrder = await asha.startOnline();
    const payment = t.razorpay.pay(providerOrder, { status: 'authorized' });
    const waiting = (await asha.verify(payment).expect(200)).body as Order;
    expect(waiting.status).toBe('awaiting_payment');
    expect(waiting.payment.attempts).toMatchObject([{ status: 'authorized' }]);
    // Paying again now could charge twice.
    for (const provider of ['razorpay', 'cash'] as const) {
      expect(errorCode(await asha.pay(provider).expect(409))).toBe('PAYMENT_CONFIRMING');
    }
    Object.assign(payment, { status: 'captured', captured: true });
    await deliver(t.razorpay.event('payment.captured', { payment })).expect(204);
    expect((await asha.read()).status).toBe('placed');
  });

  it('keeps the order open after a failure, and shows why', async () => {
    const asha = await buyer();
    const providerOrder = await asha.startOnline();
    const failed = t.razorpay.pay(providerOrder, { status: 'failed' });
    await deliver(t.razorpay.event('payment.failed', { payment: failed })).expect(204);
    const order = await asha.read();
    expect(order.status).toBe('awaiting_payment');
    expect(order.payment.due).not.toBeNull();
    expect(order.payment.attempts).toMatchObject([
      { status: 'failed', failureReason: 'Payment was not completed on time.' },
    ]);

    const second = t.razorpay.pay(await asha.startOnline());
    const paid = (await asha.verify(second).expect(200)).body as Order;
    expect(paid.status).toBe('placed');
    expect(paid.payment.attempts.map(({ status }) => status).sort()).toEqual([
      'captured',
      'failed',
    ]);
  });

  it('says so when Razorpay cannot be reached, and loses nothing', async () => {
    const asha = await buyer();
    t.razorpay.mode = 'down';
    expect(errorCode(await asha.pay('razorpay').expect(503))).toBe('PAYMENTS_UNAVAILABLE');
    t.razorpay.mode = 'up';
    const payment = t.razorpay.pay(await asha.startOnline());
    t.razorpay.mode = 'down';
    await asha.verify(payment).expect(503);
    t.razorpay.mode = 'up';
    // The customer tries again, which first finds the money that already came.
    const { body } = await asha.pay('razorpay').expect(200);
    expect(body).toMatchObject({ checkout: null, order: { status: 'placed' } });
  });

  it('is only for the order’s own customer', async () => {
    const asha = await buyer();
    const other = await tools.customer();
    const input = { orderId: asha.order.id, provider: 'cash' };
    await other.send('post', '/payments/create', input).expect(404);
    await t.client().send('post', '/payments/create', input).expect(401);
  });
});

describe('webhooks', () => {
  it('refuses an event without Razorpay’s signature', async () => {
    const asha = await buyer();
    const payment = t.razorpay.pay(await asha.startOnline());
    const event = t.razorpay.event('payment.captured', { payment });
    await deliver(event, { 'x-razorpay-signature': 'b'.repeat(64) }).expect(401);
    // The signature covers every byte.
    await deliver({ ...event, body: `${event.body} ` }).expect(401);
    await deliver(event, { 'x-razorpay-signature': '' }).expect(401);
    expect((await asha.read()).status).toBe('awaiting_payment');
    expect(await t.prisma.paymentWebhookEvent.count()).toBe(0);
  });

  it('counts a repeated event once', async () => {
    const asha = await buyer();
    const payment = t.razorpay.pay(await asha.startOnline());
    const event = t.razorpay.event('payment.captured', { payment });
    await Promise.all([1, 2, 3, 4].map(() => deliver(event).expect(204)));
    await deliver(event).expect(204);
    // The same news under another id, and from the browser.
    await deliver(t.razorpay.event('payment.captured', { payment })).expect(204);
    await deliver(t.razorpay.event('order.paid', { payment })).expect(204);
    await asha.verify(payment).expect(200);

    expect(await t.prisma.payment.count({ where: { status: 'paid' } })).toBe(1);
    expect(await t.prisma.paymentAttempt.count()).toBe(1);
    expect(await t.prisma.refund.count()).toBe(0);
    expect(await t.prisma.paymentWebhookEvent.count()).toBe(3);
  });

  it('is not misled by events in the wrong order', async () => {
    const asha = await buyer();
    const payment = t.razorpay.pay(await asha.startOnline());
    await deliver(t.razorpay.event('payment.captured', { payment })).expect(204);
    for (const status of ['authorized', 'failed'] as const) {
      const old = { ...payment, status, captured: false };
      await deliver(t.razorpay.event(`payment.${status}`, { payment: old })).expect(204);
    }
    const order = await asha.read();
    expect(order.status).toBe('placed');
    expect(order.payment.attempts).toMatchObject([{ status: 'captured', failureReason: null }]);
  });

  it('accepts and ignores what is not about a Tastora order', async () => {
    const payment = t.razorpay.pay(null, { amount: 5000 });
    await deliver(t.razorpay.event('payment.captured', { payment })).expect(204);
    await deliver(t.razorpay.event('settlement.processed', {})).expect(204);
    expect(await t.prisma.paymentAttempt.count()).toBe(0);
  });

  it('asks for the event again when it could not be handled', async () => {
    const asha = await buyer();
    const payment = t.razorpay.pay(await asha.startOnline());
    const refund = t.razorpay.refund(payment, 1000);
    t.razorpay.mode = 'down';
    // The payment is not known yet, and cannot be asked for.
    const event = t.razorpay.event('refund.processed', { refund });
    await deliver(event).expect(500);
    t.razorpay.mode = 'up';
    await deliver(event).expect(204);
    expect(await refunds()).toMatchObject([{ reason: 'provider', amountPaise: 1000 }]);
    expect((await asha.read()).status).toBe('placed');
  });
});

describe('cash on delivery', () => {
  const allow = (data: object) => t.prisma.paymentSettings.update({ where: { id: 1 }, data });

  it('places the order at once, and once only', async () => {
    const asha = await buyer();
    const answers = await Promise.all([1, 2, 3].map(() => asha.pay('cash').expect(200)));
    for (const { body } of answers) {
      expect(body).toMatchObject({
        checkout: null,
        order: { status: 'placed', payment: { provider: 'cash', paidAt: null } },
      });
    }
    expect(await t.prisma.payment.findMany()).toMatchObject([
      { provider: 'cash', status: 'pending', amountPaise: asha.totalPaise },
    ]);
  });

  it('follows the rules that administrators set', async () => {
    const asha = await buyer();
    const problem = async () => (await asha.read()).payment.due!.cashProblem;

    await allow({ cashMaxPaise: asha.totalPaise });
    expect(await problem()).toBeNull();
    await allow({ cashMaxPaise: asha.totalPaise - 1 });
    expect(await problem()).toMatch(/orders up to ₹/);
    expect(errorCode(await asha.pay('cash').expect(409))).toBe('CASH_UNAVAILABLE');

    await allow({ cashMaxPaise: 200_000, cashAfterPaidOrders: 1 });
    expect(await problem()).toMatch(/paid for one order online/);
    await allow({ isCashEnabled: false });
    expect(await problem()).toMatch(/isn’t available/);
    await asha.pay('cash').expect(409);
    expect((await asha.read()).status).toBe('awaiting_payment');
  });

  it('opens up after the customer has paid online', async () => {
    await allow({ cashAfterPaidOrders: 1 });
    const place = await tools.kitchen();
    const asha = await buyer(place);
    await asha.verify(t.razorpay.pay(await asha.startOnline())).expect(200);
    await asha.add(place.naan).expect(201);
    const { body } = await asha.placeOrder(await asha.address(), asha.totalPaise).expect(201);
    expect((body as Order).payment.due!.cashProblem).toBeNull();
  });

  it('returns online money that arrives after choosing cash', async () => {
    const asha = await buyer();
    const providerOrder = await asha.startOnline();
    await asha.pay('cash').expect(200);
    const payment = t.razorpay.pay(providerOrder);
    await deliver(t.razorpay.event('payment.captured', { payment })).expect(204);
    expect(await settled()).toMatchObject({ reason: 'not_needed', amountPaise: asha.totalPaise });
    const order = await asha.read();
    expect(order).toMatchObject({ status: 'placed', payment: { provider: 'cash' } });
    expect(order.payment.attempts[0]!.refunds).toHaveLength(1);
  });

  it('lets administrators change the rules, and records it', async () => {
    const admin = await t.staff('admin');
    const { body } = await admin.send('get', '/admin/payment-settings').expect(200);
    const input = { ...body, cashMaxPaise: 50_000 };
    await admin.send('put', '/admin/payment-settings', input).expect(200, input);
    await admin.send('put', '/admin/payment-settings', { ...input, cashMaxPaise: -1 }).expect(400);
    expect(await t.prisma.auditLog.findFirst()).toMatchObject({
      action: 'payment_settings.updated',
      details: { after: { cashMaxPaise: 50_000 } },
    });
    const asha = await tools.customer();
    await asha.send('get', '/admin/payment-settings').expect(403);
  });
});

describe('orders that are not paid', () => {
  it('lapse after the time to pay, and give their coupon back', async () => {
    const coupon = await t.prisma.coupon.create({
      data: { code: 'ONCE', kind: 'amount', value: 1000, startsAt: ago(60), totalLimit: 1 },
    });
    const asha = await buyer();
    const orderId = asha.order.id;
    await t.prisma.couponRedemption.create({ data: { orderId, couponId: coupon.id } });
    await t.prisma.order.update({ where: { id: orderId }, data: { createdAt: ago(31) } });

    // Too late to start paying, but a payment under way may still arrive.
    expect(errorCode(await asha.pay('cash').expect(409))).toBe('ORDER_LAPSED');
    await jobs();
    expect(await asha.read()).toMatchObject({
      status: 'awaiting_payment',
      payment: { due: null },
    });
    await t.prisma.order.update({ where: { id: orderId }, data: { createdAt: ago(36) } });
    await jobs();
    expect((await asha.read()).status).toBe('payment_failed');
    expect(errorCode(await asha.pay('razorpay').expect(409))).toBe('ORDER_LAPSED');
    const { send } = await t.staff('admin');
    expect((await send('get', '/admin/coupons').expect(200)).body[0].usedCount).toBe(0);
  });

  it('are placed after all when the webhook was lost but the money came', async () => {
    const asha = await buyer();
    t.razorpay.pay(await asha.startOnline());
    await t.prisma.order.updateMany({ data: { createdAt: ago(40) } });
    // While Razorpay cannot be asked, nothing is decided.
    t.razorpay.mode = 'down';
    await jobs();
    expect((await asha.read()).status).toBe('awaiting_payment');
    t.razorpay.mode = 'up';
    await jobs();
    expect((await asha.read()).status).toBe('placed');
  });

  it('get their money back when it comes too late', async () => {
    const asha = await buyer();
    const providerOrder = await asha.startOnline();
    await t.prisma.order.updateMany({ data: { createdAt: ago(40) } });
    await jobs();
    const payment = t.razorpay.pay(providerOrder);
    await deliver(t.razorpay.event('payment.captured', { payment })).expect(204);
    await settled();
    expect(await asha.read()).toMatchObject({
      status: 'payment_failed',
      payment: { attempts: [{ refunds: [{ status: 'processed', amountPaise: asha.totalPaise }] }] },
    });
    expect(payment.amount_refunded).toBe(asha.totalPaise);
  });

  it('refund the second of two payments for one order', async () => {
    const asha = await buyer();
    const providerOrder = await asha.startOnline();
    const [first, second] = [t.razorpay.pay(providerOrder), t.razorpay.pay(providerOrder)];
    await Promise.all(
      [first, second].map((payment) =>
        deliver(t.razorpay.event('payment.captured', { payment })).expect(204),
      ),
    );
    await settled();
    expect(await refunds()).toHaveLength(1);
    expect(first.amount_refunded + second.amount_refunded).toBe(asha.totalPaise);
    expect((await asha.read()).status).toBe('placed');
  });
});

describe('refunds', () => {
  async function paidOrder() {
    const asha = await buyer();
    const payment = t.razorpay.pay(await asha.startOnline());
    await asha.verify(payment).expect(200);
    const admin = await t.staff('admin');
    const row = await t.prisma.payment.findFirstOrThrow({ include: { attempts: true } });
    const attemptId = row.attempts[0]!.id;
    return {
      asha,
      payment,
      admin,
      id: row.id,
      refund: (amountPaise: number, id: string = randomUUID()) =>
        admin.send('post', `/payments/${row.id}/refund`, {
          id,
          attemptId,
          amountPaise,
          note: 'Naan was missing',
        }),
    };
  }

  it('go from asked for, to under way, to done', async () => {
    const { asha, payment, refund } = await paidOrder();
    t.razorpay.refundStatus = 'pending';
    const { body } = await refund(2000).expect(200);
    const [attempt] = (body as AdminPayment).attempts;
    expect(attempt).toMatchObject({
      refundablePaise: asha.totalPaise - 2000,
      refunds: [{ status: 'processing', reason: 'staff', note: 'Naan was missing' }],
    });
    const [sent] = [...t.razorpay.refunds.values()];
    sent!.status = 'processed';
    const event = t.razorpay.event('refund.processed', { payment, refund: sent! });
    await deliver(event).expect(204);
    await deliver(t.razorpay.event('refund.created', { refund: { ...sent!, status: 'pending' } }));
    const order = await asha.read();
    // The order still stands. The note is for staff.
    expect(order.status).toBe('placed');
    expect(order.payment.attempts[0]!.refunds).toEqual([
      {
        id: expect.any(String),
        amountPaise: 2000,
        status: 'processed',
        createdAt: expect.any(String),
      },
    ]);
    expect(await t.prisma.auditLog.findFirst()).toMatchObject({ action: 'refund.requested' });
  });

  it('never return more than was paid, however many ask at once', async () => {
    const { asha, payment, refund } = await paidOrder();
    const most = Math.ceil(asha.totalPaise * 0.6);
    const answers = await Promise.all([1, 2, 3].map(() => refund(most)));
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
    expect(errorCode(await refund(asha.totalPaise).expect(409))).toBe('REFUND_TOO_LARGE');
    await refund(asha.totalPaise - most).expect(200);
    expect(payment.amount_refunded).toBe(asha.totalPaise);
    const last = await refund(100).expect(409);
    expect(last.body.error.message).toMatch(/nothing left/);
  });

  it('happen once when the button is pressed twice', async () => {
    const { payment, refund } = await paidOrder();
    const id = randomUUID();
    await Promise.all([refund(2000, id).expect(200), refund(2000, id).expect(200)]);
    await refund(2000, id).expect(200);
    expect(errorCode(await refund(3000, id).expect(409))).toBe('REFUND_EXISTS');
    expect(payment.amount_refunded).toBe(2000);
    expect(await refunds()).toHaveLength(1);
  });

  it('are sent later when Razorpay cannot be reached', async () => {
    const { payment, refund } = await paidOrder();
    t.razorpay.mode = 'down';
    const { body } = await refund(2000).expect(200);
    expect((body as AdminPayment).attempts[0]!.refunds).toMatchObject([{ status: 'pending' }]);
    t.razorpay.mode = 'up';
    await t.prisma.$executeRaw`UPDATE refunds SET updated_at = ${ago(2)}, created_at = ${ago(2)}`;
    await jobs();
    expect(await refunds()).toMatchObject([{ status: 'processed' }]);
    expect(payment.amount_refunded).toBe(2000);
  });

  it('are not sent twice when only the answer was lost', async () => {
    const { payment, refund } = await paidOrder();
    t.razorpay.mode = 'lost';
    await refund(2000).expect(200);
    expect(payment.amount_refunded).toBe(2000);
    expect(await refunds()).toMatchObject([{ status: 'pending', providerRefundId: null }]);
    t.razorpay.mode = 'up';
    t.razorpay.requests.length = 0;
    await t.prisma.$executeRaw`UPDATE refunds SET updated_at = ${ago(2)}, created_at = ${ago(2)}`;
    await jobs();
    expect(await refunds()).toMatchObject([
      { status: 'processed', providerRefundId: expect.stringMatching(/^rfnd_/) },
    ]);
    // It was found, without relying on Razorpay still remembering the key.
    expect(t.razorpay.requests.filter((r) => r.startsWith('POST'))).toEqual([]);
  });

  it('that fail can be asked for again', async () => {
    const { asha, refund } = await paidOrder();
    t.razorpay.refundStatus = 'failed';
    const { body } = await refund(asha.totalPaise).expect(200);
    expect((body as AdminPayment).attempts[0]).toMatchObject({
      refundablePaise: asha.totalPaise,
      refunds: [{ status: 'failed', failureReason: expect.any(String) }],
    });
    t.razorpay.refundStatus = 'processed';
    await refund(asha.totalPaise).expect(200);
    const list = await t.prisma.refund.count({ where: { status: 'processed' } });
    expect(list).toBe(1);
  });

  it('keep the reason when Razorpay refuses', async () => {
    const { payment, refund } = await paidOrder();
    // Someone already returned everything in Razorpay's dashboard, and the news was lost.
    t.razorpay.refund(payment, payment.amount);
    const { body } = await refund(2000).expect(200);
    expect((body as AdminPayment).attempts[0]!.refunds).toMatchObject([
      { status: 'failed', failureReason: expect.stringMatching(/greater than/) },
    ]);
  });

  it('need permission', async () => {
    const { asha, id } = await paidOrder();
    const input = { id: randomUUID(), attemptId: randomUUID(), amountPaise: 1000, note: 'Hm' };
    await asha.send('post', `/payments/${id}/refund`, input).expect(403);
    const support = await t.staff('support_agent');
    await support.send('get', `/admin/payments/${id}`).expect(200);
    await support.send('post', `/payments/${id}/refund`, input).expect(403);
    await support.send('post', '/admin/reconciliations', { day: '2026-01-01' }).expect(403);
    for (const path of ['/admin/payments', '/admin/refunds', '/admin/reconciliations']) {
      await asha.send('get', path).expect(403);
      await support.send('get', path).expect(200);
    }
  });

  it('and payments can be found by staff', async () => {
    const { asha, payment, admin, refund, id } = await paidOrder();
    await refund(2000).expect(200);
    for (const search of [asha.order.id, payment.id, 'asha', 'paradise']) {
      const { body } = await admin.send('get', `/admin/payments?search=${search}`).expect(200);
      expect(body).toMatchObject({ total: 1, items: [{ id, refundedPaise: 2000 }] });
    }
    const none = await admin.send('get', '/admin/payments?search=nobody&provider=cash').expect(200);
    expect(none.body.total).toBe(0);
    const { body } = await admin.send('get', '/admin/refunds?status=processed').expect(200);
    expect(body).toMatchObject({ total: 1, items: [{ paymentId: id, amountPaise: 2000 }] });
  });
});

describe('reconciliation', () => {
  const today = () => dayInIndia(new Date());

  let send: Awaited<ReturnType<TestApp['staff']>>['send'];
  beforeEach(async () => {
    ({ send } = await t.staff('admin'));
  });

  async function reconcile(): Promise<Reconciliation> {
    const { body } = await send('post', '/admin/reconciliations', { day: today() }).expect(202);
    return eventually(async () => {
      const response = await send('get', `/admin/reconciliations/${body.id}`).expect(200);
      return response.body.status !== 'running' && response.body;
    });
  }

  it('agrees when nothing was lost', async () => {
    const asha = await buyer();
    const payment = t.razorpay.pay(await asha.startOnline());
    await asha.verify(payment).expect(200);
    t.razorpay.pay(payment.order_id, { status: 'created' });
    expect(await reconcile()).toMatchObject({
      status: 'done',
      day: today(),
      capturedPaise: asha.totalPaise,
      theirCapturedPaise: asha.totalPaise,
      refundedPaise: 0,
      theirRefundedPaise: 0,
      feePaise: payment.fee,
      issues: [],
    });
  });

  it('finds what was lost, puts it right, and reports the rest', async () => {
    const place = await tools.kitchen();
    // Paid, but no webhook came.
    const asha = await buyer(place);
    const lost = t.razorpay.pay(await asha.startOnline());
    // Refunded in the dashboard, unknown to Tastora.
    const ravi = await buyer(place);
    const known = t.razorpay.pay(await ravi.startOnline());
    await ravi.verify(known).expect(200);
    const outside = t.razorpay.refund(known, 1500);
    // Recorded, but gone from Razorpay's list.
    const mira = await buyer(place);
    const gone = t.razorpay.pay(await mira.startOnline());
    await mira.verify(gone).expect(200);
    t.razorpay.payments.delete(gone.id);
    // Not Tastora's.
    const foreign = t.razorpay.pay(null, { amount: 7700 });

    const report = await reconcile();
    expect(report).toMatchObject({
      status: 'done',
      fixedCount: 2,
      openCount: 2,
      capturedPaise: 3 * asha.totalPaise,
      theirCapturedPaise: 2 * asha.totalPaise + 7700,
      refundedPaise: 1500,
      theirRefundedPaise: 1500,
    });
    const found = Object.fromEntries(report.issues.map((i) => [i.reference, i]));
    expect(found).toMatchObject({
      [lost.id]: { kind: 'behind', isFixed: true },
      [outside.id]: { kind: 'behind', isFixed: true, theirPaise: 1500 },
      [gone.id]: { kind: 'missing_there', isFixed: false, theirPaise: null },
      [foreign.id]: { kind: 'not_ours', isFixed: false, theirPaise: 7700 },
    });
    expect((await asha.read()).status).toBe('placed');

    // What was put right is not reported again.
    expect(await reconcile()).toMatchObject({ fixedCount: 0, openCount: 2 });
  });

  it('reads every page', async () => {
    const asha = await buyer();
    const providerOrder = await asha.startOnline();
    const last = t.razorpay.pay(providerOrder);
    for (let i = 0; i < 230; i++) t.razorpay.pay(providerOrder, { status: 'failed' });
    expect(await reconcile()).toMatchObject({ theirCapturedPaise: last.amount, fixedCount: 1 });
  });

  it('says when it could not finish', async () => {
    t.razorpay.mode = 'down';
    expect((await reconcile()).status).toBe('failed');
  });

  it('refuses a day that has not come', async () => {
    await send('post', '/admin/reconciliations', { day: '2999-01-01' }).expect(400);
  });
});
