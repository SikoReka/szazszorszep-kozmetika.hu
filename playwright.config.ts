import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:8788',
    trace: 'on-first-retry',
    headless: true,
  },
  webServer: {
    command: 'npx wrangler pages dev dist --port 8788 --ip 127.0.0.1 --d1 DB=szazszorszep-local-test --persist-to .wrangler/test-state',
    url: 'http://127.0.0.1:8788',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
