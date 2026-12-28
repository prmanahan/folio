import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  retries: 0,
  // 1 worker. The original reason (the backend rate limiter) no longer applies, since every spec mocks
  // its `/api/*` calls; no other reason is known. Whether more workers are safe has not been measured.
  workers: 1,
  // Fails the run if a file under e2e/ takes `test` from '@playwright/test' and so skips the unmocked-/api guard.
  globalSetup: './e2e/global-setup.ts',
  reporter: [['html', { open: 'never' }], ['list']],
  use: {
    baseURL: 'http://localhost:5173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command: 'npm run dev',
    cwd: './frontend',
    // Points the dev server's /api proxy at a closed port, so an unmocked call cannot reach a local
    // backend. This holds only when Playwright starts the server: a reused server already on :5173
    // still proxies to :3000.
    env: { FOLIO_E2E_CLOSED_API: '1' },
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
  },
});
