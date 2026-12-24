import { expect, test } from '@playwright/test';
import {
  ADMIN,
  clearLimits,
  CUSTOMER,
  expectNoSidewaysScroll,
  grantAdmin,
  PARTNER,
  PASSWORD,
  readCode,
  register,
  uniqueEmail,
  uniquePhone,
  openSection,
} from './support';

test.beforeEach(clearLimits);

test('a customer registers, stays signed in after a reload, and signs out', async ({ page }) => {
  await register(page, CUSTOMER, 'Asha', uniqueEmail('asha'));
  await page.reload();
  await page.getByRole('link', { name: 'Your account' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Asha');
  await expect(page.getByText('This device')).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto(`${CUSTOMER}/account`);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
});

test('a new customer signs in by phone, corrects a wrong code and gives a name', async ({
  page,
}) => {
  const phone = uniquePhone();
  await page.goto(`${CUSTOMER}/sign-in?next=/account`);
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Text me a code' }).click();

  const code = page.getByLabel('6-digit code');
  await expect(code).toBeFocused();
  const right = await readCode(phone);
  await code.fill(right === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That code isn’t right.')).toBeVisible();

  await code.fill(right);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'What’s your name?' })).toBeVisible();
  await page.getByLabel('Name').fill('Ravi');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page).toHaveURL(`${CUSTOMER}/account`);
  await expect(page.getByLabel('Name')).toHaveValue('Ravi');
});

test('registration explains what to fix, beside the field', async ({ page }) => {
  const email = uniqueEmail('taken');
  await register(page, CUSTOMER, 'Asha', email);
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());

  await page.goto(`${CUSTOMER}/register`);
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter your name.')).toBeVisible();
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible();
  await expect(page.getByLabel('Name')).toBeFocused();

  await page.getByLabel('Name').fill('Asha');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('An account with this email already exists.')).toBeVisible();
});

test('signing out in one tab signs out the others', async ({ page, context }) => {
  await register(page, CUSTOMER, 'Asha', uniqueEmail('tabs'));
  await page.goto(`${CUSTOMER}/account`);
  const second = await context.newPage();
  await second.goto(`${CUSTOMER}/account`);
  await second.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test('each app has its own session', async ({ page }) => {
  await register(page, CUSTOMER, 'Asha', uniqueEmail('apps'));
  await page.goto(PARTNER);
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
});

test('signing in never leads to another site', async ({ page }) => {
  await register(page, CUSTOMER, 'Asha', uniqueEmail('redirect'));
  for (const next of [
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    'javascript:1',
  ]) {
    await page.goto(`${CUSTOMER}/sign-in?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL(`${CUSTOMER}/`);
  }
});

test('an administrator changes someone’s roles, and a customer cannot get in', async ({
  page,
  browser,
}) => {
  const adminEmail = uniqueEmail('admin');
  const otherEmail = uniqueEmail('meera');
  await register(page, CUSTOMER, 'Admin', adminEmail);
  grantAdmin(adminEmail);

  const visitor = await browser.newContext();
  await register(await visitor.newPage(), CUSTOMER, 'Meera', otherEmail);

  const signIn = async (target: typeof page, email: string) => {
    await target.goto(`${ADMIN}/users`);
    await target.getByLabel('Email').fill(email);
    await target.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await target.getByRole('button', { name: 'Sign in' }).click();
  };

  const outsider = await visitor.newPage();
  await signIn(outsider, otherEmail);
  await expect(outsider.getByText('This account can’t use Tastora Admin.')).toBeVisible();

  await signIn(page, adminEmail);
  await expect(page).toHaveURL(`${ADMIN}/users`);
  await page.getByLabel('Search', { exact: true }).fill(otherEmail);
  await expect(page.getByText('1 user', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Meera' }).click();
  await page.getByRole('button', { name: 'Change roles' }).click();
  await page.getByRole('checkbox', { name: 'Support agent' }).check();
  await page.getByRole('button', { name: 'Save roles' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Customer, Support agent')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Support can look, but gets no controls for changing roles.
  await signIn(outsider, otherEmail);
  await outsider.getByLabel('Search', { exact: true }).fill(otherEmail);
  await expect(outsider.getByText('1 user', { exact: true })).toBeVisible();
  await outsider.goto(page.url());
  await expect(outsider.getByRole('heading', { name: 'Meera' })).toBeVisible();
  await expect(outsider.getByRole('button', { name: /Change roles/ })).toHaveCount(0);

  await openSection(page, 'System status');
  await expect(page.getByText('Working', { exact: true })).toHaveCount(4);
  await visitor.close();
});
