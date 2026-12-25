import { randomInt } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  addRestaurant,
  CUSTOMER,
  PARTNER,
  readCode,
  register,
  sql,
  uniqueEmail,
  uniquePhone,
} from './support';

/** Islands in the Arabian Sea, each with a PIN code of its own. */
export const ANDROTH = { pincode: '682551', latitude: 10.8153, longitude: 73.6815 };
export const AGATHI = { pincode: '682553', latitude: 10.8641, longitude: 72.1982 };
export const CHETLAT = { pincode: '682554', latitude: 11.6914, longitude: 72.7111 };

export const addKitchen = async (
  name = `Lagoon Kitchen ${randomInt(1e6)}`,
  { latitude, longitude } = ANDROTH,
) => ({
  name,
  slug: await addRestaurant({
    name,
    latitude,
    longitude,
    dishes: [
      {
        name: 'Tuna biryani',
        foodType: 'non_veg',
        pricePaise: 24000,
        variants: [
          ['Regular', 0],
          ['Large', 6000],
        ],
        addons: [['Extra raita', 3000]],
      },
      { name: 'Coconut rice', foodType: 'veg', pricePaise: 10000 },
    ],
  }),
});

export const menu = (slug: string) => `${CUSTOMER}/restaurants/${slug}`;
export async function fillAddress(page: Page, pincode = '682551') {
  await page.getByLabel('PIN code').fill(pincode);
  await page.getByLabel('Nearest area').selectOption({ index: 1 });
  await expect(page.getByLabel('State')).toHaveValue('Lakshadweep');
  await page.getByLabel('Flat, house or building').fill('Beach House 2');
  await page.getByLabel('Street and area').fill('Jetty Road');
  await page.getByRole('button', { name: 'Save address' }).click();
}

/** A new customer with a saved order that waits for payment. Leaves the order open. */
export async function startOrder(
  page: Page,
  island = ANDROTH,
): Promise<{ email: string; kitchen: string }> {
  const { slug, name } = await addKitchen(undefined, island);
  const email = uniqueEmail('asha');
  await register(page, CUSTOMER, 'Asha', email);
  await sql('UPDATE users SET phone = $1 WHERE email = $2', [`+91${uniquePhone()}`, email]);
  await page.goto(menu(slug));
  await page.getByRole('button', { name: 'Add to cart: Coconut rice' }).click();
  await expect(page.getByText('1 in your cart')).toBeVisible();
  await page.goto(`${CUSTOMER}/checkout`);
  await fillAddress(page, island.pincode);
  await page.getByRole('button', { name: /^Continue to pay/ }).click();
  await expect(page.getByRole('heading', { name: `Your order from ${name}` })).toBeVisible();
  return { email, kitchen: name };
}

/** Signs a new owner in to the partner portal, and gives them the restaurant. */
export async function openKitchen(browser: Browser, restaurant: string): Promise<Page> {
  // The same size of screen as the customer's.
  const context = await browser.newContext(test.info().project.use);
  const page = await context.newPage();
  const email = uniqueEmail('owner');
  await register(page, PARTNER, 'Ravi', email);
  await sql(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT users.id, roles.id FROM users, roles
     WHERE email = $1 AND roles.name = 'restaurant_owner' ON CONFLICT DO NOTHING`,
    [email],
  );
  await sql(
    'UPDATE restaurants SET owner_id = (SELECT id FROM users WHERE email = $1) WHERE name = $2',
    [email, restaurant],
  );
  await page.goto(`${PARTNER}/orders`);
  return page;
}

export const payInCash = (page: Page) =>
  page.getByRole('button', { name: 'Pay in cash on delivery' }).click();

export async function verifyPhone(page: Page) {
  const phone = uniquePhone();
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  await page.getByLabel('6-digit code').fill(await readCode(phone));
  await page.getByRole('button', { name: 'Save number' }).click();
  await expect(page.getByLabel('6-digit code')).toBeHidden();
}
