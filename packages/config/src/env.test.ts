import { parseApiEnv, parseWorkerEnv } from './env';

const valid = {
  DATABASE_URL: 'postgresql://user:hunter2@localhost:5432/tastora',
  REDIS_URL: 'redis://localhost:6379',
  CORS_ORIGINS: 'http://localhost:3000, https://partner.tastora.in',
  AUTH_SECRET: 'x'.repeat(32),
  STORAGE_ENDPOINT: 'http://localhost:8333',
  STORAGE_BUCKET: 'tastora',
  STORAGE_ACCESS_KEY_ID: 'id',
  STORAGE_SECRET_ACCESS_KEY: 'secret',
};

describe('parseApiEnv', () => {
  it('applies defaults and splits origins', () => {
    expect(parseApiEnv(valid)).toMatchObject({
      API_PORT: 3001,
      NODE_ENV: 'development',
      CORS_ORIGINS: ['http://localhost:3000', 'https://partner.tastora.in'],
    });
  });

  it('names every missing variable', () => {
    expect(() => parseApiEnv({})).toThrow(/REDIS_URL[\s\S]*DATABASE_URL[\s\S]*CORS_ORIGINS/);
  });

  it('never prints the rejected value', () => {
    expect.assertions(2);
    try {
      parseApiEnv({ ...valid, DATABASE_URL: 'mysql://user:hunter2@localhost/tastora' });
    } catch (error) {
      expect(String(error)).toContain('DATABASE_URL');
      expect(String(error)).not.toContain('hunter2');
    }
  });

  it.each(['*', 'https://tastora.in/', 'tastora.in', ''])('rejects the origin list %p', (value) => {
    expect(() => parseApiEnv({ ...valid, CORS_ORIGINS: value })).toThrow(/CORS_ORIGINS/);
  });

  it('needs all of Razorpay’s settings, or none', () => {
    const keys = {
      RAZORPAY_KEY_ID: 'rzp_test_abc',
      RAZORPAY_KEY_SECRET: 'secret',
      RAZORPAY_WEBHOOK_SECRET: 'a-long-webhook-secret',
    };
    const fake = { RAZORPAY_FAKE_URL: 'http://localhost:3099' };
    expect(parseApiEnv({ ...valid, ...keys, ...fake })).toMatchObject(keys);
    expect(parseApiEnv({ ...valid, RAZORPAY_KEY_ID: '' }).RAZORPAY_KEY_ID).toBeUndefined();
    expect(() => parseApiEnv({ ...valid, ...keys, RAZORPAY_WEBHOOK_SECRET: '' })).toThrow(
      /RAZORPAY_WEBHOOK_SECRET/,
    );
    expect(() =>
      parseApiEnv({ ...valid, ...keys, ...fake, RAZORPAY_KEY_ID: 'rzp_live_abc' }),
    ).toThrow(/RAZORPAY_FAKE_URL/);
    expect(() => parseApiEnv({ ...valid, ...keys, ...fake, NODE_ENV: 'production' })).toThrow(
      /RAZORPAY_FAKE_URL/,
    );
  });

  it('lets the API do without Redis, but not the worker', () => {
    const env = { ...valid, REDIS_URL: 'memory:' };
    expect(parseApiEnv(env).REDIS_URL).toBe('memory:');
    expect(() => parseWorkerEnv(env)).toThrow(/REDIS_URL/);
  });

  it('refuses development-only settings in production', () => {
    const production = { ...valid, NODE_ENV: 'production' };
    expect(() => parseApiEnv(production)).not.toThrow();
    expect(() => parseApiEnv({ ...production, SMS_PROVIDER: 'console' })).toThrow(/SMS_PROVIDER/);
    expect(() =>
      parseApiEnv({ ...production, AUTH_SECRET: 'local-only-secret-from-the-example-file' }),
    ).toThrow(/AUTH_SECRET/);
  });
});

describe('messages', () => {
  const worker = { DATABASE_URL: valid.DATABASE_URL, REDIS_URL: valid.REDIS_URL };
  const twilio = {
    SMS_PROVIDER: 'twilio',
    TWILIO_ACCOUNT_SID: 'AC123',
    TWILIO_AUTH_TOKEN: 'token',
    TWILIO_FROM: 'MG123',
  };
  const push = {
    WEB_PUSH_PUBLIC_KEY: 'B'.repeat(87),
    WEB_PUSH_PRIVATE_KEY: 'p'.repeat(43),
    WEB_PUSH_CONTACT: 'mailto:tech@example.com',
  };

  it('are off unless they are set up', () => {
    expect(parseWorkerEnv(worker)).toMatchObject({
      SMS_PROVIDER: 'disabled',
      EMAIL_PROVIDER: 'disabled',
      CUSTOMER_APP_URL: 'http://localhost:3000',
    });
  });

  it('accept a complete provider, in the API and the worker', () => {
    expect(parseApiEnv({ ...valid, ...twilio, ...push })).toMatchObject({ ...twilio, ...push });
    expect(parseWorkerEnv({ ...worker, ...twilio, ...push })).toMatchObject(push);
  });

  it.each([
    ['TWILIO_FROM', { ...twilio, TWILIO_FROM: '' }],
    ['SMTP_URL', { EMAIL_PROVIDER: 'smtp', EMAIL_FROM: 'a@example.com' }],
    ['EMAIL_FROM', { EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtps://mail.example.com' }],
    ['WEB_PUSH_PRIVATE_KEY', { ...push, WEB_PUSH_PRIVATE_KEY: '' }],
  ])('miss %s', (name, values) => {
    expect(() => parseWorkerEnv({ ...worker, ...values })).toThrow(name);
    expect(() => parseApiEnv({ ...valid, ...values })).toThrow(name);
  });

  it('never go to the log in production', () => {
    for (const name of ['SMS_PROVIDER', 'EMAIL_PROVIDER']) {
      expect(() =>
        parseWorkerEnv({ ...worker, NODE_ENV: 'production', [name]: 'console' }),
      ).toThrow(name);
    }
  });

  it('link to https in production', () => {
    const live = {
      ...worker,
      NODE_ENV: 'production',
      EMAIL_PROVIDER: 'smtp',
      SMTP_URL: 'smtps://mail.example.com',
      EMAIL_FROM: 'a@example.com',
    };
    const urls = {
      CUSTOMER_APP_URL: 'https://example.com',
      PARTNER_APP_URL: 'https://partner.example.com',
      DELIVERY_APP_URL: 'https://delivery.example.com',
    };
    expect(() => parseWorkerEnv(live)).toThrow(/CUSTOMER_APP_URL[\s\S]*DELIVERY_APP_URL/);
    expect(parseWorkerEnv({ ...live, ...urls })).toMatchObject(urls);
  });
});
