import { expect, test } from '@playwright/test';
import { FOOD_IDS, TOY_IDS } from '../src/game/ids';
import { pressStill } from './pressStill';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

test('narrow Care choices share a row and reflow at double text size', async ({ page }, info) => {
  // One visit covers the full range of phone widths.
  test.skip(info.project.name !== 'phone');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios'])));
  await page.goto('/');
  const care = page.getByTestId('care-open');
  await expect(care).toBeVisible({ timeout: 150_000 });
  await page.evaluate(() => document.fonts.ready);
  // A real line wraps and grows with the rest of the controls.
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await page.locator('[data-testid^="dog-pet-"]').first().press('Enter');
  await care.focus();
  const line = page.locator('.nd-caption > span');
  await expect(line).toHaveCSS('font-size', '28px');
  expect(await line.evaluate((span) => span.scrollWidth <= span.clientWidth + 1)).toBe(true);
  await care.tap();

  for (const width of [320, 340, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const scale of [100, 200]) {
      await page.evaluate((value) => { document.documentElement.style.fontSize = value + '%'; }, scale);
      for (const [choice, ids] of [['care-food', FOOD_IDS], ['care-toy', TOY_IDS]] as const) {
        await pressStill(page.getByTestId(choice), 'touch');
        const back = page.getByTestId('care-back');
        await expect(back).toBeVisible();
        const buttons = await page.locator('.nd-care-area button').evaluateAll((all) => all.map((button) => {
          const r = button.getBoundingClientRect();
          return {
            id: button.getAttribute('data-testid'),
            top: Math.round(r.top),
            fits: r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
              r.top >= 0 && r.bottom <= innerHeight && button.scrollWidth <= button.clientWidth + 1 &&
              button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
          };
        }));
        expect(buttons.filter((b) => !b.fits), `${choice} at ${width}px and ${scale}%`).toEqual([]);
        const row = buttons.filter((b) => b.id !== 'care-open');
        expect(row).toHaveLength(ids.length + 1);
        if (scale === 100) expect(new Set(row.map((b) => b.top)).size).toBe(1);
        await pressStill(back, 'touch');
        await expect(page.getByTestId(choice)).toBeFocused();
      }
    }
  }
});
