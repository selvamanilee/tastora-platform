import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EmailSender, type Email, type Senders, SmsSender } from '@tastora/messaging';
import { FakeRazorpay, fakeRazorpayKeys } from '@tastora/fake-razorpay';
import { authResultSchema } from '@tastora/schemas';
import {
  APP_HEADER,
  type AppName,
  type AuthResult,
  type Role,
  STAFF_ROLES,
  type StaffPermission,
  type StaffRole,
} from '@tastora/types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { RedisService } from '../src/cache/redis.service';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { SENDERS } from '../src/messaging/messaging.module';

/** As the migration sets them. Written out, so that a test cannot leave its changes to the next file. */
const ROLE_DEFAULTS: Record<StaffRole, StaffPermission[]> = {
  support_agent: [
    'orders:read',
    'users:read',
    'restaurants:read',
    'delivery-partners:read',
    'payments:read',
    'support:work',
    'reviews:moderate',
  ],
  operations_manager: [
    'reports:read',
    'orders:read',
    'orders:manage',
    'users:read',
    'users:suspend',
    'restaurants:read',
    'restaurants:review',
    'delivery-partners:read',
    'delivery-partners:review',
    'cuisines:manage',
    'payments:read',
    'support:work',
    'reviews:moderate',
    'messages:manage',
  ],
  finance_manager: [
    'reports:read',
    'orders:read',
    'restaurants:read',
    'delivery-partners:read',
    'payments:read',
    'payments:manage',
    'settlements:read',
    'settlements:manage',
    'charges:manage',
    'coupons:manage',
  ],
};

export const DELIVERY_PAY = { payBasePaise: 3500, payIncludedMeters: 3000, payPerKmPaise: 800 };
const CASH_FOR_ALL = { isCashEnabled: true, cashMaxPaise: 200_000, cashAfterPaidOrders: 0 };
export const PASSWORD = 'correct horse battery';

class FakeSms extends SmsSender {
  readonly messages: { phone: string; message: string }[] = [];

  async send(phone: string, message: string) {
    this.messages.push({ phone, message });
    return { providerId: null };
  }

  lastCode(): string {
    const code = /\d{6}/.exec(this.messages.at(-1)?.message ?? '')?.[0];
    if (!code) throw new Error('No code was sent');
    return code;
  }
}

class FakeEmail extends EmailSender {
  readonly messages: Email[] = [];

  async send(email: Email) {
    this.messages.push(email);
    return { providerId: null };
  }
}

export type TestApp = Awaited<ReturnType<typeof startApp>>;

export async function startApp(extraModules: Type[] = []) {
  const keys = fakeRazorpayKeys();
  const razorpay = new FakeRazorpay(keys);
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: keys.keyId,
    RAZORPAY_KEY_SECRET: keys.keySecret,
    RAZORPAY_WEBHOOK_SECRET: keys.webhookSecret,
    RAZORPAY_FAKE_URL: await razorpay.listen(),
    SMS_PROVIDER: 'console',
    EMAIL_PROVIDER: 'console',
    // The API only passes them on. The worker, which has its own tests, uses them.
    WEB_PUSH_PUBLIC_KEY: 'B'.repeat(87),
    WEB_PUSH_PRIVATE_KEY: 'a'.repeat(43),
    WEB_PUSH_CONTACT: 'mailto:tests@example.com',
  });
  const sms = new FakeSms();
  const email = new FakeEmail();
  const senders: Senders = { sms, email, push: null };
  const module = await Test.createTestingModule({ imports: [AppModule, ...extraModules] })
    .overrideProvider(SENDERS)
    .useValue(senders)
    .compile();
  const app = module.createNestApplication<NestExpressApplication>({ rawBody: true });
  configureApp(app);
  await app.listen(0);
  const prisma = app.get(PrismaService);
  const redis = app.get(RedisService);

  /** Removes accounts, restaurants and counters. Roles stay: a migration creates them. */
  async function reset(): Promise<void> {
    razorpay.reset();
    await prisma.auditLog.deleteMany();
    await prisma.paymentWebhookEvent.deleteMany();
    await prisma.reconciliationRun.deleteMany();
    await prisma.paymentSettings.update({ where: { id: 1 }, data: CASH_FOR_ALL });
    await prisma.order.deleteMany();
    await prisma.coupon.deleteMany();
    await prisma.restaurant.deleteMany();
    await prisma.cuisine.deleteMany();
    await prisma.user.deleteMany();
    await prisma.liveEvent.deleteMany();
    for (const role of STAFF_ROLES) await allow(role, ROLE_DEFAULTS[role]);
    await prisma.deliverySettings.update({ where: { id: 1 }, data: DELIVERY_PAY });
    await prisma.commissionSettings.update({ where: { id: 1 }, data: { basisPoints: 2000 } });
    await redis.flushdb();
  }

  async function giveRoles(userId: string, roles: Role[]): Promise<void> {
    const rows = await prisma.role.findMany({ where: { name: { in: roles } } });
    await prisma.userRole.createMany({ data: rows.map((role) => ({ userId, roleId: role.id })) });
  }

  const client = clientFactory(app);

  /** Registers an account, gives it roles directly in the database, and signs in to the admin app. */
  async function staff(role: Role, email = `${role}@example.com`) {
    const { user } = await client().register(email, role);
    await giveRoles(user.id, [role]);
    const browser = client('admin');
    await browser.login(email);
    return { ...browser, id: user.id };
  }

  async function close(): Promise<void> {
    await app.close();
    await razorpay.close();
  }

  /** Replaces what a staff role may do. */
  async function allow(name: StaffRole, permissions: StaffPermission[]): Promise<void> {
    const { id } = await prisma.role.findUniqueOrThrow({ where: { name } });
    await prisma.rolePermission.deleteMany({ where: { roleId: id } });
    await prisma.rolePermission.createMany({
      data: permissions.map((permission) => ({ roleId: id, permission })),
    });
  }

  return {
    app,
    prisma,
    redis,
    sms,
    email,
    razorpay,
    reset,
    giveRoles,
    staff,
    allow,
    client,
    close,
  };
}

let nextAddress = 0;

/** A browser: keeps cookies, and has its own address so that rate limits don't cross tests. */
function clientFactory(app: NestExpressApplication) {
  return (appName: AppName = 'customer') => {
    const agent = request.agent(app.getHttpServer());
    const address = `198.51.100.${(nextAddress = (nextAddress + 1) % 250)}`;
    let accessToken: string | undefined;

    const send = (
      method: 'get' | 'post' | 'put' | 'patch' | 'delete',
      path: string,
      body?: object,
    ) => {
      const pending = agent[method](`/api/v1${path}`)
        .set(APP_HEADER, appName)
        .set('x-forwarded-for', address);
      if (accessToken) pending.set('authorization', `Bearer ${accessToken}`);
      return body ? pending.send(body) : pending;
    };
    /** Sends a request that must sign in, and uses its token from then on. */
    const signIn = async (path: string, body?: object): Promise<AuthResult> => {
      const response = await send('post', path, body);
      if (response.status >= 300) throw new Error(`${path}: ${response.status} ${response.text}`);
      const result = authResultSchema.parse(response.body);
      accessToken = result.accessToken;
      return result;
    };

    return {
      send,
      signIn,
      register: (email: string, name = 'Asha') =>
        signIn('/auth/register', { name, email, password: PASSWORD }),
      login: (email: string) => signIn('/auth/login', { email, password: PASSWORD }),
      useToken: (token: string | undefined) => {
        accessToken = token;
      },
    };
  };
}
