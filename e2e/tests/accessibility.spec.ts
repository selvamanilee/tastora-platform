import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { openKitchen, payInCash, startOrder } from './ordering-support';
import {
  addRestaurant,
  ADMIN,
  clearLimits,
  CUSTOMER,
  DELIVERY,
  expectNoSidewaysScroll,
  PARTNER,
  register,
  signInAsAdmin,
  sql,
  uniqueEmail,
} from './support';

test.beforeEach(clearLimits);

/** From a small phone to a desk, with both sides of each point where the layout changes. */
const WIDTHS = [320, 375, 768, 1024, 1280];

/**
 * Checks each page against the rules of WCAG 2.1 A and AA that a program can judge, and for
 * sideways scrolling at every width. Collects what is wrong, so that one run shows all of it.
 */
async function check(page: Page, site: string, paths: string[]): Promise<void> {
  const wrong: string[] = [];
  const size = page.viewportSize()!;
  // A phone's screen has one size. The desktop run covers the others.
  const widths = test.info().project.name === 'mobile' ? [size.width] : WIDTHS;
  for (const path of paths) {
    await page.goto(site + path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    for (const width of widths) {
      await page.setViewportSize({ ...size, width });
      const { violations } =
        width === widths[0] || width === widths.at(-1)
          ? await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          : { violations: [] };
      for (const { id, nodes } of violations) {
        wrong.push(
          `${path} at ${width}: ${id}: ${nodes.map((n) => n.target.join(' ')).join(' | ')}`,
        );
      }
      await expectNoSidewaysScroll(page).catch(() => wrong.push(`${path} at ${width}: too wide`));
    }
    await page.setViewportSize(size);
  }
  expect(wrong).toEqual([]);
}

const open = async (browser: Browser): Promise<Page> =>
  (await browser.newContext(test.info().project.use)).newPage();

test('pages for visitors', async ({ page }) => {
  const slug = await addRestaurant({
    name: `Reef Kitchen ${Date.now()}`,
    latitude: 10.0,
    longitude: 71.0,
  });
  await check(page, CUSTOMER, [
    '/',
    '/register',
    '/sign-in',
    '/search?q=dosa',
    '/search?q=dosa&show=restaurants',
    `/restaurants/${slug}`,
  ]);
  for (const site of [PARTNER, DELIVERY]) await check(page, site, ['/', '/register', '/sign-in']);
  await check(page, ADMIN, ['/sign-in']);
});

test('pages for customers and restaurants', async ({ page, browser }) => {
  test.setTimeout(100_000);
  const { kitchen } = await startOrder(page);
  const order = new URL(page.url()).pathname;
  await check(page, CUSTOMER, [order]);
  await page.goto(CUSTOMER + order);
  await payInCash(page);
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  await check(page, CUSTOMER, [
    order,
    '/orders',
    '/cart',
    '/checkout',
    '/favourites',
    '/support',
    '/account',
  ]);

  const portal = await openKitchen(browser, kitchen);
  await expect(portal.getByRole('button', { name: 'Accept' })).toBeVisible();
  const first = async (path: string) => {
    await portal.goto(PARTNER + path);
    const link = portal
      .getByRole('main')
      .locator(`a[href^="${path}/"]:not([href$="/new"])`)
      .first();
    return (await link.getAttribute('href'))!;
  };
  await check(portal, PARTNER, [
    '/',
    '/orders',
    '/orders/past',
    '/menu',
    '/menu/new',
    await first('/menu'),
    '/branches',
    '/branches/new',
    await first('/branches'),
    '/details',
    '/reports',
    '/settlements',
    '/support',
    '/account',
  ]);
  await portal.context().close();
});

test('pages for delivery partners', async ({ browser }) => {
  const page = await open(browser);
  const email = uniqueEmail('kiran');
  await register(page, DELIVERY, 'Kiran Shetty', email);
  await check(page, DELIVERY, ['/']);
  await sql(
    `INSERT INTO user_roles (user_id, role_id) SELECT users.id, roles.id FROM users, roles
     WHERE email = $1 AND roles.name = 'delivery_partner'`,
    [email],
  );
  await sql(
    `INSERT INTO delivery_partners (user_id, status, vehicle, vehicle_number)
     SELECT id, 'approved', 'motorbike', 'KL07AB1234' FROM users WHERE email = $1`,
    [email],
  );
  await check(page, DELIVERY, ['/', '/earnings', '/details', '/support', '/account']);
  await page.context().close();
});

const STAFF_PAGES = {
  'about orders and people': [
    '/',
    '/orders',
    '/support',
    '/restaurants',
    '/branches',
    '/cuisines',
    '/reviews',
    '/users',
    '/delivery-partners',
    '/permissions',
    '/audit-log',
  ],
  'about money and settings': [
    '/payments',
    '/payments/refunds',
    '/payments/reconciliation',
    '/settlements',
    '/settlements/due',
    '/partner-balances',
    '/commission',
    '/commission-rates',
    '/coupons',
    '/charges',
    '/analytics',
    '/finance',
    '/messages',
    '/messages/wording',
    '/status',
    '/account',
  ],
};
for (const [about, paths] of Object.entries(STAFF_PAGES)) {
  test(`pages for staff ${about}`, async ({ page, browser }) => {
    test.setTimeout(100_000);
    // Something to open in each list, also in an empty database.
    const customer = await open(browser);
    await startOrder(customer);
    await payInCash(customer);
    await expect(customer.getByText('Waiting for the restaurant')).toBeVisible();
    await customer.context().close();
    // This list opens on what waits for a review.
    await sql(
      `WITH owner AS (INSERT INTO users (email) VALUES ($1) RETURNING id)
       INSERT INTO restaurants (owner_id, name, slug, status, fssai_number, submitted_at)
       SELECT id, 'Waiting Kitchen', $2, 'in_review', '12345678901234', now() FROM owner`,
      [uniqueEmail('owner'), `waiting-${randomUUID()}`],
    );
    await signInAsAdmin(page);
    const details = [];
    for (const path of ['/orders', '/restaurants', '/users', '/payments'].filter((p) =>
      paths.includes(p),
    )) {
      await page.goto(ADMIN + path);
      const link = page.getByRole('main').locator(`a[href^="${path}/"]`);
      const own =
        path === '/payments' ? link.filter({ hasNotText: /Refunds|Reconciliation|days/ }) : link;
      details.push((await own.first().getAttribute('href'))!);
    }
    await check(page, ADMIN, [...paths, ...details]);
  });
}
