import { defineConfig, devices } from '@playwright/test';

/** Expects the full stack to be running with seeded data. See docs/testing/README.md. */
export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
