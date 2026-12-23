import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/strings/en';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

const themes = ['light', 'dark'] as const;

function setRoomTheme(page: Page, theme: (typeof themes)[number]) {
  return page.evaluate((value) => {
    const root = document.documentElement;
    root.dataset.theme = value;
    const sample = document.createElement('span');
    document.body.append(sample);
    const read = (token: string) => {
      sample.style.color = `var(--${token})`;
      return getComputedStyle(sample).color;
    };
    const ink = read(value === 'light' ? 'foreground' : 'card');
    const paper = read(value === 'light' ? 'card' : 'foreground');
    sample.remove();
    return { ink, paper };
  }, theme);
}

test('scene icons keep the room insets, thumb targets and keyboard focus', async ({ page, hasTouch }, info) => {
  const style = info.project.name === 'desktop' ? 'plain' : info.project.name === 'phone' ? 'outline' : 'outline-scrim';
  await page.addInitScript((option) => {
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'hud.sceneControls': option }));
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'install-ios']));
  }, style);
  await page.goto('/?dev=1&seed=7');
  // The hint lasts seven seconds. Read it in one frame before the other
  // checks and the viewport change, even on a software-rendered phone.
  const hint = await page.waitForFunction(() => {
    const node = document.querySelector('.nd-hint');
    const box = node?.getBoundingClientRect();
    if (!node || !box?.height) return null;
    const hand = node.querySelector('svg');
    return {
      text: node.textContent,
      glyph: hand?.checkVisibility() && hand.getBoundingClientRect().width > 0,
      belowHeader: box.top >= document.querySelector('.nd-topbar')!.getBoundingClientRect().bottom,
      aboveRoom: box.bottom < innerHeight / 2,
    };
  }, undefined, { timeout: 150_000 });
  expect(await hint.jsonValue()).toEqual({ text: en.hints.care, glyph: true, belowHeader: true, aboveRoom: true });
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

  if (style === 'outline') {
    for (const theme of themes) {
      const colours = await setRoomTheme(page, theme);
      const word = await brand.evaluate(el => {
        const { color, textShadow } = getComputedStyle(el);
        return { color, textShadow };
      });
      expect.soft(word.color).toBe(colours.ink);
      expect.soft(word.textShadow).toContain(colours.paper);
      expect.soft(word.textShadow).toContain(colours.ink);
      // Sample the inside of the gear and the middle of the palm in the
      // glyph's 24-unit view box. The open curves alone leave the palm clear.
      for (const [button, x, y] of [[settings, 12, 6], [care, 8, 14]] as const) {
        const keyline = button.locator('.nd-scene-keyline');
        expect.soft(await button.evaluate(el => getComputedStyle(el).color)).toBe(colours.ink);
        expect.soft(await keyline.evaluate(el => getComputedStyle(el).stroke)).toBe(colours.paper);
        const covered = await keyline.evaluate((svg, { x, y, paper }) =>
          Array.from(svg.children).some(part => part instanceof SVGGeometryElement &&
            getComputedStyle(part).fill === paper && part.isPointInFill(new DOMPoint(x, y))), { x, y, paper: colours.paper });
        expect.soft(covered).toBe(true);
      }
      await care.press('Enter');
      await expect(care).toHaveCSS('background-color', colours.paper);
      await page.keyboard.press('Escape');
      await expect(care).toBeFocused();
      const ring = await care.evaluate(el => getComputedStyle(el).boxShadow);
      expect(ring).toContain(colours.ink);
      expect(ring).toContain(colours.paper);
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  } else {
    for (const button of [settings, care]) {
      await expect(button.locator('svg').first()).toHaveCSS('fill', 'none');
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

test('outlined room controls keep a paper edge around the hover line', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'Mouse hover');
  await page.addInitScript(() => {
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'hud.sceneControls': 'outline' }));
  });
  await page.goto('/?dev=1&seed=7');
  for (const theme of themes) {
    const { ink, paper } = await setRoomTheme(page, theme);
    for (const id of ['open-settings', 'care-open']) {
      const button = page.getByTestId(id);
      await button.hover({ timeout: 150_000 });
      await expect(button).toHaveCSS('color', ink);
      await expect(button).toHaveCSS('border-color', ink);
      await expect(button.locator('.nd-scene-keyline')).toHaveCSS('stroke', paper);
      expect(await button.evaluate(el => getComputedStyle(el).boxShadow)).toContain(paper);
    }
  }
});
