import { defineConfig, devices } from '@playwright/test';

/**
 * Looks at a live deployment from outside. It reads, signs nobody in and leaves nothing behind.
 * See docs/deployment/README.md.
 */
export default defineConfig({
  testDir: 'smoke',
  reporter: 'list',
  // A deployment that is seconds old may still be warming up.
  retries: 2,
  use: {
    ...devices['Desktop Chrome'],
    actionTimeout: 15_000,
    // Only for a rehearsal with certificates of your own. The certificate has a test of its own.
    ignoreHTTPSErrors: process.env.SMOKE_OWN_CERTIFICATES === 'true',
  },
});
