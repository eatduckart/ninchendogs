import { defineConfig, devices } from '@playwright/test';

/**
 * The night run in real browser engines (.github/workflows/night.yml), on the built bundle at
 * 390 x 844 with touch. Its files end in .night.ts, so the day's smoke run (playwright.config.ts,
 * which reads *.spec.ts under e2e/) never picks them up.
 *
 *   npx playwright test -c playwright.night.config.ts --project=chromium
 *
 * NINCHENDOGS_E2E_CHANNEL=chrome uses an installed Chrome, NINCHENDOGS_E2E_PREBUILT=1 keeps the
 * bundles already built, and NINCHENDOGS_NIGHT_MINUTES sets how long the stay lasts.
 */
const ci = Boolean(process.env.CI);
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } as const;

// The report can be downloaded, so it holds steps only: no picture of the room and no copy of the page.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

export default defineConfig({
  testDir: 'e2e/night',
  testMatch: '*.night.ts',
  globalSetup: './e2e/night/build.ts',
  forbidOnly: ci,
  // Never a second try: a case that settles only sometimes is worth knowing about.
  retries: 0,
  // One home at a time: the machine draws in software and shares it with nothing else.
  workers: 1,
  reporter: ci ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  // A home can take a few minutes on a slow connection, and some cases load it three times.
  timeout: 420_000,
  use: {
    screenshot: 'off',
    video: 'off',
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: false, sources: true },
  },
  projects: [
    { name: 'chromium', use: { ...phone, browserName: 'chromium', channel: process.env.NINCHENDOGS_E2E_CHANNEL || undefined } },
    // Safari's engine, introduced as an iPhone so the game takes its iPhone paths.
    { name: 'webkit', use: { ...devices['iPhone 14'], ...phone, browserName: 'webkit' } },
  ],
});
