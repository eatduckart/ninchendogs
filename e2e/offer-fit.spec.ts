import { expect, test, type Page } from '@playwright/test';
import { FOOD_IDS, TOY_IDS } from '../src/game/ids';
import { en } from '../src/strings/en';
import { petAndReturn } from './petFromKeys';
import { pressStill } from './pressStill';

// A fresh local guest. Allow the emulator setting, block off-origin traffic and never press Sign in.
test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

async function openGuest(page: Page, baseURL: string | undefined) {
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
  await page.evaluate(() => document.fonts.ready);
  return care;
}

function coveredButtons(page: Page) {
  return page.locator('.nd-card button:visible, .nd-care-area button:visible, .nd-update button:visible, .nd-topbar button:visible')
    .evaluateAll((all) => all.filter((button) => {
      const notice = button.closest('.nd-update');
      if (notice && getComputedStyle(notice).clipPath !== 'none') return false;
      const r = button.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) return true;
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) return true;
      return !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }).map((button) => button.getAttribute('data-testid')));
}

test('at double text size the invitation makes room for Care and Later remains reachable', async ({ page, baseURL }) => {
  const care = await openGuest(page, baseURL);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const pets = page.locator('[data-testid^="dog-pet-"]');
  await expect(pets).toHaveCount(2);
  for (let i = 0; i < 2; i += 1) await petAndReturn(pets.nth(i));
  await care.focus();
  const card = page.getByTestId('sign-in-card');
  const covered = () => coveredButtons(page);

  await expect(card).toBeVisible({ timeout: 20_000 });
  // Keep a real, enlarged caption clear of the card even with both safe areas.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const insets = await page.addStyleTag({ content: 'html { --safe-top: 24px !important; --safe-bottom: 34px !important; }' });
  // Two presses on the same control within one slow stroke continue that stroke.
  // Give each viewport a fresh gesture and check the line for its own recipient.
  for (const [index, height, space] of [[0, 844, 200], [1, 680, 160]]) {
    await page.setViewportSize({ width: 320, height });
    const pet = pets.nth(index);
    const name = ((await pet.textContent()) ?? '').trim().slice(en.dogKeys.pet('').length);
    await petAndReturn(pet);
    await expect(page.locator('.nd-caption > span')).toHaveText(en.captions.petted.back(name));
    // A keyboard or switch user can stay on Pet with the caption and invitation present.
    const dogKeys = page.locator('.nd-dog-keys button');
    for (const key of await dogKeys.all()) {
      await key.focus();
      await expect(key).toBeFocused();
      await Promise.all([
        expect.poll(() => key.evaluate((button) => {
          const b = button.getBoundingClientRect();
          const keys = button.closest('.nd-dog-keys')!.getBoundingClientRect();
          // A storage notice can take this space briefly. Measure only with the invitation present.
          const offer = document.querySelector('.nd-offer')?.getBoundingClientRect();
          if (!offer) return false;
          return b.width >= 44 && b.height >= 44 && offer.top - keys.bottom >= 150 &&
            button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
        })).toBe(true),
        expect.poll(covered).toEqual([]),
      ]);
    }
    await care.focus();
    await Promise.all([
      expect.poll(() => card.evaluate((node, minSpace) => {
        const caption = document.querySelector('.nd-caption')!.getBoundingClientRect();
        const brand = document.querySelector('.nd-wordmark')!;
        const bar = document.querySelector('.nd-topbar')!.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        // The offer, its actions and a wrapped caption still leave a band for the room.
        return box.top - bar.bottom >= minSpace && caption.height > 0 && box.bottom + 8 <= caption.top &&
          node.scrollHeight <= node.clientHeight + 1 && brand.scrollWidth <= brand.clientWidth + 1;
      }, space)).toBe(true),
      expect.poll(covered).toEqual([]),
    ]);
  }
  await insets.evaluate((style) => { style.parentNode?.removeChild(style); });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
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

test('both pickers stay reachable alongside storage and update notices', async ({ page, baseURL }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined }));
  const care = await openGuest(page, baseURL);
  if (info.project.name === 'iphone-sized') {
    await page.addStyleTag({ content: ':root { --safe-top: 47px !important; --safe-bottom: 34px !important; }' });
  }
  const covered = () => coveredButtons(page);
  const settings = page.getByTestId('open-settings');
  const back = page.getByTestId('care-back');
  for (const kind of ['storage', 'update']) {
    const notice = page.getByTestId(`${kind}-notice`);
    if (kind === 'update') {
      // Give this visit a change to keep. A waiting update now has all three
      // actions, without relying on the dogs starting to play during the test.
      await petAndReturn(page.locator('[data-testid^="dog-pet-"]').first());
      await care.focus();
      await page.evaluate(() => document.dispatchEvent(new Event('version-ready')));
      await expect(notice).toContainText(en.update.blockedUnavailable);
      await expect(page.getByTestId('update-save-copy')).toBeVisible();
    }
    const dismiss = page.getByTestId(`${kind}-dismiss`);
    await expect(dismiss).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    for (const width of [340, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(covered).toEqual([]);
      await pressStill(care, 'mouse');
      await expect(page.getByTestId('care-food')).toBeFocused();
      for (const [choice, ids] of [['care-food', FOOD_IDS], ['care-toy', TOY_IDS]] as const) {
        const open = page.getByTestId(choice);
        await expect.poll(covered).toEqual([]);
        await pressStill(open, 'mouse');
        const choices = page.locator('.nd-picker [data-choice]');
        await Promise.all([
          expect(back).toBeVisible(),
          expect(choices).toHaveCount(ids.length),
          expect(choices.first()).toBeFocused(),
        ]);
        await Promise.all([
          expect.poll(covered).toEqual([]),
          // Even with the choices open, keep about a third of the phone clear for the scene.
          expect.poll(() => page.locator('.nd-hud').evaluate((hud) => {
            const bar = hud.querySelector('.nd-topbar')!.getBoundingClientRect();
            const caption = hud.querySelector('.nd-caption')!.getBoundingClientRect();
            return (caption.top - bar.bottom) / innerHeight;
          })).toBeGreaterThanOrEqual(1 / 3),
        ]);
        // The notice stays in the tab order and reveals its actions on focus.
        await settings.focus();
        await page.keyboard.press('Shift+Tab');
        await Promise.all([
          expect(dismiss).toBeFocused(),
          expect(notice).toHaveCSS('clip-path', 'none'),
        ]);
        // A held throw cannot move to make room when a keyboard reveals the notice.
        // Keep the whole top bar within the camera's upper allowance.
        const header = () => notice.evaluate((node) => Math.max(
          node.getBoundingClientRect().bottom,
          document.querySelector('.nd-topbar')!.getBoundingClientRect().bottom,
        ) / innerHeight);
        await Promise.all([
          expect.poll(covered).toEqual([]),
          expect.poll(header).toBeLessThanOrEqual(0.3),
        ]);
        if (kind === 'storage' && info.project.name === 'iphone-sized' && width === 340 && choice === 'care-food') {
          // A keyboard player can keep a copy without closing the drawer. The
          // confirmation shares the top edge even on a shorter browser page.
          await page.setViewportSize({ width: 320, height: 780 });
          const copy = page.getByTestId('storage-save-copy');
          await copy.focus();
          const file = page.waitForEvent('download');
          await page.keyboard.press('Enter');
          await expect(notice.locator('p')).toHaveText(en.settings.progress.bannerSavedHere);
          await expect(copy).toBeFocused();
          for (const viewport of [{ width: 320, height: 780 }, { width: 390, height: 664 }]) {
            await page.setViewportSize(viewport);
            expect(await header()).toBeLessThanOrEqual(0.3);
            expect(await page.locator('.nd-care-drawer').evaluate((drawer) =>
              drawer.getBoundingClientRect().height / innerHeight)).toBeLessThanOrEqual(0.2);
            expect(await covered()).toEqual([]);
          }
          await (await file).delete();
          await page.setViewportSize({ width, height: 844 });
        }
        await back.focus();
        await pressStill(back, 'mouse');
        await expect(open).toBeFocused();
      }
      await pressStill(care, 'mouse');
      await expect(notice).toHaveCSS('clip-path', 'none');
      await expect.poll(covered).toEqual([]);
    }
    await dismiss.click();
  }
});
