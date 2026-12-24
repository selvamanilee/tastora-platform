import { expect, type Page, test } from '@playwright/test';
import { startOrder } from './ordering-support';
import {
  ADMIN,
  clearLimits,
  CUSTOMER,
  expectNoSidewaysScroll,
  grantAdmin,
  PASSWORD,
  register,
  uniqueEmail,
} from './support';

// Needs `pnpm payments:fake`, whose window stands in for Razorpay's.

test.beforeEach(clearLimits);

const razorpay = (page: Page) => page.getByRole('dialog', { name: 'Pretend payment' });
const problem = (page: Page) =>
  page.getByRole('region', { name: 'How would you like to pay?' }).getByRole('alert');
const payOnline = (page: Page) => page.getByRole('button', { name: /^Pay ₹.* online$/ });

async function openAdmin(page: Page, path: string) {
  const email = uniqueEmail('admin');
  await register(page, CUSTOMER, 'Meera', email);
  grantAdmin(email);
  await page.goto(ADMIN + path);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('a payment fails, and the second one places the order', async ({ page }) => {
  await startOrder(page);
  await expect(page.getByText('Waiting for payment')).toBeVisible();
  await expectNoSidewaysScroll(page);

  await payOnline(page).click();
  await razorpay(page).getByRole('button', { name: 'Fail' }).click();
  await expect(razorpay(page)).toContainText('not completed on time');
  await razorpay(page).getByRole('button', { name: 'Close' }).click();
  await expect(problem(page)).toContainText('Your last payment didn’t go through');

  await payOnline(page).click();
  await razorpay(page).getByRole('button', { name: 'Pay' }).click();
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  await expect(page.getByText(/^You paid ₹\d+/)).toBeVisible();
  await expect(payOnline(page)).toBeHidden();
  await page.reload();
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  const history = page.getByRole('region', { name: 'Online payments' });
  await expect(history.getByRole('listitem')).toHaveCount(2);
  await expect(history).toContainText('UPI');
  await expectNoSidewaysScroll(page);
});

test('a lost confirmation does not ask the customer to pay again', async ({ page }) => {
  await startOrder(page);
  await page.route('**/api/v1/payments/verify', (route) => route.abort());
  // Keeps the webhook's result out of sight at first.
  let isHidden = true;
  await page.route('**/api/v1/orders/*', (route) => (isHidden ? route.abort() : route.continue()));
  await payOnline(page).click();
  await razorpay(page).getByRole('button', { name: 'Pay' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Please don’t pay again' }),
  ).toBeVisible();
  await expect(payOnline(page)).toBeHidden();
  isHidden = false;
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible({ timeout: 15_000 });
});

test('a customer chooses cash, and says so when Razorpay’s window is blocked', async ({ page }) => {
  await startOrder(page);
  await page.route('**/checkout.js', (route) => route.abort());
  await payOnline(page).click();
  await expect(problem(page)).toContainText('We couldn’t open the payment window');
  await page.getByRole('button', { name: 'Pay in cash on delivery' }).click();
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  await expect(page.getByText(/^Pay ₹.* in cash when your food arrives/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Online payments' })).toBeHidden();
});

test('an administrator refunds part of a payment and compares the day', async ({
  page,
  browser,
}) => {
  const { email, kitchen } = await startOrder(page);
  await payOnline(page).click();
  await razorpay(page).getByRole('button', { name: 'Pay' }).click();
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  await openAdmin(staff, '/payments');
  await staff.getByLabel('Search').fill(email);
  const row = staff.getByRole('row').filter({ hasText: kitchen });
  await expect(row).toContainText('Paid');
  await expectNoSidewaysScroll(staff);
  await row.getByRole('link').click();
  await staff.getByRole('button', { name: 'Refund' }).click();
  const dialog = staff.getByRole('dialog', { name: 'Refund this payment' });
  await dialog.getByLabel('Amount').fill('99999');
  await dialog.getByLabel('Reason').fill('Rice was cold');
  await dialog.getByRole('button', { name: 'Send refund' }).click();
  await expect(dialog.getByText(/^Only ₹.* is left to refund/)).toBeVisible();
  await dialog.getByLabel('Amount').fill('25');
  await dialog.getByRole('button', { name: 'Send refund' }).click();
  await expect(dialog).toBeHidden();
  await expect(staff.getByText('Refunded', { exact: true })).toBeVisible();
  await expect(staff.getByText('Asked for by Meera')).toBeVisible();
  await expectNoSidewaysScroll(staff);

  await staff.getByRole('link', { name: 'Payments', exact: true }).click();
  await staff.getByRole('link', { name: 'Refunds' }).click();
  await expect(staff.getByRole('row').filter({ hasText: kitchen })).toContainText('Rice was cold');
  await staff.getByRole('link', { name: 'Reconciliation' }).click();
  await staff.getByRole('button', { name: 'Compare with Razorpay' }).click();
  await expect(staff.getByRole('row', { name: /^Received/ })).toBeVisible();
  await expect(staff.getByText('Asked for by Meera')).toBeVisible();
  await expectNoSidewaysScroll(staff);

  await page.reload();
  await expect(page.getByText(/^Refund of ₹25 sent/)).toBeVisible();
  await expect(page.getByText('Rice was cold')).toBeHidden();
});

test('an administrator sets who may pay in cash', async ({ page }) => {
  await openAdmin(page, '/charges');
  const largest = page.getByLabel('Largest order in cash');
  const current = await largest.inputValue();
  await largest.fill('lots');
  await page.getByRole('button', { name: 'Save cash settings' }).click();
  await expect(page.getByText('Enter an amount.')).toBeVisible();
  // Put back as it was, because other tests share these settings.
  await largest.fill(current);
  await page.getByRole('button', { name: 'Save cash settings' }).click();
  await expect(page.getByText('Cash settings saved')).toBeVisible();
  await expectNoSidewaysScroll(page);
});
