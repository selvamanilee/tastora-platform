import { randomUUID } from 'node:crypto';
import { isOpenAt } from '@tastora/schemas';
import type {
  FoodType,
  OpeningInterval,
  OrderStatus,
  PublicRestaurantSummary,
} from '@tastora/types';
import { servingRestaurants, type ServingRow } from '../src/discovery/service-area';
import { ALWAYS } from './restaurant-support';
import { startApp } from './support';

type TestApp = Awaited<ReturnType<typeof startApp>>;

const HOME = { latitude: 12.97, longitude: 77.64 };
const AT_HOME = `latitude=${HOME.latitude}&longitude=${HOME.longitude}`;
/** Moves north. One degree of latitude is about 111.2 km. */
const north = (km: number) => ({ ...HOME, latitude: HOME.latitude + km / 111.2 });

let t: TestApp;
let nextOwner = 0;

beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

interface BranchSetup {
  at?: { latitude: number; longitude: number };
  radius?: number;
  hours?: OpeningInterval[];
  isAcceptingOrders?: boolean;
  deleted?: boolean;
}

/** Writes an approved restaurant straight to the database. */
async function restaurant(
  name: string,
  setup: {
    branches?: BranchSetup[];
    cuisines?: string[];
    dishes?: [name: string, foodType: FoodType, pricePaise: number][];
    category?: string;
    status?: 'approved' | 'in_review' | 'suspended';
  } = {},
) {
  const { branches = [{}], cuisines = [], dishes = [], category = 'Mains' } = setup;
  const slug = name.toLowerCase().replaceAll(' ', '-');
  const cuisineIds = await Promise.all(
    cuisines.map(async (cuisine) => {
      const cuisineSlug = cuisine.toLowerCase().replaceAll(' ', '-');
      const row = await t.prisma.cuisine.upsert({
        where: { slug: cuisineSlug },
        create: { name: cuisine, slug: cuisineSlug },
        update: {},
      });
      return { cuisineId: row.id };
    }),
  );
  const row = await t.prisma.restaurant.create({
    data: {
      name,
      slug,
      status: setup.status ?? 'approved',
      fssaiNumber: '12345678901234',
      owner: { create: { email: `owner-${nextOwner++}@example.com` } },
      cuisines: { create: cuisineIds },
      branches: {
        create: branches.map((branch, i) => ({
          name: `Branch ${i}`,
          phone: '+919876543210',
          addressLine: '1 Main Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560038',
          ...(branch.at ?? HOME),
          deliveryRadiusMeters: branch.radius ?? 5000,
          isAcceptingOrders: branch.isAcceptingOrders ?? true,
          deletedAt: branch.deleted ? new Date() : null,
          hours: { create: branch.hours ?? ALWAYS },
        })),
      },
    },
    include: { branches: { orderBy: { name: 'asc' } } },
  });
  const items = await Promise.all(
    dishes.length
      ? await t.prisma.menuCategory
          .create({ data: { restaurantId: row.id, name: category } })
          .then(({ id }) =>
            dishes.map(([dish, foodType, pricePaise]) =>
              t.prisma.foodItem.create({
                data: { restaurantId: row.id, categoryId: id, name: dish, foodType, pricePaise },
              }),
            ),
          )
      : [],
  );
  return { ...row, items };
}

/** Writes a finished order straight to the database. */
async function hadOrder(
  customerId: string,
  place: Awaited<ReturnType<typeof restaurant>>,
  status: OrderStatus = 'delivered',
) {
  const amounts = {
    subtotalPaise: 10_000,
    discountPaise: 0,
    packagingFeePaise: 0,
    deliveryFeePaise: 0,
    platformFeePaise: 0,
    foodTaxPaise: 0,
    commissionBasisPoints: 2000,
    serviceTaxPaise: 0,
    totalPaise: 10_000,
  };
  await t.prisma.order.create({
    data: {
      ...amounts,
      unit: '4B',
      street: '12th Main',
      landmark: '',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
      foodTaxBasisPoints: 500,
      serviceTaxBasisPoints: 1800,
      ...HOME,
      customerId,
      branchId: place.branches[0]!.id,
      restaurantName: place.name,
      branchName: 'Branch 0',
      contactPhone: '+919876543210',
      distanceMeters: 100,
      idempotencyKey: randomUUID(),
      status,
    },
  });
}

async function customer(email: string, name = 'Asha Rao') {
  const client = t.client();
  const { user } = await client.register(email, name);
  return { ...client, id: user.id };
}

async function list(query = ''): Promise<PublicRestaurantSummary[]> {
  const { body } = await t.client().send('get', `/restaurants?${query}`).expect(200);
  return body.items;
}
const names = async (query?: string) => (await list(query)).map((r) => r.name);

describe('restaurants near a location', () => {
  it('lists only those that deliver there, nearest first', async () => {
    await restaurant('Far', { branches: [{ at: north(3) }] });
    await restaurant('Near', { branches: [{ at: north(1) }] });
    await restaurant('Too far', { branches: [{ at: north(6) }] });
    await restaurant('Small area', { branches: [{ at: north(2), radius: 1500 }] });

    const found = await list(AT_HOME);
    expect(found.map((r) => r.name)).toEqual(['Near', 'Far']);
    expect(found[0]).toMatchObject({ delivers: true, isOpen: true });
    expect(found[0]!.distanceMeters).toBeGreaterThan(980);
    expect(found[0]!.distanceMeters).toBeLessThan(1020);
  });

  it('measures the same distance in every direction', async () => {
    const degrees = 4 / (111.2 * Math.cos((HOME.latitude * Math.PI) / 180));
    const at = { ...HOME, longitude: HOME.longitude + degrees };
    await restaurant('East', { branches: [{ at }] });
    const [east] = await list(AT_HOME);
    expect(Math.abs(east!.distanceMeters! - 4000)).toBeLessThan(20);
  });

  it('uses the branch that delivers, then an open one, then the nearest', async () => {
    const { branches } = await restaurant('Chain', {
      branches: [
        { at: north(1), radius: 500 },
        { at: north(2), isAcceptingOrders: false },
        { at: north(4) },
        { at: north(3) },
        { at: north(0), deleted: true },
      ],
    });
    const [chain] = await list(AT_HOME);
    expect(chain!.branchId).toBe(branches[3]!.id);
  });

  it('shows closed restaurants after open ones', async () => {
    await restaurant('Closed', { branches: [{ at: north(1), hours: [] }] });
    await restaurant('Open', { branches: [{ at: north(4) }] });
    expect(await names(AT_HOME)).toEqual(['Open', 'Closed']);
    expect(await names(`${AT_HOME}&openNow=true`)).toEqual(['Open']);
  });

  it('never shows restaurants that are not approved', async () => {
    await restaurant('Waiting', { status: 'in_review', dishes: [['Dosa', 'veg', 100]] });
    await restaurant('Suspended', { status: 'suspended', dishes: [['Dosa', 'veg', 100]] });
    await restaurant('No branch', { branches: [{ deleted: true }] });
    expect(await names()).toEqual([]);
    expect(await names(AT_HOME)).toEqual([]);
    const { body: dishes } = await t.client().send('get', '/search/dishes?search=dosa');
    expect(dishes.total).toBe(0);
    const { body } = await t.client().send('get', '/search/suggestions?search=waiting');
    expect(body.restaurants).toEqual([]);
  });

  it('lists everything, without distances, when no location is given', async () => {
    await restaurant('B');
    await restaurant('A', { branches: [{ at: { latitude: 28.6, longitude: 77.2 } }] });
    const found = await list();
    expect(found.map((r) => r.name)).toEqual(['A', 'B']);
    expect(found[0]).toMatchObject({ delivers: null, distanceMeters: null });
  });

  it('refuses half a location, or one outside India', async () => {
    const client = t.client();
    await client.send('get', '/restaurants?latitude=12.9').expect(400);
    await client.send('get', '/restaurants?latitude=51.5&longitude=-0.1').expect(400);
    await client.send('get', '/restaurants?sort=cheapest').expect(400);
  });
});

it('agrees with isOpenAt on when a branch is open', async () => {
  // Seeded, so that a failure can be repeated.
  let seed = 7;
  const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
  const { id, branches } = await restaurant('Clock', { branches: [{ hours: [] }] });
  const branchId = branches[0]!.id;
  let open = 0;

  for (let round = 0; round < 40; round++) {
    const hours = Array.from({ length: 7 }, (_, day) => ({
      day,
      opensAt: random(1440),
      closesAt: random(1440) + 1,
    })).filter(() => random(4) > 0);
    const holidays = [0, 1, 2].map((n) => `2027-03-0${1 + ((round + n * 3) % 9)}`);
    await t.prisma.operatingHours.deleteMany({ where: { branchId } });
    await t.prisma.branchHoliday.deleteMany({ where: { branchId } });
    await t.prisma.operatingHours.createMany({ data: hours.map((h) => ({ ...h, branchId })) });
    await t.prisma.branchHoliday.createMany({
      data: holidays.map((date) => ({ branchId, date: new Date(date) })),
    });

    const edges = hours.flatMap((h) => [h.opensAt, h.closesAt - 1, h.closesAt]);
    for (const minute of [...edges, random(1440)].slice(0, 12)) {
      const at = new Date(Date.UTC(2027, 2, 1 + random(9), 0, minute - 330));
      const [row] = await t.prisma.$queryRaw<ServingRow[]>`
        ${servingRestaurants({}, { at })} SELECT * FROM serving WHERE "restaurantId" = ${id}::uuid`;
      const expected = isOpenAt(hours, holidays, at);
      expect({ at, hours, holidays, isOpen: row!.isOpen }).toEqual({
        at,
        hours,
        holidays,
        isOpen: expected,
      });
      if (expected) open++;
    }
  }
  expect(open).toBeGreaterThan(50);
});

describe('filters and sorting', () => {
  beforeEach(async () => {
    const green = await restaurant('Green Leaf', {
      cuisines: ['South Indian'],
      dishes: [
        ['Idli', 'veg', 5000],
        ['Dosa', 'veg', 9000],
        ['Thali', 'veg', 20000],
      ],
    });
    const grill = await restaurant('Grill House', {
      cuisines: ['Kebabs', 'North Indian'],
      branches: [{ at: north(1) }],
      dishes: [
        ['Seekh kebab', 'non_veg', 30000],
        ['Paneer tikka', 'veg', 25000],
      ],
    });
    await restaurant('New Place', { branches: [{ at: north(2) }] });
    const [a, b] = [await customer('a@example.com'), await customer('b@example.com')];
    await t.prisma.review.createMany({
      data: [
        { restaurantId: green.id, userId: a.id, rating: 4 },
        { restaurantId: green.id, userId: b.id, rating: 3 },
        { restaurantId: grill.id, userId: a.id, rating: 5 },
      ],
    });
  });

  it('describes each restaurant from its menu and reviews', async () => {
    const [green, grill, fresh] = await list(AT_HOME);
    expect(green).toMatchObject({
      rating: { average: 3.5, count: 2 },
      typicalPricePaise: 9000,
      isPureVeg: true,
      cuisines: [{ slug: 'south-indian' }],
    });
    expect(grill).toMatchObject({ isPureVeg: false, rating: { average: 5, count: 1 } });
    expect(fresh).toMatchObject({
      rating: { average: null, count: 0 },
      typicalPricePaise: null,
      isPureVeg: false,
    });
  });

  it('filters by cuisine, pure veg and rating, together too', async () => {
    expect(await names('cuisine=kebabs')).toEqual(['Grill House']);
    expect(await names('cuisine=unknown')).toEqual([]);
    expect(await names('pureVeg=true')).toEqual(['Green Leaf']);
    expect(await names('minRating=4')).toEqual(['Grill House']);
    expect(await names('minRating=3.5')).toHaveLength(2);
    expect(await names('minRating=4&pureVeg=true')).toEqual([]);
  });

  it('sorts by rating and price, with unknowns last', async () => {
    expect(await names('sort=rating')).toEqual(['Grill House', 'Green Leaf', 'New Place']);
    expect(await names('sort=price_low')).toEqual(['Green Leaf', 'Grill House', 'New Place']);
    expect(await names('sort=price_high')).toEqual(['Grill House', 'Green Leaf', 'New Place']);
  });

  it('serves pages, with the total on each', async () => {
    const { body } = await t.client().send('get', '/restaurants?pageSize=2&page=2').expect(200);
    expect(body).toMatchObject({ total: 3, page: 2, items: [{ name: 'New Place' }] });
    const { body: beyond } = await t.client().send('get', '/restaurants?page=9').expect(200);
    expect(beyond).toMatchObject({ total: 3, items: [] });
  });
});

describe('search', () => {
  const dishes = async (query: string) => {
    const { body } = await t.client().send('get', `/search/dishes?${query}`).expect(200);
    return body.items as { item: { name: string }; restaurant: { name: string } }[];
  };
  const dishNames = async (query: string) => (await dishes(query)).map((d) => d.item.name);

  beforeEach(async () => {
    await restaurant('Paradise', {
      cuisines: ['Biryani'],
      dishes: [
        ['Chicken biryani', 'non_veg', 28000],
        ['Veg biryani', 'veg', 20000],
        ['100% mango lassi', 'veg', 8000],
      ],
    });
    await restaurant('Annapurna', {
      branches: [{ at: north(20) }],
      dishes: [['Masala dosa', 'veg', 12000]],
      category: 'Tiffin',
    });
  });

  it('finds restaurants by name or cuisine', async () => {
    expect(await names('search=PARA')).toEqual(['Paradise']);
    expect(await names('search=biryani')).toEqual(['Paradise']);
    expect(await names('search=annapurna')).toEqual(['Annapurna']);
    expect(await names(`search=annapurna&${AT_HOME}`)).toEqual([]);
  });

  it('forgives typing mistakes only when nothing matches exactly', async () => {
    expect(await names('search=anapurna')).toEqual(['Annapurna']);
    expect(await dishNames('search=briyani')).toEqual(['Chicken biryani', 'Veg biryani']);
    expect(await dishNames('search=qwzx')).toEqual([]);
  });

  it('finds dishes by name or menu category, with filters and prices', async () => {
    expect(await dishNames('search=tiffin')).toEqual(['Masala dosa']);
    expect(await dishNames('search=biryani&vegOnly=true')).toEqual(['Veg biryani']);
    expect(await dishNames('search=biryani&sort=price_high')).toEqual([
      'Chicken biryani',
      'Veg biryani',
    ]);
    expect(await dishNames(`search=dosa&${AT_HOME}`)).toEqual([]);
    const [found] = await dishes('search=masala');
    expect(found).toMatchObject({
      item: { name: 'Masala dosa', pricePaise: 12000 },
      restaurant: { name: 'Annapurna', slug: 'annapurna', isOpen: true },
    });
  });

  it('treats special characters as text', async () => {
    expect(await dishNames('search=100%25')).toEqual(['100% mango lassi']);
    expect(await names(`search=${encodeURIComponent("'; DROP TABLE users; --")}`)).toEqual([]);
    await t.client().send('get', '/search/dishes?search=a').expect(400);
  });

  it('leaves out dishes that cannot be ordered', async () => {
    const { items, branches } = await restaurant('Sold out', {
      dishes: [
        ['Fish curry', 'non_veg', 100],
        ['Fish fry', 'non_veg', 100],
        ['Fish pickle', 'non_veg', 100],
      ],
    });
    await t.prisma.foodItem.update({ where: { id: items[0]!.id }, data: { isAvailable: false } });
    await t.prisma.branchUnavailableItem.create({
      data: { foodItemId: items[1]!.id, branchId: branches[0]!.id },
    });
    expect(await dishNames('search=fish')).toEqual(['Fish pickle']);
  });

  it('suggests cuisines, restaurants and dishes, without repeats', async () => {
    await restaurant('Biryani Blues', { dishes: [['CHICKEN BIRYANI', 'non_veg', 100]] });
    const suggest = async (query: string) =>
      (await t.client().send('get', `/search/suggestions?${query}`).expect(200)).body;
    const found = await suggest('search=biry');
    expect(found.cuisines).toMatchObject([{ slug: 'biryani' }]);
    expect(found.restaurants).toEqual([{ name: 'Biryani Blues', slug: 'biryani-blues' }]);
    expect(found.dishes).toHaveLength(2);
    expect((await suggest('search=briyani')).cuisines).toHaveLength(1);
    expect((await suggest(`search=dosa&${AT_HOME}`)).dishes).toEqual([]);
  });
});

describe('one restaurant', () => {
  it('opens by address or id, and says whether it delivers', async () => {
    const { id } = await restaurant('Annapurna', { branches: [{ at: north(9) }] });
    const client = t.client();
    const { body } = await client.send('get', '/restaurants/annapurna').expect(200);
    expect(body).toMatchObject({ id, delivers: null, fssaiNumber: '12345678901234' });
    expect(body.branches).toMatchObject([{ isOpen: true, city: 'Bengaluru' }]);
    const { body: away } = await client.send('get', `/restaurants/${id}?${AT_HOME}`).expect(200);
    expect(away).toMatchObject({ delivers: false });
    expect(away).not.toHaveProperty('ownerId');
    await client.send('get', '/restaurants/unknown').expect(404);
  });
});

describe('places', () => {
  beforeEach(async () => {
    await t.prisma.place.deleteMany();
    const place = { district: 'Bengaluru Urban', state: 'Karnataka' };
    await t.prisma.place.createMany({
      data: [
        { ...place, name: 'Indiranagar', pincode: '560038', latitude: 12.978, longitude: 77.64 },
        { ...place, name: 'Koramangala', pincode: '560034', latitude: 12.927, longitude: 77.627 },
        {
          name: 'Mylapore',
          pincode: '600004',
          district: 'Chennai',
          state: 'Tamil Nadu',
          latitude: 13.033,
          longitude: 80.267,
        },
      ],
    });
  });

  const find = async (search: string) => {
    const { body } = await t.client().send('get', `/places?search=${search}`).expect(200);
    return (body as { name: string }[]).map((p) => p.name);
  };

  it('finds areas by PIN code, name and district', async () => {
    expect(await find('5600')).toEqual(['Koramangala', 'Indiranagar']);
    expect(await find('600%20004')).toEqual(['Mylapore']);
    expect(await find('indira')).toEqual(['Indiranagar']);
    expect(await find('indranagar')).toEqual(['Indiranagar']);
    expect(await find('chennai')).toEqual(['Mylapore']);
    expect(await find('nagar%20bengaluru')).toEqual(['Indiranagar']);
    expect(await find('mylapore,%20bengaluru')).toEqual(['Mylapore']);
    expect(await find('%2C%2C')).toEqual([]);
    expect(await find('999999')).toEqual([]);
  });

  it('names a position, unless nothing is near', async () => {
    const client = t.client();
    const near = await client.send('get', '/places/nearest?latitude=12.93&longitude=77.62');
    expect(near.body.name).toBe('Koramangala');
    await client.send('get', '/places/nearest?latitude=30&longitude=90').expect(404);
    await client.send('get', '/places/nearest').expect(400);
  });
});

describe('reviews', () => {
  const REVIEW = { rating: 4, comment: 'Crisp dosa.' };

  it('publishes one review per person, which they can change or remove', async () => {
    const place = await restaurant('Annapurna');
    const { id } = place;
    const asha = await customer('asha@example.com');
    await hadOrder(asha.id, place);
    const path = `/restaurants/${id}/my-review`;
    const nothing = { review: null, canReview: true, hiddenReason: null };
    expect((await asha.send('get', path).expect(200)).body).toEqual(nothing);
    await asha.send('put', path, REVIEW).expect(200);
    await asha.send('put', path, { rating: 2, comment: 'Cold today.' }).expect(200);

    const { body } = await t.client().send('get', `/restaurants/${id}/reviews`).expect(200);
    expect(body).toMatchObject({
      total: 1,
      items: [{ rating: 2, comment: 'Cold today.', authorName: 'Asha' }],
    });
    // Nothing that identifies the author.
    expect(JSON.stringify(body)).not.toMatch(/Rao|asha@|\+91|userId/);
    expect((await list())[0]!.rating).toEqual({ average: 2, count: 1 });

    await asha.send('delete', path).expect(204);
    expect((await list())[0]!.rating).toEqual({ average: null, count: 0 });
  });

  it('needs an order from there that was delivered', async () => {
    const [place, other] = [await restaurant('Annapurna'), await restaurant('Other')];
    const path = `/restaurants/${place.id}/my-review`;
    await t.client().send('put', path, REVIEW).expect(401);
    const ravi = await customer('ravi@example.com', 'Ravi');
    await hadOrder(ravi.id, other);
    await hadOrder(ravi.id, place, 'cancelled');
    const answer = { review: null, canReview: false, hiddenReason: null };
    expect((await ravi.send('get', path)).body).toEqual(answer);
    const { body } = await ravi.send('put', path, REVIEW).expect(403);
    expect(body.error.code).toBe('ORDER_REQUIRED');
  });

  it('refuses the owner, bad ratings and hidden restaurants', async () => {
    const { id } = await restaurant('Annapurna');
    const { id: hidden } = await restaurant('Hidden', { status: 'suspended' });
    const asha = await customer('asha@example.com');
    const path = `/restaurants/${id}/my-review`;
    await asha.send('put', path, { rating: 6 }).expect(400);
    await asha.send('put', path, { rating: 4.5 }).expect(400);
    await asha.send('put', path, { rating: 4, comment: 'x'.repeat(1001) }).expect(400);
    await asha.send('put', `/restaurants/${hidden}/my-review`, REVIEW).expect(404);
    await asha.send('get', `/restaurants/${hidden}/reviews`).expect(404);

    await t.prisma.restaurant.update({ where: { id }, data: { ownerId: asha.id } });
    const { body } = await asha.send('put', path, REVIEW).expect(403);
    expect(body.error.code).toBe('OWN_RESTAURANT');
  });

  it('touches only the review of the person asking', async () => {
    const place = await restaurant('Annapurna');
    const { id } = place;
    const [asha, ravi] = [await customer('asha@example.com'), await customer('ravi@example.com')];
    const path = `/restaurants/${id}/my-review`;
    await hadOrder(asha.id, place);
    await asha.send('put', path, REVIEW).expect(200);
    await ravi.send('delete', path).expect(204);
    expect((await asha.send('get', path)).body.review).toMatchObject(REVIEW);
    expect((await ravi.send('get', path)).body.review).toBeNull();
  });
});

describe('favourites', () => {
  it('keeps each person’s own list, the latest first', async () => {
    const near = await restaurant('Near');
    const far = await restaurant('Far', { branches: [{ at: north(9) }] });
    const [asha, ravi] = [await customer('asha@example.com'), await customer('ravi@example.com')];
    await asha.send('put', `/favourites/${far.id}`).expect(204);
    await asha.send('put', `/favourites/${near.id}`).expect(204);
    await asha.send('put', `/favourites/${near.id}`).expect(204);

    const { body } = await asha.send('get', `/favourites?${AT_HOME}`).expect(200);
    expect(body).toMatchObject([
      { name: 'Near', delivers: true },
      { name: 'Far', delivers: false },
    ]);
    expect((await ravi.send('get', '/favourites')).body).toEqual([]);
    await ravi.send('delete', `/favourites/${near.id}`).expect(204);
    await asha.send('delete', `/favourites/${far.id}`).expect(204);
    expect((await asha.send('get', '/favourites')).body).toHaveLength(1);
  });

  it('needs an account, and hides restaurants that are no longer public', async () => {
    const { id } = await restaurant('Annapurna');
    await t.client().send('get', '/favourites').expect(401);
    await t.client().send('put', `/favourites/${id}`).expect(401);
    const asha = await customer('asha@example.com');
    await asha.send('put', `/favourites/${id}`).expect(204);
    await t.prisma.restaurant.update({ where: { id }, data: { status: 'suspended' } });
    expect((await asha.send('get', '/favourites')).body).toEqual([]);
    await asha.send('put', `/favourites/${id}`).expect(404);
  });
});
