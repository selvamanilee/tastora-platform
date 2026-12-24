import { parseApiEnv } from './env';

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

  it('refuses development-only settings in production', () => {
    const production = { ...valid, NODE_ENV: 'production' };
    expect(() => parseApiEnv(production)).not.toThrow();
    expect(() => parseApiEnv({ ...production, SMS_PROVIDER: 'console' })).toThrow(/SMS_PROVIDER/);
    expect(() =>
      parseApiEnv({ ...production, AUTH_SECRET: 'local-only-secret-from-the-example-file' }),
    ).toThrow(/AUTH_SECRET/);
  });
});
