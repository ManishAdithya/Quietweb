import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests load the unpacked extension built with `npm run build:e2e` (dist-e2e/, host
 * permissions pre-granted) into Chromium and drive the offline QuietWeb Lab on *.localhost:7300.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  webServer: {
    command: 'node test-site/server.mjs --port 7300',
    url: 'http://news.localhost:7300/',
    reuseExistingServer: true,
    timeout: 15_000,
  },
});
