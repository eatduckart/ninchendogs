/** Production-bundle checks for the calm retry and the files installed with a worker. */
import { expect, test } from '@playwright/test';
import music from '../public/audio/RECEIPT.json' with { type: 'json' };
import { en } from '../src/strings/en';

const pets = '[data-testid^="dog-pet-"]';
const timeout = 60_000;

test.describe('decoder recovery', () => {
  // Only the page asks for the decoder here. The worker has its own install request.
  test.use({ serviceWorkers: 'block' });

  test('one Try again after an interrupted decoder brings the whole home back', async ({ page, hasTouch }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let attempts = 0;
    await page.route('**/decoders/meshopt_decoder.js?*', (route) =>
      ++attempts === 1 ? route.abort('internetdisconnected') : route.continue());
    await page.goto('/');
    const start = await page.evaluate(() => performance.timeOrigin);
    const app = page.locator('#app');
    await expect(app).toHaveAttribute('data-phase', 'retry', { timeout });
    await expect(page.locator(pets)).toHaveCount(0);
    const retry = page.getByRole('button', { name: en.retry.action, exact: true });
    if (hasTouch) await retry.tap();
    else await retry.click();
    await expect(app).toHaveAttribute('data-phase', 'ready', { timeout });
    expect(await page.locator(pets).count()).toBeGreaterThanOrEqual(2);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(start);
    expect(attempts).toBe(2);
    expect(errors).toEqual([]);
  });
});

test('the installed worker keeps the entire home ready on an offline reopen', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready', { timeout });
  const rosterSize = await page.locator(pets).count();
  expect(rosterSize).toBeGreaterThanOrEqual(2);
  const staged = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const names = (await caches.keys()).filter((name) => name.startsWith('workbox-precache'));
    const files = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return files.flat().map(({ url }) => {
      const asset = new URL(url);
      return asset.pathname + asset.search;
    });
  });
  expect(staged.filter((url) => /^\/dogs\/[^/]+\/model\.glb\?v=[a-f0-9]{12}$/.test(url))).toHaveLength(rosterSize);
  expect(staged.filter((url) => /^\/dogs\/[^/]+\/mark\.webp\?v=[a-f0-9]{12}$/.test(url))).toHaveLength(rosterSize);
  expect(staged).toContainEqual(expect.stringMatching(/^\/decoders\/meshopt_decoder\.js\?v=[a-f0-9]{12}$/));
  expect(staged).toContainEqual(expect.stringMatching(/^\/props\/sofa\.glb\?v=[a-f0-9]{12}$/));
  await context.setOffline(true);
  try {
    await page.close();
    const reopened = await context.newPage();
    await reopened.goto('/');
    await expect(reopened.locator('#app')).toHaveAttribute('data-phase', 'ready', { timeout });
    await expect(reopened.locator(pets)).toHaveCount(rosterSize);
  } finally {
    await context.setOffline(false);
  }
});

test('whole daypart tracks serve short range requests on an offline return', async ({ page, context, browserName }, info) => {
  test.skip(info.project.name !== 'iphone-sized', 'Byte ranges do not depend on viewport size.');
  const tracks = music.files.map(({ path, sha256 }) => `/audio/${path}?v=${sha256.slice(0, 12)}`);
  const lengths = music.files.map(({ bytes }) => bytes);
  expect(tracks).toHaveLength(3);

  // Playwright can pause a worker's network request in Chromium. Close the last
  // game tab before releasing the track, then inspect storage without starting
  // another game that could fill the cache itself.
  let held = false;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  if (browserName === 'chromium') {
    await context.route((url) => url.pathname + url.search === tracks[0], async (route) => {
      if (route.request().serviceWorker() && !route.request().headers().range) {
        held = true;
        await pending;
      }
      await route.continue();
    });
  }
  let probe = page;
  try {
    await page.goto('/');
    await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready', { timeout });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (browserName === 'chromium') {
      await expect.poll(() => held, { timeout }).toBe(true);
      await page.close();
    }
  } finally {
    release();
  }
  if (page.isClosed()) {
    probe = await context.newPage();
    await probe.goto('/icons/icon.svg');
  }
  await expect.poll(() => probe.evaluate(async (urls) => {
    const cache = await caches.open('audio-v1');
    return Promise.all(urls.map(async (url) => {
      const response = await cache.match(url);
      return response?.status === 200 ? (await response.blob()).size : 0;
    }));
  }, tracks), { timeout }).toEqual(lengths);

  await probe.close();
  await context.setOffline(true);
  try {
    const reopened = await context.newPage();
    await reopened.goto('/');
    await expect(reopened.locator('#app')).toHaveAttribute('data-phase', 'ready', { timeout });
    const ranges = await reopened.evaluate((urls) => Promise.all(urls.map(async (url) => {
      const response = await fetch(url, { headers: { Range: 'bytes=0-1' } });
      return [response.status, response.headers.get('Content-Range'), (await response.blob()).size];
    })), tracks);
    expect(ranges).toEqual(lengths.map((length) => [206, `bytes 0-1/${length}`, 2]));
  } finally {
    await context.setOffline(false);
  }
});
