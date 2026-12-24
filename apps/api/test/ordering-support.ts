import { randomUUID } from 'node:crypto';
import type { Cart, Charges, Quote } from '@tastora/types';
import { ALWAYS } from './restaurant-support';
import type { TestApp } from './support';

export const KITCHEN = { latitude: 12.97, longitude: 77.64 };
/** Moves north. One degree of latitude is about 111.2 km. */
export const north = (km: number) => ({ ...KITCHEN, latitude: KITCHEN.latitude + km / 111.2 });
export const HOME = {
  label: 'Home',
  unit: 'Flat 4B',
  street: '12th Main, Indiranagar',
  landmark: 'Opposite the park',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560038',
  ...north(1),
};
export const CHARGES: Charges = {
  deliveryBasePaise: 3000,
  deliveryIncludedMeters: 3000,
  deliveryPerKmPaise: 800,
  platformFeePaise: 500,
  foodTaxBasisPoints: 500,
  serviceTaxBasisPoints: 1800,
};

export const errorCode = (response: { body: { error?: { code: string } } }) =>
  response.body.error?.code;

/** Makes kitchens and customers in the app under test. */
export function orderingTools(app: () => TestApp) {
  let count = 0;

  /** An approved restaurant that is always open, with a biryani that has options and a plain naan. */
  async function kitchen(name = 'Paradise') {
    const n = count++;
    const row = await app().prisma.restaurant.create({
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
    const biryani = await app().prisma.foodItem.create({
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
    const naan = await app().prisma.foodItem.create({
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
    const browser = app().client();
    const { user } = await browser.register(`customer-${n}@example.com`, 'Asha Rao');
    if (phone) {
      await app().prisma.user.update({
        where: { id: user.id },
        data: { phone: `+9198${String(n).padStart(8, '0')}` },
      });
    }
    const { send } = browser;
    const cart = async (): Promise<Cart | null> =>
      (await send('get', '/cart').expect(200)).body.cart;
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

  return { kitchen, customer };
}
