/** A slow first load, a load that stops, play with no network, and an update. */
import type { Page } from '@playwright/test';
import { en } from '../../src/strings/en';
import { NEXT_LABEL } from './bundles';
import {
  afterReload, careCounted, expect, expectCalmRetry, expectHome, expectKept, expectLively, MEAL, NEXT, openHome,
  pageErrors, report, STROKE, tally, test, toss, tryAgain,
} from './home';

/** About 1 Mbps, shared by the page and the offline copy its worker makes at the same time. */
const SLOW = 1_000_000 / 8;

test('a first load at about 1 Mbps takes its time and still arrives', async ({ page, site }) => {
  const errors = pageErrors(page);
  site.limit(SLOW);
  const start = Date.now();
  await page.goto(`${site.url}/?dev=1`, { timeout: 120_000 });
  const shown = Date.now();
  await expectHome(page, 200_000);
  const ready = Date.now();
  site.limit(null);
  report(`slow first load: ${Math.round((ready - start) / 1000)} s in all, ${Math.round((ready - shown) / 1000)} s of it getting ready`);
  expect(ready - shown, 'longer than the quiet a load may have').toBeGreaterThan(30_000);
  expect(await page.evaluate(() => window.night.phases), 'the calm retry never showed').not.toContain('retry');
  await expectLively(page);
  expect(errors).toEqual([]);
});

test('a load that stops for good ends in the calm retry, and Try again brings the home', async ({ page, site }) => {
  const errors = pageErrors(page);
  const model = site.hold(/^\/dogs\/[^/]+\/model\.glb$/, 200_000);
  await page.goto(`${site.url}/?dev=1`);
  await model.asked;
  const quiet = Date.now();
  await expectCalmRetry(page, 90_000);
  report(`a load that stops: the calm retry after ${Math.round((Date.now() - quiet) / 1000)} s`);
  // It stays calm: nothing loads again until the player asks.
  await page.waitForTimeout(5000);
  await expectCalmRetry(page, 1000);
  expect(await page.evaluate(() => window.night.phases.at(-1))).toBe('retry');
  model.release();
  await tryAgain(page);
  await expectLively(page);
  expect(errors).toEqual([]);
});

/** The worker holds the whole home once it is active. */
const keptForOffline = (page: Page): Promise<unknown> => page.evaluate(() => navigator.serviceWorker.ready.then(() => true));

test('after one full visit the home opens and plays with no network', async ({ page, context, site, browserName }) => {
  await openHome(page, site);
  await keptForOffline(page);
  const counted = await careCounted(page, STROKE);
  await page.close();
  // The site itself goes away, for the page and its worker alike. Chromium's page is told so too.
  await site.goOffline();
  if (browserName === 'chromium') await context.setOffline(true);
  const again = await context.newPage();
  const errors = pageErrors(again);
  await openHome(again, site);
  expectKept(await tally(again), counted);
  await expectLively(again);
  await careCounted(again, STROKE);
  await careCounted(again, MEAL);
  await toss(again);
  await expectLively(again);
  const offline = await tally(again);
  await again.reload();
  await expectHome(again);
  expectKept(await tally(again), offline);
  expect(errors).toEqual([]);
});

/** The version as the player reads it in Settings. */
async function versionLabel(page: Page): Promise<string> {
  await page.getByTestId('open-settings').tap();
  const label = page.getByTestId('version-label');
  await expect(label).toBeVisible();
  const text = (await label.textContent()) ?? '';
  await page.keyboard.press('Escape');
  await expect(label).toBeHidden();
  return text;
}

test('an update waits for the player, then shows the new label with the same counts', async ({ page, context, site }) => {
  await openHome(page, site);
  await keptForOffline(page);
  await careCounted(page, STROKE);
  await page.close();

  site.serve(NEXT);
  const later = await context.newPage();
  const errors = pageErrors(later);
  // Only the date can move on here: a whole false clock would also change how busy the page is.
  await later.addInitScript(() => {
    const now = Date.now;
    Date.now = () => now() + (window.nightAway ?? 0);
  });
  await openHome(later, site);
  const offer = later.getByTestId('apply-update');
  // The browser looks for a new version by itself after a page opens, but a busy one can put that off
  // for as long as the room is drawn. The game asks too, when it comes back into view after an hour.
  const byItself = await offer.waitFor({ timeout: 20_000 }).then(() => true, () => false);
  report(`update: the browser found it ${byItself ? 'by itself' : 'only once the game came back into view and asked'}`);
  if (!byItself) {
    await later.evaluate(() => window.night.hide(true));
    await later.evaluate(() => {
      window.nightAway = 61 * 60_000;
      window.night.hide(false);
    });
  }
  await expect(offer).toBeVisible({ timeout: 60_000 });
  await expect(offer).toHaveText(en.update.refresh);
  expect(await versionLabel(later), 'nothing changes before the player says so').not.toContain(NEXT_LABEL);
  // Care right before the tap belongs to the counts as well.
  const counted = await careCounted(later, STROKE);
  await afterReload(later, () => offer.tap(), 60_000);
  await expectHome(later);
  expect(await versionLabel(later)).toContain(NEXT_LABEL);
  const kept = await tally(later);
  report(`update: ${counted.flat().join(' ')} before, ${kept.flat().join(' ')} after`);
  expectKept(kept, counted);
  await expect(later.getByTestId('apply-update')).toHaveCount(0);
  await expectLively(later);
  expect(errors).toEqual([]);
});

/** Resolves once the browser has the next version waiting and the game offers it. */
async function offered(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then((registration) => registration.update()));
  const offer = page.getByTestId('apply-update');
  await expect(offer).toBeVisible({ timeout: 60_000 });
  return offer;
}

for (const during of ['with a connection', 'with the connection gone at the tap', 'with a second tab open'] as const) {
  test(`an update during the very first visit loads at one tap, ${during}`, async ({ page, context, site, browserName }) => {
    const errors = pageErrors(page);
    await openHome(page, site);
    await keptForOffline(page);
    expect(await page.evaluate(() => navigator.serviceWorker.controller), 'no worker looks after a first visit').toBeNull();
    const other = during === 'with a second tab open' ? await context.newPage() : null;
    if (other) await openHome(other, site);
    site.serve(NEXT);
    const offer = await offered(page);
    const counted = await careCounted(page, STROKE);
    let loads = 0;
    page.on('load', () => { loads += 1; });
    if (during === 'with the connection gone at the tap') {
      await site.goOffline();
      if (browserName === 'chromium') await context.setOffline(true);
    }
    const waits = await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
    report(`first visit, ${during}: at the tap the new version ${waits ? 'still waits' : 'is in place already'}`);
    await afterReload(page, () => offer.tap(), 60_000);
    await expectHome(page);
    expect(await versionLabel(page)).toContain(NEXT_LABEL);
    expectKept(await tally(page), counted);
    await expect(page.getByTestId('apply-update')).toHaveCount(0);
    await page.waitForTimeout(3000);
    expect(loads, 'one tap, one reload').toBe(1);
    // A second tab plays on until its own player says so.
    if (other) expect(await versionLabel(other)).not.toContain(NEXT_LABEL);
    expect(errors).toEqual([]);
  });
}

test('Later during the very first visit keeps the page, and the next opening has the new version', async ({ page, site }) => {
  const errors = pageErrors(page);
  await openHome(page, site);
  await keptForOffline(page);
  site.serve(NEXT);
  await offered(page);
  await page.getByTestId('update-dismiss').tap();
  await expect(page.getByTestId('apply-update')).toHaveCount(0);
  const counted = await careCounted(page, STROKE);
  expect(await versionLabel(page)).not.toContain(NEXT_LABEL);
  await afterReload(page, () => page.reload(), 60_000);
  await expectHome(page);
  // The worker may still be waiting for the earlier page. Then the offer is there again, and one tap takes it.
  if (!(await versionLabel(page)).includes(NEXT_LABEL)) {
    const offer = page.getByTestId('apply-update');
    await expect(offer).toBeVisible({ timeout: 60_000 });
    await afterReload(page, () => offer.tap(), 60_000);
    await expectHome(page);
  }
  expect(await versionLabel(page)).toContain(NEXT_LABEL);
  expectKept(await tally(page), counted);
  expect(errors).toEqual([]);
});
