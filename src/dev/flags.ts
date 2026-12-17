/**
 * Per-device developer flags that the shell reads at boot. Each one is honoured only while
 * dev mode is on, so a flag left behind on a phone can never change ordinary play. Tiny and
 * dependency-free on purpose: the boot path may import it without pulling in the panel.
 */

import type { SignInFlow } from '../config/firebase';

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

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
