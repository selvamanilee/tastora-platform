import { randomInt, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { APP_HEADER, type AppName } from '@tastora/types';

/**
 * 100 people use Tastora at once, each waiting a second or so between steps as people do. Prints how
 * long each endpoint took, and fails when an ordinary read misses the target.
 */
const API = process.env.LOAD_API_URL ?? 'http://localhost:3101';
const SECONDS = Number(process.env.LOAD_SECONDS ?? 40);
const PAUSE_MS = Number(process.env.LOAD_PAUSE_MS ?? 1000);
const TARGET_P95_MS = 500;
const PEOPLE = { customer: 80, owner: 12, rider: 3, admin: 5 };
/** These add up a month of orders, so they are not ordinary reads. */
const REPORTS = ['GET /admin/analytics', 'GET /admin/finance', 'GET /restaurant/analytics'];

const KORAMANGALA = 'latitude=12.9719&longitude=77.6412';
const DISHES = ['dosa', 'biryani', 'thali', 'naan', 'coffee', 'chiken'];

const times = new Map<string, number[]>();
const failures = new Map<string, number>();
let isMeasuring = false;
const any = <T>(list: T[]): T => list[randomInt(list.length)]!;
const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

type Call = <T>(method: string, path: string, body?: object) => Promise<T>;
type Steps = () => Promise<void>;

let people = 0;
async function signIn(kind: keyof typeof PEOPLE, n: number, app: AppName): Promise<Call> {
  // An address for each, because the API limits what one address may do.
  const address = `10.9.${Math.floor(people / 250)}.${++people % 250}`;
  let token = '';
  const call: Call = async <T>(method: string, path: string, body?: object) => {
    const name = `${method} ${path.replace(/\?.*/, '').replace(/[0-9a-f-]{36}|load-restaurant-\d+/g, ':id')}`;
    const start = performance.now();
    const response = await fetch(`${API}/api/v1${path}`, {
      method,
      headers: {
        [APP_HEADER]: app,
        'x-forwarded-for': address,
        ...(token && { authorization: `Bearer ${token}` }),
        ...(body && { 'content-type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    if (isMeasuring) {
      times.set(name, [...(times.get(name) ?? []), performance.now() - start]);
      if (!response.ok) {
        const problem = `${name} ${response.status} ${/"code":"(\w+)"/.exec(text)?.[1] ?? ''}`;
        failures.set(problem, (failures.get(problem) ?? 0) + 1);
      }
    }
    if (!response.ok) throw new Error(`${name}: ${response.status} ${text}`);
    return (text && JSON.parse(text)) as T;
  };
  const email = `${kind}-${n}@load.example.com`;
  const password = 'load test password';
  token = (await call<{ accessToken: string }>('POST', '/auth/login', { email, password }))
    .accessToken;
  return call;
}

const pause = () => sleep(PAUSE_MS * (0.5 + Math.random()));

async function customer(n: number): Promise<Steps> {
  const call = await signIn('customer', n, 'customer');
  const { items } = await call<{ items: { id: string }[] }>('GET', '/addresses').then((saved) =>
    Array.isArray(saved) ? { items: saved } : saved,
  );
  const addressId =
    items[0]?.id ??
    (
      await call<{ id: string }>('POST', '/addresses', {
        label: 'Home',
        unit: '4B',
        street: '12th Main',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560038',
        latitude: 12.9719,
        longitude: 77.6412,
      })
    ).id;
  return async () => {
    const list = await call<{ items: { slug: string }[] }>(
      'GET',
      `/restaurants?${KORAMANGALA}&page=${randomInt(1, 4)}`,
    );
    await pause();
    await call('GET', `/search/suggestions?${KORAMANGALA}&search=${any(DISHES).slice(0, 3)}`);
    await call('GET', `/search/dishes?${KORAMANGALA}&search=${any(DISHES)}`);
    await pause();
    const { slug } = any(list.items);
    const place = await call<{ id: string; branchId: string }>(
      'GET',
      `/restaurants/${slug}?${KORAMANGALA}`,
    );
    const menu = await call<{ items: { id: string }[] }[]>(
      'GET',
      `/restaurants/${slug}/menu?branchId=${place.branchId}`,
    );
    await call('GET', `/restaurants/${place.id}/reviews`);
    await pause();
    await call('GET', '/notifications');
    const orders = await call<{ items: { id: string }[] }>('GET', '/orders');
    if (orders.items[0]) await call('GET', `/orders/${orders.items[0].id}`);
    await pause();
    // One visit in three ends in an order.
    if (randomInt(3)) return;
    if ((await call<{ cart: object | null }>('GET', '/cart')).cart) await call('DELETE', '/cart');
    await call('POST', '/cart/items', {
      branchId: place.branchId,
      foodItemId: any(menu.flatMap(({ items: dishes }) => dishes)).id,
    });
    const quote = await call<{ bill: { totalPaise: number } }>('POST', '/checkout/quote', {
      addressId,
    });
    await pause();
    const order = await call<{ id: string }>('POST', '/checkout', {
      addressId,
      expectedTotalPaise: quote.bill.totalPaise,
      idempotencyKey: randomUUID(),
    });
    await call('POST', '/payments/create', { orderId: order.id, provider: 'cash' });
    await call('GET', `/orders/${order.id}`);
  };
}

async function owner(n: number): Promise<Steps> {
  // Every third restaurant is where the customers are.
  const call = await signIn('owner', n * 3, 'partner');
  return async () => {
    const { items } = await call<{ items: { id: string; status: string }[] }>(
      'GET',
      '/restaurant/orders',
    );
    const waiting = items.find(({ status }) => status === 'placed');
    if (waiting) {
      await call('POST', `/restaurant/orders/${waiting.id}/accept`, { prepMinutes: 20 });
      await call('POST', `/restaurant/orders/${waiting.id}/status`, { status: 'preparing' });
    }
    await pause();
    await call('GET', '/restaurant/orders?stage=past');
    await call('GET', '/restaurant/menu');
    await pause();
    await call('GET', '/restaurant/account');
    if (!randomInt(4)) await call('GET', `/restaurant/analytics?from=${day(29)}&to=${day(0)}`);
    await pause();
  };
}

async function rider(n: number): Promise<Steps> {
  const call = await signIn('rider', n, 'delivery');
  return async () => {
    await call('POST', '/delivery/location', { latitude: 12.9719, longitude: 77.6412 });
    await call('GET', '/delivery/jobs');
    await pause();
    await call('GET', '/delivery/earnings');
    await call('GET', '/delivery/history');
    await pause();
  };
}

async function admin(n: number): Promise<Steps> {
  const call = await signIn('admin', n, 'admin');
  return async () => {
    await call('GET', '/admin/dashboard');
    await pause();
    const { items } = await call<{ items: { id: string }[] }>(
      'GET',
      `/admin/orders?page=${randomInt(1, 50)}`,
    );
    await call('GET', `/admin/orders/${any(items).id}`);
    await pause();
    await call('GET', `/admin/orders?search=Paradise%20${randomInt(1500)}`);
    await call('GET', `/admin/users?search=customer-${randomInt(50_000)}`);
    await pause();
    await call('GET', '/admin/payments');
    await call('GET', '/admin/restaurants');
    await call('GET', '/admin/partner-balances');
    await pause();
    const range = `from=${day(29)}&to=${day(0)}`;
    await call('GET', any([`/admin/analytics?${range}`, `/admin/finance?${range}`]));
    await pause();
  };
}

const makers = { customer, owner, rider, admin };

async function main(): Promise<void> {
  const all: Steps[] = [];
  for (const [kind, count] of Object.entries(PEOPLE) as [keyof typeof PEOPLE, number][]) {
    for (let n = 0; n < count; n += 10) {
      const group = Array.from({ length: Math.min(10, count - n) }, (_, i) => makers[kind](n + i));
      all.push(...(await Promise.all(group)));
    }
  }
  isMeasuring = true;
  const start = performance.now();
  await Promise.all(
    all.map(async (steps) => {
      await sleep(Math.random() * PAUSE_MS * 3);
      while (performance.now() - start < SECONDS * 1000) await steps().catch(() => pause());
    }),
  );
  const seconds = (performance.now() - start) / 1000;

  const at = (sorted: number[], share: number) =>
    Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!);
  const rows = [...times]
    .map(([endpoint, list]) => {
      const sorted = list.sort((a, b) => a - b);
      return {
        endpoint,
        requests: sorted.length,
        p50: at(sorted, 0.5),
        p95: at(sorted, 0.95),
        p99: at(sorted, 0.99),
        max: at(sorted, 1),
      };
    })
    .sort((a, b) => b.p95 - a.p95);
  console.table(rows);
  const total = rows.reduce((sum, { requests }) => sum + requests, 0);
  const everything = [...times.values()].flat().sort((a, b) => a - b);
  console.log(
    `${all.length} people, ${total} requests in ${seconds.toFixed(0)} s (${(total / seconds).toFixed(0)} a second). ` +
      `All together: p50 ${at(everything, 0.5)} ms, p95 ${at(everything, 0.95)} ms.`,
  );
  for (const [problem, count] of failures) console.log(`${count} × ${problem}`);
  const slow = rows.filter(
    ({ endpoint, p95 }) =>
      endpoint.startsWith('GET') && !REPORTS.includes(endpoint) && p95 > TARGET_P95_MS,
  );
  for (const { endpoint, p95 } of slow) console.log(`Too slow: ${endpoint}, p95 ${p95} ms`);
  if (slow.length || failures.size) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
