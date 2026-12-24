import { type Browser, expect, type Page, test } from '@playwright/test';
import { AGATHI, CHETLAT, openKitchen, payInCash, startOrder } from './ordering-support';
import {
  ADMIN,
  clearLimits,
  DELIVERY,
  expectNoSidewaysScroll,
  register,
  signInAsAdmin,
  sql,
  uniqueEmail,
  uniquePhone,
} from './support';

test.beforeEach(clearLimits);

const PDF = { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') };
/** Tastora looks for a partner every ten seconds, and pages look again as often. */
const SOON = { timeout: 25_000 };

/** A signed-in partner who is approved and stands somewhere. */
async function openRider(
  browser: Browser,
  at: { latitude: number; longitude: number },
): Promise<Page> {
  const context = await browser.newContext({
    ...test.info().project.use,
    geolocation: at,
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  const email = uniqueEmail('kiran');
  await register(page, DELIVERY, 'Kiran Shetty', email);
  await sql('UPDATE users SET phone = $1 WHERE email = $2', [`+91${uniquePhone()}`, email]);
  await sql(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT users.id, roles.id FROM users, roles
     WHERE email = $1 AND roles.name = 'delivery_partner'`,
    [email],
  );
  await sql(
    `INSERT INTO delivery_partners (user_id, status, vehicle, vehicle_number)
     SELECT id, 'approved', 'motorbike', 'KL07AB1234' FROM users WHERE email = $1`,
    [email],
  );
  await page.goto(DELIVERY);
  return page;
}

test('an order is offered, collected, followed and handed over', async ({ page, browser }) => {
  test.setTimeout(100_000);
  // Partners get the orders around them, so each project has an island to itself.
  const island = test.info().project.name === 'mobile' ? CHETLAT : AGATHI;
  const { kitchen } = await startOrder(page, island);
  await payInCash(page);
  const portal = await openKitchen(browser, kitchen);
  await portal.getByRole('button', { name: 'Accept' }).click();
  await portal.getByRole('button', { name: 'Start cooking' }).click();
  await portal.getByRole('button', { name: 'Mark as ready' }).click();

  const rider = await openRider(browser, island);
  await expect(rider.getByText('You’re offline')).toBeVisible();
  await rider.getByRole('button', { name: 'Go online' }).click();
  await expect(rider.getByText('Looking for an order near you.')).toBeVisible();
  const offer = rider.getByRole('article');
  await expect(offer).toContainText('seconds to answer', SOON);
  await expect(offer).toContainText(kitchen);
  await expect(offer).not.toContainText('Beach House 2');
  await expectNoSidewaysScroll(rider);
  await offer.getByRole('button', { name: 'Accept' }).click();

  await expect(offer).toContainText('Beach House 2');
  await expect(page.getByRole('heading', { name: 'Kiran will collect your food' })).toBeVisible(
    SOON,
  );
  await expect(portal.getByText(/Kiran is coming to collect this, on KL07AB1234/)).toBeVisible(
    SOON,
  );
  await expect(offer.getByRole('link', { name: 'Call the customer' })).toBeHidden();
  await offer.getByRole('button', { name: 'I have the food' }).click();

  await expect(offer.getByRole('link', { name: 'Call the customer' })).toBeVisible();
  await expect(offer).toContainText('in cash before you hand over the food');
  await expectNoSidewaysScroll(rider);
  const card = page.getByRole('region', { name: 'Kiran is bringing your food' });
  await expect(card).toContainText('away in a straight line', SOON);
  const code = /\d{4}/.exec(await card.getByText('Your delivery code').innerText())![0];
  // Two kilometres north.
  await rider.context().setGeolocation({ ...island, latitude: island.latitude + 2 / 111.2 });
  await expect(card).toContainText('2 km away', SOON);
  await expectNoSidewaysScroll(page);

  const field = offer.getByLabel('Customer’s delivery code');
  await field.fill(code === '0000' ? '1111' : '0000');
  await offer.getByRole('button', { name: 'Complete delivery' }).click();
  await expect(offer).toContainText('That isn’t the customer’s code');
  await field.fill(code);
  await offer.getByRole('button', { name: 'Complete delivery' }).click();
  await expect(rider.getByText(/^Delivered. You earned ₹35/)).toBeVisible();
  await expect(offer).toBeHidden();

  await expect(page.getByText(/Your food was delivered at/)).toBeVisible(SOON);
  await expect(page.getByText(/You paid ₹.* in cash/)).toBeVisible();
  await expect(card).toBeHidden();
  await rider.getByRole('link', { name: 'Earnings' }).click();
  await expect(rider.getByRole('row', { name: /^Today 1 ₹35/ })).toBeVisible();
  await expect(rider.getByRole('list', { name: 'Deliveries' })).toContainText(kitchen);
  await expectNoSidewaysScroll(rider);
  await rider.getByRole('link', { name: 'Work' }).click();
  await rider.getByRole('button', { name: 'Go offline' }).click();
  await expect(rider.getByText('You’re offline')).toBeVisible();
  await portal.getByRole('link', { name: 'Past orders' }).click();
  await expect(portal.getByRole('list', { name: 'Past orders' })).toContainText('Delivered');
  await Promise.all([portal, rider].map((other) => other.context().close()));
});

test('someone applies, sends documents and is approved', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const email = uniqueEmail('meena');
  await register(page, DELIVERY, 'Meena Pillai', email);
  await page.goto(DELIVERY);
  await page.getByLabel('Number plate').fill('12');
  await page.getByRole('button', { name: 'Start application' }).click();
  await expect(page.getByText('Enter the number on your plate')).toBeVisible();
  await page.getByLabel('Number plate').fill('kl 07 ab 1234');
  await page.getByRole('button', { name: 'Start application' }).click();

  await expect(page.getByRole('heading', { name: 'Your application' })).toBeVisible();
  for (const name of ['Photo ID', 'Driving licence', 'Vehicle registration']) {
    await page.getByLabel(name, { exact: true }).setInputFiles(PDF);
    await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Uploaded');
  }
  await expect(page.getByRole('link', { name: 'Go to your account' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await sql('UPDATE users SET phone = $1 WHERE email = $2', [`+91${uniquePhone()}`, email]);
  await page.reload();
  await page.getByRole('button', { name: 'Send application' }).click();
  await expect(page.getByText('In review')).toBeVisible();

  const context = await browser.newContext(test.info().project.use);
  const admin = await context.newPage();
  await signInAsAdmin(admin);
  await admin.goto(`${ADMIN}/delivery-partners`);
  await admin.getByLabel('Search by name, contact or number plate').fill(email);
  await expect(admin.getByText('1 delivery partner', { exact: true })).toBeVisible();
  await admin.getByRole('link', { name: 'Meena Pillai' }).click();
  await expect(admin.getByRole('button', { name: 'Approve partner' })).toBeDisabled();
  for (const name of ['Photo ID', 'Driving licence', 'Vehicle registration']) {
    await admin.getByRole('button', { name: `Verify ${name}` }).click();
    await expect(admin.getByRole('button', { name: `Verify ${name}` })).toBeHidden();
  }
  await expectNoSidewaysScroll(admin);
  await admin.getByRole('button', { name: 'Approve partner' }).click();
  await expect(admin.getByRole('button', { name: 'Suspend partner' })).toBeVisible();
  await context.close();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Go online' })).toBeVisible();
});

test('a partner whose browser hides their location is told what to do', async ({ browser }) => {
  const rider = await openRider(browser, AGATHI);
  await rider.context().clearPermissions();
  await rider.getByRole('button', { name: 'Go online' }).click();
  await expect(rider.getByText(/Your browser doesn’t let us see your location/)).toBeVisible();
  await rider.getByRole('button', { name: 'Go offline' }).click();
  await expect(rider.getByText(/Your browser doesn’t let us/)).toBeHidden();
  await rider.context().close();
});
