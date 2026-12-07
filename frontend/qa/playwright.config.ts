import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
const results = fileURLToPath(new URL('../../qa-results/', import.meta.url));

export default defineConfig({
  testDir: '..',
  testMatch: [
    'tests/auth.e2e.ts', 'tests/guest.e2e.ts', 'tests/guest-login-home.e2e.ts',
    'tests/front-desk.e2e.ts', 'tests/reception.e2e.ts', 'tests/housekeeping.e2e.ts',
    'tests/kamra.e2e.ts', 'tests/i18n.e2e.ts', 'qa/tests/*.spec.ts',
  ],
  fullyParallel: false, workers: 1, retries: 0, timeout: 45_000,
  outputDir: results + 'artifacts',
  reporter: [['list'], ['html', { outputFolder: results + 'playwright-report', open: 'never' }],
    ['json', { outputFile: results + 'results.json' }], ['./case-reporter.ts']],
  globalTeardown: '../scripts/e2e-database.mjs',
  use: {
    baseURL: 'http://localhost:5174', viewport: { width: 1440, height: 1000 },
    screenshot: 'on', trace: 'retain-on-failure', video: 'retain-on-failure',
    launchOptions: { channel: 'chrome' },
  },
  webServer: [
    { command: 'node qa/prepare-and-start.mjs', cwd: '..', url: 'http://127.0.0.1:3301/api/health', reuseExistingServer: false, timeout: 120_000 },
    { command: 'node node_modules/vite/bin/vite.js --host localhost --port 5174 --strictPort', cwd: '..', url: 'http://localhost:5174', env: { VITE_API_BASE_URL: 'http://127.0.0.1:3301/api' }, reuseExistingServer: false },
  ],
});
