/**
 * Smoke test of the built bundle on phone- and desktop-sized screens. It speaks only through
 * the shared selectors (data-phase, data-testid), so it holds for whichever dogs are home.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { FOOD_IDS, TOY_IDS } from '../src/game/ids';

/** First load downloads every dog's model, and CI renders WebGL in software. */
const LOAD_TIMEOUT = 150_000;

/** Every food choice in the picker, whichever foods the pantry offers. */
const FOOD_CHOICE = FOOD_IDS.map((id) => `[data-testid="food-${id}"]`).join(', ');
/** The last toy in the basket (the newest one added). */
const NEWEST_TOY = `[data-testid="toy-${TOY_IDS[TOY_IDS.length - 1]}"]`;

/** Everything the page reports as an error, so a test can insist there is none. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Google and Firebase hosts: a guest's visit on a local copy must never contact any of them. */
const GOOGLE_HOSTS = /(^|\.)(googleapis\.com|firebaseapp\.com|accounts\.google\.com|apis\.google\.com|gstatic\.com)$/;

/** Every request the page makes to Google or Firebase, so a test can insist there is none. */
function collectGoogleRequests(page: Page): string[] {
  const hosts: string[] = [];
  page.on('request', (request) => {
    const { hostname } = new URL(request.url());
    if (GOOGLE_HOSTS.test(hostname)) hosts.push(hostname);
  });
  return hosts;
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
  const google = collectGoogleRequests(page);
  await page.goto('/');
  await expectHome(page);
  await expect(page.locator('canvas#stage')).toBeVisible();
  // The home shows only the Care button: the dogs show what they would like themselves (G3).
  await expect(page.getByTestId('care-open')).toBeVisible();
  await expect(page.getByTestId('care-food')).toHaveCount(0);

  await press(page.getByTestId('care-open'), hasTouch);
  await press(page.getByTestId('care-food'), hasTouch);
  await press(page.locator(FOOD_CHOICE).first(), hasTouch);
  await expect(page.getByTestId('care-food'), 'the drawer closes after a choice').toHaveCount(0);
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');

  await press(page.getByTestId('care-open'), hasTouch);
  await press(page.getByTestId('care-toy'), hasTouch);
  await press(page.locator(NEWEST_TOY), hasTouch);
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');

  await press(page.getByTestId('open-settings'), hasTouch);
  await expect(page.getByTestId('version-label')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('version-label')).toBeHidden();

  expect(errors).toEqual([]);
  // A guest never loads Firebase: sign-in is not set up on a local copy, and nothing contacts Google.
  expect(google).toEqual([]);
});

test("opens a dog's card from the keyboard and puts it away again", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expectHome(page);
  const opener = page.locator('[data-testid^="dog-open-"]').first();
  await opener.focus();
  await page.keyboard.press('Enter');
  const card = page.getByTestId('dog-card');
  await expect(card).toBeVisible();
  await expect(card.getByTestId('dog-card-mood')).not.toBeEmpty();
  await expect(card.getByTestId('dog-card-want')).not.toBeEmpty();
  await expect(card.getByTestId('dog-card-pet')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(opener).toBeFocused();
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

/** The dev Gates tab's framing line: each dog's on-screen box in CSS px from the canvas's top left. */
interface Framing { readonly dog: string; readonly heightPx: number; readonly box: { left: number; top: number; right: number; bottom: number } }

async function readFraming(page: Page): Promise<Framing[]> {
  const raw = await page.getByTestId('dev-dog-framing').getAttribute('data-framing');
  return raw ? (JSON.parse(raw) as Framing[]) : [];
}

test("a tap on a dog in the scene opens that dog's card, and the dev camera switch reframes the home live", async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  // First-run hints already seen, so only the home shows (the storage key the UI reads).
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'card', 'care', 'install-ios'])));
  await page.goto('/?dev=1');
  await expectHome(page);
  await press(page.getByTestId('dev-toggle'), hasTouch);
  await press(page.getByTestId('dev-tab-gates'), hasTouch);
  const line = page.getByTestId('dev-dog-framing');
  await expect(line).toHaveAttribute('data-framing', /heightPx/, { timeout: 15_000 });
  // The panel is hidden (the framing line keeps measuring), so a tap reaches the scene.
  await page.addStyleTag({ content: '#dev-tools, .dev-panel, .dev-toggle { visibility: hidden !important; }' });

  const stage = await page.locator('canvas#stage').boundingBox();
  expect(stage).not.toBeNull();
  const card = page.getByTestId('dog-card');
  // The dogs move about, so a tap may land beside one: try a few times, as a player would.
  let opened: string | null = null;
  for (let attempt = 0; attempt < 8 && !opened; attempt++) {
    await page.waitForTimeout(1200);
    const dogs = await readFraming(page);
    const target = dogs[attempt % Math.max(1, dogs.length)];
    if (!target) continue;
    const x = stage!.x + (target.box.left + target.box.right) / 2;
    const y = stage!.y + (target.box.top * 0.4 + target.box.bottom * 0.6);
    if (hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    const shown = await card.waitFor({ timeout: 2500 }).then(() => card.getAttribute('data-dog'), () => null);
    if (shown === target.dog) opened = shown;
    else if (shown) await page.keyboard.press('Escape');
  }
  expect(opened, 'a tap on a dog opens that dog\'s card').not.toBeNull();
  await expect(card.getByTestId('dog-card-mood')).not.toBeEmpty();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);

  // The camera switch applies at once: the dogs stand at a different size on screen.
  const tallest = (rows: Framing[]): number => Math.max(0, ...rows.map((row) => row.heightPx));
  const before = tallest(await readFraming(page));
  // Wide is the framing used until G2 is decided; close is nearer, so the dogs stand taller.
  await page.locator('input[name="dev-gate-home.camera"][value="close"]').evaluate((input: HTMLInputElement) => input.click());
  await expect.poll(async () => Math.abs(tallest(await readFraming(page)) - before), { timeout: 10_000 }).toBeGreaterThan(2);
  expect(errors).toEqual([]);
});

/** Each element's width and how wide its content wants to be, in CSS px. */
async function widths(locator: Locator): Promise<{ width: number; content: number }[]> {
  return locator.evaluateAll((els) => els.map((el) => ({ width: el.getBoundingClientRect().width, content: el.scrollWidth })));
}

test('with the text enlarged to double, the Care choices and a dog\'s card stay readable and full size', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'card', 'care', 'install-ios'])));
  await page.goto('/');
  await expectHome(page);
  // As a browser's larger default text does: everything sized in rem doubles.
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  for (const [button, choices] of [['care-food', '[data-testid^="food-"]'], ['care-toy', '[data-testid^="toy-"]']] as const) {
    await press(page.getByTestId('care-open'), hasTouch);
    await press(page.getByTestId(button), hasTouch);
    const found = await widths(page.locator(`.nd-picker ${choices}`));
    expect(found.length).toBeGreaterThan(0);
    for (const { width, content } of found) {
      // Every choice at least a 44 px target, and no label running out of its button.
      expect(width).toBeGreaterThanOrEqual(44);
      expect(content).toBeLessThanOrEqual(Math.ceil(width) + 1);
    }
    await press(page.getByTestId('care-back'), hasTouch);
    await press(page.getByTestId('care-open'), hasTouch);
  }

  const opener = page.locator('[data-testid^="dog-open-"]').first();
  await opener.focus();
  await page.keyboard.press('Enter');
  const card = page.getByTestId('dog-card');
  await expect(card).toBeVisible();
  // The name is written across, never one letter a line.
  const title = card.locator('.nd-title');
  const { height, lineHeight } = await title.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    lineHeight: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3,
  }));
  expect(height).toBeLessThan(lineHeight * 2.5);
  expect(errors).toEqual([]);
});

test("a dog's card, its outfit choice unfolded too, ends above the middle of the screen", async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'card', 'care', 'install-ios'])));
  await page.goto('/');
  await expectHome(page);
  const card = page.getByTestId('dog-card');
  let measured = 0;
  for (const opener of await page.locator('[data-testid^="dog-open-"]').all()) {
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(card).toBeVisible();
    const outfit = card.getByTestId('dog-card-outfit');
    // The card rises into place; measure once it has settled.
    const bottom = async (): Promise<number> => {
      await page.waitForTimeout(400);
      return card.evaluate((el) => el.getBoundingClientRect().bottom / window.innerHeight);
    };
    expect(await bottom()).toBeLessThanOrEqual(0.5);
    if ((await outfit.count()) > 0) {
      await outfit.locator('summary').click();
      // The choice takes the place of the two lines and Pet and Call.
      await expect(card.getByTestId('dog-card-pet')).toBeHidden();
      expect(await bottom()).toBeLessThanOrEqual(0.5);
      await outfit.locator('summary').click();
      await expect(card.getByTestId('dog-card-pet')).toBeVisible();
      measured += 1;
    }
    await card.getByTestId('dog-card-close').click();
    await expect(card).toHaveCount(0);
  }
  test.skip(measured === 0, 'no dog at home has outfits');
  expect(errors).toEqual([]);
});
