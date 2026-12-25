import { randomInt } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fillAddress, menu, verifyPhone } from './ordering-support';
import {
  ADMIN,
  clearLimits,
  CUSTOMER,
  DELIVERY,
  expectNoSidewaysScroll,
  openSection,
  PARTNER,
  PDF,
  register,
  signInAsAdmin,
  uniqueEmail,
} from './support';

test.beforeEach(clearLimits);

/** Islands that no other test uses, since partners get the orders around them. */
const ISLANDS = {
  desktop: { pincode: '682556', latitude: 11.2279, longitude: 72.7786 },
  mobile: { pincode: '682558', latitude: 11.4866, longitude: 73.0065 },
};
const SOON = { timeout: 25_000 };

/**
 * Everything Tastora is for, once, in all four apps. Other tests write what they need to the
 * database. This one does only what people can do, so it notices when two steps do not fit together.
 * Making the first administrator is the exception: that is a command.
 */
test('from two applications to a delivered, reviewed order', async ({ page, browser }) => {
  test.setTimeout(110_000);
  const { project } = test.info();
  const island = project.name === 'mobile' ? ISLANDS.mobile : ISLANDS.desktop;
  const kitchenName = `Coral Kitchen ${randomInt(1e9)}`;
  const kitchen = await visitor(browser);
  const rider = await visitor(browser);
  const admin = await visitor(browser);

  await test.step('a restaurant applies', async () => {
    await register(kitchen, PARTNER, 'Fathima', uniqueEmail('owner'));
    await kitchen.getByLabel('Restaurant name').fill(kitchenName);
    await kitchen.getByRole('checkbox', { name: 'South Indian' }).check();
    await kitchen.getByLabel('FSSAI licence number').fill('12345678901234');
    await kitchen.getByRole('button', { name: 'Register restaurant' }).click();

    await kitchen.getByRole('link', { name: 'Add a branch' }).click();
    await kitchen.getByLabel('Branch name').fill('Jetty');
    await kitchen.getByLabel('Phone').fill('9876543210');
    await kitchen.getByLabel('Street address').fill('1 Jetty Road');
    await kitchen.getByLabel('City').fill('Kadamat');
    await kitchen.getByLabel('State').fill('Lakshadweep');
    await kitchen.getByLabel('PIN code').fill(island.pincode);
    await kitchen.getByRole('button', { name: 'Use my current location' }).click();
    await expect(kitchen.getByLabel('Latitude')).not.toHaveValue('');
    await kitchen.getByLabel('Packaging charge').fill('10');
    await kitchen.getByRole('button', { name: 'Add branch' }).click();
    await kitchen.getByRole('button', { name: 'Add hours on Monday' }).click();
    await kitchen.getByLabel('Monday: opens').fill('00:00');
    await kitchen.getByLabel('Monday: closes').fill('23:59');
    await kitchen.getByRole('button', { name: 'Use Monday’s hours every day' }).click();
    await kitchen.getByRole('button', { name: 'Save hours' }).click();
    await expect(kitchen.getByText('Hours saved')).toBeVisible();

    await openSection(kitchen, 'Menu');
    await kitchen.getByRole('button', { name: 'Add a category' }).click();
    await kitchen.getByLabel('Category name').fill('Rice');
    await kitchen.getByRole('button', { name: 'Save category' }).click();
    await kitchen.getByRole('link', { name: 'Add an item to Rice' }).click();
    await kitchen.getByLabel('Item name').fill('Tuna rice');
    await kitchen.getByRole('radio', { name: 'Non-veg' }).check();
    await kitchen.getByLabel('Price', { exact: true }).fill('150');
    await kitchen.getByRole('button', { name: 'Add item' }).click();
    await expect(kitchen.getByRole('heading', { name: 'Tuna rice' })).toBeVisible();

    await openSection(kitchen, 'Details');
    for (const name of ['FSSAI licence', 'PAN card']) {
      await kitchen.getByLabel(name, { exact: true }).setInputFiles(PDF);
      await expect(kitchen.getByRole('button', { name: `Replace ${name}` })).toBeVisible();
    }
    await openSection(kitchen, 'Overview');
    await kitchen.getByRole('button', { name: 'Send for approval' }).click();
    await expect(kitchen.getByText('In review')).toBeVisible();
  });

  const riderEmail = uniqueEmail('kiran');
  await test.step('a delivery partner applies', async () => {
    await register(rider, DELIVERY, 'Kiran Shetty', riderEmail);
    await rider.goto(`${DELIVERY}/account`);
    await rider.getByRole('button', { name: 'Add a number' }).click();
    await verifyPhone(rider);
    await expect(rider.getByText(/^Codes sent to/)).toBeVisible();

    await rider.goto(DELIVERY);
    await rider.getByLabel('Number plate').fill('KL07AB1234');
    await rider.getByRole('button', { name: 'Start application' }).click();
    for (const name of ['Photo ID', 'Driving licence', 'Vehicle registration']) {
      await rider.getByLabel(name, { exact: true }).setInputFiles(PDF);
      await expect(rider.getByRole('listitem').filter({ hasText: name })).toContainText('Uploaded');
    }
    await rider.getByRole('button', { name: 'Send application' }).click();
    await expect(rider.getByText('In review')).toBeVisible();
  });

  await test.step('staff check and approve both', async () => {
    await signInAsAdmin(admin);
    await admin.getByLabel('Search by name, FSSAI number or owner').fill(kitchenName);
    await admin.getByRole('link', { name: kitchenName }).click();
    await verify(['FSSAI licence', 'PAN card']);
    await admin.getByRole('button', { name: 'Approve restaurant' }).click();
    await expect(admin.getByRole('button', { name: 'Suspend restaurant' })).toBeVisible();

    await admin.goto(`${ADMIN}/delivery-partners`);
    await admin.getByLabel('Search by name, contact or number plate').fill(riderEmail);
    await admin.getByRole('link', { name: 'Kiran Shetty' }).click();
    await verify(['Photo ID', 'Driving licence', 'Vehicle registration']);
    await admin.getByRole('button', { name: 'Approve partner' }).click();
    await expect(admin.getByRole('button', { name: 'Suspend partner' })).toBeVisible();

    async function verify(documents: string[]) {
      for (const name of documents) {
        const button = admin.getByRole('button', { name: `Verify ${name}` });
        await button.click();
        await expect(button).toBeHidden();
      }
    }
  });

  await test.step('a customer finds the restaurant, orders and pays', async () => {
    await register(page, CUSTOMER, 'Asha', uniqueEmail('asha'));
    await page.goto(`${CUSTOMER}/search?q=${encodeURIComponent(kitchenName)}`);
    await page.getByRole('link', { name: 'Restaurants', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: kitchenName }).click();
    await expect(page).toHaveURL(menu(kitchenName.toLowerCase().replaceAll(' ', '-')));
    await page.getByRole('button', { name: 'Add to cart: Tuna rice' }).click();
    await page.getByRole('link', { name: 'Cart, 1 item' }).click();
    await page.getByRole('link', { name: 'Go to checkout' }).click();
    await fillAddress(page, island.pincode);
    await verifyPhone(page);
    await page.getByRole('button', { name: /^Continue to pay/ }).click();
    await page.getByRole('button', { name: /^Pay ₹.* online$/ }).click();
    await page
      .getByRole('dialog', { name: 'Pretend payment' })
      .getByRole('button', { name: 'Pay' })
      .click();
    await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  });

  await test.step('the kitchen cooks it', async () => {
    await openSection(kitchen, 'Orders');
    await kitchen.getByRole('button', { name: 'Accept' }).click();
    await kitchen.getByRole('button', { name: 'Start cooking' }).click();
    await kitchen.getByRole('button', { name: 'Mark as ready' }).click();
    await expect(page.getByText('Your food is packed and waiting')).toBeVisible(SOON);
  });

  await test.step('the partner brings it', async () => {
    await rider.goto(DELIVERY);
    await rider.getByRole('button', { name: 'Go online' }).click();
    const job = rider.getByRole('article');
    await expect(job).toContainText(kitchenName, SOON);
    await job.getByRole('button', { name: 'Accept' }).click();
    await job.getByRole('button', { name: 'I have the food' }).click();
    const card = page.getByRole('region', { name: 'Kiran is bringing your food' });
    const code = /\d{4}/.exec(await card.getByText('Your delivery code').innerText(SOON))![0];
    await job.getByLabel('Customer’s delivery code').fill(code);
    await job.getByRole('button', { name: 'Complete delivery' }).click();
    await expect(rider.getByText(/^Delivered. You earned ₹/)).toBeVisible();
    await expect(page.getByText(/Your food was delivered at/)).toBeVisible(SOON);
    await rider.getByRole('button', { name: 'Go offline' }).click();
    await expect(rider.getByText('You’re offline')).toBeVisible();
  });

  await test.step('everyone sees how it ended', async () => {
    await page.goto(menu(kitchenName.toLowerCase().replaceAll(' ', '-')));
    await page.locator('label', { hasText: '5, ' }).click();
    await page.getByLabel('What should others know?').fill('Still hot.');
    await page.getByRole('button', { name: 'Save review' }).click();
    await expect(page.getByRole('link', { name: 'Rated 5.0 from 1 review' })).toBeVisible();

    // 80% of the food's ₹150, and the ₹10 for packaging.
    await openSection(kitchen, 'Settlements');
    await expect(kitchen.getByText('₹130 earned since your last settlement')).toBeVisible();

    await openSection(admin, 'Orders');
    await admin.getByLabel('Search', { exact: false }).first().fill(kitchenName);
    await admin.getByLabel('Status').selectOption('');
    await expect(admin.getByRole('row').filter({ hasText: kitchenName })).toContainText(
      'Delivered',
    );
    for (const screen of [page, kitchen, rider, admin]) await expectNoSidewaysScroll(screen);
  });
  await Promise.all([kitchen, rider, admin].map((other) => other.context().close()));

  async function visitor(from: Browser): Promise<Page> {
    const context = await from.newContext({
      ...project.use,
      geolocation: island,
      permissions: ['geolocation'],
    });
    return context.newPage();
  }
});
