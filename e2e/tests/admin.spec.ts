import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addKitchen, openKitchen, payInCash, startOrder } from './ordering-support';
import {
  addDeliveredOrder,
  ADMIN,
  clearLimits,
  CUSTOMER,
  expectNoSidewaysScroll,
  openSection,
  PASSWORD,
  register,
  signInAsAdmin,
  sql,
  uniqueEmail,
} from './support';

test.beforeEach(clearLimits);

async function openAdmin(browser: Browser): Promise<Page> {
  const context = await browser.newContext(test.info().project.use);
  const page = await context.newPage();
  await signInAsAdmin(page);
  return page;
}

/** An order delivered and paid for two days ago, with the commission that delivering records. */
async function addEarning(email: string, slug: string): Promise<void> {
  await addDeliveredOrder(email, slug);
  await sql(
    `UPDATE orders SET placed_at = now() - interval '2 days 40 minutes'
     WHERE customer_id = (SELECT id FROM users WHERE email = $1)`,
    [email],
  );
  await sql(
    `INSERT INTO payments (order_id, provider, status, amount_paise, paid_at, updated_at)
     SELECT o.id, 'cash', 'paid', o.total_paise, now() - interval '2 days', now()
     FROM orders o JOIN users u ON u.id = o.customer_id WHERE u.email = $1`,
    [email],
  );
  await sql(
    `INSERT INTO commissions (order_id, restaurant_id, food_paise, packaging_fee_paise,
       commission_rate, commission_amount, earning_paise, completed_at)
     SELECT o.id, b.restaurant_id, 12000, 0, 2000, 2400, 9600, now() - interval '2 days'
     FROM orders o JOIN restaurant_branches b ON b.id = o.branch_id
       JOIN users u ON u.id = o.customer_id
     WHERE u.email = $1`,
    [email],
  );
}

test('support answers a customer and cancels the order', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const subject = `Wrong address ${randomInt(1e9)}`;
  await startOrder(page);
  await payInCash(page);
  await expect(page.getByText(/to accept your order/)).toBeVisible();
  const orderPage = page.url();
  await page.getByRole('link', { name: 'Get help with this order' }).click();
  await expect(page.getByText(/^About order/)).toBeVisible();
  await expect(page.getByLabel('What is it about?')).toHaveValue('order');
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(page.getByText('Say in a few words what it’s about.')).toBeVisible();
  await page.getByLabel('In a few words').fill(subject);
  await page.getByLabel('What happened?').fill('I moved last week. Please stop it.');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(page.getByRole('heading', { name: subject })).toBeVisible();
  await expect(page.getByText('We’ll answer here.')).toBeVisible();

  const admin = await openAdmin(browser);
  await openSection(admin, 'Support');
  await admin.getByLabel('Search', { exact: true }).fill(subject);
  await admin.getByRole('link', { name: subject }).click();
  await admin.getByRole('button', { name: 'Take this question' }).click();
  await expect(admin.getByRole('button', { name: 'Leave it to someone else' })).toBeVisible();
  await admin.getByRole('checkbox', { name: 'Keep it between staff' }).check();
  await admin.getByLabel('Note for staff').fill('Called them, it’s true.');
  await admin.getByRole('button', { name: 'Save note' }).click();
  await expect(admin.getByText('Admin, note for staff')).toBeVisible();
  await expectNoSidewaysScroll(admin);
  const question = admin.url();

  await admin.getByRole('link', { name: /^Order / }).click();
  await admin.getByRole('button', { name: 'Cancel order' }).click();
  const dialog = admin.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Reason' })).toBeFocused();
  await dialog.getByRole('textbox', { name: 'Reason' }).fill('The customer moved');
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(dialog).toBeHidden();
  await expect(admin.getByText('By Tastora staff')).toBeVisible();
  await expect(admin.getByRole('button', { name: 'Cancel order' })).toBeHidden();
  await expectNoSidewaysScroll(admin);

  await admin.goto(question);
  await admin.getByLabel('Answer', { exact: true }).fill('We’ve cancelled it for you.');
  await admin.getByRole('button', { name: 'Send answer' }).click();
  await expect(admin.getByText('We’ve cancelled it for you.')).toBeVisible();

  await page.reload();
  await expect(page.getByText('We’ve cancelled it for you.')).toBeVisible();
  await expect(page.getByText('Called them')).toBeHidden();
  await page.goto(orderPage);
  await expect(page.getByText('Tastora support cancelled this order.')).toBeVisible();

  await openSection(admin, 'Audit log');
  await admin.getByLabel('About').selectOption('order');
  await expect(
    admin.getByRole('row').filter({ hasText: 'The customer moved' }).first(),
  ).toBeVisible();
  await expectNoSidewaysScroll(admin);
  await admin.context().close();
});

test('a restaurant’s earnings are adjusted, settled and paid', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const { name, slug } = await addKitchen(`Settled Kitchen ${randomInt(1e9)}`);
  const email = uniqueEmail('asha');
  await register(page, CUSTOMER, 'Asha', email);
  await addEarning(email, slug);
  const portal = await openKitchen(browser, name);
  await openSection(portal, 'Settlements');
  await expect(portal.getByText('₹96 earned since your last settlement')).toBeVisible();

  const admin = await openAdmin(browser);
  await admin.getByLabel('Status').selectOption('');
  await admin.getByLabel('Search by name').fill(name);
  await admin.getByRole('link', { name }).click();
  await admin.getByRole('button', { name: 'Adjust what it earns' }).click();
  const dialog = admin.getByRole('dialog');
  await dialog.getByLabel('Which way?').selectOption({ label: 'Tastora pays the restaurant less' });
  await dialog.getByLabel('Amount').fill('6');
  await dialog.getByLabel('Why?').fill('Missing raita');
  await dialog.getByRole('button', { name: 'Save adjustment' }).click();
  await expect(dialog).toBeHidden();
  // That one waits for a settlement that covers today. This one is old enough.
  await sql(
    `INSERT INTO restaurant_adjustments (id, restaurant_id, amount_paise, note, created_by_id,
       created_at)
     SELECT gen_random_uuid(), r.id, -600, 'Missing pickle', u.id, now() - interval '2 days'
     FROM restaurants r, users u WHERE r.name = $1 AND u.email = $2`,
    [name, email],
  );

  await openSection(admin, 'Settlements');
  await admin.getByRole('link', { name: 'See what’s owed' }).click();
  const row = admin.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('₹90');
  // Other tests have restaurants of their own.
  for (const box of await admin.getByRole('checkbox').all()) await box.setChecked(false);
  await expect(admin.getByRole('button', { name: 'Create settlements' })).toBeDisabled();
  await row.getByRole('checkbox').check();
  await expect(admin.getByText('₹90 to 1 restaurant')).toBeVisible();
  await expectNoSidewaysScroll(admin);
  await admin.getByRole('button', { name: 'Create settlements' }).click();
  await admin.getByLabel('Search', { exact: true }).fill(name);
  await expect(admin.getByText('1 settlement', { exact: true })).toBeVisible();
  await admin.getByRole('link', { name }).click();
  await expect(admin.getByText('Missing pickle')).toBeVisible();
  await expect(admin.getByText('Missing raita')).toBeHidden();
  await admin.getByRole('button', { name: 'Mark as paid' }).click();
  await dialog.getByLabel('Bank reference').fill('UTR12345');
  await dialog.getByRole('button', { name: 'Mark as paid' }).click();
  await expect(admin.getByText(/bank reference UTR12345/)).toBeVisible();
  await expectNoSidewaysScroll(admin);

  await portal.reload();
  await expect(portal.getByText('You owe Tastora ₹6')).toBeVisible();
  await portal.getByRole('link', { name: /^Orders up to/ }).click();
  await expect(portal.getByRole('heading', { name: /^₹90 for orders up to/ })).toBeVisible();
  await expect(portal.getByText(/bank reference UTR12345/)).toBeVisible();
  await expectNoSidewaysScroll(portal);
  await openSection(portal, 'Reports');
  await expect(portal.getByRole('heading', { name: 'How your earnings add up' })).toBeVisible();
  await expectNoSidewaysScroll(portal);
  await Promise.all([admin, portal].map((other) => other.context().close()));
});

test('an administrator decides what a role can do', async ({ page, browser }) => {
  test.setTimeout(60_000);
  // Both projects run at once, so each has a role to itself.
  const isMobile = test.info().project.name === 'mobile';
  const role = isMobile ? 'operations_manager' : 'finance_manager';
  const title = isMobile ? 'Operations manager' : 'Finance manager';
  const email = uniqueEmail('meera');
  const visitor = await browser.newContext();
  await register(await visitor.newPage(), CUSTOMER, 'Meera', email);
  await visitor.close();
  await sql(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT users.id, roles.id FROM users, roles WHERE email = $1 AND roles.name = $2`,
    [email, role],
  );
  await page.goto(`${ADMIN}/sign-in`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await page.goto(`${ADMIN}/permissions`);
  await expect(page.getByText('doesn’t have access to this page')).toBeVisible();
  await page.goto(`${ADMIN}/reviews`);
  await expect(page.getByText('doesn’t have access to this page')).toBeVisible({
    visible: !isMobile,
  });

  const admin = await openAdmin(browser);
  await openSection(admin, 'Permissions');
  const section = admin.getByRole('group', { name: `What a ${title.toLowerCase()} can do` });
  const save = admin.getByRole('button', { name: `Save for ${title.toLowerCase()}s` });
  const review = section.getByRole('checkbox', { name: 'Hide reviews' });
  const before = await review.isChecked();
  await expect(save).toBeDisabled();
  await review.setChecked(!before);
  await save.click();
  await expect(admin.getByText('Permissions saved')).toBeVisible();
  await expectNoSidewaysScroll(admin);
  await page.reload();
  await expect(page.getByText('doesn’t have access to this page')).toBeVisible({ visible: before });
  await review.setChecked(before);
  await save.click();
  await expect(admin.getByText('Permissions saved')).toBeVisible();
  await expect(save).toBeDisabled();
  await admin.context().close();
});

test('every section opens, and reports can be downloaded', async ({ page }) => {
  test.setTimeout(100_000);
  await signInAsAdmin(page);
  const main = page.getByRole('main');
  for (const [section, heading = section] of [
    ['Overview'],
    ['Orders'],
    ['Support'],
    ['Branches'],
    ['Cuisines'],
    ['Reviews'],
    ['Users'],
    ['Delivery partners'],
    ['Payments'],
    ['Partner balances'],
    ['Commission'],
    ['Commission rates'],
    ['Coupons'],
    ['Charges'],
    ['Analytics'],
    ['Audit log'],
    ['System status', 'Is Tastora working?'],
  ] as [string, string?][]) {
    await openSection(page, section);
    await expect(main.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible();
    await expect(main.getByText(/^Loading/)).toHaveCount(0);
    await expect(main.getByRole('alert')).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  }

  await openSection(page, 'Analytics');
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  const summary = page.getByText('Show sales as a table');
  await summary.click();
  await expect(page.getByRole('columnheader', { name: 'Day' })).toBeVisible();
  await expect(page.locator('details[open] tbody tr')).toHaveCount(7);

  await openSection(page, 'Money report');
  await expect(page.getByRole('heading', { name: 'Checks' })).toBeVisible();
  await expect(
    page.getByRole('row', { name: /^Settlements equal the orders in them/ }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByLabel('From').fill('2030-01-01');
  await expect(page.getByText('Choose a day after the first one.')).toBeVisible();
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download orders' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^tastora-orders-.*\.csv$/);
  expect(await readFile(await file.path(), 'utf8')).toMatch(/^\uFEFF"?Order/);
});
