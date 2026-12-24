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

  it('refuses development-only settings in production', () => {
    const production = { ...valid, NODE_ENV: 'production' };
    expect(() => parseApiEnv(production)).not.toThrow();
    expect(() => parseApiEnv({ ...production, SMS_PROVIDER: 'console' })).toThrow(/SMS_PROVIDER/);
    expect(() =>
      parseApiEnv({ ...production, AUTH_SECRET: 'local-only-secret-from-the-example-file' }),
    ).toThrow(/AUTH_SECRET/);
  });
});
