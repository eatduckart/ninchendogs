import { expect, type Locator } from '@playwright/test';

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
