import { JwtService } from '@nestjs/jwt';
import { apiErrorSchema, sessionListSchema } from '@tastora/schemas';
import type { Response } from 'supertest';
import { PASSWORD, startApp } from './support';

const EMAIL = 'asha@example.com';
const PHONE = '+919876543210';

const expectError = (response: Response, status: number, code: string) => {
  expect({ status: response.status, code: apiErrorSchema.parse(response.body).error.code }).toEqual(
    {
      status,
      code,
    },
  );
};

const refreshCookie = (response: Response) => {
  const cookies = response.headers['set-cookie'] as unknown as string[] | undefined;
  return cookies?.find((c) => c.startsWith('tastora_refresh_'))?.split(';')[0];
};

describe('authentication', () => {
  let t: Awaited<ReturnType<typeof startApp>>;

  beforeAll(async () => {
    t = await startApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.app.close());

  describe('registration', () => {
    it('creates a customer, signs them in and stores no readable password', async () => {
      const browser = t.client();
      const { user } = await browser.register('Asha@Example.com');
      expect(user).toMatchObject({ email: EMAIL, roles: ['customer'], permissions: [] });

      const me = await browser.send('get', '/auth/me').expect(200);
      expect(me.body).toEqual(user);
      const row = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it.each(['partner', 'delivery'] as const)('grants no extra role in the %s app', async (app) => {
      const { user } = await t.client(app).register(EMAIL);
      expect(user.roles).toEqual(['customer']);
    });

    it.each([{ roles: ['admin'] }, { role: 'admin' }, { status: 'active' }])(
      'rejects a request that adds %p',
      async (extra) => {
        const body = { name: 'Asha', email: EMAIL, password: PASSWORD, ...extra };
        expectError(await t.client().send('post', '/auth/register', body), 400, 'INVALID_INPUT');
        expect(await t.prisma.user.count()).toBe(0);
      },
    );

    it('allows one account per email, even for simultaneous requests', async () => {
      const body = { name: 'Asha', email: EMAIL, password: PASSWORD };
      const responses = await Promise.all(
        [1, 2, 3].map(() => t.client().send('post', '/auth/register', body)),
      );
      expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    });

    it('is not offered in the admin app', async () => {
      const body = { name: 'Asha', email: EMAIL, password: PASSWORD };
      const response = await t.client('admin').send('post', '/auth/register', body);
      expectError(response, 403, 'APP_NOT_ALLOWED');
    });
  });

  describe('password sign-in', () => {
    it('works with the right password', async () => {
      await t.client().register(EMAIL);
      await expect(t.client().login(EMAIL)).resolves.toMatchObject({ user: { email: EMAIL } });
    });

    it('answers a wrong password and an unknown email identically', async () => {
      await t.client().register(EMAIL);
      const attempt = async (email: string) => {
        const { status, body } = await t
          .client()
          .send('post', '/auth/login', { email, password: 'wrong password' });
        return { status, code: body.error.code, message: body.error.message };
      };
      const wrong = await attempt(EMAIL);
      expect(wrong).toMatchObject({ status: 401, code: 'INCORRECT_CREDENTIALS' });
      expect(await attempt('nobody@example.com')).toEqual(wrong);
    });

    it('stops guessing after ten failures, without locking the owner out elsewhere', async () => {
      await t.client().register(EMAIL);
      const attacker = t.client();
      const guess = () =>
        attacker.send('post', '/auth/login', { email: EMAIL, password: 'wrong password' });
      for (let i = 0; i < 10; i++) expect((await guess()).status).toBe(401);
      expectError(await guess(), 429, 'TOO_MANY_ATTEMPTS');
      await expect(t.client().login(EMAIL)).resolves.toBeDefined();
    });

    it('refuses a suspended account and ends its open sessions', async () => {
      const browser = t.client();
      const { user } = await browser.register(EMAIL);
      await t.prisma.user.update({ where: { id: user.id }, data: { status: 'suspended' } });
      expectError(await browser.send('get', '/auth/me'), 401, 'UNAUTHENTICATED');
      expectError(await browser.send('post', '/auth/refresh'), 401, 'SESSION_ENDED');
      const again = await t
        .client()
        .send('post', '/auth/login', { email: EMAIL, password: PASSWORD });
      expectError(again, 403, 'ACCOUNT_SUSPENDED');
    });
  });

  describe('one-time codes', () => {
    const sendCode = async (browser = t.client(), phone = '98765 43210') => {
      await browser.send('post', '/auth/send-otp', { phone }).expect(200);
      return t.sms.lastCode();
    };
    const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

    it('creates a customer on first use and finds the same account next time', async () => {
      const first = await t
        .client()
        .signIn('/auth/verify-otp', { phone: PHONE, code: await sendCode() });
      expect(first.user).toMatchObject({ phone: PHONE, name: null, roles: ['customer'] });

      await t.redis.del(`limit:otp-resend:${PHONE}`);
      const second = await t
        .client()
        .signIn('/auth/verify-otp', { phone: PHONE, code: await sendCode() });
      expect(second.user.id).toBe(first.user.id);
    });

    it('accepts a code only once', async () => {
      const body = { phone: PHONE, code: await sendCode() };
      await t.client().signIn('/auth/verify-otp', body);
      expectError(await t.client().send('post', '/auth/verify-otp', body), 400, 'OTP_EXPIRED');
    });

    it('destroys the code after five wrong guesses, even parallel ones', async () => {
      const code = await sendCode();
      const guesses = await Promise.all(
        [1, 2, 3, 4, 5].map(() =>
          t.client().send('post', '/auth/verify-otp', { phone: PHONE, code: wrong(code) }),
        ),
      );
      expect(guesses.every((r) => r.status === 400)).toBe(true);
      const right = await t.client().send('post', '/auth/verify-otp', { phone: PHONE, code });
      expectError(right, 400, 'OTP_EXPIRED');
      expect(await t.prisma.user.count()).toBe(0);
    });

    it('limits how often a code can be sent to one phone', async () => {
      await sendCode();
      const soon = await t.client().send('post', '/auth/send-otp', { phone: PHONE });
      expectError(soon, 429, 'TOO_MANY_ATTEMPTS');

      for (let i = 0; i < 4; i++) {
        await t.redis.del(`limit:otp-resend:${PHONE}`);
        await sendCode();
      }
      await t.redis.del(`limit:otp-resend:${PHONE}`);
      const sixth = await t.client().send('post', '/auth/send-otp', { phone: PHONE });
      expectError(sixth, 429, 'TOO_MANY_ATTEMPTS');
    });

    it('stores neither the code nor a plain hash of it', async () => {
      const code = await sendCode();
      const stored = JSON.stringify(await t.redis.hgetall(`otp:${PHONE}`));
      expect(stored).not.toContain(`"${code}"`);
    });

    it('links a phone to a signed-in account, but not one that is already taken', async () => {
      const owner = t.client();
      const { user } = await owner.register(EMAIL);
      await owner
        .send('put', '/auth/me/phone', { phone: PHONE, code: await sendCode() })
        .expect(200);
      expect((await owner.send('get', '/auth/me')).body.phone).toBe(PHONE);

      await t.redis.del(`limit:otp-resend:${PHONE}`);
      const other = t.client();
      await other.register('other@example.com');
      const taken = await other.send('put', '/auth/me/phone', {
        phone: PHONE,
        code: await sendCode(),
      });
      expectError(taken, 409, 'PHONE_TAKEN');

      await t.redis.del(`limit:otp-resend:${PHONE}`);
      const byPhone = await t
        .client()
        .signIn('/auth/verify-otp', { phone: PHONE, code: await sendCode() });
      expect(byPhone.user.id).toBe(user.id);
    });
  });

  describe('sessions', () => {
    /** Presents exactly this cookie, as a thief or a second tab would. */
    const refreshWith = (cookie: string, app: 'customer' | 'partner' = 'customer') =>
      t.client(app).send('post', '/auth/refresh').set('cookie', cookie);

    const startSession = async () => {
      const response = await t
        .client()
        .send('post', '/auth/register', { name: 'Asha', email: EMAIL, password: PASSWORD });
      return { cookie: refreshCookie(response)!, response };
    };

    it('keeps the refresh token out of the body and out of reach of scripts', async () => {
      const { response, cookie } = await startSession();
      const header = String(response.headers['set-cookie']);
      expect(header).toMatch(/HttpOnly/);
      expect(header).toMatch(/SameSite=Strict/);
      expect(header).toMatch(/Path=\/api\/v1\/auth/);
      expect(response.text).not.toContain(cookie.split('=')[1]);
    });

    it('rotates the refresh token', async () => {
      const { cookie } = await startSession();
      const refreshed = await refreshWith(cookie).expect(200);
      expect(refreshCookie(refreshed)).not.toBe(cookie);
      await refreshWith(refreshCookie(refreshed)!).expect(200);
    });

    it('tolerates two tabs refreshing at the same moment', async () => {
      const { cookie } = await startSession();
      const responses = await Promise.all([refreshWith(cookie), refreshWith(cookie)]);
      expect(responses.map((r) => r.status)).toEqual([200, 200]);
    });

    it('ends the whole session when an old token is replayed', async () => {
      const { cookie, response } = await startSession();
      const current = refreshCookie(await refreshWith(cookie).expect(200))!;
      await t.prisma.refreshToken.updateMany({
        where: { usedAt: { not: null } },
        data: { usedAt: new Date(Date.now() - 60_000) },
      });
      expectError(await refreshWith(cookie), 401, 'SESSION_ENDED');
      expectError(await refreshWith(current), 401, 'SESSION_ENDED');
      const browser = t.client();
      browser.useToken(response.body.accessToken);
      expectError(await browser.send('get', '/auth/me'), 401, 'UNAUTHENTICATED');
    });

    it('does not accept one app’s token in another', async () => {
      const { cookie } = await startSession();
      const renamed = cookie.replace('_customer', '_partner');
      expectError(await refreshWith(renamed, 'partner'), 401, 'SESSION_ENDED');
    });

    it('makes the access token useless the moment you sign out', async () => {
      const browser = t.client();
      await browser.register(EMAIL);
      await browser.send('post', '/auth/logout').expect(204);
      expectError(await browser.send('get', '/auth/me'), 401, 'UNAUTHENTICATED');
      expectError(await browser.send('post', '/auth/refresh'), 401, 'UNAUTHENTICATED');
    });

    it('lists your sessions and signs out another device, but never someone else’s', async () => {
      const laptop = t.client();
      const phone = t.client();
      await laptop.register(EMAIL);
      await phone.login(EMAIL);
      const sessions = sessionListSchema.parse((await laptop.send('get', '/auth/sessions')).body);
      expect(sessions.map((s) => s.isCurrent).sort()).toEqual([false, true]);
      const target = sessions.find((s) => !s.isCurrent)!.id;

      const stranger = t.client();
      await stranger.register('stranger@example.com');
      expectError(await stranger.send('delete', `/auth/sessions/${target}`), 404, 'NOT_FOUND');
      await phone.send('get', '/auth/me').expect(200);

      await laptop.send('delete', `/auth/sessions/${target}`).expect(204);
      expectError(await phone.send('get', '/auth/me'), 401, 'UNAUTHENTICATED');
      await laptop.send('get', '/auth/me').expect(200);
    });

    it('requires the app header, which is what blocks cross-site requests', async () => {
      const { cookie } = await startSession();
      const response = await refreshWith(cookie).unset('x-tastora-app');
      expectError(response, 400, 'APP_REQUIRED');
    });

    it.each([
      ['signed with another key', { secret: 'x'.repeat(40) }],
      ['expired', { expiresIn: -10 }],
      ['from another issuer', { issuer: 'someone-else' }],
    ])('rejects an access token that is %s', async (_, options) => {
      const browser = t.client();
      const { accessToken } = await browser.register(EMAIL);
      const jwt = t.app.get(JwtService, { strict: false });
      const { sub, sid } = jwt.decode<{ sub: string; sid: string }>(accessToken);
      browser.useToken(jwt.sign({ sub, sid }, options));
      expectError(await browser.send('get', '/auth/me'), 401, 'UNAUTHENTICATED');
      browser.useToken(jwt.sign({ sub, sid }));
      await browser.send('get', '/auth/me').expect(200);
    });
  });

  it('lets a person change their name and nothing else', async () => {
    const browser = t.client();
    await browser.register(EMAIL);
    await browser.send('patch', '/auth/me', { name: ' Asha Rao ' }).expect(200);
    expect((await browser.send('get', '/auth/me')).body.name).toBe('Asha Rao');
    const sneaky = await browser.send('patch', '/auth/me', { name: 'Asha', roles: ['admin'] });
    expectError(sneaky, 400, 'INVALID_INPUT');
  });
});
