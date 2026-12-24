import { randomInt } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import {
  addRestaurant,
  clearLimits,
  CUSTOMER,
  expectNoSidewaysScroll,
  readCode,
  register,
  uniqueEmail,
  uniquePhone,
} from './support';

/** Each test cooks in its own spot in the Arabian Sea, away from every other restaurant. */
const quietSpot = () => ({
  latitude: Number((9 + randomInt(5000) / 1000).toFixed(3)),
  longitude: Number((69 + randomInt(3000) / 1000).toFixed(3)),
});

test.beforeEach(clearLimits);

async function deliverTo(page: Page, point: { latitude: number; longitude: number }) {
  await page.addInitScript(
    (value) => {
      if (!localStorage.getItem('tastora.location'))
        localStorage.setItem('tastora.location', value);
    },
    JSON.stringify({ ...point, label: 'Test Nagar' }),
  );
}

const card = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });

test('a visitor types an area, and the choice is kept', async ({ page }) => {
  await page.goto(CUSTOMER);
  await page.getByLabel('Or type your area or PIN code').fill('koramangala beng');
  await page.getByRole('list', { name: 'Areas' }).getByRole('button').first().click();
  await expect(page.getByRole('heading', { name: /^Delivered to Koramangala/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Delivered to Koramangala/ })).toBeVisible();

  await page.getByRole('button', { name: /^Delivering to/ }).click();
  await page.getByLabel('Or type your area or PIN code').fill('600004');
  await page
    .getByRole('button', { name: /Mylapore/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Delivered to Mylapore' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expectNoSidewaysScroll(page);
});

test('a visitor shares the device’s location, or is told what to do instead', async ({
  page,
  context,
}) => {
  await page.goto(CUSTOMER);
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'type your area' })).toBeVisible();

  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 12.92712345, longitude: 77.62712345 });
  const sent = page.waitForRequest('**/places/nearest*');
  await page.getByRole('button', { name: 'Use my current location' }).click();
  // Never more exact than about 100 m.
  expect((await sent).url()).toContain('latitude=12.927&longitude=77.627');
  await expect(page.getByRole('heading', { name: /^Delivered to/ })).toBeVisible();
});

test('a visitor filters and sorts the restaurants that deliver', async ({ page }) => {
  const spot = quietSpot();
  const tag = randomInt(1e6);
  const [veg, grill] = [`Green Leaf ${tag}`, `Grill House ${tag}`];
  await addRestaurant({
    name: veg,
    ...spot,
    cuisine: 'south-indian',
    dishes: [{ name: 'Idli', foodType: 'veg', pricePaise: 5000 }],
  });
  await addRestaurant({
    name: grill,
    latitude: spot.latitude + 0.01,
    longitude: spot.longitude,
    cuisine: 'kebabs',
    isOpen: false,
    dishes: [{ name: 'Seekh kebab', foodType: 'non_veg', pricePaise: 30000 }],
  });
  await addRestaurant({ name: `Too far ${tag}`, ...spot, latitude: spot.latitude + 0.2 });
  await deliverTo(page, spot);
  await page.goto(CUSTOMER);

  const cards = page.getByRole('main').getByRole('heading', { level: 3 });
  await expect(cards).toHaveText([veg, grill]);
  await expect(card(page, grill)).toContainText('Closed now');
  await expect(card(page, veg)).toContainText('Pure veg');

  await page.getByRole('button', { name: 'Kebabs' }).click();
  await expect(cards).toHaveText([grill]);
  // The filter is in the address, so it survives a reload.
  await page.reload();
  await expect(cards).toHaveText([grill]);
  await page.getByRole('button', { name: 'Open now' }).click();
  await expect(page.getByText('No restaurants match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(cards).toHaveText([veg, grill]);
  await page.getByLabel('Sort by').selectOption('Highest prices first');
  await expect(page).toHaveURL(/sort=price_high/);
  await expectNoSidewaysScroll(page);
});

test('a visitor searches for a dish and tries its options', async ({ page }) => {
  const spot = quietSpot();
  const name = `Paradise ${randomInt(1e6)}`;
  await addRestaurant({
    name,
    ...spot,
    dishes: [
      {
        name: 'Chicken biryani',
        foodType: 'non_veg',
        pricePaise: 24000,
        variants: [
          ['Regular', 0],
          ['Large', 6050],
        ],
        addons: [['Extra raita', 3000]],
      },
      { name: 'Veg pulao', foodType: 'veg', pricePaise: 15000, isAvailable: false },
    ],
  });
  await deliverTo(page, spot);
  await page.goto(CUSTOMER);

  const box = page.getByRole('combobox', { name: 'Search for a dish or restaurant' });
  await box.fill('chicken');
  await expect(page.getByRole('option', { name: /Chicken biryani/ })).toBeVisible();
  await box.press('ArrowDown');
  await expect(page.getByRole('listbox').getByRole('option', { selected: true })).toContainText(
    'Chicken biryani',
  );
  await box.press('Enter');
  await expect(page).toHaveURL(/\/search\?q=Chicken/);

  // Spelled wrong, and still found.
  await box.fill('chiken briyani');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 dish' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'Chicken biryani' }).click();

  const dialog = page.getByRole('dialog', { name: 'Chicken biryani' });
  await expect(dialog.getByRole('status')).toHaveText('₹240');
  await dialog.getByRole('radio', { name: /Large/ }).check();
  await dialog.getByRole('checkbox', { name: /Extra raita/ }).check();
  await expect(dialog.getByRole('status')).toHaveText('₹330.50');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText('Delivers to Test Nagar')).toBeVisible();
  await expect(page.getByText('Sold out')).toBeVisible();
  await page.getByRole('button', { name: 'Veg only' }).click();
  await expect(page.getByText('Chicken biryani')).toBeHidden();
  await expect(page.getByText('Veg pulao')).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('a search with no answer says what to try', async ({ page }) => {
  await deliverTo(page, quietSpot());
  await page.goto(`${CUSTOMER}/search?q=dosa`);
  await expect(page.getByText('No dishes match your search.')).toBeVisible();
  await page.getByRole('link', { name: 'Restaurants', exact: true }).click();
  await expect(page.getByText('No restaurants match your search.')).toBeVisible();
  await page.goto(`${CUSTOMER}/restaurants/no-such-kitchen`);
  await expect(
    page.getByRole('heading', { name: 'This restaurant isn’t on Tastora' }),
  ).toBeVisible();
});

test('the list recovers when the API comes back', async ({ page }) => {
  const spot = quietSpot();
  const name = `Steady ${randomInt(1e6)}`;
  await addRestaurant({ name, ...spot });
  await deliverTo(page, spot);
  await page.route('**/api/v1/restaurants?*', (route) => route.abort());
  await page.goto(CUSTOMER);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('can’t reach Tastora', {
    timeout: 15_000,
  });
  await page.unroute('**/api/v1/restaurants?*');
  await page.getByRole('button', { name: 'Load again' }).click();
  await expect(card(page, name)).toBeVisible();
});

test('a customer keeps a favourite and writes a review', async ({ page }) => {
  test.setTimeout(30_000);
  const spot = quietSpot();
  const name = `Annapurna ${randomInt(1e6)}`;
  const slug = await addRestaurant({ name, ...spot });
  await deliverTo(page, spot);
  await register(page, CUSTOMER, 'Meera Iyer', uniqueEmail('meera'));

  const heart = page.getByRole('button', { name: `Favourite: ${name}` });
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Favourites' }).click();
  await card(page, name).getByRole('link').click();

  await page.getByRole('link', { name: 'Add a mobile number' }).click();
  await page.getByRole('button', { name: 'Add a number' }).click();
  const phone = uniquePhone();
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  await page.getByLabel('6-digit code').fill(await readCode(phone));
  await page.getByRole('button', { name: 'Save number' }).click();
  await expect(page.getByText('Codes sent to')).toBeVisible();

  await page.goto(`${CUSTOMER}/restaurants/${slug}`);
  await page.getByRole('button', { name: 'Save review' }).click();
  await expect(page.getByText('Choose a rating.')).toBeVisible();
  await page.locator('label', { hasText: '4, Good' }).click();
  await page.getByLabel('What should others know?').fill('Crisp dosa, quick delivery.');
  await page.getByRole('button', { name: 'Save review' }).click();

  const reviews = page.getByRole('region', { name: 'Reviews' });
  await expect(reviews.getByRole('listitem')).toContainText('Meera');
  await expect(reviews.getByRole('listitem')).not.toContainText('Iyer');
  await expect(page.getByRole('link', { name: 'Rated 4.0 from 1 review' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'Remove review' }).click();
  await expect(reviews.getByText('Nobody has reviewed this restaurant yet.')).toBeVisible();
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await page.goto(`${CUSTOMER}/favourites`);
  await expect(page.getByText('You have no favourites yet.')).toBeVisible();
});

test('a visitor is asked to sign in, then returns to the restaurant', async ({ page }) => {
  const slug = await addRestaurant({ name: `Return ${randomInt(1e6)}`, ...quietSpot() });
  await page.goto(`${CUSTOMER}/restaurants/${slug}`);
  await expect(page.getByRole('button', { name: 'Check if it delivers to you' })).toBeVisible();
  await page.getByRole('button', { name: /^Favourite/ }).click();
  await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=%2Frestaurants%2F${slug}`));
});
