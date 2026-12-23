import { defineConfig, devices } from '@playwright/test';

/** NINCHENDOGS_E2E_PORT moves the preview server, so a run never clashes with another one on 5340. */
const PORT = Number(process.env.NINCHENDOGS_E2E_PORT) || 5340;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PREVIEW = `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`;

/**
 * CI has just built dist in its own step (and uploads that same bundle), so it sets
 * NINCHENDOGS_E2E_PREBUILT=1 to smoke-test exactly that build instead of building again.
 */
const prebuilt = process.env.NINCHENDOGS_E2E_PREBUILT === '1';
const ci = Boolean(process.env.CI);
/**
 * Locally, NINCHENDOGS_E2E_CHANNEL=chrome (or msedge) runs the smoke test in an installed browser,
 * so no Playwright browser download is needed. CI installs Playwright's own Chromium instead.
 */
const channel = process.env.NINCHENDOGS_E2E_CHANNEL || undefined;

/** Smoke tests run against the built bundle, never the dev server. */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  // A home that never loads fails every test the same slow way; stop early.
  maxFailures: ci ? 2 : 0,
  // CI renders WebGL in software; one page at a time keeps loading times steady.
  workers: ci ? 1 : undefined,
  // On GitHub anyone can read the log and what a job keeps, so there only plain text of our own is
  // written: Playwright's own words, traces and pictures can show the page. By hand all of it stays.
  reporter: ci ? [['./scripts/e2e/plain-report.mjs', { outputFile: 'dev-dist/smoke.txt' }]] : [['list']],
  // Every dog's model is large, and some tests load the home twice.
  timeout: 300_000,
  use: {
    baseURL: BASE_URL,
    channel,
    trace: ci ? 'off' : 'retain-on-failure',
    screenshot: ci ? 'off' : 'only-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    {
      name: 'iphone-sized',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: prebuilt ? PREVIEW : `npm run build && ${PREVIEW}`,
    url: `${BASE_URL}/`,
    reuseExistingServer: !ci,
    // Includes the production build when one is needed.
    timeout: 300_000,
  },
});
