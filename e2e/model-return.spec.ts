/** A quick return in WebKit can end a successful response after its first chunk. */
import { expect, test } from '@playwright/test';
import { en } from '../src/strings/en';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

test('a short model gets one fresh read before asking for Try again', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone-sized', 'The interrupted transfer is independent of screen size.');
  const issues: string[] = [];
  page.on('pageerror', (error) => issues.push(error.name));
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
  const timeout = 60_000;
  await page.goto('/');
  await expect(app).toHaveAttribute('data-phase', 'ready', { timeout });
  const rosterSize = await pets.count();
  expect(rosterSize).toBeGreaterThanOrEqual(2);
  expect(attempts).toBe(2);

  shorten = 2;
  await page.reload();
  await expect(app).toHaveAttribute('data-phase', 'retry', { timeout });
  expect(attempts).toBe(4);
  await expect(pets).toHaveCount(0);
  await page.getByRole('button', { name: en.retry.action, exact: true }).tap();
  await expect(app).toHaveAttribute('data-phase', 'ready', { timeout });
  await expect(pets).toHaveCount(rosterSize);
  expect(attempts).toBe(5);
  // Include the first draw on the new canvas in the check.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(issues).toEqual([]);
});
