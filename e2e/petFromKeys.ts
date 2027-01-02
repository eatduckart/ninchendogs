import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Every line the polite live region is given from here on, joined. One line soon takes the place of another
 * (on a first close visit the way back is read out as well), so a look at the newest alone can miss one.
 */
export async function listen(page: Page): Promise<() => Promise<string>> {
  await page.locator('.nd-sr-only[role="status"]').evaluate((region) => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    new MutationObserver(() => heard.push(region.textContent ?? '')).observe(region, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard.join(' | '));
}

/**
 * Pet from the keyboard, as a player does: the Pet key comes closer to that dog (G20), where only Back is
 * left of the controls, and Escape goes back to the room and to the same key.
 */
export async function petAndReturn(pet: Locator): Promise<void> {
  const page = pet.page();
  const key = await pet.getAttribute('data-testid');
  await pet.press('Enter');
  await expect(page.getByTestId('close-up-back')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('care-open')).toBeVisible();
  await expect(page.getByTestId(key!)).toBeFocused();
}
