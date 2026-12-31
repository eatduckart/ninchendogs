import { isLiveHost } from '../config/firebase';
import { GATE_SWITCHES, gatesEverChosen, gateValue, setGateOverride, type GameFeatures } from '../config/gates';

/**
 * The switches that are candidates for the January release (gates G14 and G15): one tap in the Gates
 * tab, or a first entry into dev mode away from the family site, turns on exactly these. It is a way
 * to try them together on a phone and decides nothing.
 *
 * With the wallet and the shop on, a device's save takes its second shape once something is earned,
 * bought or placed. Going back to today keeps all of that in the save.
 *
 * When a feature that changes something behind its switch reaches main, add its key here with the
 * option to try, in the same pull request. The type accepts only keys and options that
 * RELEASE_SWITCHES holds. A feature that is held back is simply not listed, and once an answer is
 * recorded as decided its line can go.
 */
export const RELEASE_SET = {
  'economy.wallet': 'on',
  'economy.shop': 'on',
  'home.arrange': 'on',
  'home.room': 'wider',
} as const satisfies GameFeatures;

/** Whether this device's choices make another game than the one that loads without dev mode. */
export const choicesWait = (): boolean => GATE_SWITCHES.some(({ key }) => gateValue(key, true) !== gateValue(key, false));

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
