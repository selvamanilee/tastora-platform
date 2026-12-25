import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { clearLimits, CUSTOMER, register, uniqueEmail } from './support';

// Playwright's usual headless browser refuses notifications. This one is the complete Chromium.
test.use({ channel: 'chromium' });
test.beforeEach(clearLimits);

test('a browser signs up for push messages and shows them', async ({ page, context }) => {
  // The push services of browser makers can't be reached from a test, so their part is played here.
  await context.grantPermissions(['notifications'], { origin: CUSTOMER });
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  await page.addInitScript((address) => {
    let isOn = false;
    const subscription = {
      endpoint: address,
      options: { applicationServerKey: null },
      toJSON: () => ({ endpoint: address, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
      unsubscribe: () => Promise.resolve(!(isOn = false)),
    } as unknown as PushSubscription;
    PushManager.prototype.subscribe = () => {
      isOn = true;
      return Promise.resolve(subscription);
    };
    PushManager.prototype.getSubscription = () => Promise.resolve(isOn ? subscription : null);
  }, endpoint);
  const devtools = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) =>
    devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const found = registrations.find(({ scopeURL }) => scopeURL.startsWith(CUSTOMER));
      if (found) resolve(found.registrationId);
    }),
  );
  await devtools.send('ServiceWorker.enable');

  await register(page, CUSTOMER, 'Asha', uniqueEmail('asha'));
  await page.goto(`${CUSTOMER}/account`);
  const toggle = page.getByRole('switch', { name: 'Notifications on this device' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();

  // A message that comes while the service worker still starts is lost.
  await page.waitForFunction(
    async () => (await navigator.serviceWorker.ready).active?.state === 'activated',
  );
  await devtools.send('ServiceWorker.deliverPushMessage', {
    origin: CUSTOMER,
    registrationId: await registered,
    data: JSON.stringify({
      title: 'On its way',
      body: 'Your order from Annapoorna is on its way.',
      path: '/orders',
      tag: 'order-1',
    }),
  });
  const shown = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return (await registration.getNotifications()).map(({ title, body, tag }) => [
        title,
        body,
        tag,
      ]);
    });
  await expect
    .poll(shown)
    .toEqual([['On its way', 'Your order from Annapoorna is on its way.', 'order-1']]);

  await toggle.click();
  await expect(toggle).not.toBeChecked();
});
