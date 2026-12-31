/** Arranging the room on the built bundle (gate G15), with the shop (G14) and the wider room: the January set. */
import { expect, test, type Page } from '@playwright/test';
import { RELEASE_SET } from '../src/dev/releaseSet';
import { ITEM_IDS } from '../src/game/ids';
import { en } from '../src/strings/en';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

const PIECE = ITEM_IDS[0];
const NAME = en.items[PIECE];

async function ready(page: Page): Promise<void> {
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready', { timeout: 150_000 });
}

/** Whether a record on this device holds the piece as placed. */
const keptPlaced = (page: Page): Promise<boolean> => page.evaluate(async (piece) => {
  const done = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  for (const { name } of await indexedDB.databases()) {
    const db = await done(indexedDB.open(name!));
    try {
      for (const store of db.objectStoreNames) {
        const records = await done(db.transaction(store).objectStore(store).getAll());
        if (JSON.stringify(records).includes(`"piece":"${piece}"`)) return true;
      }
    } finally {
      db.close();
    }
  }
  return false;
}, PIECE);

test('a piece bought in the shop comes to hand, and stands where it was set down after a reload', async ({ page, hasTouch }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const press = (id: string) => hasTouch ? page.getByTestId(id).tap() : page.getByTestId(id).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((set) => {
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify(set));
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
  }, RELEASE_SET);
  await page.goto('/?dev=1&seed=3');
  await ready(page);
  const tray = page.getByTestId('arrange-tray');
  const line = page.getByTestId('arrange-line');

  // Nothing of the player's own to arrange yet.
  await press('care-open');
  await expect(page.locator('.nd-tray button')).toHaveCount(5);
  await expect(page.getByTestId('care-arrange')).toHaveCount(0);
  await press('care-shop');
  await page.getByTestId(`shop-${PIECE}`).getByRole('button', { name: en.shop.buyPiece(NAME) }).click();
  await page.getByTestId('shop-confirm').focus();
  // A key held down on Confirm brings the piece to hand and sets nothing down.
  await page.keyboard.down('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(tray).toContainText(NAME);
  await expect(page.getByTestId('arrange-place')).toBeFocused();
  for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(line).toHaveText(en.arrange.tapSquare);
  await expect(page.locator('.nd-sr-only[role="status"]').first()).toContainText(`${NAME}. ${en.arrange.tapSquare}`);

  await press('arrange-place');
  await expect(line).toHaveText(en.arrange.placed);
  await expect(page.getByTestId('arrange-put-away')).toBeVisible();
  await expect.poll(() => keptPlaced(page), { timeout: 30_000 }).toBe(true);
  await press('arrange-done');
  await expect(tray).toHaveCount(0);
  await expect(page.getByTestId('care-open')).toBeVisible();
  // The device has held the piece for some frames by now, and nothing says it is in storage.
  await expect(page.locator('.nd-caption')).not.toContainText(en.shop.inStorage(NAME));

  await page.reload();
  await ready(page);
  await press('care-open');
  await expect(page.locator('.nd-tray button')).toHaveCount(6);
  if (info.project.name === 'phone') await sixFit(page);
  await press('care-arrange');
  // The list reads the room on screen, so the piece stands in it.
  await expect(page.getByTestId(`arrange-pick-${PIECE}-1`)).toContainText(en.arrange.inRoom);
  await expect(page.getByTestId(`arrange-bring-${PIECE}`)).toHaveCount(0);
  await press('arrange-done');
  expect(errors).toEqual([]);
});

test('one tap brings the January set, and Back to today keeps the piece for the next time', async ({ page, hasTouch }, info) => {
  test.skip(info.project.name !== 'phone', 'One phone covers the two buttons.');
  const press = (id: string) => hasTouch ? page.getByTestId(id).tap() : page.getByTestId(id).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // A device that has chosen before starts on its own choice, here today's game.
  await page.addInitScript(() => {
    localStorage.setItem('ninchendogs.gates.v1', localStorage.getItem('ninchendogs.gates.v1') ?? '{}');
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
  });
  const choose = async (name: string) => {
    await press('dev-toggle');
    await press('dev-tab-gates');
    const reloaded = page.waitForEvent('load');
    await page.getByRole('button', { name }).click();
    await reloaded;
    await ready(page);
  };
  await page.goto('/?dev=1&seed=3');
  await ready(page);
  await choose('Try the January set');
  await press('care-open');
  await press('care-shop');
  await page.getByTestId(`shop-${PIECE}`).getByRole('button', { name: en.shop.buyPiece(NAME) }).click();
  await press('shop-confirm');
  await press('arrange-place');
  await expect(page.getByTestId('arrange-line')).toHaveText(en.arrange.placed);
  await expect.poll(() => keptPlaced(page), { timeout: 30_000 }).toBe(true);
  await press('arrange-done');

  await choose('Back to today');
  expect(await page.evaluate(() => localStorage.getItem('ninchendogs.gates.v1'))).toBe('{}');
  // Today's game may have the set in it one day; this visit is without it either way.
  await page.evaluate(() => localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({
    'economy.wallet': 'off', 'economy.shop': 'off', 'home.arrange': 'off', 'home.room': 'today',
  })));
  await page.reload();
  await ready(page);
  await press('care-open');
  await expect(page.locator('.nd-tray button')).toHaveCount(4);
  await press('care-open');
  expect(await keptPlaced(page)).toBe(true);

  await choose('Try the January set');
  await press('care-open');
  await press('care-arrange');
  await expect(page.getByTestId(`arrange-pick-${PIECE}-1`)).toContainText(en.arrange.inRoom);
});

/** Every phone width, also at double text size: whole buttons, one row at the usual size, and a drawer no taller than with five. */
async function sixFit(page: Page): Promise<void> {
  const before = page.viewportSize()!;
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 340, 360, 390, 884]) {
    await page.setViewportSize({ width, height: width === 884 ? 1104 : 844 });
    for (const scale of [100, 200]) {
      await page.evaluate((value) => { document.documentElement.style.fontSize = value + '%'; }, scale);
      const where = `${width}px and ${scale}%`;
      const tray = await page.locator('.nd-tray button').evaluateAll((all) => all.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute('data-testid'), top: Math.round(r.top),
          fits: r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight &&
            el.scrollWidth <= el.clientWidth + 1 && el.querySelector('span')!.getClientRects().length === 1,
        };
      }));
      expect(tray.filter((b) => !b.fits), `the drawer at ${where}`).toEqual([]);
      expect(new Set(tray.map((b) => b.top)).size, `rows at ${where}`).toBe(scale === 100 || width === 884 ? 1 : 3);
      const height = await page.locator('.nd-care-drawer').evaluate((el) => el.getBoundingClientRect().height);
      expect(height, `the drawer at ${where}`).toBeLessThanOrEqual(scale === 100 ? 87 : 177);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.setViewportSize(before);
}
