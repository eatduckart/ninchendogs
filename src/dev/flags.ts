/**
 * Per-device developer flags that the shell reads at boot. Each one is honoured only while
 * dev mode is on, so a flag left behind on a phone can never change ordinary play. Tiny and
 * dependency-free on purpose: the boot path may import it without pulling in the panel.
 */

import type { SignInFlow } from '../config/firebase';
import { nextRandom, streamSeed } from '../sim/rng';

const TEST_PACK_KEY = 'ninchendogs.dev.testPack.v1';
const SIGN_IN_FLOW_KEY = 'ninchendogs.dev.signInFlow.v1';

/**
 * True when the developer asked for the dev test pack to join the roster on this load.
 * It proves a new dog loads from its pack alone, with no engine or sim changes.
 */
export function devTestPackRequested(
  devMode: boolean,
  storage: Pick<Storage, 'getItem'> | undefined = safeStorage(),
): boolean {
  if (!devMode) return false;
  try {
    return storage?.getItem(TEST_PACK_KEY) === '1';
  } catch {
    return false;
  }
}

/** Returns false when the choice could not be stored (it then simply does not apply). */
export function setDevTestPackRequested(
  on: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = safeStorage(),
): boolean {
  if (!storage) return false;
  try {
    if (on) storage.setItem(TEST_PACK_KEY, '1');
    else storage.removeItem(TEST_PACK_KEY);
    return true;
  } catch {
    return false;
  }
}

/** The sign-in flow the developer forced on this device (popup or redirect), or null for automatic. */
export function devSignInFlow(
  devMode: boolean,
  storage: Pick<Storage, 'getItem'> | undefined = safeStorage(),
): SignInFlow | null {
  if (!devMode) return null;
  try {
    const value = storage?.getItem(SIGN_IN_FLOW_KEY);
    return value === 'popup' || value === 'redirect' ? value : null;
  } catch {
    return null;
  }
}

/** Null goes back to automatic. Returns false when the choice could not be stored. */
export function setDevSignInFlow(
  flow: SignInFlow | null,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = safeStorage(),
): boolean {
  if (!storage) return false;
  try {
    if (flow) storage.setItem(SIGN_IN_FLOW_KEY, flow);
    else storage.removeItem(SIGN_IN_FLOW_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * A fixed seed from the page address (?seed=42, with ?dev=1), so a motion audit can replay the same
 * session: the sim's random streams and the toss spots then start alike each time. A whole number
 * from 0 to 4294967295; anything else, or dev mode off, is null (a fresh random seed as usual).
 */
export function devSeed(devMode: boolean, search: string): number | null {
  if (!devMode) return null;
  const raw = new URLSearchParams(search).get('seed');
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null;
  const seed = Number(raw);
  return seed <= 0xffffffff ? seed : null;
}

/**
 * The session's randomness: the sim seed and the draws that place each toss. With a dev seed both
 * come from it (the toss spots from their own stream), so the same address replays alike; otherwise
 * they are the fresh sources given.
 */
export function sessionRandomness(
  devMode: boolean,
  search: string,
  fresh: { readonly seed: () => number; readonly random: () => number },
): { readonly seed: () => number; readonly random: () => number; readonly fixed: number | null } {
  const fixed = devSeed(devMode, search);
  if (fixed === null) return { ...fresh, fixed };
  let toss = streamSeed(fixed, 'toss-spots');
  return {
    seed: () => fixed,
    random: () => {
      const [value, next] = nextRandom(toss);
      toss = next;
      return value;
    },
    fixed,
  };
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
