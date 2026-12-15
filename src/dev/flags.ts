/**
 * Per-device developer flags that the shell reads at boot. Each one is honoured only while
 * dev mode is on, so a flag left behind on a phone can never change ordinary play. Tiny and
 * dependency-free on purpose: the boot path may import it without pulling in the panel.
 */

const TEST_PACK_KEY = 'ninchendogs.dev.testPack.v1';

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

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
