import { randomUUID } from 'node:crypto';
import type { Bill, Cart, Charges, Order, Quote } from '@tastora/types';
import { ALWAYS } from './restaurant-support';
import { startApp } from './support';

type TestApp = Awaited<ReturnType<typeof startApp>>;

const KITCHEN = { latitude: 12.97, longitude: 77.64 };
/** Moves north. One degree of latitude is about 111.2 km. */
const north = (km: number) => ({ ...KITCHEN, latitude: KITCHEN.latitude + km / 111.2 });
const HOME = {
  label: 'Home',
  unit: 'Flat 4B',
  street: '12th Main, Indiranagar',
  landmark: 'Opposite the park',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560038',
  ...north(1),
};
const CHARGES: Charges = {
  deliveryBasePaise: 3000,
  deliveryIncludedMeters: 3000,
  deliveryPerKmPaise: 800,
  platformFeePaise: 500,
  foodTaxBasisPoints: 500,
  serviceTaxBasisPoints: 1800,
};

let t: TestApp;
let count = 0;

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.place.deleteMany();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterAll(() => t.app.close());

/** An approved restaurant that is always open, with a biryani that has options and a plain naan. */
async function kitchen(name = 'Paradise') {
  const n = count++;
  const row = await t.prisma.restaurant.create({
    data: {
      name,
      slug: `kitchen-${n}`,
      status: 'approved',
      fssaiNumber: '12345678901234',
      owner: { create: { email: `kitchen-${n}@example.com` } },
      branches: {
        create: {
          name: 'Indiranagar',
          phone: '+919876543210',
          addressLine: '1 Main Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560038',
          ...KITCHEN,
          deliveryRadiusMeters: 5000,
          packagingFeePaise: 2000,
          hours: { create: ALWAYS },
        },
      },
      categories: { create: { name: 'Mains' } },
    },
    include: { branches: true, categories: true },
  });
  const branch = row.branches[0]!;
  const item = { restaurantId: row.id, categoryId: row.categories[0]!.id };
  const biryani = await t.prisma.foodItem.create({
    data: {
      ...item,
      name: 'Chicken biryani',
      foodType: 'non_veg',
      pricePaise: 20_000,
      variants: {
        create: [
          { name: 'Regular', priceDeltaPaise: 0, sortOrder: 0 },
          { name: 'Large', priceDeltaPaise: 8000, sortOrder: 1 },
        ],
      },
      addons: {
        create: [
          { name: 'Raita', pricePaise: 3000, sortOrder: 0 },
          { name: 'Papad', pricePaise: 0, sortOrder: 1 },
        ],
      },
    },
    include: {
      variants: { orderBy: { sortOrder: 'asc' } },
      addons: { orderBy: { sortOrder: 'asc' } },
    },
  });
  const naan = await t.prisma.foodItem.create({
    data: { ...item, name: 'Naan', foodType: 'veg', pricePaise: 5000 },
  });
  const [regular, large] = biryani.variants.map(({ id }) => id);
  const [raita, papad] = biryani.addons.map(({ id }) => id);
  return {
    id: row.id,
    branchId: branch.id,
    naan: { branchId: branch.id, foodItemId: naan.id },
    biryani: { branchId: branch.id, foodItemId: biryani.id, variantId: regular! },
    options: { regular: regular!, large: large!, raita: raita!, papad: papad! },
  };
}

async function customer({ phone = true } = {}) {
  const n = count++;
  const browser = t.client();
  const { user } = await browser.register(`customer-${n}@example.com`, 'Asha Rao');
  if (phone) {
    await t.prisma.user.update({
      where: { id: user.id },
      data: { phone: `+9198${String(n).padStart(8, '0')}` },
    });
  }
  const { send } = browser;
  const cart = async (): Promise<Cart | null> => (await send('get', '/cart').expect(200)).body.cart;
  return {
    ...browser,
    id: user.id,
    cart,
    add: (body: object) => send('post', '/cart/items', body),
    address: async (changes: object = {}): Promise<string> =>
      (await send('post', '/addresses', { ...HOME, ...changes }).expect(201)).body.id,
    quote: async (addressId: string): Promise<Quote> =>
      (await send('post', '/checkout/quote', { addressId }).expect(200)).body,
    order: (addressId: string, expectedTotalPaise: number, idempotencyKey = randomUUID()) =>
      send('post', '/checkout', { addressId, expectedTotalPaise, idempotencyKey }),
  };
}

const errorCode = (response: { body: { error?: { code: string } } }) => response.body.error?.code;

async function coupon(terms: object = {}) {
  return t.prisma.coupon.create({
    data: {
      code: `SAVE${count++}`,
      kind: 'amount',
      value: 5000,
      startsAt: new Date(Date.now() - 60_000),
      ...terms,
    },
  });
}

describe('cart', () => {
  it('prices the chosen options and keeps the cart for the next visit', async () => {
    const { biryani, naan, options } = await kitchen();
    const asha = await customer();
    expect(await asha.cart()).toBeNull();
    await asha
      .add({
        ...biryani,
        variantId: options.large,
        addonIds: [options.raita, options.papad],
        quantity: 2,
      })
      .expect(201);
    await asha.add(naan).expect(201);

    // Another device, signed in as the same person.
    const phone = t.client();
    await phone.login((await t.prisma.user.findUniqueOrThrow({ where: { id: asha.id } })).email!);
    const { body } = await phone.send('get', '/cart').expect(200);
    expect(body.cart).toMatchObject({
      restaurant: { name: 'Paradise' },
      itemCount: 3,
      subtotalPaise: 2 * (20_000 + 8000 + 3000) + 5000,
      problems: [],
    });
    expect(body.cart.lines).toMatchObject([
      {
        name: 'Chicken biryani',
        variantName: 'Large',
        addonNames: ['Raita', 'Papad'],
        unitPricePaise: 31_000,
        totalPaise: 62_000,
      },
      { name: 'Naan', variantName: null, addonNames: [], totalPaise: 5000 },
    ]);
  });

  it('adds to a line only when the options are the same', async () => {
    const { biryani, options } = await kitchen();
    const { add } = await customer();
    await add({ ...biryani, addonIds: [options.raita, options.papad] }).expect(201);
    await add({ ...biryani, addonIds: [options.papad, options.raita], quantity: 2 }).expect(201);
    await add({ ...biryani, addonIds: [options.raita] }).expect(201);
    const { body } = await add({ ...biryani, variantId: options.large }).expect(201);
    expect(body.cart.lines.map((l: { quantity: number }) => l.quantity)).toEqual([3, 1, 1]);
  });

  it('loses nothing when things are added at the same moment', async () => {
    const { naan } = await kitchen();
    const asha = await customer();
    const responses = await Promise.all(Array.from({ length: 6 }, () => asha.add(naan)));
    expect(responses.map(({ status }) => status)).toEqual(Array(6).fill(201));
    expect(await asha.cart()).toMatchObject({ lines: [{ quantity: 6 }], itemCount: 6 });
  });

  it('changes quantities and removes lines', async () => {
    const { naan, biryani } = await kitchen();
    const asha = await customer();
    await asha.add(naan);
    const { body } = await asha.add(biryani);
    const [first, second] = body.cart.lines;
    await asha.send('patch', `/cart/items/${first.id}`, { quantity: 4 }).expect(200);
    expect(await asha.cart()).toMatchObject({ subtotalPaise: 40_000, itemCount: 5 });
    await asha.send('delete', `/cart/items/${first.id}`).expect(200);
    await asha.send('delete', `/cart/items/${second.id}`).expect(200);
    expect(await asha.cart()).toBeNull();
    await asha.add(naan);
    await asha.send('delete', '/cart').expect(200);
    expect(await asha.cart()).toBeNull();
  });

  it.each([0, -1, 1.5, 21])('refuses a quantity of %d', async (quantity) => {
    const { naan } = await kitchen();
    const { add, send } = await customer();
    await add({ ...naan, quantity }).expect(400);
    const { body } = await add(naan);
    await send('patch', `/cart/items/${body.cart.lines[0].id}`, { quantity }).expect(400);
  });

  it('refuses to go over the limit in steps', async () => {
    const { naan } = await kitchen();
    const { add } = await customer();
    await add({ ...naan, quantity: 20 }).expect(201);
    expect(errorCode(await add(naan).expect(409))).toBe('TOO_MANY');
  });

  it('holds food from one branch, unless told to start again', async () => {
    const [first, second] = [await kitchen('Paradise'), await kitchen('Annapurna')];
    const asha = await customer();
    await asha.add(first.naan);
    const refused = await asha.add(second.naan).expect(409);
    expect(errorCode(refused)).toBe('CART_FROM_ELSEWHERE');
    expect(refused.body.error.message).toContain('Paradise');
    expect(await asha.cart()).toMatchObject({ restaurant: { name: 'Paradise' }, itemCount: 1 });
    await asha.add({ ...second.naan, quantity: 2, replace: true }).expect(201);
    expect(await asha.cart()).toMatchObject({ restaurant: { name: 'Annapurna' }, itemCount: 2 });
  });

  it('accepts only what is on the menu, with its own options', async () => {
    const [first, second] = [await kitchen(), await kitchen()];
    const { add } = await customer();
    const { biryani, naan, options, branchId, id } = first;
    expect(errorCode(await add({ ...biryani, variantId: null }).expect(409))).toBe(
      'OPTIONS_CHANGED',
    );
    await add({ ...naan, variantId: options.large }).expect(409);
    await add({ ...biryani, variantId: second.options.large }).expect(409);
    await add({ ...naan, addonIds: [options.raita] }).expect(409);
    await add({ ...second.naan, branchId }).expect(404);
    await add({ ...naan, pricePaise: 1 }).expect(400);

    await t.prisma.branchUnavailableItem.create({
      data: { branchId, foodItemId: naan.foodItemId },
    });
    expect(errorCode(await add(naan).expect(409))).toBe('ITEM_UNAVAILABLE');
    await t.prisma.restaurant.update({ where: { id }, data: { status: 'suspended' } });
    await add(biryani).expect(404);
  });

  it('follows the menu: new prices, sold-out dishes and removed options', async () => {
    const { naan, biryani, options } = await kitchen();
    const asha = await customer();
    await asha.add(naan);
    await asha.add({ ...biryani, variantId: options.large });
    await asha.add({ ...biryani, addonIds: [options.papad] });

    await t.prisma.foodItem.update({
      where: { id: naan.foodItemId },
      data: { pricePaise: 6000 },
    });
    expect(await asha.cart()).toMatchObject({ subtotalPaise: 6000 + 28_000 + 20_000 });

    await t.prisma.foodVariant.delete({ where: { id: options.large } });
    // It was free, so the price alone would not show that it is gone.
    await t.prisma.foodAddon.delete({ where: { id: options.papad } });
    await t.prisma.foodItem.update({
      where: { id: naan.foodItemId },
      data: { deletedAt: new Date() },
    });
    const cart = await asha.cart();
    expect(cart?.lines.map(({ problem }) => problem)).toEqual([
      'sold_out',
      'options_changed',
      'options_changed',
    ]);
    expect(cart).toMatchObject({ subtotalPaise: 0, problems: [{ code: 'ITEMS_UNAVAILABLE' }] });
    const { body } = await asha.send('post', '/cart/validate').expect(200);
    expect(body.problems).toEqual(cart?.problems);
  });

  it('belongs to one person', async () => {
    const { naan } = await kitchen();
    const [asha, ravi] = [await customer(), await customer()];
    const { body } = await asha.add(naan);
    await ravi.add(naan);
    const line = `/cart/items/${body.cart.lines[0].id}`;
    await ravi.send('patch', line, { quantity: 9 }).expect(404);
    await ravi.send('delete', line).expect(200);
    expect(await asha.cart()).toMatchObject({ itemCount: 1 });
    await t.client().send('get', '/cart').expect(401);
  });
});

describe('addresses', () => {
  it('keeps each person’s addresses to themselves', async () => {
    const [asha, ravi] = [await customer(), await customer()];
    const id = await asha.address();
    await asha.send('put', `/addresses/${id}`, { ...HOME, unit: 'Flat 5C' }).expect(200);
    expect((await asha.send('get', '/addresses')).body).toMatchObject([{ id, unit: 'Flat 5C' }]);
    expect((await ravi.send('get', '/addresses')).body).toEqual([]);
    await ravi.send('put', `/addresses/${id}`, HOME).expect(404);
    await ravi.send('delete', `/addresses/${id}`).expect(404);
    await ravi.add((await kitchen()).naan).expect(201);
    await ravi.send('post', '/checkout/quote', { addressId: id }).expect(404);
    await asha.send('delete', `/addresses/${id}`).expect(204);
  });

  it('refuses a position far from its PIN code', async () => {
    await t.prisma.place.create({
      data: { pincode: '560038', name: 'Indiranagar', district: '', state: '', ...KITCHEN },
    });
    const { send } = await customer();
    await send('post', '/addresses', { ...HOME, ...north(10) }).expect(201);
    const refused = await send('post', '/addresses', { ...HOME, ...north(60) }).expect(400);
    expect(errorCode(refused)).toBe('POSITION_MISMATCH');
  });
});

describe('quote', () => {
  it('works out every charge for the address', async () => {
    const { biryani } = await kitchen();
    const asha = await customer();
    await asha.add({ ...biryani, quantity: 2 });
    const near = await asha.quote(await asha.address());
    const bill: Bill = {
      subtotalPaise: 40_000,
      discountPaise: 0,
      packagingFeePaise: 2000,
      deliveryFeePaise: 3000,
      platformFeePaise: 500,
      foodTaxPaise: 2100,
      serviceTaxPaise: 630,
      totalPaise: 48_230,
    };
    expect(near).toMatchObject({ bill, coupon: null, problems: [] });
    expect(near.distanceMeters).toBeGreaterThan(980);

    const far = await asha.quote(await asha.address(north(4.5)));
    expect(far.bill?.deliveryFeePaise).toBe(3000 + 2 * 800);

    const outside = await asha.quote(await asha.address(north(5.2)));
    expect(outside).toMatchObject({ bill: null, problems: [{ code: 'OUT_OF_RANGE' }] });
  });

  it('needs something in the cart', async () => {
    const asha = await customer();
    const addressId = await asha.address();
    const refused = await asha.send('post', '/checkout/quote', { addressId }).expect(409);
    expect(errorCode(refused)).toBe('CART_EMPTY');
  });

  it('refuses amounts no order should reach', async () => {
    const { naan } = await kitchen();
    await t.prisma.foodItem.update({
      where: { id: naan.foodItemId },
      data: { pricePaise: 10_000_000 },
    });
    const asha = await customer();
    await asha.add({ ...naan, quantity: 20 }).expect(201);
    const quote = await asha.quote(await asha.address());
    expect(quote).toMatchObject({ bill: null, problems: [{ code: 'ORDER_TOO_LARGE' }] });
  });
});

describe('coupons', () => {
  it('takes the discount off the food before tax', async () => {
    const { biryani } = await kitchen();
    const { code } = await coupon({ kind: 'percent', value: 50, maxDiscountPaise: 8000 });
    const asha = await customer();
    await asha.add(biryani);
    // Codes can be typed in any case.
    await asha.send('put', '/cart/coupon', { code: ` ${code.toLowerCase()} ` }).expect(200);
    expect(await asha.cart()).toMatchObject({ couponCode: code });
    const addressId = await asha.address();
    expect(await asha.quote(addressId)).toMatchObject({
      coupon: { code, problem: null },
      bill: { discountPaise: 8000, foodTaxPaise: 700 },
    });
    await asha.send('delete', '/cart/coupon').expect(200);
    expect(await asha.quote(addressId)).toMatchObject({ coupon: null, bill: { discountPaise: 0 } });
  });

  it.each([
    ['unknown', undefined, 'isn’t valid'],
    ['switched off', { isActive: false }, 'isn’t valid'],
    ['not started', { startsAt: new Date(Date.now() + 60_000) }, 'isn’t valid'],
    ['ended', { endsAt: new Date(Date.now() - 1000) }, 'has ended'],
    ['too small an order', { minSubtotalPaise: 20_000 }, '₹150 more'],
  ])('rejects a coupon: %s', async (_, terms, message) => {
    const { naan } = await kitchen();
    const code = terms ? (await coupon(terms)).code : 'NOPE';
    const asha = await customer();
    await asha.add(naan);
    const refused = await asha.send('put', '/cart/coupon', { code }).expect(409);
    expect(errorCode(refused)).toBe('COUPON_REJECTED');
    expect(refused.body.error.message).toContain(message);
    expect(await asha.cart()).toMatchObject({ couponCode: null });
  });

  it('stops giving a discount once its terms are no longer met', async () => {
    const { biryani } = await kitchen();
    const { code } = await coupon({ minSubtotalPaise: 40_000 });
    const asha = await customer();
    const { body } = await asha.add({ ...biryani, quantity: 2 });
    await asha.send('put', '/cart/coupon', { code }).expect(200);
    await asha.send('patch', `/cart/items/${body.cart.lines[0].id}`, { quantity: 1 });
    const addressId = await asha.address();
    const quote = await asha.quote(addressId);
    expect(quote).toMatchObject({
      coupon: { code, problem: 'Add food worth ₹200 more to use this coupon.' },
      bill: { discountPaise: 0 },
    });
    const order = await asha.order(addressId, quote.bill!.totalPaise).expect(201);
    expect(order.body).toMatchObject({ couponCode: null, bill: { discountPaise: 0 } });
    expect(await t.prisma.couponRedemption.count()).toBe(0);
  });

  it('gives its last use to only one of two customers', async () => {
    const { biryani } = await kitchen();
    const { code } = await coupon({ totalLimit: 1 });
    const ready = await Promise.all(
      [await customer(), await customer()].map(async (person) => {
        await person.add(biryani);
        await person.send('put', '/cart/coupon', { code }).expect(200);
        const addressId = await person.address();
        const { bill } = await person.quote(addressId);
        expect(bill?.discountPaise).toBe(5000);
        return () => person.order(addressId, bill!.totalPaise);
      }),
    );
    const responses = await Promise.all(ready.map((order) => order()));
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(errorCode(responses.find(({ status }) => status === 409)!)).toBe('PRICE_CHANGED');
    expect(await t.prisma.couponRedemption.count()).toBe(1);
  });

  it('comes back when an order was never paid', async () => {
    const { naan } = await kitchen();
    const { code } = await coupon({ perCustomerLimit: 1 });
    const asha = await customer();
    const addressId = await asha.address();
    await asha.add(naan);
    await asha.send('put', '/cart/coupon', { code }).expect(200);
    const { bill } = await asha.quote(addressId);
    await asha.order(addressId, bill!.totalPaise).expect(201);

    await asha.add(naan);
    const refused = await asha.send('put', '/cart/coupon', { code }).expect(409);
    expect(refused.body.error.message).toContain('already used');
    await t.prisma.order.updateMany({ data: { createdAt: new Date(Date.now() - 31 * 60_000) } });
    await asha.send('put', '/cart/coupon', { code }).expect(200);
  });
});

describe('checkout', () => {
  async function readyToOrder() {
    const place = await kitchen();
    const asha = await customer();
    await asha.add({
      ...place.biryani,
      variantId: place.options.large,
      addonIds: [place.options.raita],
      quantity: 2,
    });
    const addressId = await asha.address();
    const { bill } = await asha.quote(addressId);
    return { ...place, asha, addressId, total: bill!.totalPaise };
  }

  it('saves an order that later changes do not touch', async () => {
    const { asha, addressId, total, biryani, options, branchId } = await readyToOrder();
    const { body } = await asha
      .send('post', '/checkout', {
        addressId,
        expectedTotalPaise: total,
        idempotencyKey: randomUUID(),
        instructions: 'Leave it with the guard',
      })
      .expect(201);
    const order = body as Order;
    expect(order).toMatchObject({
      status: 'awaiting_payment',
      restaurantName: 'Paradise',
      contactName: 'Asha Rao',
      instructions: 'Leave it with the guard',
      address: { unit: 'Flat 4B', pincode: '560038' },
      lines: [{ name: 'Chicken biryani', variantName: 'Large', quantity: 2, totalPaise: 62_000 }],
      bill: { totalPaise: total },
    });
    expect(await asha.cart()).toBeNull();

    await t.prisma.foodItem.update({
      where: { id: biryani.foodItemId },
      data: { name: 'Mutton biryani', pricePaise: 1 },
    });
    await t.prisma.foodVariant.delete({ where: { id: options.large } });
    await t.prisma.foodAddon.delete({ where: { id: options.raita } });
    await t.prisma.restaurantBranch.update({ where: { id: branchId }, data: { name: 'Moved' } });
    await t.prisma.chargeSettings.update({ where: { id: 1 }, data: { platformFeePaise: 9900 } });
    await asha.send('delete', `/addresses/${addressId}`).expect(204);
    expect((await asha.send('get', `/orders/${order.id}`).expect(200)).body).toEqual(order);
  });

  it('makes one order however often the button is pressed', async () => {
    const { asha, addressId, total } = await readyToOrder();
    const key = randomUUID();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => asha.order(addressId, total, key)),
    );
    expect(responses.map(({ status }) => status)).toEqual(Array(5).fill(201));
    expect(new Set(responses.map(({ body }) => body.id)).size).toBe(1);
    // A late retry, after the cart has been emptied.
    const late = await asha.order(addressId, total, key).expect(201);
    expect(late.body.id).toBe(responses[0]!.body.id);
    expect(await t.prisma.order.count()).toBe(1);
  });

  it('makes one order from two tabs', async () => {
    const { asha, addressId, total } = await readyToOrder();
    const responses = await Promise.all([
      asha.order(addressId, total),
      asha.order(addressId, total),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(errorCode(responses.find(({ status }) => status === 409)!)).toBe('CART_EMPTY');
    expect(await t.prisma.order.count()).toBe(1);
  });

  it('refuses a total it did not work out itself', async () => {
    const { asha, addressId, total, biryani } = await readyToOrder();
    expect(errorCode(await asha.order(addressId, 100).expect(409))).toBe('PRICE_CHANGED');
    await t.prisma.foodItem.update({
      where: { id: biryani.foodItemId },
      data: { pricePaise: 21_000 },
    });
    const refused = await asha.order(addressId, total).expect(409);
    // Two dishes at ₹10 more, with 5% tax.
    expect(refused.body.error.message).toContain(`₹${(total + 2100) / 100}`);
    expect(await t.prisma.order.count()).toBe(0);
    expect(await asha.cart()).not.toBeNull();
    await asha.order(addressId, total + 2100).expect(201);
  });

  it('refuses what cannot be delivered now', async () => {
    const { asha, addressId, total, branchId, biryani, id } = await readyToOrder();
    const attempt = async () => errorCode(await asha.order(addressId, total).expect(409));

    const soldOut = { branchId, foodItemId: biryani.foodItemId };
    await t.prisma.branchUnavailableItem.create({ data: soldOut });
    expect(await attempt()).toBe('ITEMS_UNAVAILABLE');
    await t.prisma.branchUnavailableItem.deleteMany({ where: soldOut });

    const branch = { where: { id: branchId } };
    await t.prisma.restaurantBranch.update({ ...branch, data: { isAcceptingOrders: false } });
    expect(await attempt()).toBe('RESTAURANT_CLOSED');
    await t.prisma.restaurantBranch.update({
      ...branch,
      data: { isAcceptingOrders: true, deliveryRadiusMeters: 500 },
    });
    expect(await attempt()).toBe('OUT_OF_RANGE');
    await t.prisma.restaurant.update({ where: { id }, data: { status: 'suspended' } });
    expect(await attempt()).toBe('RESTAURANT_UNAVAILABLE');
    expect(await t.prisma.order.count()).toBe(0);
  });

  it('needs a verified phone number', async () => {
    const { naan } = await kitchen();
    const asha = await customer({ phone: false });
    await asha.add(naan);
    const addressId = await asha.address();
    const { bill } = await asha.quote(addressId);
    const refused = await asha.order(addressId, bill!.totalPaise).expect(403);
    expect(errorCode(refused)).toBe('PHONE_REQUIRED');
  });

  it('shows an order only to the person who placed it', async () => {
    const { asha, addressId, total } = await readyToOrder();
    const { body } = await asha.order(addressId, total).expect(201);
    await (await customer()).send('get', `/orders/${body.id}`).expect(404);
    await (await t.staff('admin')).send('get', `/orders/${body.id}`).expect(404);
    await t.client().send('get', `/orders/${body.id}`).expect(401);
  });
});

describe('administration', () => {
  const NEW = {
    code: 'welcome50',
    kind: 'percent',
    value: 50,
    startsAt: '2026-01-01T00:00:00.000Z',
  };

  it('manages coupons, and records it', async () => {
    const admin = await t.staff('admin');
    const { body } = await admin.send('post', '/admin/coupons', NEW).expect(201);
    expect(body).toMatchObject({ code: 'WELCOME50', perCustomerLimit: 1, isActive: true });
    const again = await admin.send('post', '/admin/coupons', NEW).expect(409);
    expect(errorCode(again)).toBe('COUPON_EXISTS');
    await admin.send('patch', `/admin/coupons/${body.id}`, { isActive: false }).expect(200);
    // Its terms are fixed.
    await admin.send('patch', `/admin/coupons/${body.id}`, { value: 90 }).expect(400);
    expect((await admin.send('get', '/admin/coupons')).body).toMatchObject([
      { code: 'WELCOME50', isActive: false, usedCount: 0 },
    ]);
    const actions = await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(actions.map(({ action }) => action)).toEqual(['coupon.created', 'coupon.switched_off']);
  });

  it.each([
    { value: 101 },
    { value: 0 },
    { code: 'NO SPACES' },
    { endsAt: '2025-12-31T00:00:00.000Z' },
    { kind: 'amount', maxDiscountPaise: 500 },
  ])('refuses a coupon with %j', async (changes) => {
    const admin = await t.staff('admin');
    await admin.send('post', '/admin/coupons', { ...NEW, ...changes }).expect(400);
  });

  it('changes the charges for new orders', async () => {
    const { naan } = await kitchen();
    const asha = await customer();
    await asha.add(naan);
    const addressId = await asha.address();
    const admin = await t.staff('admin');
    expect((await admin.send('get', '/admin/charges').expect(200)).body).toEqual(CHARGES);
    await admin.send('put', '/admin/charges', { ...CHARGES, platformFeePaise: 1000 }).expect(200);
    expect((await asha.quote(addressId)).bill?.platformFeePaise).toBe(1000);
    await admin.send('put', '/admin/charges', { ...CHARGES, foodTaxBasisPoints: -1 }).expect(400);
    expect(await t.prisma.auditLog.count({ where: { action: 'charges.updated' } })).toBe(1);
  });

  it('is only for administrators', async () => {
    const support = await t.staff('support_agent');
    for (const person of [support, await customer()]) {
      await person.send('get', '/admin/coupons').expect(403);
      await person.send('post', '/admin/coupons', NEW).expect(403);
      await person.send('put', '/admin/charges', CHARGES).expect(403);
    }
  });
});
