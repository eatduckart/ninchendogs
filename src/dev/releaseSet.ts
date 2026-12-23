import { gatesEverChosen, gateValue, setGateOverride, type GameFeatures } from '../config/gates';

/**
 * The switches that are candidates for the Dec 24 release: one tap in the Gates tab, or a first
 * entry into dev mode, turns on exactly these. It is a way to try them together on a phone and
 * decides nothing.
 *
 * When a feature that changes something behind its switch reaches main, add its key here with the
 * option to try, in the same pull request. The type accepts only keys and options that
 * RELEASE_SWITCHES holds. A feature that is held back is simply not listed, and once an answer is
 * recorded as decided its line can go.
 */
export const RELEASE_SET = {
  'hud.sceneControls': 'outline',
  'home.daylight': 'local-clock',
  'home.outside': 'pocket-park',
  'care.foodLook': 'pieces',
  'care.pour': 'pour',
} as const satisfies GameFeatures;

/** Where config/gates.ts keeps a device's choices. */
const CHOICES_KEY = 'ninchendogs.gates.v1';

/**
 * Entering dev mode starts a device on the set, unless it has stored a choice of its own before
 * ("Back to today" is one). Returns whether the whole set was turned on: when storage keeps only
 * part of it, none stays, and the next entry tries again. The game reads it as it loads. A device
 * started here keeps this list; "Try the Dec 24 set" brings it up to a later one.
 */
export function startWithReleaseSet(): boolean {
  if (gatesEverChosen()) return false;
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
