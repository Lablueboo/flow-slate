import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:43128',
    browserName: 'chromium',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node dist/server/main.mjs',
    url: 'http://127.0.0.1:43128/api/health',
    env: { FLOWSLATE_PORT: '43128' },
    reuseExistingServer: false,
  },
});
