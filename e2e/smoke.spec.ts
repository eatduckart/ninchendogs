/**
 * Smoke test of the built bundle on phone- and desktop-sized screens. It speaks only through
 * the shared selectors (data-phase, data-testid), so it holds for whichever dogs are home.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { gateValue } from '../src/config/gates';
import { FOOD_IDS, TOY_IDS } from '../src/game/ids';
import { en } from '../src/strings/en';
import { petFromRoom } from './petFromRoom';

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

/** Anything that would sit over the scene as a panel about a dog. */
const PANEL = '#app [role="dialog"], #app dialog[open]';

/** An element's on-screen size in CSS px. */
async function size(target: Locator): Promise<{ width: number; height: number }> {
  return target.evaluate((el) => {
    const { width, height } = el.getBoundingClientRect();
    return { width, height };
  });
}

test('pets and calls a dog from the keyboard through focus-only buttons without a menu', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
  await page.goto('/');
  await expectHome(page);
  const row = page.locator('.nd-dog-keys');
  const pet = page.locator('[data-testid^="dog-pet-"]').first();
  const call = page.locator('[data-testid^="dog-call-"]').first();
  // Hidden until focused: the home shows nothing about the dogs.
  expect((await size(row)).width).toBeLessThanOrEqual(1);
  await pet.focus();
  expect((await size(row)).width).toBeGreaterThan(44);
  for (const target of [pet, call]) {
    const { width, height } = await size(target);
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
  // For screen readers only: Pet carries how the dog seems and what it would like, never on screen.
  const name = ((await pet.textContent()) ?? '').trim().slice(en.dogKeys.pet('').length);
  expect(name.length).toBeGreaterThan(0);
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await expect(pet).toHaveAccessibleDescription(new RegExp(`^${escaped} seems [^.]+\\. ${escaped} [^.]+\\.$`));
  expect((await size(page.locator('[data-testid^="dog-about-"]').first())).width).toBeLessThanOrEqual(1);
  // Every line the polite live region is given, from here on.
  await page.locator('.nd-sr-only[role="status"]').evaluate((region) => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    new MutationObserver(() => heard.push(region.textContent ?? '')).observe(region, { childList: true, characterData: true, subtree: true });
  });
  await petFromRoom(pet);
  // The pet reaches the dog, and its line reaches screen readers.
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: string[] }).heard.join(' | ')))
    .toContain(en.captions.petted.back(name));
  await call.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(PANEL)).toHaveCount(0);
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');
  await call.evaluate((el) => (el as HTMLElement).blur());
  expect((await size(row)).width).toBeLessThanOrEqual(1);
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

async function openFraming(page: Page, hasTouch: boolean, option: 'room' | 'close-up') {
  await page.addInitScript((choice) => {
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'home.closeUp': choice }));
  }, option);
  await page.goto('/?dev=1&seed=7');
  await expectHome(page);
  await press(page.getByTestId('dev-toggle'), hasTouch);
  await press(page.getByTestId('dev-tab-gates'), hasTouch);
  const line = page.getByTestId('dev-dog-framing');
  await expect(line).toHaveAttribute('data-framing', /heightPx/, { timeout: 15_000 });
  // The panel is hidden (the framing line keeps measuring), so a tap reaches the scene.
  await page.addStyleTag({ content: '#dev-tools, .dev-panel, .dev-toggle { visibility: hidden !important; }' });

  const stage = await page.locator('canvas#stage').boundingBox();
  if (!stage) throw new Error('The home needs a visible stage.');
  return stage;
}

test('with the room choice a tap keeps all dogs in view without a menu', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  const stage = await openFraming(page, hasTouch, 'room');
  const hud = page.locator('.nd-hud');
  const parts = await hud.evaluate((el) => el.childElementCount);
  // A tap on each dog where it stands: the dog notices (the sim hears it, as the unit tests show),
  // and the home stays as it was, with nothing opened over the scene.
  let tapped = 0;
  for (const target of await readFraming(page)) {
    const x = stage.x + (target.box.left + target.box.right) / 2;
    const y = stage.y + (target.box.top * 0.4 + target.box.bottom * 0.6);
    if (hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    tapped += 1;
    await page.waitForTimeout(800);
    await expect(page.locator(PANEL)).toHaveCount(0);
    await expect(page.getByTestId('close-up-back')).toHaveCount(0);
    expect(await hud.evaluate((el) => el.childElementCount)).toBe(parts);
  }
  expect(tapped, 'the framing line lists the dogs at home').toBeGreaterThan(0);
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');

  // The follow camera keeps every dog at home on screen: each one's middle is on the stage.
  const dogs = await readFraming(page);
  expect(dogs.length).toBeGreaterThanOrEqual(2);
  for (const { dog, heightPx, box } of dogs) {
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    expect(heightPx, dog).toBeGreaterThan(0);
    expect(middle.x, dog).toBeGreaterThan(0);
    expect(middle.x, dog).toBeLessThan(stage.width);
    expect(middle.y, dog).toBeGreaterThan(0);
    expect(middle.y, dog).toBeLessThan(stage.height);
  }
  expect(errors).toEqual([]);
});

async function readyForContact(page: Page, hasTouch: boolean) {
  const stage = await openFraming(page, hasTouch, 'close-up');
  // Wait for the greeting and one new framing reading. The clock keeps running.
  await page.waitForFunction(() => {
    const dev = (window as Window & { ninchendogsDev?: { snapshot(): { simTime: number } } }).ninchendogsDev;
    return (dev?.snapshot().simTime ?? 0) >= 6;
  });
  await page.waitForTimeout(1100);
  const dogs = await readFraming(page);
  expect(dogs.length).toBeGreaterThanOrEqual(2);
  const { box } = dogs[0];
  const x = stage.x + (box.left + box.right) / 2;
  const y = stage.y + box.top * 0.45 + box.bottom * 0.55;
  return { x, y, dogs };
}

test('a scene tap comes closer, Back restores Care and keyboard Pet returns through Escape', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  const { x, y, dogs } = await readyForContact(page, hasTouch);
  const { dog } = dogs[0];
  if (hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  const back = page.getByTestId('close-up-back');
  const care = page.getByTestId('care-open');
  await expect(back).toHaveAccessibleName(en.care.back);
  await expect(care).toHaveCount(0);
  await expect(page.locator(PANEL)).toHaveCount(0);
  await expect(page.locator('[data-testid^="dog-pet-"]')).toHaveCount(1);
  await expect(page.getByTestId(`dog-pet-${dog}`)).toHaveCount(1);
  const target = await size(back);
  expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
  await expect.poll(async () => {
    const height = (await readFraming(page)).find(row => row.dog === dog)?.heightPx ?? 0;
    const free = await page.locator('.nd-hud').evaluate(el =>
      el.querySelector('.nd-caption')!.getBoundingClientRect().top - el.getBoundingClientRect().top);
    const share = height / free;
    return share >= 0.55 && share <= 0.65;
  }, { timeout: 15_000 }).toBe(true);
  await press(back, hasTouch);
  await expect(care).toBeVisible();
  const pet = page.getByTestId(`dog-pet-${dogs[1].dog}`);
  const name = ((await pet.textContent()) ?? '').trim().slice(en.dogKeys.pet('').length);
  await pet.press('Enter');
  await expect(back).toBeFocused();
  await expect(page.locator('.nd-caption > span')).toHaveText(en.captions.petted.back(name));
  await page.keyboard.press('Escape');
  await expect(pet).toBeFocused();
  await expect(care).toBeVisible();
  expect(errors).toEqual([]);
});

test('one stroke starts in the room and continues through the reduced-motion cut until the hand lifts', async ({ page, hasTouch }, info) => {
  test.skip(info.project.name !== 'desktop');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { x, y, dogs } = await readyForContact(page, hasTouch);
  const inContact = () => page.evaluate(() => {
    const dev = (window as Window & { ninchendogsDev?: { snapshot(): { dogs: { id: string; petting: unknown }[] } } }).ninchendogsDev;
    return dev?.snapshot().dogs.filter(d => d.petting).map(d => d.id);
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x, y + 24, { steps: 4 });
    await expect(page.getByTestId('close-up-back')).toBeVisible();
    await expect.poll(inContact).toEqual([dogs[0].dog]);
    await page.mouse.move(x + 30, y + 60, { steps: 6 });
    await expect.poll(inContact).toEqual([dogs[0].dog]);
  } finally {
    await page.mouse.up();
  }
  await expect.poll(inContact).toEqual([]);
  await expect(page.getByTestId('close-up-back')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('care-open')).toBeVisible();
  expect(errors).toEqual([]);
});

/** Each element's width and how wide its content wants to be, in CSS px. */
async function widths(locator: Locator): Promise<{ width: number; content: number }[]> {
  return locator.evaluateAll((els) => els.map((el) => ({ width: el.getBoundingClientRect().width, content: el.scrollWidth })));
}

test('with the text enlarged to double, the Care choices and the focus-only Pet and Call stay readable and full size', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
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

  await page.locator('[data-testid^="dog-pet-"]').first().focus();
  const keys = await widths(page.locator('.nd-dog-keys button'));
  expect(keys.length).toBeGreaterThan(0);
  for (const { width, content } of keys) {
    expect(width).toBeGreaterThanOrEqual(44);
    expect(content).toBeLessThanOrEqual(Math.ceil(width) + 1);
  }
  expect(errors).toEqual([]);
});

test('the keyboard reaches Wardrobe in close-up and returns through both Back controls', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  if (hasTouch) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.fontSize = '200%';
    }));
  }
  await openFraming(page, hasTouch, 'close-up');
  await page.getByTestId('open-settings').press('Enter');
  await expect(page.getByTestId('version-label')).toBeVisible();
  await expect(page.getByTestId('settings-wardrobe')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const keys = page.locator('[data-testid^="dog-close-up-"]');
  const count = await page.locator('[data-testid^="dog-pet-"]').count();
  expect(count).toBeGreaterThan(0);
  await expect(keys).toHaveCount(count);
  let pickers = 0;
  for (let i = 0; i < count; i++) {
    const key = keys.nth(i);
    await key.press('Enter');
    const back = page.getByTestId('close-up-back');
    await expect(back).toBeFocused();
    const icon = page.getByTestId('close-up-wardrobe');
    if (await icon.count()) {
      pickers++;
      await expect(icon).toHaveAccessibleName(en.outfits.title);
      await expect(icon).toHaveAttribute('title', en.outfits.title);
      const box = await size(icon);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      await page.keyboard.press('Tab');
      await expect(icon).toBeFocused();
      await page.keyboard.press('Enter');
      const seasonal = page.getByTestId('wardrobe-seasonal');
      await expect(seasonal).toBeFocused();
      const picker = page.locator('.nd-close-bar .nd-picker');
      const choices = picker.locator('[aria-pressed]');
      expect(await choices.count()).toBeGreaterThanOrEqual(3);
      for (const button of await picker.getByRole('button').all()) {
        await button.focus();
        await expect.poll(() => button.evaluate(el => {
          const b = el.getBoundingClientRect();
          return b.width >= 44 && b.height >= 44 && el.scrollWidth <= el.clientWidth + 1
            && el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
        })).toBe(true);
      }
      const last = choices.last();
      await last.press('Enter');
      await expect(last).toHaveAttribute('aria-pressed', 'true');
      await expect(picker.locator('[aria-pressed="true"]')).toHaveCount(1);
      await seasonal.press('Enter');
      await expect(seasonal).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');
      await expect(icon).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await expect(key).toBeFocused();
  }
  expect(pickers).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Settings keeps Wardrobe with the room choice', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'home.closeUp': 'room' }));
  });
  await page.goto(gateValue('home.closeUp', false) === 'room' ? '/' : '/?dev=1');
  await expectHome(page);
  await press(page.getByTestId('open-settings'), hasTouch);
  const version = page.getByTestId('version-label');
  await expect(version).toBeVisible();
  // The progress announcement must already be in the accessibility tree before its first message.
  await expect(page.locator('.nd-progress-section').getByRole('status')).toHaveCount(1);
  // A browser bringing the last control into view should scroll only the body.
  await version.evaluate((button) => button.scrollIntoView({ block: 'start' }));
  await expect(version).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.nd-sheet-head button')).toBeInViewport({ ratio: 1 });
  const save = page.getByTestId('save-copy');
  await save.focus();
  const gaps = await save.evaluate((button) => {
    const body = button.closest('.nd-sheet-body')!.getBoundingClientRect();
    button.scrollIntoView({ block: 'start' });
    const above = button.getBoundingClientRect().top - body.top;
    // At ordinary text size the button may be too near the end to scroll all the way up.
    button.scrollIntoView({ block: 'end' });
    return { above, below: body.bottom - button.getBoundingClientRect().bottom };
  });
  expect(gaps.above, 'room above the focused button for its ring').toBeGreaterThanOrEqual(5);
  expect(gaps.below, 'room below the focused button for its ring').toBeGreaterThanOrEqual(5);
  const wardrobe = page.getByTestId('settings-wardrobe');
  test.skip((await wardrobe.count()) === 0, 'no dog at home has outfits');
  await expect(wardrobe.locator('h3')).toHaveText('Wardrobe');
  const groups = wardrobe.locator('fieldset');
  expect(await groups.count()).toBeGreaterThan(0);
  for (const group of await groups.all()) {
    await expect(group.locator('legend')).not.toBeEmpty();
    const tiles = group.locator('label.nd-choice');
    // Follow the seasons, No outfit, then the dog's own outfits.
    expect(await tiles.count()).toBeGreaterThanOrEqual(3);
    const last = tiles.last();
    await press(last, hasTouch);
    await expect(last.locator('input')).toBeChecked();
    await press(tiles.first(), hasTouch);
    await expect(tiles.first().locator('input')).toBeChecked();
    const { height } = await size(tiles.first());
    expect(height).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press('Escape');
  await expect(wardrobe).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');
  expect(errors).toEqual([]);
});
