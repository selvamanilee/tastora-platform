import { randomInt } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import {
  ADMIN,
  clearLimits,
  expectNoSidewaysScroll,
  grantAdmin,
  PARTNER,
  PASSWORD,
  register,
  uniqueEmail,
} from './support';

const API = 'http://localhost:3001/api/v1';
const PDF = { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') };
// A 1×1 PNG.
const PNG = {
  name: 'dosa.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
};

test.beforeEach(clearLimits);

async function registerRestaurant(page: Page, name: string) {
  await register(page, PARTNER, 'Owner', uniqueEmail('owner'));
  await expect(page.getByRole('heading', { name: 'Register your restaurant' })).toBeVisible();
  await page.getByLabel('Restaurant name').fill(name);
  await page.getByRole('checkbox', { name: 'South Indian' }).check();
  await page.getByLabel('FSSAI licence number').fill('12345678901234');
  await page.getByRole('button', { name: 'Register restaurant' }).click();
  await expect(page.getByRole('heading', { name: '4 steps left' })).toBeVisible();
}

const openSection = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

async function signInAsAdmin(page: Page) {
  const email = uniqueEmail('admin');
  const visitor = await page.context().browser()!.newContext();
  await register(await visitor.newPage(), 'http://localhost:3000', 'Admin', email);
  await visitor.close();
  grantAdmin(email);
  await page.goto(`${ADMIN}/restaurants`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('a restaurant goes from registration to approval', async ({ page, browser, request }) => {
  test.setTimeout(60_000);
  const name = `Annapurna ${randomInt(1e6)}`;
  const slug = name.toLowerCase().replace(' ', '-');
  const publicStatus = async () => (await request.get(`${API}/restaurants/${slug}`)).status();
  await registerRestaurant(page, name);
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: 'Add a branch' }).click();
  await page.getByLabel('Branch name').fill('Indiranagar');
  await page.getByLabel('Phone').fill('9876543210');
  await page.getByLabel('Street address').fill('12, 100 Feet Road');
  await page.getByLabel('City').fill('Bengaluru');
  await page.getByLabel('State').fill('Karnataka');
  await page.getByLabel('PIN code').fill('560038');
  await page.context().grantPermissions(['geolocation'], { origin: PARTNER });
  await page.context().setGeolocation({ latitude: 12.9719, longitude: 77.6412 });
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByLabel('Latitude')).toHaveValue('12.971900');
  await expectNoSidewaysScroll(page);
  await page.getByLabel('Packaging charge').fill('20.50');
  await page.getByRole('button', { name: 'Add branch' }).click();
  await expect(page.getByRole('button', { name: 'Add hours on Monday' })).toBeVisible();
  await expect(page.getByLabel('Packaging charge')).toHaveValue('20.50');

  await page.getByRole('button', { name: 'Add hours on Monday' }).click();
  await page.getByLabel('Monday: opens').fill('11:00');
  await page.getByLabel('Monday: closes').fill('00:30');
  await page.getByRole('button', { name: 'Use Monday’s hours every day' }).click();
  await expect(page.getByLabel('Sunday: closes')).toHaveValue('00:30');
  await page.getByRole('button', { name: 'Save hours' }).click();
  await expect(page.getByText('Hours saved')).toBeVisible();
  await page.getByLabel('Date').fill('2027-01-26');
  await page.getByRole('button', { name: 'Add date' }).click();
  await expect(page.getByText('26 January 2027')).toBeVisible();
  await expectNoSidewaysScroll(page);

  await openSection(page, 'Menu');
  await page.getByRole('button', { name: 'Add a category' }).click();
  await page.getByLabel('Category name').fill('Dosa');
  await page.getByRole('button', { name: 'Save category' }).click();
  await page.getByRole('link', { name: 'Add an item to Dosa' }).click();
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByText('Choose veg, egg or non-veg.')).toBeVisible();
  await page.getByLabel('Item name').fill('Masala dosa');
  await page.getByRole('radio', { name: 'Veg', exact: true }).check();
  await page.getByLabel('Price', { exact: true }).fill('120.50');
  await page.getByRole('button', { name: 'Add a variant' }).click();
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByText('Enter a name.')).toBeVisible();
  await page.getByLabel('Name of variant 1').fill('Ghee roast');
  await page.getByLabel('Adds to price, variant 1').fill('30');
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByRole('heading', { name: 'Masala dosa' })).toBeVisible();
  await page.getByLabel('Picture: Masala dosa').setInputFiles(PNG);
  const picture = page.getByRole('img', { name: 'Masala dosa' });
  await expect(picture).toBeVisible();
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'Back to menu' }).click();
  await expect(page.getByText('₹120.50, 1 variant', { exact: false })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await openSection(page, 'Details');
  await page.getByLabel('FSSAI licence', { exact: true }).setInputFiles(PDF);
  await expect(page.getByRole('button', { name: 'Replace FSSAI licence' })).toBeVisible();
  await page.getByLabel('PAN card', { exact: true }).setInputFiles(PDF);
  await expect(page.getByRole('button', { name: 'Replace PAN card' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await openSection(page, 'Overview');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByText('In review')).toBeVisible();
  expect(await publicStatus()).toBe(404);

  const staff = await browser.newContext({ viewport: page.viewportSize() });
  const desk = await staff.newPage();
  await signInAsAdmin(desk);
  await desk.getByLabel('Search by name, FSSAI number or owner').fill(name);
  await expect(desk.getByText('1 restaurant', { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(desk);
  await desk.getByRole('link', { name }).click();
  await expect(desk.getByRole('button', { name: 'Approve restaurant' })).toBeDisabled();

  const download = desk.waitForEvent('download');
  await desk.getByRole('button', { name: 'Download PAN card' }).click();
  expect((await download).suggestedFilename()).toBe('scan.pdf');

  // Sent back once, with a reason the owner can act on.
  await desk.getByRole('button', { name: 'Reject PAN card' }).click();
  await desk.getByLabel('Reason').fill('The scan is blurred.');
  await desk.getByRole('button', { name: 'Reject document' }).click();
  await desk.getByRole('button', { name: 'Send back' }).click();
  await desk.getByLabel('Reason').fill('Please replace the PAN card.');
  await desk.getByRole('dialog').getByRole('button', { name: 'Send back' }).click();
  await expect(desk.getByText('Sent back')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Please replace the PAN card.')).toBeVisible();
  await page.getByRole('link', { name: 'Upload your documents' }).click();
  await expect(page.getByText('The scan is blurred.')).toBeVisible();
  await page.getByLabel('PAN card', { exact: true }).setInputFiles(PDF);
  await expect(page.getByText('The scan is blurred.')).toBeHidden();
  await openSection(page, 'Overview');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByText('In review')).toBeVisible();

  await desk.reload();
  await desk.getByRole('button', { name: 'Verify PAN card' }).click();
  await desk.getByRole('button', { name: 'Verify FSSAI licence' }).click();
  await desk.getByRole('button', { name: 'Approve restaurant' }).click();
  await expect(desk.getByRole('button', { name: 'Suspend restaurant' })).toBeVisible();
  await expectNoSidewaysScroll(desk);
  await staff.close();
  expect(await publicStatus()).toBe(200);

  // Sold out at one branch, then everywhere.
  const available = async () => {
    const { branches } = await (await request.get(`${API}/restaurants/${slug}`)).json();
    const menu = await request.get(`${API}/restaurants/${slug}/menu?branchId=${branches[0].id}`);
    return (await menu.json())[0].items[0].isAvailable;
  };
  expect(await available()).toBe(true);
  await openSection(page, 'Branches');
  await page.getByRole('link', { name: 'Indiranagar' }).click();
  await page.getByRole('switch', { name: 'Masala dosa available at Indiranagar' }).click();
  await expect(page.getByText('Sold out', { exact: true })).toBeVisible();
  expect(await available()).toBe(false);
});

test('someone without a restaurant is taken to registration', async ({ page }) => {
  await register(page, PARTNER, 'Asha', uniqueEmail('asha'));
  await page.goto(`${PARTNER}/menu`);
  await expect(page.getByRole('heading', { name: 'Register your restaurant' })).toBeVisible();
  await page.getByRole('button', { name: 'Register restaurant' }).click();
  await expect(page.getByText('Choose at least one cuisine.')).toBeVisible();
  await expect(page.getByLabel('Restaurant name')).toBeFocused();
});

test('an administrator adds and hides a cuisine', async ({ page, request }) => {
  const name = `Test ${randomInt(1e9)}`;
  const listed = async () =>
    (await (await request.get(`${API}/cuisines`)).json()).some(
      (c: { name: string }) => c.name === name,
    );
  await signInAsAdmin(page);
  await openSection(page, 'Cuisines');
  await page.getByRole('button', { name: 'Add a cuisine' }).click();
  await page.getByLabel('Cuisine name').fill(name);
  await page.getByRole('button', { name: 'Save cuisine' }).click();
  await expect(page.getByRole('switch', { name: `Show ${name}` })).toBeChecked();
  expect(await listed()).toBe(true);
  await page.getByRole('switch', { name: `Show ${name}` }).click();
  await expect(page.getByRole('switch', { name: `Show ${name}` })).not.toBeChecked();
  expect(await listed()).toBe(false);
  await expectNoSidewaysScroll(page);
});
