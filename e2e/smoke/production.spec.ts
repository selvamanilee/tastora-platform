import { connect as connectTcp } from 'node:net';
import { connect as connectTls } from 'node:tls';
import { expect, test } from '@playwright/test';
import { io } from 'socket.io-client';

const setting = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}.`);
  return new URL(value).origin;
};
const API = setting('SMOKE_API_URL');
const APPS = [
  ['customer', setting('SMOKE_CUSTOMER_URL'), '/'],
  ['partner', setting('SMOKE_PARTNER_URL'), '/sign-in'],
  ['delivery', setting('SMOKE_DELIVERY_URL'), '/sign-in'],
  ['admin', setting('SMOKE_ADMIN_URL'), '/sign-in'],
] as const;
const CUSTOMER = APPS[0][1];
const { hostname } = new URL(API);

test.describe('API', () => {
  test('runs the expected build, with every service behind it', async ({ request }) => {
    const live = await (await request.get(`${API}/api/v1/health`)).json();
    if (process.env.SMOKE_RELEASE) expect(live.release).toBe(process.env.SMOKE_RELEASE);
    const ready = await request.get(`${API}/api/v1/health/ready`);
    expect(await ready.json()).toMatchObject({
      status: 'ok',
      services: { database: 'up', cache: 'up', worker: 'up' },
    });
  });

  test('has a trusted certificate that lasts, and no old TLS', async () => {
    const open = (maxVersion?: 'TLSv1.1') =>
      new Promise<Date>((resolve, reject) => {
        const socket = connectTls(
          {
            host: hostname,
            port: 443,
            servername: hostname,
            // Lets this side offer the old version at all.
            ...(maxVersion && { maxVersion, minVersion: 'TLSv1', ciphers: 'DEFAULT@SECLEVEL=0' }),
          },
          () => {
            resolve(new Date(socket.getPeerCertificate().valid_to));
            socket.end();
          },
        );
        socket.on('error', reject);
      });
    const days = ((await open()).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(14);
    await expect(open('TLSv1.1')).rejects.toThrow();
  });

  test('sends visitors from http to https, and tells browsers to stay there', async ({
    request,
  }) => {
    const plain = await request.get(`http://${hostname}/api/v1/health`, { maxRedirects: 0 });
    expect(plain.status()).toBe(301);
    expect(plain.headers().location).toBe(`${API}/api/v1/health`);
    const secure = await request.get(`${API}/api/v1/health`);
    expect(secure.headers()['strict-transport-security']).toContain('max-age=');
  });

  test('keeps its insides private', async ({ request }) => {
    for (const path of ['/metrics', '/api/docs', '/api/docs-json', '/']) {
      expect((await request.get(`${API}${path}`)).status(), path).toBe(404);
    }
    const isOpen = (port: number) =>
      new Promise<boolean>((resolve) => {
        const socket = connectTcp({ host: hostname, port, timeout: 3_000 });
        const end = (open: boolean) => () => {
          socket.destroy();
          resolve(open);
        };
        socket.on('connect', end(true)).on('error', end(false)).on('timeout', end(false));
      });
    // A rehearsal on the same machine reaches what is open to that machine only.
    const ports = process.env.SMOKE_OWN_CERTIFICATES
      ? [3001, 9464, 9100, 9115]
      : [3001, 5432, 6379, 9090, 9093, 9100, 9115, 9464];
    for (const port of ports) expect(await isOpen(port), `port ${port}`).toBe(false);
  });

  test('has restaurants’ cuisines and areas in its database', async ({ request }) => {
    const cuisines = await (await request.get(`${API}/api/v1/cuisines`)).json();
    expect(cuisines.length).toBeGreaterThan(0);
    const places = await (await request.get(`${API}/api/v1/places?search=560038`)).json();
    expect(JSON.stringify(places)).toContain('560038');
  });

  test('answers the four apps, and no other site', async ({ request }) => {
    const allowed = async (origin: string) => {
      const response = await request.get(`${API}/api/v1/health`, { headers: { origin } });
      return response.headers()['access-control-allow-origin'];
    };
    for (const [name, url] of APPS) expect(await allowed(url), name).toBe(url);
    expect(await allowed('https://evil.example')).toBeUndefined();
  });

  test('hears payment webhooks, and refuses one without a signature', async ({ request }) => {
    const response = await request.post(`${API}/api/v1/payments/webhook/razorpay`, { data: {} });
    // 503 while Razorpay's keys are not set, so that it tries again later.
    expect([400, 401, 503]).toContain(response.status());
    expect(response.headers()['content-type']).toContain('application/json');
    test.info().annotations.push({ type: 'webhook', description: await response.text() });
  });

  test('keeps a live connection through the proxy', async () => {
    const connect = (origin: string, transport: 'websocket' | 'polling') =>
      new Promise<unknown>((resolve, reject) => {
        const socket = io(API, {
          transports: [transport],
          reconnection: false,
          forceNew: true,
          extraHeaders: { origin },
        });
        const end = (settle: (value: unknown) => void) => (value: unknown) => {
          socket.close();
          settle(value);
        };
        socket.on('system.ready', end(resolve)).on('connect_error', end(reject));
      });
    await expect(connect(CUSTOMER, 'websocket')).resolves.toHaveProperty('serverTime');
    await expect(connect(CUSTOMER, 'polling')).resolves.toHaveProperty('serverTime');
    await expect(connect('https://evil.example', 'websocket')).rejects.toThrow();
  });
});

for (const [name, url, path] of APPS) {
  test(`the ${name} app opens and reaches the API`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const response = await page.goto(`${url}${path}`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    // From inside the page: its own security policy must name this API, and the API must allow the page.
    const status = await page.evaluate(
      async (address) => (await fetch(address)).status,
      `${API}/api/v1/health`,
    );
    expect(status).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(problems).toEqual([]);
    // Another domain could not keep people signed in: the browser would hold back the cookie.
    const parent = hostname.split('.').slice(1).join('.');
    expect(new URL(url).hostname.endsWith(parent), `${url} and ${API} share a domain`).toBe(true);
  });
}
