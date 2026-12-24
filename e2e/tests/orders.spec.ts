import { expect, test } from '@playwright/test';
import { openKitchen, payInCash, startOrder } from './ordering-support';
import { clearLimits, CUSTOMER, expectNoSidewaysScroll } from './support';

test.beforeEach(clearLimits);

/** Events bring changes at once. Without a live connection, pages look again every ten seconds. */
const SOON = { timeout: 15_000 };

test('an order goes from the customer through the kitchen', async ({ page, browser }) => {
  // Two waits for a page to look again by itself take most of the usual half minute.
  test.setTimeout(60_000);
  const { kitchen } = await startOrder(page);
  const portal = await openKitchen(browser, kitchen);
  await expect(portal.getByText('New orders appear here by themselves.')).toBeVisible();

  await payInCash(page);
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  // Nobody reloads the kitchen's page.
  const ticket = portal.getByRole('listitem', { name: /^Order \d{4} \d{4}$/ });
  await expect(ticket).toContainText('1 × Coconut rice', SOON);
  await expect(ticket).toContainText('Asha');
  await expect(portal).toHaveTitle(/^\(1\) Orders/);
  await expectNoSidewaysScroll(portal);

  await ticket.getByLabel('Ready in').selectOption('30');
  await ticket.getByRole('button', { name: 'Accept' }).click();
  await expect(portal.getByRole('region', { name: 'To cook' }).getByText('1 ×')).toBeVisible();
  await expect(page.getByText(/accepted your order. It should be ready around/)).toBeVisible(SOON);
  await expect(page.getByRole('button', { name: 'Cancel this order' })).toBeVisible();

  await ticket.getByRole('button', { name: 'Start cooking' }).click();
  await expect(portal.getByRole('region', { name: 'Cooking' }).getByText('1 ×')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/is making your food/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel this order' })).toBeHidden();
  await ticket.getByRole('button', { name: 'Mark as ready' }).click();
  await expect(ticket).toContainText('We’re finding someone to collect this.');
  await expectNoSidewaysScroll(portal);

  await page.reload();
  await expect(page.getByText('Your food is packed and waiting to be collected.')).toBeVisible();
  const timeline = page.getByRole('region', { name: 'What happened so far' });
  await expect(timeline.getByRole('listitem')).toHaveCount(5);
  await expectNoSidewaysScroll(page);
  await portal.context().close();
});

test('the restaurant turns an order down, and the customer reads why', async ({
  page,
  browser,
}) => {
  const { kitchen } = await startOrder(page);
  await payInCash(page);
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  const portal = await openKitchen(browser, kitchen);
  await portal.getByRole('button', { name: 'Turn down' }).click();
  const dialog = portal.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Turn down order' }).click();
  await expect(dialog.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Reason').selectOption('Something is sold out');
  await dialog.getByRole('button', { name: 'Turn down order' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole('status').filter({ hasText: 'is sold out' })).toBeVisible(SOON);
  await page.goto(`${CUSTOMER}/orders`);
  const news = page.getByRole('region', { name: 'News' });
  await expect(news).toContainText('couldn’t take your order');
  await news.getByRole('button', { name: 'Mark as read' }).click();
  await expect(news).toBeHidden();
  await portal.context().close();
});

test('a customer cancels, finds the order again and orders the same', async ({ page }) => {
  const { kitchen } = await startOrder(page);
  await payInCash(page);
  await page.getByRole('button', { name: 'Cancel this order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByText('You cancelled this order.')).toBeVisible();

  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  const list = page.getByRole('list', { name: 'Your orders' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('1 × Coconut rice');
  await expectNoSidewaysScroll(page);
  const again = page.getByRole('button', { name: `Order again from ${kitchen}` });
  await again.click();
  await expect(page).toHaveURL(`${CUSTOMER}/cart`);
  await expect(page.getByText('Coconut rice').first()).toBeVisible();

  // Now there is food in the cart.
  await page.goto(`${CUSTOMER}/orders`);
  await again.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Replace my cart' }).click();
  await expect(page).toHaveURL(`${CUSTOMER}/cart`);
});
