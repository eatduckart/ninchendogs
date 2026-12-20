/** A quick return in WebKit can end a successful response after its first chunk. */
import { expect, test } from '@playwright/test';
import { en } from '../src/strings/en';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

test('a short model gets one fresh read before asking for Try again', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone-sized', 'The interrupted transfer is independent of screen size.');
  const issues: string[] = [];
  // WebKit can give different promise reports the same name. Keep the step and
  // category for a future replay without logging raw messages or asset URLs.
  let step = 'first open';
  page.on('pageerror', (error) => {
    const detail = error.message + '\n' + (error.stack ?? '');
    const area = /bindSamplers|enableEffect/.test(detail) ? 'renderer'
      : /Cache API|CacheStorage/.test(detail) ? 'offline storage'
      : /AbortError/.test(detail) ? 'cancellation' : error.name;
    issues.push(`${step} · ${area}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') issues.push('browser error');
    if (message.text().includes('Length in header does not match')) issues.push('incomplete model reached the renderer');
  });
  let selected = '';
  let attempts = 0;
  let shorten = 1;
  await page.route('**/dogs/*/model.glb?*', async (route) => {
    const url = route.request().url();
    selected ||= url;
    if (url !== selected) return route.continue();
    attempts++;
    if (shorten === 0) return route.continue();
    shorten--;
    const response = await route.fetch();
    const prefix = (await response.body()).subarray(0, 16_112);
    await route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: prefix });
  });
  const app = page.locator('#app');
  const pets = page.locator('[data-testid^="dog-pet-"]');
  // The self-hosted decoder is the room's only script loaded from a blob.
  const decoder = page.locator('head script[src^="blob:"]');
  const timeout = 60_000;
  await page.goto('/');
  await expect(app).toHaveAttribute('data-phase', 'ready', { timeout });
  const rosterSize = await pets.count();
  expect(rosterSize).toBeGreaterThanOrEqual(2);
  expect(attempts).toBe(2);
  await expect(decoder).toHaveCount(1);

  step = 'reload';
  shorten = 2;
  await page.reload();
  await expect(app).toHaveAttribute('data-phase', 'retry', { timeout });
  expect(attempts).toBe(4);
  await expect(pets).toHaveCount(0);
  await expect(decoder).toHaveCount(0);
  step = 'try again';
  await page.getByRole('button', { name: en.retry.action, exact: true }).tap();
  await expect(app).toHaveAttribute('data-phase', 'ready', { timeout });
  await expect(pets).toHaveCount(rosterSize);
  expect(attempts).toBe(5);
  await expect(decoder).toHaveCount(1);
  // Include the first draw on the new canvas in the check.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(issues).toEqual([]);
});
