import { isLiveHost } from '../config/firebase';
import { gatesEverChosen, gateValue, setGateOverride, type GameFeatures } from '../config/gates';

/**
 * The switches of the January release (gates G14, G15 and G20): one tap in the Gates tab, or a first entry
 * into dev mode away from the family site, turns on exactly these. The shop, arranging and
 * the room are decided on since 2026-12-31 and the close view since 2027-01-02, so the set and today's game are the same until the next candidates take their place.
 *
 * With the wallet and the shop on, a device's save takes its second shape once something is earned,
 * bought or placed. Going back to today keeps all of that in the save.
 *
 * When a feature that changes something behind its switch reaches main, add its key here with the
 * option to try, in the same pull request. The type accepts only keys and options that
 * RELEASE_SWITCHES holds. A feature that is held back is simply not listed, and once an answer is
 * recorded as decided its line can go. These lines stay through the January clean-up, as their other
 * options do: the tests and the robot player read the set from here.
 */
export const RELEASE_SET = {
  'economy.wallet': 'on',
  'economy.shop': 'on',
  'home.arrange': 'on',
  'home.room': 'wider',
  'home.closeUp': 'close-up',
} as const satisfies GameFeatures;

/** Where config/gates.ts keeps a device's choices. */
const CHOICES_KEY = 'ninchendogs.gates.v1';

/**
 * Entering dev mode starts a device on the set, unless it has stored a choice of its own before
 * ("Back to today" is one). Returns whether the whole set was turned on: when storage keeps only
 * part of it, none stays, and the next entry tries again. The game reads it as it loads. A device
 * started here keeps this list; "Try the January set" brings it up to a later one.
 *
 * On the family site dev mode opens on today's game, so nobody's own save there changes shape without a tap.
 */
export function startWithReleaseSet(hostname: string): boolean {
  if (isLiveHost(hostname) || gatesEverChosen()) return false;
  const set = Object.entries(RELEASE_SET);
  for (const [key, option] of set) setGateOverride(key, option);
  if (set.every(([key, option]) => gateValue(key, true) === option)) return true;
  try {
    localStorage.removeItem(CHOICES_KEY);
  } catch {
    // Storage unavailable: nothing was kept either.
  }
  return false;
}
