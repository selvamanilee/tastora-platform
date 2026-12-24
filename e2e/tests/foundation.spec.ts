import { expect, test } from '@playwright/test';
import { CUSTOMER, expectNoSidewaysScroll, PARTNER } from './support';

const PORTALS = [
  { name: 'Partner', url: PARTNER },
  { name: 'Delivery', url: 'http://localhost:3003' },
];

test('customer home shows the cuisines stored in the database', async ({ page, request }) => {
  const response = await request.get('http://localhost:3001/api/v1/cuisines');
  const cuisines: { name: string }[] = await response.json();
  expect(cuisines.length).toBeGreaterThan(0);

  await page.goto(CUSTOMER);
  await expect(page.getByRole('region', { name: 'Cuisines' }).getByRole('listitem')).toHaveText(
    cuisines.map((c) => c.name),
  );
  await expectNoSidewaysScroll(page);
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
