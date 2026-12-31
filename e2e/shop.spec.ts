/** The shop on the built bundle (gate G14), with both of its switches turned on for this device, and arranging off. */
import { expect, test, type Page } from '@playwright/test';
import { ITEM_IDS } from '../src/game/ids';
import { PIECES } from '../src/game/items';
import { WELCOME } from '../src/save/wallet';
import { en } from '../src/strings/en';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

const PIECE = ITEM_IDS[0];
const PRICE = PIECES[PIECE].price;
const NAME = en.items[PIECE];

async function home(page: Page, switches: Record<string, string>): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((choices) => {
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'home.arrange': 'off', ...choices }));
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
  }, switches);
  await page.goto('/?dev=1&seed=3');
  await ready(page);
}

async function ready(page: Page): Promise<void> {
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'ready', { timeout: 150_000 });
}

test('a piece bought in the shop is still there after a reload', async ({ page, hasTouch }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const press = (id: string) => hasTouch ? page.getByTestId(id).tap() : page.getByTestId(id).click();
  await home(page, { 'economy.wallet': 'on', 'economy.shop': 'on' });
  const row = page.getByTestId(`shop-${PIECE}`);
  const buy = row.getByRole('button', { name: en.shop.buyPiece(NAME) });
  const sheet = page.getByRole('dialog', { name: en.shop.title });

  await press('care-open');
  await press('care-shop');
  await expect(sheet).toContainText(en.shop.balance(WELCOME));
  await expect(sheet.locator('li')).toHaveCount(ITEM_IDS.length);
  await expect(row).toContainText(en.shop.owned(0));

  // Escape closes the question first, then the sheet.
  await buy.click();
  await expect(row.getByRole('button', { name: en.shop.cancel })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shop-confirm')).toHaveCount(0);
  await expect(buy).toBeFocused();

  // A key held down on Confirm buys one and presses nothing behind the sheet.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('shop-confirm')).toBeFocused();
  await page.keyboard.down('Enter');
  await expect(sheet).toHaveCount(0);
  for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
  await expect(page.getByTestId('care-open')).toBeFocused();
  await expect(page.getByTestId('care-open')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.up('Enter');
  // The line shows once the device holds the piece, so the page can close from here on.
  await expect(page.locator('.nd-caption')).toHaveText(en.shop.inStorage(NAME), { timeout: 30_000 });

  await page.reload();
  await ready(page);
  await press('care-open');
  await press('care-shop');
  await expect(row).toContainText(en.shop.owned(1));
  await expect(sheet).toContainText(en.shop.balance(WELCOME - PRICE));
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the Care drawer and the shop fit from 320 px wide, also at double text size', async ({ page }, info) => {
  // One visit covers the full range of phone widths.
  test.skip(info.project.name !== 'phone');
  await home(page, { 'economy.wallet': 'on', 'economy.shop': 'on' });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 340, 360, 390, 884]) {
    await page.setViewportSize({ width, height: width === 884 ? 1104 : 844 });
    for (const scale of [100, 200]) {
      await page.evaluate((value) => { document.documentElement.style.fontSize = value + '%'; }, scale);
      const where = `${width}px and ${scale}%`;
      const fit = (selector: string) => page.locator(selector).evaluateAll((all) => all.map((el) => {
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute('data-testid') ?? el.textContent, top: Math.round(r.top),
          fits: r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1,
        };
      }));
      await page.getByTestId('care-open').tap();
      const tray = await fit('.nd-tray button');
      expect(tray.filter((b) => !b.fits), `the drawer at ${where}`).toEqual([]);
      expect(tray).toHaveLength(5);
      if (scale === 100) expect(new Set(tray.map((b) => b.top)).size, `one row at ${where}`).toBe(1);
      await page.getByTestId('care-shop').tap();
      await page.getByTestId(`shop-${PIECE}`).getByRole('button').tap();
      await expect(page.getByTestId('shop-confirm')).toBeVisible();
      expect((await fit('.nd-sheet button')).filter((b) => !b.fits), `the shop at ${where}`).toEqual([]);
      expect(await page.locator('.nd-sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1), where).toBe(true);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    }
  }
});

test('with either switch off there is no shop', async ({ page, hasTouch }, info) => {
  test.skip(info.project.name !== 'phone');
  await home(page, { 'economy.wallet': 'on', 'economy.shop': 'off' });
  const care = page.getByTestId('care-open');
  await (hasTouch ? care.tap() : care.click());
  await expect(page.locator('.nd-tray button')).toHaveCount(4);
  await expect(page.getByTestId('care-shop')).toHaveCount(0);
});
