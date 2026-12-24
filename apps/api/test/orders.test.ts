import type {
  NotificationList,
  Order,
  OrderSummary,
  Page,
  Reordered,
  RestaurantOrder,
} from '@tastora/types';
import { OrderJobsService } from '../src/orders/order-jobs.service';
import { PaymentJobsService } from '../src/payments/payment-jobs.service';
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
type Kitchen = Awaited<ReturnType<typeof tools.kitchen>>;
type Portal = Awaited<ReturnType<Kitchen['portal']>>;

const at = (portal: Portal, id: string) => {
  const post = (action: string, body: object) =>
    portal.send('post', `/restaurant/orders/${id}/${action}`, body);
  return {
    accept: (prepMinutes = 20) => post('accept', { prepMinutes }),
    reject: (reason = 'too_busy') => post('reject', { reason }),
    cancel: (reason = 'sold_out') => post('cancel', { reason }),
    step: (status: string) => post('status', { status }),
  };
};
const queue = async (portal: Portal, query = ''): Promise<RestaurantOrder[]> =>
  (await portal.send('get', `/restaurant/orders${query}`).expect(200)).body.items;
const news = async (person: Pick<Portal, 'send'>): Promise<NotificationList> =>
  (await person.send('get', '/notifications').expect(200)).body;

/** An order paid in cash or online, and the kitchen that has to answer it. */
async function placed(provider: 'cash' | 'razorpay' = 'cash') {
  const place = await tools.kitchen();
  const asha = await tools.buyer(place);
  if (provider === 'cash') await asha.pay('cash').expect(200);
  else {
    const payment = t.razorpay.pay(await asha.startOnline());
    await asha.verify(payment).expect(200);
  }
  const portal = await place.portal();
  return { place, asha, portal, kitchen: at(portal, asha.order.id), id: asha.order.id };
}

describe('an order’s way through the kitchen', () => {
  it('goes from new to handed over, and keeps its history', async () => {
    const { asha, portal, kitchen, id } = await placed();
    const [waiting] = await queue(portal);
    expect(waiting).toMatchObject({ id, status: 'placed', customerName: 'Asha', foodPaise: 5000 });
    expect(new Date(waiting!.answerBy!).getTime() - new Date(waiting!.placedAt).getTime()).toBe(
      10 * MINUTE,
    );

    const { body: accepted } = await kitchen.accept(25).expect(200);
    expect(accepted).toMatchObject({ status: 'accepted', answerBy: null });
    expect(new Date(accepted.readyBy).getTime()).toBeGreaterThan(Date.now() + 24 * MINUTE);
    for (const status of ['preparing', 'ready', 'picked_up']) {
      expect((await kitchen.step(status).expect(200)).body.status).toBe(status);
    }
    expect(await queue(portal)).toEqual([]);
    expect(await queue(portal, '?stage=past')).toHaveLength(1);

    const order = await asha.read();
    expect(order.timeline.map(({ status, actor }) => [status, actor])).toEqual([
      ['awaiting_payment', 'customer'],
      ['placed', 'customer'],
      ['accepted', 'restaurant'],
      ['preparing', 'restaurant'],
      ['ready', 'restaurant'],
      ['picked_up', 'restaurant'],
    ]);
    const { body } = await asha.send('get', `/orders/${id}/timeline`).expect(200);
    expect(body).toEqual(order.timeline);
  });

  it('shows the kitchen nothing that would find or bill the customer', async () => {
    const { asha, portal } = await placed('razorpay');
    const { body } = await portal.send('get', `/restaurant/orders/${asha.order.id}`).expect(200);
    const text = JSON.stringify(body);
    for (const secret of [asha.order.contactPhone, 'Rao', 'Flat 4B', '12th Main', 'pay_']) {
      expect(text).not.toContain(secret);
    }
  });

  it('hides an order until it is paid for', async () => {
    const place = await tools.kitchen();
    const asha = await tools.buyer(place);
    const portal = await place.portal();
    expect(await queue(portal)).toEqual([]);
    await portal.send('get', `/restaurant/orders/${asha.order.id}`).expect(404);
    await at(portal, asha.order.id).accept().expect(404);
    await asha.send('post', `/orders/${asha.order.id}/cancel`).expect(200);
    expect(await queue(portal, '?stage=past')).toEqual([]);
    expect((await news(portal)).items).toEqual([]);
  });

  it('refuses every step that skips or goes back', async () => {
    const { kitchen, asha } = await placed();
    const refused = async (sent: ReturnType<typeof kitchen.accept>) =>
      expect(errorCode(await sent.expect(409))).toBe('ORDER_MOVED_ON');
    await refused(kitchen.step('preparing'));
    await refused(kitchen.step('ready'));
    await refused(kitchen.step('picked_up'));
    await refused(kitchen.cancel());
    await kitchen.accept().expect(200);
    await refused(kitchen.reject());
    await refused(kitchen.step('ready'));
    await kitchen.step('preparing').expect(200);
    await refused(kitchen.accept());
    await kitchen.step('ready').expect(200);
    await refused(kitchen.step('preparing'));
    await kitchen.step('picked_up').expect(200);
    await refused(kitchen.cancel());
    expect((await asha.read()).status).toBe('picked_up');
    // Statuses that are not the kitchen's to set.
    await kitchen.step('placed').expect(400);
    await kitchen.step('delivered').expect(400);
  });

  it('checks the preparation time and the reason', async () => {
    const { kitchen } = await placed();
    await kitchen.accept(0).expect(400);
    await kitchen.accept(500).expect(400);
    await kitchen.reject('no_answer').expect(400);
  });
});

describe('who may touch an order', () => {
  it('keeps restaurants to their own orders', async () => {
    const { id } = await placed();
    const other = await (await tools.kitchen('Elsewhere')).portal();
    expect(await queue(other)).toEqual([]);
    await other.send('get', `/restaurant/orders/${id}`).expect(404);
    await at(other, id).accept().expect(404);
    await at(other, id).reject().expect(404);
    await at(other, id).step('preparing').expect(404);
    await at(other, id).cancel().expect(404);
  });

  it('keeps customers to their own orders, and out of the kitchen', async () => {
    const { asha, id } = await placed();
    const other = await tools.customer();
    await other.send('get', `/orders/${id}`).expect(404);
    await other.send('get', `/orders/${id}/timeline`).expect(404);
    await other.send('post', `/orders/${id}/cancel`).expect(404);
    await other.send('post', `/orders/${id}/reorder`, {}).expect(404);
    expect((await other.send('get', '/orders').expect(200)).body.items).toEqual([]);
    await asha.send('get', '/restaurant/orders').expect(403);
    await asha.send('post', `/restaurant/orders/${id}/accept`, { prepMinutes: 10 }).expect(403);
    await t.client().send('get', `/orders/${id}`).expect(401);
  });
});

describe('stopping an order', () => {
  const refunds = () => t.prisma.refund.findMany();

  it('refunds in full when the restaurant turns it down, and says why', async () => {
    const { asha, kitchen } = await placed('razorpay');
    await kitchen.reject('sold_out').expect(200);
    const order = await asha.read();
    expect(order).toMatchObject({ status: 'rejected', canCancel: false });
    expect(order.timeline.at(-1)).toMatchObject({ actor: 'restaurant', reason: 'sold_out' });
    expect(await refunds()).toMatchObject([
      { amountPaise: asha.totalPaise, reason: 'order_stopped', status: 'processed' },
    ]);
    await kitchen.reject('sold_out').expect(200);
    expect(await refunds()).toHaveLength(1);
  });

  it('refunds only what has not gone back already', async () => {
    const { asha, kitchen } = await placed('razorpay');
    const attempt = await t.prisma.paymentAttempt.findFirstOrThrow();
    const admin = await t.staff('admin');
    await admin
      .send('post', `/payments/${attempt.paymentId}/refund`, {
        id: 'b3b8c0de-0000-4000-8000-000000000001',
        attemptId: attempt.id,
        amountPaise: 1000,
        note: 'Late',
      })
      .expect(200);
    await kitchen.reject().expect(200);
    const amounts = (await refunds()).map(({ amountPaise }) => amountPaise);
    expect(amounts.sort((a, b) => a - b)).toEqual([1000, asha.totalPaise - 1000]);
  });

  it('keeps a refund for later when Razorpay is down', async () => {
    const { asha, kitchen } = await placed('razorpay');
    t.razorpay.mode = 'down';
    await kitchen.reject().expect(200);
    expect((await asha.read()).payment.attempts[0]!.refunds).toMatchObject([{ status: 'pending' }]);
    t.razorpay.mode = 'up';
    await t.prisma.$executeRaw`UPDATE refunds SET updated_at = ${ago(2)}`;
    await t.app.get(PaymentJobsService).run();
    expect(await refunds()).toMatchObject([{ status: 'processed' }]);
  });

  it('lets the customer cancel until cooking starts', async () => {
    const first = await placed('razorpay');
    const cancel = ({ asha, id }: typeof first) => asha.send('post', `/orders/${id}/cancel`);
    await first.kitchen.accept().expect(200);
    expect((await first.asha.read()).canCancel).toBe(true);
    const { body } = await cancel(first).expect(200);
    expect(body).toMatchObject({ status: 'cancelled', readyBy: null, canCancel: false });
    expect(await refunds()).toMatchObject([{ amountPaise: first.asha.totalPaise }]);
    expect(errorCode(await first.kitchen.step('preparing').expect(409))).toBe('ORDER_MOVED_ON');

    const second = await placed();
    await second.kitchen.accept().expect(200);
    await second.kitchen.step('preparing').expect(200);
    const response = await cancel(second).expect(409);
    expect(response.body.error).toMatchObject({ message: 'This order is already being made.' });
  });

  it('cancels an unpaid order, and returns money that comes in after that', async () => {
    const asha = await tools.buyer();
    const providerOrderId = await asha.startOnline();
    await asha.send('post', `/orders/${asha.order.id}/cancel`).expect(200);
    expect(errorCode(await asha.pay('cash').expect(409))).toBe('ORDER_LAPSED');
    await asha.verify(t.razorpay.pay(providerOrderId)).expect(200);
    expect((await asha.read()).status).toBe('cancelled');
    expect(await refunds()).toMatchObject([
      { reason: 'not_needed', amountPaise: asha.totalPaise, status: 'processed' },
    ]);
  });

  it('lets the restaurant stop an order it took', async () => {
    const { asha, kitchen } = await placed();
    await kitchen.accept().expect(200);
    await kitchen.step('preparing').expect(200);
    await kitchen.cancel('other').expect(200);
    const order = await asha.read();
    expect(order).toMatchObject({ status: 'cancelled', payment: { provider: null } });
    expect(order.timeline.at(-1)).toMatchObject({ actor: 'restaurant', reason: 'other' });
  });

  it('turns down what nobody answered for ten minutes, and nothing else', async () => {
    const { asha, portal, id } = await placed('razorpay');
    const jobs = () => t.app.get(OrderJobsService).run();
    await jobs();
    expect((await asha.read()).status).toBe('placed');
    await t.prisma.order.update({ where: { id }, data: { placedAt: ago(11) } });
    await jobs();
    const order = await asha.read();
    expect(order.status).toBe('rejected');
    expect(order.timeline.at(-1)).toMatchObject({ actor: 'system', reason: 'no_answer' });
    expect(await refunds()).toMatchObject([{ status: 'processed' }]);
    expect((await news(portal)).items[0]!.message).toContain('nobody answered in time');
  });

  it('gives back the use of a coupon', async () => {
    const place = await tools.kitchen();
    await t.prisma.coupon.create({
      data: { code: 'ONCE', kind: 'amount', value: 500, startsAt: ago(60), totalLimit: 1 },
    });
    const order = async () => {
      const asha = await tools.customer();
      await asha.add(place.naan).expect(201);
      const applied = await asha.send('put', '/cart/coupon', { code: 'ONCE' });
      if (applied.status !== 200) return errorCode(applied);
      const address = await asha.address();
      const { bill } = await asha.quote(address);
      const { body } = await asha.order(address, bill!.totalPaise).expect(201);
      return { asha, id: (body as Order).id };
    };
    const first = await order();
    if (typeof first !== 'object') throw new Error('Not ordered');
    expect(await order()).toBe('COUPON_REJECTED');
    await first.asha.send('post', `/orders/${first.id}/cancel`).expect(200);
    expect(await order()).toMatchObject({ id: expect.any(String) });
  });
});

describe('several people at once', () => {
  it('counts repeated presses once', async () => {
    const { kitchen, id } = await placed();
    const responses = await Promise.all([1, 2, 3, 4].map(() => kitchen.accept()));
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    const history = await t.prisma.orderStatusChange.count({
      where: { orderId: id, status: 'accepted' },
    });
    expect(history).toBe(1);
    expect(await t.prisma.notification.count({ where: { audience: 'customer' } })).toBe(1);
  });

  it('lets one of accept, reject and cancel win', async () => {
    for (let round = 0; round < 5; round++) {
      const { asha, kitchen, id } = await placed('razorpay');
      await Promise.all([
        kitchen.reject(),
        asha.send('post', `/orders/${id}/cancel`),
        kitchen.reject('closing'),
      ]);
      const order = await asha.read();
      expect(['rejected', 'cancelled']).toContain(order.status);
      expect(order.timeline).toHaveLength(3);
      expect(
        await t.prisma.refund.count({ where: { attempt: { payment: { orderId: id } } } }),
      ).toBe(1);
    }
  });

  it('never cooks an order that was cancelled at the same moment', async () => {
    for (let round = 0; round < 5; round++) {
      const { asha, kitchen, id } = await placed();
      await kitchen.accept().expect(200);
      const [cook, cancel] = await Promise.all([
        kitchen.step('preparing'),
        asha.send('post', `/orders/${id}/cancel`),
      ]);
      expect([cook.status, cancel.status].sort()).toEqual([200, 409]);
      expect((await asha.read()).status).toBe(cook.status === 200 ? 'preparing' : 'cancelled');
    }
  });
});

describe('records', () => {
  it('numbers every order differently', async () => {
    const place = await tools.kitchen();
    const orders = await Promise.all([1, 2, 3, 4, 5].map(() => tools.buyer(place)));
    const numbers = orders.map(({ order }) => order.number);
    expect(new Set(numbers).size).toBe(5);
    for (const number of numbers) expect(String(number)).toMatch(/^\d{8}$/);
  });

  it('keeps what was ordered and what it cost, even from the database', async () => {
    const { asha, id, place } = await placed();
    await t.prisma.foodItem.updateMany({ data: { name: 'Roti', pricePaise: 1 } });
    await t.prisma.restaurant.update({ where: { id: place.id }, data: { name: 'New name' } });
    const { bill, lines, restaurantName } = asha.order;
    expect(await asha.read()).toMatchObject({ bill, lines, restaurantName });

    const message = /cannot be changed/;
    const order = t.prisma.order.update({ where: { id }, data: { totalPaise: 1 } });
    await expect(order).rejects.toThrow(message);
    const items = t.prisma.orderItem.updateMany({ data: { quantity: 9 } });
    await expect(items).rejects.toThrow(message);
    const history = t.prisma.orderStatusChange.updateMany({ data: { status: 'ready' } });
    await expect(history).rejects.toThrow(message);
  });

  it('lists a customer’s orders, the latest first', async () => {
    const { asha, place } = await placed();
    await asha.add({ ...place.biryani, quantity: 2 }).expect(201);
    const address = await asha.address();
    const { bill } = await asha.quote(address);
    const { body: second } = await asha.placeOrder(address, bill!.totalPaise).expect(201);
    const { body } = await asha.send('get', '/orders?pageSize=1').expect(200);
    const page = body as Page<OrderSummary>;
    expect(page).toMatchObject({ total: 2, pageSize: 1 });
    expect(page.items).toMatchObject([
      { id: second.id, dishes: [{ name: 'Chicken biryani', quantity: 2 }] },
    ]);
  });

  it('finds a payment by its order number', async () => {
    const { asha } = await placed();
    await placed();
    const admin = await t.staff('admin');
    const spaced = String(asha.order.number).replace(/^(\d{4})/, '$1%20');
    const { body } = await admin.send('get', `/admin/payments?search=${spaced}`).expect(200);
    expect(body.items).toMatchObject([{ orderNumber: asha.order.number }]);
  });
});

describe('reordering', () => {
  const reorder = (person: Pick<Portal, 'send'>, id: string, body: object = {}) =>
    person.send('post', `/orders/${id}/reorder`, body);

  async function feast() {
    const place = await tools.kitchen();
    const asha = await tools.customer();
    const { large, raita } = place.options;
    await asha.add({ ...place.biryani, variantId: large, addonIds: [raita], quantity: 2 });
    await asha.add(place.naan).expect(201);
    const address = await asha.address();
    const { bill } = await asha.quote(address);
    const { body } = await asha.order(address, bill!.totalPaise).expect(201);
    return { place, asha, id: (body as Order).id };
  }

  it('fills the cart with the same choices at today’s prices', async () => {
    const { asha, id, place } = await feast();
    await t.prisma.foodItem.update({
      where: { id: place.naan.foodItemId },
      data: { pricePaise: 6000 },
    });
    const { body } = await reorder(asha, id).expect(200);
    const { cart, missing } = body as Reordered;
    expect(missing).toEqual([]);
    expect(cart.lines).toMatchObject([
      { variantName: 'Large', addonNames: ['Raita'], quantity: 2, totalPaise: 62_000 },
      { name: 'Naan', totalPaise: 6000 },
    ]);
  });

  it('says what is missing, and refuses when nothing is left', async () => {
    const { asha, id, place } = await feast();
    await t.prisma.foodAddon.updateMany({ where: { name: 'Raita' }, data: { isAvailable: false } });
    const { body } = await reorder(asha, id).expect(200);
    expect(body).toMatchObject({ missing: ['Chicken biryani'], cart: { itemCount: 1 } });
    await t.prisma.foodItem.updateMany({ data: { isAvailable: false } });
    const nothing = await reorder(asha, id, { replace: true }).expect(409);
    expect(errorCode(nothing)).toBe('NOTHING_TO_REORDER');
    // The cart from before is still there.
    expect((await asha.cart())!.lines).toHaveLength(1);
    await t.prisma.restaurant.update({ where: { id: place.id }, data: { status: 'suspended' } });
    const closed = await reorder(asha, id, { replace: true }).expect(409);
    expect(errorCode(closed)).toBe('RESTAURANT_UNAVAILABLE');
  });

  it('asks before it empties a cart', async () => {
    const { asha, id } = await feast();
    const other = await tools.kitchen('Elsewhere');
    await asha.add(other.naan).expect(201);
    expect(errorCode(await reorder(asha, id).expect(409))).toBe('CART_NOT_EMPTY');
    expect((await asha.cart())!.restaurant.name).toBe('Elsewhere');
    const { body } = await reorder(asha, id, { replace: true }).expect(200);
    expect(body.cart.restaurant.name).toBe('Paradise');
  });
});

describe('news', () => {
  it('tells each side what the other did, once, in its own app', async () => {
    const { asha, portal, kitchen, place } = await placed();
    expect((await news(portal)).items).toMatchObject([
      { orderId: asha.order.id, isRead: false, message: expect.stringMatching(/is new at/) },
    ]);
    expect((await news(asha)).items).toEqual([]);
    await kitchen.accept().expect(200);
    // Answering an order settles the news that it is new.
    expect((await news(portal)).unreadCount).toBe(0);
    const list = await news(asha);
    expect(list).toMatchObject({
      unreadCount: 1,
      items: [{ message: 'Paradise accepted your order.' }],
    });

    await kitchen.step('preparing').expect(200);
    await kitchen.cancel().expect(200);
    // Reading the first leaves what came after it.
    const until = list.items[0]!.createdAt;
    const { body } = await asha.send('post', '/notifications/read', { until }).expect(200);
    expect(body).toMatchObject({ unreadCount: 1, items: [{ isRead: false }, { isRead: true }] });

    // The owner's own customer session does not show the restaurant's news.
    const owner = await t.prisma.user.findUniqueOrThrow({ where: { id: place.ownerId } });
    const asCustomer = t.client();
    await asCustomer.login(owner.email!);
    expect((await news(asCustomer)).items).toEqual([]);
  });
});
