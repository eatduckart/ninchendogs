import { expect, type Locator } from '@playwright/test';
import { gateValue } from '../src/config/gates';

/** The default room layout checks need the stroke and then the room controls again. */
export async function petFromRoom(pet: Locator): Promise<void> {
  await pet.press('Enter');
  if (gateValue('home.closeUp', false) !== 'room') {
    await expect(pet.page().getByTestId('close-up-back')).toBeFocused();
    await pet.page().keyboard.press('Escape');
  }
  await expect(pet).toBeFocused();
}
