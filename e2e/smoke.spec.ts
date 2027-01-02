/**
 * Smoke test of the built bundle on phone- and desktop-sized screens. It speaks only through
 * the shared selectors (data-phase, data-testid), so it holds for whichever dogs are home.
 */
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { GATE_SWITCHES } from '../src/config/gates';
import { RELEASE_SET } from '../src/dev/releaseSet';
import { FOOD_IDS, TOY_IDS } from '../src/game/ids';
import { en } from '../src/strings/en';
import { petAndReturn } from './petFromKeys';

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

test('pets and calls a dog from the keyboard through focus-only buttons, and nothing opens', async ({ page }) => {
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
  // Pet comes closer to that dog. Only its own key is left then, and Back has the focus.
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('close-up-back')).toBeFocused();
  await expect(page.locator('[data-testid^="dog-pet-"]')).toHaveCount(1);
  await expect(page.locator(PANEL)).toHaveCount(0);
  // The pet reaches the dog, and its line reaches screen readers.
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: string[] }).heard.join(' | ')))
    .toContain(en.captions.petted.back(name));
  await page.keyboard.press('Escape');
  await expect(pet).toBeFocused();
  await expect(page.getByTestId('care-open')).toBeVisible();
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

/** Read every checked option, including those outside the set. A set equal to today reads as today. */
async function expectGateChoices(page: Page, target: 'set' | 'today'): Promise<void> {
  const today = Object.fromEntries(GATE_SWITCHES.map((sw) => [sw.key, sw.decided ?? sw.provisional]));
  const wanted: Record<string, string> = target === 'set' ? { ...today, ...RELEASE_SET } : today;
  const same = Object.entries(today).every(([key, value]) => wanted[key] === value);
  // The whole line: nothing in it says that the game on screen plays other choices.
  await expect(page.getByTestId('dev-release-state')).toHaveText(
    same ? "This device is set to today's game." : 'This device is set to the January set.',
  );
  const checked = await page.locator('input[name^="dev-gate-"]:checked').evaluateAll((inputs: HTMLInputElement[]) =>
    Object.fromEntries(inputs.map(({ name, value }) => [name.slice('dev-gate-'.length), value])),
  );
  expect(checked).toEqual(wanted);
  // Even when both look the same, Back to today leaves a choice for the next visit.
  const saved = await page.evaluate(() => localStorage.getItem('ninchendogs.gates.v1'));
  expect(saved).not.toBeNull();
  if (target === 'today') expect(JSON.parse(saved!)).toEqual({});
}

test('the dev mode link starts on the January set, and going back to today is kept', async ({ page, hasTouch }, info) => {
  test.skip(info.project.name !== 'phone', 'One phone covers the link.');
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
  const openGates = async () => {
    await expectHome(page);
    await press(page.getByTestId('dev-toggle'), hasTouch);
    await press(page.getByTestId('dev-tab-gates'), hasTouch);
  };
  await page.goto('/?dev=1');
  await expectHome(page);
  // The home itself was loaded on the set, not only the line in the panel.
  await press(page.getByTestId('care-open'), hasTouch);
  await expect(page.getByTestId('care-shop')).toBeVisible();
  await press(page.getByTestId('care-open'), hasTouch);
  await openGates();
  await expectGateChoices(page, 'set');
  const reloaded = page.waitForEvent('load');
  await press(page.getByRole('button', { name: 'Back to today' }), hasTouch);
  await reloaded;
  await expectHome(page);
  await page.goto('/?dev=0');
  await expectHome(page);
  await page.goto('/?dev=1');
  await openGates();
  await expectGateChoices(page, 'today');
  expect(errors).toEqual([]);
});

for (const address of ['/', '/?dev=0']) {
  test(`seven taps on the version at ${address} load the January set once, with dev mode on`, async ({ page, hasTouch }, info) => {
    test.skip(info.project.name !== 'phone', 'One phone covers the taps.');
    const errors = collectErrors(page);
    await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
    await page.goto(address);
    await expectHome(page);
    let loads = 0;
    page.on('load', () => { loads += 1; });
    await press(page.getByTestId('open-settings'), hasTouch);
    const version = page.getByTestId('version-label');
    await version.scrollIntoViewIfNeeded();
    const reloaded = page.waitForEvent('load');
    // All seven from inside the page: on a slow machine, taps sent one by one land too far apart to count.
    await version.evaluate((label: HTMLElement) => { for (let tap = 0; tap < 7; tap += 1) label.click(); });
    await reloaded;
    await expectHome(page);
    await press(page.getByTestId('dev-toggle'), hasTouch);
    await press(page.getByTestId('dev-tab-gates'), hasTouch);
    await expectGateChoices(page, 'set');
    expect(loads).toBe(1);
    expect(errors).toEqual([]);
  });
}

/** The shop as today's game does not have it: its button in Care tells the two games apart. */
function shopTheOtherWay() {
  const parts = GATE_SWITCHES.filter((sw) => sw.key === 'economy.wallet' || sw.key === 'economy.shop');
  const shopToday = parts.every((sw) => (sw.decided ?? sw.provisional) === 'on');
  return { shopToday, chosen: Object.fromEntries(parts.map((sw) => [sw.key, shopToday ? 'off' : 'on'])) };
}

test('seven taps on the version load the choices this device made before, once', async ({ page, hasTouch }, info) => {
  test.skip(info.project.name !== 'phone', 'One phone covers the taps.');
  const { shopToday, chosen } = shopTheOtherWay();
  await page.addInitScript((choices) => {
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
    // Written once, so a later load shows what the game itself kept.
    localStorage.setItem('ninchendogs.gates.v1', localStorage.getItem('ninchendogs.gates.v1') ?? JSON.stringify(choices));
  }, chosen);
  const expectShop = async (shown: boolean) => {
    await expectHome(page);
    await press(page.getByTestId('care-open'), hasTouch);
    await expect(page.locator('.nd-tray')).toBeVisible();
    await expect(page.getByTestId('care-shop')).toHaveCount(shown ? 1 : 0);
    await press(page.getByTestId('care-open'), hasTouch);
  };
  await page.goto('/');
  await expectShop(shopToday);
  let loads = 0;
  page.on('load', () => { loads += 1; });
  await press(page.getByTestId('open-settings'), hasTouch);
  const version = page.getByTestId('version-label');
  await version.scrollIntoViewIfNeeded();
  const reloaded = page.waitForEvent('load');
  await version.evaluate((label: HTMLElement) => { for (let tap = 0; tap < 7; tap += 1) label.click(); });
  await reloaded;
  await expectShop(!shopToday);
  await press(page.getByTestId('dev-toggle'), hasTouch);
  await expect(page.getByTestId('dev-tab-gates')).toBeVisible();
  expect(loads).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ninchendogs.gates.v1')!))).toEqual(chosen);
});

test('seven taps on the version stay on the page while this visit is not being saved', async ({ page, hasTouch }, info) => {
  test.skip(info.project.name !== 'phone', 'One phone covers the taps.');
  await page.addInitScript((choices) => {
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify(choices));
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
  }, shopTheOtherWay().chosen);
  await page.goto('/');
  await expectHome(page);
  // A moment of care that only this visit holds.
  const pet = page.locator('[data-testid^="dog-pet-"]').first();
  const name = ((await pet.textContent()) ?? '').trim().slice(en.dogKeys.pet('').length);
  await petAndReturn(pet);
  await expect(page.locator('.nd-sr-only[role="status"]')).toContainText(en.captions.petted.back(name));
  let loads = 0;
  page.on('load', () => { loads += 1; });
  await press(page.getByTestId('open-settings'), hasTouch);
  const version = page.getByTestId('version-label');
  await version.scrollIntoViewIfNeeded();
  await version.evaluate((label: HTMLElement) => { for (let tap = 0; tap < 7; tap += 1) label.click(); });
  await expect(page.getByTestId('dev-toggle')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator(PANEL)).toHaveCount(0);
  await press(page.getByTestId('dev-toggle'), hasTouch);
  await press(page.getByTestId('dev-tab-gates'), hasTouch);
  await expect(page.getByTestId('dev-release-state')).toContainText('The game on screen plays other choices until it is reloaded.');
  await press(page.getByRole('button', { name: 'Try the January set' }), hasTouch);
  await expect(page.locator('#dev-tabpanel [role="status"]')).toContainText('This visit is not being saved on this device');
  expect(loads).toBe(0);
});

test('a tap comes closer to that dog, and a tap beside it or the way back returns', async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
    // Today's switches, as everyone plays: dev mode otherwise starts on the January set.
    localStorage.setItem('ninchendogs.gates.v1', '{}');
  });
  await page.goto('/?dev=1');
  await expectHome(page);
  await press(page.getByTestId('dev-toggle'), hasTouch);
  await press(page.getByTestId('dev-tab-gates'), hasTouch);
  await expect(page.getByTestId('dev-dog-framing')).toHaveAttribute('data-framing', /heightPx/, { timeout: 15_000 });
  await page.addStyleTag({ content: '#dev-tools, .dev-panel, .dev-toggle { visibility: hidden !important; }' });
  const stage = (await page.locator('canvas#stage').boundingBox())!;
  const tap = (x: number, y: number) => hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const back = page.getByTestId('close-up-back');
  const comeCloser = async () => {
    // It may walk on between the reading and the tap: read again and tap where it is now.
    await expect(async () => {
      const [dog] = await readFraming(page);
      await tap(stage.x + (dog!.box.left + dog!.box.right) / 2, stage.y + dog!.box.top * 0.4 + dog!.box.bottom * 0.6);
      await expect(back).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 30_000 });
  };
  const [before] = await readFraming(page);
  await comeCloser();
  await expect(page.getByTestId('care-open')).toHaveCount(0);
  await expect.poll(async () => Math.max(...(await readFraming(page)).map((dog) => dog.heightPx)), { timeout: 20_000 })
    .toBeGreaterThan(1.5 * before!.heightPx);
  // High on the wall, beside the dog. (Right after coming closer it still counts as a double tap.)
  await expect(async () => {
    await tap(stage.x + 12, stage.y + 60);
    await expect(page.getByTestId('care-open')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(back).toHaveCount(0);
  // The extra history step is tidied away a moment later (src/ui/hooks.ts).
  await expect.poll(() => page.evaluate(() => !!(history.state as { ndLayer?: boolean } | null)?.ndLayer), { timeout: 10_000 }).toBe(false);

  await comeCloser();
  await page.evaluate(() => history.back());
  await expect(page.getByTestId('care-open')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');
  expect(errors).toEqual([]);
});

test("with petting in the room, a tap on a dog opens nothing over it, and the camera keeps every dog in view", async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  // First-run hints already seen, so only the home shows (the storage key the UI reads).
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
  // Today's switches, but for the close view: dev mode can still show the home as it was without it.
  await page.addInitScript(() => localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'home.closeUp': 'room' })));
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
  const hud = page.locator('.nd-hud');
  const parts = await hud.evaluate((el) => el.childElementCount);
  // A tap on each dog where it stands: the dog notices (the sim hears it, as the unit tests show),
  // and the home stays as it was, with nothing opened over the scene.
  let tapped = 0;
  for (const target of await readFraming(page)) {
    const x = stage!.x + (target.box.left + target.box.right) / 2;
    const y = stage!.y + (target.box.top * 0.4 + target.box.bottom * 0.6);
    if (hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    tapped += 1;
    await page.waitForTimeout(800);
    await expect(page.locator(PANEL)).toHaveCount(0);
    expect(await hud.evaluate((el) => el.childElementCount)).toBe(parts);
  }
  expect(tapped, 'the framing line lists the dogs at home').toBeGreaterThan(0);
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready');

  // The follow camera keeps every dog at home on screen: each one's middle is on the stage.
  const dogs = await readFraming(page);
  expect(dogs.length).toBeGreaterThanOrEqual(2);
  for (const [index, { heightPx, box }] of dogs.entries()) {
    const role = `dog ${index + 1}`;
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    expect(heightPx, role).toBeGreaterThan(0);
    expect(middle.x, role).toBeGreaterThan(0);
    expect(middle.x, role).toBeLessThan(stage!.width);
    expect(middle.y, role).toBeGreaterThan(0);
    expect(middle.y, role).toBeLessThan(stage!.height);
  }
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

test("each dressed dog's outfit is chosen in the Wardrobe in Settings", async ({ page, hasTouch }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
  await page.goto('/');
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

/** How many pixels of a drawn control are as dark as its ink. */
async function darkPixels(page: Page, control: Locator): Promise<number> {
  const png = (await control.screenshot()).toString('base64');
  const blank = await page.context().newPage();
  const count = await blank.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data: px } = context.getImageData(0, 0, image.width, image.height);
    let dark = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i]! < 70 && px[i + 1]! < 70 && px[i + 2]! < 90) dark += 1;
    return dark;
  }, png);
  await blank.close();
  return count;
}

test('the title and the room controls keep their dark ink in a browser that darkens pages by itself', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can be told to darken pages');
  test.setTimeout(LOAD_TIMEOUT * 2);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  const browser = await page.context().newCDPSession(page);
  await browser.send('Emulation.setAutoDarkModeOverride', { enabled: true });
  await page.goto('/');
  await expect(page.locator('[data-phase="ready"]')).toBeAttached({ timeout: LOAD_TIMEOUT });
  for (const control of [page.locator('.nd-wordmark'), page.locator('.nd-topbar > .nd-scene-button'), page.locator('.nd-care-area > .nd-scene-button')]) {
    expect(await darkPixels(page, control)).toBeGreaterThan(60);
  }
});
