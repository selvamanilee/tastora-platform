import { loadRootEnvFile } from './env-file';

const LOCAL_API_URL = 'http://localhost:3001';

/** The Next.js configuration shared by all four web apps. */
export function createNextConfig() {
  loadRootEnvFile();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!apiUrl && process.env.VERCEL) {
    throw new Error('Set NEXT_PUBLIC_API_URL in the Vercel project before deploying.');
  }
  if (process.env.VERCEL && !apiUrl?.startsWith('https://')) {
    throw new Error('NEXT_PUBLIC_API_URL must start with https://.');
  }

  // For addresses that do not share a domain with the API, such as *.vercel.app: the app passes requests
  // on, so that the cookie that keeps people signed in belongs to the app's own address.
  const appUrl = process.env.APP_PROXY_URL;
  if (appUrl && !apiUrl) throw new Error('APP_PROXY_URL needs NEXT_PUBLIC_API_URL.');

  return {
    reactStrictMode: true,
    poweredByHeader: false,
    // These two stop `next dev` writing an AGENTS.md into every app.
    agentRules: false,
    experimental: { agentUpgrade: false as const },
    transpilePackages: ['@tastora/ui', '@tastora/api-client'],
    env: {
      NEXT_PUBLIC_API_URL: appUrl ?? apiUrl ?? LOCAL_API_URL,
      // A connection that stays open cannot be passed on, and needs no cookie.
      NEXT_PUBLIC_LIVE_URL: apiUrl ?? LOCAL_API_URL,
      NEXT_PUBLIC_RELEASE: process.env.RELEASE ?? process.env.VERCEL_GIT_COMMIT_SHA ?? '',
    },
    rewrites: async () =>
      appUrl ? [{ source: '/api/v1/:path*', destination: `${apiUrl}/api/v1/:path*` }] : [],
    headers: async () => [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          // What a page may load is left open: Razorpay's window decides that for itself.
          {
            key: 'Content-Security-Policy',
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
          },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ],
  };
}
