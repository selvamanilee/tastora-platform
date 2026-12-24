import { randomInt } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import {
  addRestaurant,
  ADMIN,
  clearLimits,
  CUSTOMER,
  expectNoSidewaysScroll,
  grantAdmin,
  PASSWORD,
  readCode,
  register,
  sql,
  uniqueEmail,
  uniquePhone,
} from './support';

/** An island in the Arabian Sea with a PIN code of its own, 682551. */
const ANDROTH = { latitude: 10.8153, longitude: 73.6815 };

test.beforeEach(clearLimits);

const addKitchen = async (name = `Lagoon Kitchen ${randomInt(1e6)}`) => ({
  name,
  slug: await addRestaurant({
    name,
    ...ANDROTH,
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

const menu = (slug: string) => `${CUSTOMER}/restaurants/${slug}`;
const total = (page: Page) =>
  page.getByRole('region', { name: 'Your bill' }).getByText(/^₹/).last();

async function fillAddress(page: Page, pincode = '682551') {
  await page.getByLabel('PIN code').fill(pincode);
  await page.getByLabel('Nearest area').selectOption({ index: 1 });
  await expect(page.getByLabel('State')).toHaveValue('Lakshadweep');
  await page.getByLabel('Flat, house or building').fill('Beach House 2');
  await page.getByLabel('Street and area').fill('Jetty Road');
  await page.getByRole('button', { name: 'Save address' }).click();
}

async function verifyPhone(page: Page) {
  const phone = uniquePhone();
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  await page.getByLabel('6-digit code').fill(await readCode(phone));
  await page.getByRole('button', { name: 'Save number' }).click();
  await expect(page.getByLabel('6-digit code')).toBeHidden();
}

test('a visitor picks a dish, signs up, and finds the same choice waiting', async ({ page }) => {
  const { slug } = await addKitchen();
  await page.goto(menu(slug));
  await page.getByRole('button', { name: 'Choose options: Tuna biryani' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tuna biryani' });
  await dialog.getByRole('radio', { name: /Large/ }).check();
  await dialog.getByRole('checkbox', { name: /Extra raita/ }).check();
  await dialog.getByRole('button', { name: 'One more: Tuna biryani' }).click();
  await dialog.getByRole('button', { name: 'Add to cart' }).click();

  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await page.getByRole('link', { name: 'Create an account with email' }).click();
  await expect(page).toHaveURL(/\/register\?next=/);
  await page.getByLabel('Name').fill('Asha');
  await page.getByLabel('Email').fill(uniqueEmail('asha'));
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(dialog.getByRole('radio', { name: /Large/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /Extra raita/ })).toBeChecked();
  await expect(dialog.getByRole('status')).toHaveText('₹660');
  await dialog.getByRole('button', { name: 'Add to cart' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('2 in your cart')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cart, 2 items' })).toBeVisible();
  await expect(page.getByRole('link', { name: /2 items, ₹660/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('a customer changes the cart, and it is still there after signing in again', async ({
  page,
}) => {
  const { slug, name } = await addKitchen();
  const email = uniqueEmail('asha');
  await register(page, CUSTOMER, 'Asha', email);
  await page.goto(`${CUSTOMER}/cart`);
  await expect(page.getByText('Your cart is empty.')).toBeVisible();

  await page.goto(menu(slug));
  await page.getByRole('button', { name: 'Add to cart: Coconut rice' }).click();
  await expect(page.getByText('1 in your cart')).toBeVisible();
  await page.getByRole('link', { name: 'Cart, 1 item' }).click();
  await page.getByRole('button', { name: 'One more: Coconut rice' }).click();
  await page.getByRole('button', { name: 'One more: Coconut rice' }).click();
  await expect(page.getByRole('region', { name: 'Summary' })).toContainText('₹300');
  await expectNoSidewaysScroll(page);

  await page.goto(`${CUSTOMER}/account`);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.goto(`${CUSTOMER}/cart`);
  await page.getByRole('button', { name: 'Use email and password' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Quantity: Coconut rice' })).toContainText('3');
  await page.getByRole('button', { name: 'Remove Coconut rice' }).click();
  await expect(page.getByText('Your cart is empty.')).toBeVisible();
});

test('food from another kitchen needs a new cart', async ({ page }) => {
  const [first, second] = [await addKitchen(), await addKitchen()];
  await register(page, CUSTOMER, 'Asha', uniqueEmail('asha'));
  await page.goto(menu(first.slug));
  await page.getByRole('button', { name: 'Add to cart: Coconut rice' }).click();
  await expect(page.getByText('1 in your cart')).toBeVisible();

  await page.goto(menu(second.slug));
  const add = page.getByRole('button', { name: 'Add to cart: Coconut rice' });
  await add.click();
  const dialog = page.getByRole('dialog', { name: 'Start a new cart?' });
  await expect(dialog).toContainText(first.name);
  await dialog.getByRole('button', { name: 'Keep my cart' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('1 in your cart')).toBeHidden();
  await add.click();
  await dialog.getByRole('button', { name: 'Empty it and add this' }).click();
  await expect(page.getByText('1 in your cart')).toBeVisible();
  await page.goto(`${CUSTOMER}/cart`);
  await expect(page.getByRole('heading', { name: second.name })).toBeVisible();
});

test('a customer checks out with an address, a phone number and a coupon', async ({ page }) => {
  const { slug, name } = await addKitchen();
  const code = `SEA${randomInt(1e9)}`;
  await sql(
    `INSERT INTO coupons (code, kind, value, min_subtotal_paise, starts_at)
     VALUES ($1, 'amount', 5000, 15000, now() - interval '1 hour')`,
    [code],
  );
  await register(page, CUSTOMER, 'Asha', uniqueEmail('asha'));
  await page.goto(menu(slug));
  const add = page.getByRole('button', { name: 'Add to cart: Coconut rice' });
  await add.click();
  await expect(page.getByText('1 in your cart')).toBeVisible();
  await add.click();
  await expect(page.getByText('2 in your cart')).toBeVisible();
  await page.getByRole('link', { name: 'Cart, 2 items' }).click();
  await page.getByRole('link', { name: 'Go to checkout' }).click();

  await expect(page.getByText('Add an address to see the full bill.')).toBeVisible();
  await page.getByRole('button', { name: 'Save address' }).click();
  await expect(page.getByText('Enter the flat, house or building.')).toBeVisible();
  // Another island: out of reach.
  await fillAddress(page, '682558');
  await expect(page.getByText(`${name} doesn’t deliver to this address.`)).toBeVisible();
  await page.getByRole('button', { name: 'Edit Home' }).click();
  await fillAddress(page);
  await expect(page.getByText('Add your mobile number to place the order.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Place order/ })).toBeHidden();
  await verifyPhone(page);
  await page.getByLabel('Delivery instructions').fill('Call from the jetty');

  const before = await total(page).textContent();
  const coupon = page.getByLabel('Coupon code');
  await coupon.fill('NOTREAL');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('This code isn’t valid.')).toBeVisible();
  await expect(total(page)).toHaveText(before!);
  await coupon.fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('− ₹50')).toBeVisible();
  await expect(total(page)).not.toHaveText(before!);
  await expectNoSidewaysScroll(page);

  const amount = await total(page).textContent();
  let orders = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/v1/checkout')) orders++;
  });
  await page.getByRole('button', { name: `Place order for ${amount}` }).dblclick();
  await expect(page).toHaveURL(/\/orders\//);
  expect(orders).toBe(1);
  await expect(page.getByRole('heading', { name: `Your order from ${name}` })).toBeVisible();
  await expect(page.getByText('Nothing has been charged')).toBeVisible();
  await expect(page.getByText('2 × Coconut rice')).toBeVisible();
  await expect(page.getByText('Call from the jetty')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Bill' })).toContainText(amount!);
  await expect(page.getByRole('link', { name: 'Cart', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('2 × Coconut rice')).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('checkout stops when the menu changes, and a lost answer makes no second order', async ({
  page,
}) => {
  const { slug } = await addKitchen();
  const email = uniqueEmail('asha');
  await register(page, CUSTOMER, 'Asha', email);
  await sql('UPDATE users SET phone = $1 WHERE email = $2', [`+91${uniquePhone()}`, email]);
  await page.goto(menu(slug));
  await page.getByRole('button', { name: 'Add to cart: Coconut rice' }).click();
  await expect(page.getByText('1 in your cart')).toBeVisible();
  await page.goto(`${CUSTOMER}/checkout`);
  await fillAddress(page);

  const place = page.getByRole('button', { name: /^Place order/ });
  const dish = `UPDATE food_items SET %s WHERE name = 'Coconut rice'
    AND restaurant_id = (SELECT id FROM restaurants WHERE slug = $1)`;
  await expect(place).toBeEnabled();
  await sql(dish.replace('%s', 'price_paise = 11000'), [slug]);
  const before = await place.textContent();
  await place.click();
  await expect(page.getByRole('alert').filter({ hasText: 'The total is now' })).toBeVisible();
  await expect(place).not.toHaveText(before!);

  await sql(dish.replace('%s', 'is_available = false'), [slug]);
  await place.click();
  await expect(page.getByText('Remove the dishes that can’t be ordered.').first()).toBeVisible();
  await expect(place).toBeHidden();
  await page.goto(`${CUSTOMER}/cart`);
  await expect(page.getByText('Sold out')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to checkout' })).toBeHidden();

  await sql(dish.replace('%s', 'is_available = true'), [slug]);
  await page.goto(`${CUSTOMER}/checkout`);
  const ids: string[] = [];
  // The order is made, but the first answer never arrives.
  await page.route('**/api/v1/checkout', async (route) => {
    const response = await route.fetch();
    ids.push(((await response.json()) as { id: string }).id);
    await (ids.length === 1 ? route.abort() : route.fulfill({ response }));
  });
  await place.click();
  await expect.poll(() => ids.length).toBe(1);
  await expect(page.getByRole('region', { name: 'Your bill' }).getByRole('alert')).toBeVisible();
  await place.click();
  await expect(page).toHaveURL(new RegExp(`/orders/${ids[0]}`));
  expect(new Set(ids).size).toBe(1);
});

test('an administrator makes a coupon and sets the charges', async ({ page }) => {
  const email = uniqueEmail('admin');
  await register(page, CUSTOMER, 'Admin', email);
  grantAdmin(email);
  await page.goto(`${ADMIN}/coupons`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();

  const code = `FEAST${randomInt(1e9)}`;
  await page.getByRole('button', { name: 'Create a coupon' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a coupon' });
  await dialog.getByLabel('Code').fill(code);
  await dialog.getByLabel('Discount', { exact: true }).fill('150');
  await dialog.getByRole('button', { name: 'Create coupon' }).click();
  await expect(dialog.getByText('Enter up to 100%.')).toBeVisible();
  await dialog.getByLabel('Discount', { exact: true }).fill('20');
  await dialog.getByLabel('Largest discount').fill('100');
  await dialog.getByLabel('Smallest order').fill('299');
  await dialog.getByRole('button', { name: 'Create coupon' }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('listitem').filter({ hasText: code });
  await expect(row).toContainText('20% off, up to ₹100, on food worth ₹299 or more');
  await row.getByRole('switch').click();
  await expect(row.getByRole('switch')).not.toBeChecked();
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: 'Charges' }).click();
  const fee = page.getByLabel('Platform fee', { exact: true });
  const current = await fee.inputValue();
  await fee.fill('lots');
  await page.getByRole('button', { name: 'Save charges' }).click();
  await expect(page.getByText('Enter an amount, or 0.')).toBeVisible();
  // Put back as it was, because other tests share these settings.
  await fee.fill(current);
  await page.getByRole('button', { name: 'Save charges' }).click();
  await expect(page.getByText('Charges saved')).toBeVisible();
  await expectNoSidewaysScroll(page);
});
