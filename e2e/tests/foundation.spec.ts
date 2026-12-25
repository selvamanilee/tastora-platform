import { expect, test } from '@playwright/test';
import { ADMIN, CUSTOMER, DELIVERY, expectNoSidewaysScroll, PARTNER } from './support';

const PORTALS = [
  { name: 'Partner', url: PARTNER },
  { name: 'Delivery', url: DELIVERY },
];

test('customer home shows the cuisines stored in the database', async ({ page }) => {
  const loaded = page.waitForResponse('**/api/v1/cuisines');
  await page.goto(CUSTOMER);
  const cuisines: { name: string }[] = await (await loaded).json();
  expect(cuisines.length).toBeGreaterThan(0);
  await expect(page.getByRole('region', { name: 'Cuisines' }).getByRole('listitem')).toHaveText(
    cuisines.map((c) => c.name),
  );
  await expectNoSidewaysScroll(page);
});

test('every app tells browsers what other sites may not do with it', async ({ request }) => {
  for (const site of [CUSTOMER, PARTNER, DELIVERY, ADMIN]) {
    const headers = (await request.get(site)).headers();
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers).not.toHaveProperty('x-powered-by');
  }
});

test('customer home recovers when the API comes back', async ({ page }) => {
  await page.route('**/api/v1/cuisines', (route) => route.abort());
  await page.goto(CUSTOMER);
  await expect(page.getByRole('region', { name: 'Cuisines' }).getByRole('alert')).toContainText(
    'can’t reach Tastora',
    { timeout: 15_000 },
  );
  await page.unroute('**/api/v1/cuisines');
  await page.getByRole('button', { name: 'Load cuisines' }).click();
  await expect(page.getByText('Biryani')).toBeVisible();
});

test('customer home explains an empty list', async ({ page }) => {
  await page.route('**/api/v1/cuisines', (route) => route.fulfill({ json: [] }));
  await page.goto(CUSTOMER);
  await expect(page.getByText('No cuisines have been added yet')).toBeVisible();
});

for (const portal of PORTALS) {
  test(`${portal.name} portal reaches every service, live connection included`, async ({
    page,
  }) => {
    await page.goto(portal.url);
    await expect(page.getByText('Working', { exact: true })).toHaveCount(4);
    await expectNoSidewaysScroll(page);
  });
}
