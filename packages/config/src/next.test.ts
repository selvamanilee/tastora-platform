import { createNextConfig } from './next';

describe('createNextConfig', () => {
  const before = process.env;
  const configure = (env: Record<string, string>) => {
    process.env = { NODE_ENV: 'test', VERCEL: '1', ...env };
    return createNextConfig();
  };
  afterEach(() => {
    process.env = before;
  });

  const API = 'https://api.example.com';

  it('sends everything straight to the API', async () => {
    const config = configure({ NEXT_PUBLIC_API_URL: API });
    expect(config.env).toMatchObject({ NEXT_PUBLIC_API_URL: API, NEXT_PUBLIC_LIVE_URL: API });
    expect(await config.rewrites()).toEqual([]);
  });

  it('passes requests on when the app has an address of its own', async () => {
    const app = 'https://app.example.net';
    const config = configure({ NEXT_PUBLIC_API_URL: API, APP_PROXY_URL: app });
    expect(config.env).toMatchObject({ NEXT_PUBLIC_API_URL: app, NEXT_PUBLIC_LIVE_URL: API });
    expect(await config.rewrites()).toEqual([
      { source: '/api/v1/:path*', destination: `${API}/api/v1/:path*` },
    ]);
  });

  it('refuses to build without a safe address', () => {
    expect(() => configure({})).toThrow(/NEXT_PUBLIC_API_URL/);
    expect(() => configure({ NEXT_PUBLIC_API_URL: 'http://api.example.com' })).toThrow(/https/);
  });
});
