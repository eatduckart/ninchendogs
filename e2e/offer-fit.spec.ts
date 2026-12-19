import { expect, test } from '@playwright/test';

// A fresh local guest. Allow the emulator setting, block off-origin traffic and never press Sign in.
test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

test('at double text size the invitation makes room for Care and Later remains reachable', async ({ page, baseURL }) => {
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Use the local Playwright preview');
  const origin = new URL(baseURL).origin;
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  // Signal a waiting update through the normal callback without registering a worker or reloading.
  await page.route((url) => url.origin === origin && url.pathname.startsWith('/assets/virtual_pwa-register-'),
    (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `export function registerSW({ onNeedRefresh }) {
        document.addEventListener('version-ready', onNeedRefresh);
        return async () => {};
      }`,
    }));
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
  await page.goto('/?emulators=1');
  const care = page.getByTestId('care-open');
  await expect(care).toBeVisible({ timeout: 150_000 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const pets = page.locator('[data-testid^="dog-pet-"]');
  await expect(pets).toHaveCount(2);
  for (const pet of await pets.all()) await pet.press('Enter');
  await care.focus();
  const card = page.getByTestId('sign-in-card');
  const buttons = page.locator('.nd-card button:visible, .nd-care-area button:visible, .nd-update button:visible');
  const covered = () => buttons.evaluateAll((all) => all.filter((button) => {
    const r = button.getBoundingClientRect();
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) return true;
    return !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }).map((button) => button.getAttribute('data-testid')));

  await expect(card).toBeVisible({ timeout: 20_000 });
  for (const width of [340, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(card.getByRole('button')).toHaveCount(2);
    await expect.poll(covered).toEqual([]);
    await care.click();
    await page.getByTestId('care-food').click();
    await expect(page.getByTestId('care-back')).toBeVisible();
    await expect.poll(covered).toEqual([]);
    await expect(card).toBeHidden();
    await care.focus();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('care-food')).toBeFocused();
    await expect(card).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(care).toBeFocused();
    await expect(card).toBeVisible();
    await expect.poll(covered).toEqual([]);
  }
  const later = page.getByTestId('sign-in-card-later');
  const settings = page.getByTestId('open-settings');
  await later.focus();
  await page.evaluate(() => document.dispatchEvent(new Event('version-ready')));
  const updateLater = page.getByTestId('update-dismiss');
  await expect(updateLater).toBeVisible();
  await expect(card).toBeHidden();
  await expect(settings).toBeFocused();
  for (const width of [340, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(covered).toEqual([]);
  }
  await updateLater.press('Enter');
  await expect(settings).toBeFocused();
  await expect(card).toBeVisible();
  await expect.poll(covered).toEqual([]);
  await later.click();
  await expect(card).toBeHidden();
});
