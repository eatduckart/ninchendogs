import { gatesEverChosen, setGateOverride, type GameFeatures } from '../config/gates';

/**
 * The switches that are candidates for the Dec 24 release: one tap in the Gates tab turns on
 * exactly these. It is a way to try them together on a phone and decides nothing.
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
  'home.outsideLife': 'bird',
  'care.foodLook': 'pieces',
  'care.pour': 'pour',
} as const satisfies GameFeatures;

/**
 * Entering dev mode starts a device on the set, unless it has stored a choice of its own before
 * ("Back to today" is one). Returns whether the set was turned on. The game reads it as it loads.
 */
export function startWithReleaseSet(): boolean {
  if (gatesEverChosen()) return false;
  for (const [key, option] of Object.entries(RELEASE_SET)) setGateOverride(key, option);
  return gatesEverChosen();
}
