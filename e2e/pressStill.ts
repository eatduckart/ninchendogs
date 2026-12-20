import { expect, type Locator } from '@playwright/test';

/**
 * Only for a visible Care control in the reduced-motion layout checks. Measure
 * immediately and on the next frame. A real touch or mouse press must reach the
 * centre without scrolling. Animated controls use the usual Playwright actions.
 */
export async function pressStill(button: Locator, input: 'touch' | 'mouse'): Promise<void> {
  await Promise.all([expect(button).toBeVisible(), expect(button).toBeEnabled()]);
  const { x, y } = await button.evaluate(async (el) => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) throw new Error('Use the regular action with motion.');
    const before = el.getBoundingClientRect();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const rect = el.getBoundingClientRect();
    if (before.left !== rect.left || before.top !== rect.top || before.width !== rect.width || before.height !== rect.height) {
      throw new Error('The control moved before the press.');
    }
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (rect.width < 44 || rect.height < 44 || rect.left < 0 || rect.top < 0 ||
        rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1 || !el.contains(document.elementFromPoint(x, y))) {
      throw new Error('The whole control needs to be in reach.');
    }
    return { x, y };
  });
  if (input === 'touch') await button.page().touchscreen.tap(x, y);
  else await button.page().mouse.click(x, y);
}
