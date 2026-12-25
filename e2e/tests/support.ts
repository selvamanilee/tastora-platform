import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { Redis } from 'ioredis';
import { Client } from 'pg';

export const CUSTOMER = 'http://localhost:3000';
export const PARTNER = 'http://localhost:3002';
export const DELIVERY = 'http://localhost:3003';
export const ADMIN = 'http://localhost:3004';
export const PASSWORD = 'correct horse battery';
/** Enough of a document for an upload. */
export const PDF = {
  name: 'scan.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n'),
};

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://tastora:tastora_local@localhost:5432/tastora';

export const uniqueEmail = (name: string) => `${name}-${Date.now()}-${randomInt(1e6)}@example.com`;
/** Ten digits, as a person would type them. */
export const uniquePhone = () => `9${randomInt(1e9).toString().padStart(9, '0')}`;

async function withRedis<T>(work: (redis: Redis) => Promise<T>): Promise<T> {
  const redis = new Redis(REDIS_URL);
  try {
    return await work(redis);
  } finally {
    redis.disconnect();
  }
}

async function findCode(key: string): Promise<string> {
  const message = await withRedis((redis) => redis.get(key));
  const code = /\d{6}/.exec(message ?? '')?.[0];
  if (!code) throw new Error('No code found. Do both providers in .env say `console`?');
  return code;
}
/** From the last text message. Needs the API to run with SMS_PROVIDER=console. */
export const readCode = (phone: string) => findCode(`dev:sms:+91${phone}`);
/** From the last email. Needs the API to run with EMAIL_PROVIDER=console. */
export const readEmailCode = (email: string) => findCode(`dev:email:${email}`);

/** The last news that the worker sent someone. */
export const readNews = (channel: 'email' | 'sms', to: string) =>
  withRedis((redis) => redis.get(`dev:news:${channel}:${to}`));

/** All tests share one address, so repeated runs would otherwise use up its hourly allowance. */
export const clearLimits = () =>
  withRedis(async (redis) => {
    const keys = [...(await redis.keys('limit:*')), ...(await redis.keys('throttle:*'))];
    if (keys.length) await redis.del(keys);
  });

export async function register(page: Page, site: string, name: string, email: string) {
  // Each person signs up from their own address. Otherwise one run would use up the sign-ups the API
  // allows an address in a minute. It believes this header only from this machine.
  const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
  await page.route('**/api/v1/auth/register', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': address } }),
  );
  await page.goto(`${site}/register`);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('link', { name: 'Your account' })).toBeVisible();
}

interface TestDish {
  name: string;
  foodType: 'veg' | 'egg' | 'non_veg';
  pricePaise: number;
  isAvailable?: boolean;
  /** Name, and what it adds to the price in paise. */
  variants?: [string, number][];
  addons?: [string, number][];
}

/**
 * Writes an approved restaurant to the database, open all day. The way owners and administrators
 * get there has its own test. Resolves to its slug.
 */
export async function addRestaurant({
  name,
  latitude,
  longitude,
  cuisine = 'south-indian',
  isOpen = true,
  dishes = [{ name: 'Masala dosa', foodType: 'veg', pricePaise: 12000 }],
}: {
  name: string;
  latitude: number;
  longitude: number;
  cuisine?: string;
  isOpen?: boolean;
  dishes?: TestDish[];
}): Promise<string> {
  const slug = name.toLowerCase().replaceAll(' ', '-');
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  const insert = async (sql: string, values: unknown[]): Promise<string> =>
    (await db.query<{ id: string }>(`${sql} RETURNING id`, values)).rows[0]!.id;
  try {
    await db.query('BEGIN');
    const owner = await insert('INSERT INTO users (email) VALUES ($1)', [uniqueEmail('owner')]);
    const restaurant = await insert(
      `INSERT INTO restaurants (owner_id, name, slug, status, fssai_number)
       VALUES ($1, $2, $3, 'approved', '12345678901234')`,
      [owner, name, slug],
    );
    await db.query(
      `INSERT INTO restaurant_cuisines (restaurant_id, cuisine_id)
       SELECT $1, id FROM cuisines WHERE slug = $2`,
      [restaurant, cuisine],
    );
    const branch = await insert(
      `INSERT INTO restaurant_branches (restaurant_id, name, phone, address_line, city, state,
         pincode, latitude, longitude, delivery_radius_meters)
       VALUES ($1, 'Main', '+919876543210', '1 Main Road', 'Kochi', 'Kerala', '682001', $2, $3, 5000)`,
      [restaurant, latitude, longitude],
    );
    if (isOpen) {
      await db.query(
        `INSERT INTO operating_hours (branch_id, day, opens_at, closes_at)
         SELECT $1, day, 0, 1440 FROM generate_series(0, 6) AS day`,
        [branch],
      );
    }
    const category = await insert(
      "INSERT INTO menu_categories (restaurant_id, name) VALUES ($1, 'Mains')",
      [restaurant],
    );
    for (const { variants = [], addons = [], isAvailable = true, ...dish } of dishes) {
      const item = await insert(
        `INSERT INTO food_items (restaurant_id, category_id, name, food_type, price_paise, is_available)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [restaurant, category, dish.name, dish.foodType, dish.pricePaise, isAvailable],
      );
      for (const [index, [option, paise]] of variants.entries()) {
        await insert(
          'INSERT INTO food_variants (food_item_id, name, price_delta_paise, sort_order) VALUES ($1, $2, $3, $4)',
          [item, option, paise, index],
        );
      }
      for (const [index, [option, paise]] of addons.entries()) {
        await insert(
          'INSERT INTO food_addons (food_item_id, name, price_paise, sort_order) VALUES ($1, $2, $3, $4)',
          [item, option, paise, index],
        );
      }
    }
    await db.query('COMMIT');
  } finally {
    await db.end();
  }
  return slug;
}

export function grantAdmin(email: string): void {
  execFileSync('pnpm', ['--filter', 'api', 'admin:grant', email], { stdio: 'pipe' });
}

/** Lands on the list of restaurants. */
export async function signInAsAdmin(page: Page) {
  const email = uniqueEmail('admin');
  const visitor = await page.context().browser()!.newContext();
  await register(await visitor.newPage(), CUSTOMER, 'Admin', email);
  await visitor.close();
  grantAdmin(email);
  await page.goto(`${ADMIN}/restaurants`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Restaurants' })).toBeVisible();
}

/** Follows a link of the admin app's menu, which a phone folds away. */
export async function openSection(page: Page, name: string): Promise<void> {
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const link = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name, exact: true });
  await expect(menu.or(link).first()).toBeVisible();
  if (await menu.isVisible()) await menu.click();
  await link.click();
}

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  // Not window.innerWidth: phones widen that to fit whatever overflows.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/** Writes a delivered order to the database, for what only customers with one can do. */
export const addDeliveredOrder = (email: string, slug: string) =>
  sql(
    `INSERT INTO orders (customer_id, branch_id, status, idempotency_key, restaurant_name,
       branch_name, contact_phone, unit, street, landmark, city, state, pincode, latitude, longitude,
       distance_meters, subtotal_paise, discount_paise, packaging_fee_paise, delivery_fee_paise,
       platform_fee_paise, food_tax_paise, service_tax_paise, total_paise, food_tax_basis_points,
       service_tax_basis_points, commission_basis_points, placed_at)
     SELECT u.id, b.id, 'delivered', gen_random_uuid(), r.name, b.name, '+919876543210', '1',
       'Main Road', '', 'Kochi', 'Kerala', '682001', b.latitude, b.longitude,
       0, 12000, 0, 0, 0, 0, 0, 0, 12000, 0, 0, 2000, now()
     FROM users u, restaurants r JOIN restaurant_branches b ON b.restaurant_id = r.id
     WHERE u.email = $1 AND r.slug = $2`,
    [email, slug],
  );

/** Runs one statement against the development database. */
export async function sql(statement: string, values: unknown[]): Promise<void> {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(statement, values);
  } finally {
    await db.end();
  }
}
