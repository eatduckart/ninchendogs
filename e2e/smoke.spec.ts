/**
 * Smoke test of the built bundle on phone- and desktop-sized screens. It speaks only through
 * the shared selectors (data-phase, data-testid), so it holds for whichever dogs are home.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { FOOD_IDS } from '../src/game/ids';

/** First load downloads every dog's model, and CI renders WebGL in software. */
const LOAD_TIMEOUT = 150_000;

/** Every food choice in the picker, whichever foods the pantry offers. */
const FOOD_CHOICE = FOOD_IDS.map((id) => `[data-testid="food-${id}"]`).join(', ');

/** Everything the page reports as an error, so a test can insist there is none. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Waits until loading settles, then insists it settled on the home rather than the retry screen. */
async function expectHome(page: Page): Promise<void> {
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-phase', /^(ready|retry)$/, { timeout: LOAD_TIMEOUT });
  await expect(app, 'every dog loads without needing a retry').toHaveAttribute('data-phase', 'ready');
}

/** A real tap on touch screens, a click on desktop. */
async function press(target: Locator, hasTouch: boolean): Promise<void> {
  if (hasTouch) await target.tap();
  else await target.click();
}

test('boots to the home, serves food and shows the version in settings', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expectHome(page);
  await expect(page.locator('canvas#stage')).toBeVisible();
  await expect(page.locator('[data-testid^="dog-chip-"]').first()).toBeVisible();

  await press(page.getByTestId('care-food'), hasTouch);
  await press(page.locator(FOOD_CHOICE).first(), hasTouch);
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');

  await press(page.getByTestId('open-settings'), hasTouch);
  await expect(page.getByTestId('version-label')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('version-label')).toBeHidden();

  expect(errors).toEqual([]);
});

test('comes back to the home after a reload', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expectHome(page);
  await page.reload();
  await expectHome(page);
  expect(errors).toEqual([]);
});
