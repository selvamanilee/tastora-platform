import { expect, type Page, test } from '@playwright/test';
import { openKitchen, payInCash, startOrder } from './ordering-support';
import {
  ADMIN,
  clearLimits,
  CUSTOMER,
  expectNoSidewaysScroll,
  openSection,
  readEmailCode,
  readNews,
  register,
  signInAsAdmin,
  sql,
  uniqueEmail,
  uniquePhone,
} from './support';

test.beforeEach(clearLimits);

/** Less than the ten seconds after which a page without a live connection looks for itself. */
const AT_ONCE = { timeout: 6_000 };

/** A way to cut a page off from everything the API says, and to connect it again. */
async function cuttable(page: Page) {
  let isCut = false;
  const cuts = new Set<() => void>();
  await page.routeWebSocket(/\/socket\.io\//, (socket) => {
    if (isCut) return void socket.close();
    socket.connectToServer();
    cuts.add(() => void socket.close());
  });
  await page.route(/\/(socket\.io|api\/v1)\//, (route) =>
    isCut ? route.abort('internetdisconnected') : route.fallback(),
  );
  return {
    cut: () => {
      isCut = true;
      for (const cut of cuts) cut();
      cuts.clear();
    },
    mend: () => {
      isCut = false;
    },
  };
}

test('changes arrive at once, and a page that was cut off catches up', async ({
  page,
  browser,
}) => {
  test.setTimeout(75_000);
  const connection = await cuttable(page);
  const { kitchen } = await startOrder(page);
  const portal = await openKitchen(browser, kitchen);
  await expect(portal.getByText('New orders appear here by themselves.')).toBeVisible();
  const played = await countSounds(portal);
  await portal.getByRole('switch', { name: 'Sound for new orders' }).click();
  expect(await played()).toBe(2);

  await payInCash(page);
  const ticket = portal.getByRole('listitem', { name: /^Order \d{4} \d{4}$/ });
  await expect(ticket).toContainText('1 × Coconut rice', AT_ONCE);
  await expect.poll(played).toBe(4);
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  await ticket.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/accepted your order. It should be ready/)).toBeVisible(AT_ONCE);

  connection.cut();
  await ticket.getByRole('button', { name: 'Start cooking' }).click();
  await ticket.getByRole('button', { name: 'Mark as ready' }).click();
  await expect(ticket).toContainText('We’re finding someone to collect this.');
  await expect(page.getByText(/accepted your order. It should be ready/)).toBeVisible();
  connection.mend();
  await expect(page.getByText('Your food is packed and waiting to be collected.')).toBeVisible({
    timeout: 12_000,
  });
  // And the new connection carries what comes next.
  const asksAgain = page.waitForResponse((r) => /\/orders\/[\w-]+$/.test(r.url()), AT_ONCE);
  await sql(
    `INSERT INTO live_events (name, order_id, user_id, audience)
     SELECT 'order.ready', id, customer_id, 'customer' FROM orders WHERE id = $1`,
    [page.url().split('/').pop()],
  );
  await asksAgain;
  await portal.reload();
  await expect(portal.getByRole('switch', { name: 'Sound for new orders' })).toBeChecked();
  await portal.context().close();
});

/** Two notes make one sound. */
async function countSounds(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const window_ = window as unknown as { notes: number };
    window_.notes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window_.notes += 1;
      start.apply(this, args);
    };
  });
  return () => page.evaluate(() => (window as unknown as { notes: number }).notes);
}

test('someone confirms their email address and chooses how to get news', async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const { email, kitchen } = await startOrder(page);
  const phone = `+91${uniquePhone()}`;
  await sql('UPDATE users SET phone = $1 WHERE email = $2', [phone, email]);
  const order = page.url();
  await payInCash(page);
  await expect(page.getByText('Waiting for the restaurant')).toBeVisible();
  await page.goto(`${CUSTOMER}/account`);
  await page.getByRole('button', { name: 'Confirm address' }).click();
  await page.getByRole('button', { name: 'Email me a code' }).click();
  const code = page.getByLabel('6-digit code');
  await expect(code).toBeVisible();
  const right = await readEmailCode(email);
  await code.fill(right === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: 'Confirm address' }).click();
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  await code.fill(right);
  await page.getByRole('button', { name: 'Confirm address' }).click();
  await expect(page.getByRole('switch', { name: 'News by email' })).toBeChecked();
  await expectNoSidewaysScroll(page);
  const texts = page.getByRole('switch', { name: 'News by text message' });
  await texts.click();
  await expect(texts).not.toBeChecked();
  await page.reload();
  await expect(texts).not.toBeChecked();

  const portal = await openKitchen(browser, kitchen);
  await portal.getByRole('button', { name: 'Turn down' }).click();
  await portal.getByRole('dialog').getByLabel('Reason').selectOption('Something is sold out');
  await portal.getByRole('dialog').getByRole('button', { name: 'Turn down order' }).click();
  await expect.poll(() => readNews('email', email), { timeout: 15_000 }).toContain(order);
  expect(await readNews('email', email)).toContain(`${kitchen} couldn’t take your order.`);
  expect(await readNews('sms', phone)).toBeNull();
  await portal.context().close();
});

test('staff see why a message failed, send it again and change the wording', async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const email = uniqueEmail('asha');
  const phone = `+91${uniquePhone()}`;
  const visitor = await (await browser.newContext()).newPage();
  await register(visitor, CUSTOMER, 'Asha', email);
  await visitor.context().close();
  await sql('UPDATE users SET phone = $1 WHERE email = $2', [phone, email]);
  await sql(
    `WITH question AS (
       INSERT INTO support_tickets (user_id, audience, topic, subject)
       SELECT id, 'customer', 'other', 'Hello' FROM users WHERE email = $1 RETURNING id, user_id
     ), news AS (
       INSERT INTO notifications (user_id, audience, ticket_id, kind, title, message)
       SELECT user_id, 'customer', id, 'support_answer', 'Support answered', 'We found your bag.'
       FROM question RETURNING id
     )
     INSERT INTO outgoing_messages (notification_id, channel, status, attempts, problem,
       expires_at, finished_at)
     SELECT id, 'sms', 'failed', 6, 'The provider didn’t answer.', now(), now() FROM news`,
    [email],
  );

  await signInAsAdmin(page);
  await openSection(page, 'Messages');
  await expect(page.getByText('Text messages sent')).toBeVisible();
  await page.getByLabel('Search').fill(email);
  await expect(page.getByText('1 message', { exact: true })).toBeVisible();
  const row = page.getByRole('row', { name: /We found your bag/ });
  await expect(row).toContainText('The provider didn’t answer.');
  await expect(row).toContainText('6 tries');
  await expectNoSidewaysScroll(page);
  await row.getByRole('button', { name: 'Send again' }).click();
  await expect(row).toContainText('Sent', { timeout: 25_000 });
  expect(await readNews('sms', phone)).toContain('We found your bag.');

  await page.goto(`${ADMIN}/messages/wording`);
  // Each project changes a message of its own.
  const kind =
    test.info().project.name === 'mobile'
      ? 'They missed orders and are taken offline'
      : 'Support answers a question';
  const item = page.getByRole('listitem').filter({ hasText: kind });
  const change = page.getByRole('button', { name: `Change the wording for “${kind}”` });
  await change.click();
  const dialog = page.getByRole('dialog');
  const message = dialog.getByLabel('Message', { exact: true });
  const before = await message.inputValue();
  await message.fill('Hello {nobody}');
  await dialog.getByRole('button', { name: 'Save wording' }).click();
  await expect(message).toHaveAttribute('aria-invalid', 'true');
  await expectNoSidewaysScroll(page);
  await message.fill(`${before} Thank you.`);
  await dialog.getByRole('button', { name: 'Save wording' }).click();
  await expect(dialog).toBeHidden();
  await expect(item).toContainText('Thank you.');
  await change.click();
  await message.fill(before);
  await dialog.getByRole('button', { name: 'Save wording' }).click();
  await expect(item).not.toContainText('Thank you.');
});
