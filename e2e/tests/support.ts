import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { Redis } from 'ioredis';

export const CUSTOMER = 'http://localhost:3000';
export const PARTNER = 'http://localhost:3002';
export const ADMIN = 'http://localhost:3004';
export const PASSWORD = 'correct horse battery';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

export const uniqueEmail = (name: string) => `${name}-${Date.now()}-${randomInt(1e6)}@example.com`;
/** Ten digits, as a person would type them. */
export const uniquePhone = () => `9${randomInt(1e9).toString().padStart(9, '0')}`;

async function withRedis<T>(work: (redis: Redis) => Promise<T>): Promise<T> {
  const redis = new Redis(REDIS_URL);
  try {
    return await work(redis);
  } finally {
    redis.disconnect();
  }
}

/** Reads the last text message. Needs the API to run with SMS_PROVIDER=console. */
export async function readCode(phone: string): Promise<string> {
  const message = await withRedis((redis) => redis.get(`dev:sms:+91${phone}`));
  const code = /\d{6}/.exec(message ?? '')?.[0];
  if (!code) throw new Error('No code found. Is the API running with SMS_PROVIDER=console?');
  return code;
}

/** All tests share one address, so repeated runs would otherwise use up its hourly allowance. */
export const clearLimits = () =>
  withRedis(async (redis) => {
    const keys = await redis.keys('limit:*');
    if (keys.length) await redis.del(keys);
  });

export async function register(page: Page, site: string, name: string, email: string) {
  // Each person signs up from their own address. Otherwise one run would use up the sign-ups the API
  // allows an address in a minute. It believes this header only from this machine.
  const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
  await page.route('**/api/v1/auth/register', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': address } }),
  );
  await page.goto(`${site}/register`);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('link', { name: 'Your account' })).toBeVisible();
}

export function grantAdmin(email: string): void {
  execFileSync('pnpm', ['--filter', 'api', 'admin:grant', email], { stdio: 'pipe' });
}

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  // Not window.innerWidth: phones widen that to fit whatever overflows.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
}
