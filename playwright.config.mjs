// @ts-check
// Playwright config: end-to-end checks of the calculator pages, served by a
// small static file server (scripts/serve.mjs) on port 8788.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:8788',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'node scripts/serve.mjs 8788',
    url: 'http://127.0.0.1:8788/calculators/',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
