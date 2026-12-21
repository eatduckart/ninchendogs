import { expect, test } from '@playwright/test';
import { en } from '../src/strings/en';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

test('scene icons keep the room insets, thumb targets and keyboard focus', async ({ page, hasTouch }, info) => {
  const style = info.project.name === 'desktop' ? 'plain' : info.project.name === 'phone' ? 'outline' : 'outline-scrim';
  await page.addInitScript((option) => {
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'hud.sceneControls': option }));
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'install-ios']));
  }, style);
  await page.goto('/?dev=1&seed=7');
  const settings = page.getByTestId('open-settings');
  const care = page.getByTestId('care-open');
  const brand = page.locator('.nd-topbar h1');
  await expect(care).toBeVisible({ timeout: 150_000 });
  await page.evaluate(() => document.fonts.ready);
  await expect(settings).toHaveAccessibleName(en.hud.openSettings);
  await expect(care).toHaveAccessibleName(en.care.open);
  const controls = page.locator('[data-testid="open-settings"], [data-testid="care-open"]');
  const sizes = () => controls.evaluateAll((buttons) => buttons.map((node) => {
    const { width, height, x, y } = node.getBoundingClientRect();
    return [width, height, node.contains(document.elementFromPoint(x + width / 2, y + height / 2))];
  }));
  const targets = [[44, 44, true], [72, 56, true]];
  expect(await sizes()).toEqual(targets);
  for (const control of [settings, care, brand]) {
    await expect(control).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  }
  expect(await brand.evaluate((node) => getComputedStyle(node).textShadow !== 'none')).toBe(style !== 'plain');
  for (const button of [settings, care]) {
    const strokes = await button.locator('svg:visible').evaluateAll((icons) => icons.map((icon) => {
      const css = getComputedStyle(icon);
      return { colour: css.stroke, width: parseFloat(css.strokeWidth) };
    }));
    expect(strokes).toHaveLength(style === 'plain' ? 1 : 2);
    if (style !== 'plain') {
      expect(strokes[0].width).toBeGreaterThan(strokes[1].width);
      expect(strokes[0].colour).not.toBe(strokes[1].colour);
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => [
    Math.ceil(document.querySelector('.nd-topbar')!.getBoundingClientRect().bottom),
    Math.ceil(innerHeight - document.querySelector('.nd-caption')!.getBoundingClientRect().top),
  ]), { timeout: 20_000 }).toEqual([52, 108]);
  const bands = await page.locator('.nd-hud').evaluate((hud) =>
    ['::before', '::after'].map((side) => {
      const band = getComputedStyle(hud, side);
      return band.backgroundImage.includes('linear-gradient') ? parseFloat(band.height) : 0;
    }));
  if (style === 'outline-scrim') {
    expect(bands[0]).toBeGreaterThan(0);
    expect(bands[0]).toBeLessThanOrEqual(52);
    expect(bands[1]).toBeGreaterThan(0);
    expect(bands[1]).toBeLessThanOrEqual(108);
  } else expect(bands).toEqual([0, 0]);
  const hint = page.locator('.nd-hint');
  await expect(hint).toHaveText(en.hints.care, { timeout: 15_000 });
  await expect(hint.locator('svg')).toBeVisible();
  expect(await hint.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return box.top >= document.querySelector('.nd-topbar')!.getBoundingClientRect().bottom &&
      box.bottom < innerHeight / 2;
  })).toBe(true);
  if (hasTouch) await care.tap();
  else await care.click();
  await expect(page.getByTestId('care-food')).toBeFocused();
  await expect(care).toHaveAttribute('aria-expanded', 'true');
  await expect(care).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Escape');
  await expect(care).toBeFocused();
  await expect(care).not.toHaveCSS('box-shadow', 'none');
  await expect(care).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await settings.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();

  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  for (const width of [320, 340, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await sizes()).toEqual(targets);
    expect(await brand.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.emulateMedia({ forcedColors: 'active' });
  expect(await sizes()).toEqual(targets);
  await expect(settings).toHaveCSS('outline-style', 'solid');
  await expect(care).toHaveCSS('border-style', 'solid');
  await care.press('Enter');
  await expect(care).toHaveCSS('border-style', 'double');
  expect(await sizes()).toEqual(targets);
});
