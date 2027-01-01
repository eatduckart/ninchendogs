/** The first visit after the January release, in ordinary play on the built bundle (gates G14 and G15). */
import { expect, test, type Page } from '@playwright/test';
import { ITEM_IDS } from '../src/game/ids';
import { PIECES } from '../src/game/items';
import december from '../src/save/schema1.fixture.json' with { type: 'json' };
import { WELCOME } from '../src/save/wallet';
import { en } from '../src/strings/en';

test.use({ trace: 'off', screenshot: 'off' });

const KEY = 'main:guest:abc';
const PIECE = ITEM_IDS[0];
const NAME = en.items[PIECE];

/** Reads this guest's record from the device, or puts one there first. */
const record = (page: Page, put?: unknown) => page.evaluate(async ([key, save]) => {
  const done = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const open = indexedDB.open('ninchendogs', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('saves');
  const db = await done(open);
  try {
    const saves = db.transaction('saves', save ? 'readwrite' : 'readonly').objectStore('saves');
    if (save) {
      saves.put(key, 'main:current-guest');
      saves.put(save, `${key}:last-good`);
      await done(saves.put(save, key));
    }
    return await done(saves.get(key)) as Record<string, unknown>;
  } finally {
    db.close();
  }
}, [KEY, put] as const);

async function ready(page: Page): Promise<void> {
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready', { timeout: 150_000 });
}

test('a December save opens whole with the shop, and keeps every count with its first piece, also offline', async ({ page, context, hasTouch }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const press = (id: string) => hasTouch ? page.getByTestId(id).tap() : page.getByTestId(id).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // The record is on the device before the game first looks.
  await page.goto('/manifest.webmanifest');
  await record(page, december);
  await page.evaluate(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));

  await page.goto('/');
  await ready(page);
  await press('care-open');
  await expect(page.getByTestId('care-shop')).toBeVisible();
  // Nothing of the player's own to arrange yet.
  await expect(page.getByTestId('care-arrange')).toHaveCount(0);
  await press('care-shop');
  const sheet = page.getByRole('dialog', { name: en.shop.title });
  await expect(sheet).toContainText(en.shop.balance(WELCOME));
  // Opening the game and looking round the shop leaves everything kept as it was. On a slow machine a dog can have
  // played by itself by now, which adds a count of its own.
  const { schema, createdAt, dogs, pantry, seen } = december;
  const kept = { dogs: expect.objectContaining(dogs), pantry, seen, createdAt };
  expect(await record(page)).toEqual(expect.objectContaining({ schema, ...kept }));

  await page.getByTestId(`shop-${PIECE}`).getByRole('button', { name: en.shop.buyPiece(NAME) }).click();
  await page.getByTestId('shop-confirm').click();
  await press('arrange-place');
  await expect(page.getByTestId('arrange-line')).toHaveText(en.arrange.placed);
  const held = { schema: 2, owned: { [PIECE]: { count: 1, paid: PIECES[PIECE].price } }, ...kept };
  await expect.poll(async () => {
    const now = await record(page);
    return [now, (now.placement as { placed: unknown[] } | null)?.placed.length];
  }, { timeout: 30_000 }).toEqual([expect.objectContaining(held), 1]);

  const { placement } = await record(page);

  // The next visit has no network, and the same home with the piece in the same place.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await press('care-open');
  await expect(page.getByTestId('care-arrange')).toBeVisible();
  await press('care-shop');
  await expect(sheet).toContainText(en.shop.balance(WELCOME - PIECES[PIECE].price));
  await expect(page.getByTestId(`shop-${PIECE}`)).toContainText(en.shop.owned(1));
  expect(await record(page)).toEqual(expect.objectContaining({ ...held, placement }));
  expect(errors).toEqual([]);
});
