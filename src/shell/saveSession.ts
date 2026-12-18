/**
 * Which save this session writes. Play writes the real slot until a developer cheat runs; from
 * then on the session writes a sandbox that starts from a copy of the real progress and lives
 * in memory only, so nothing a cheat causes can ever reach a real save (on this device or in the
 * cloud). "Save a copy" and "load a copy" always work on the real save.
 */
import { mergeSaves, sameProgress } from '../save/merge';
import { openMemoryStore, type SaveStore, type SaveStoreOptions } from '../save/store';
import type { SaveV1 } from '../save/types';

export interface SaveSession {
  /** The save play reads and writes now: the real one, or the sandbox after a cheat. */
  active(): SaveStore;
  /** The real save, whatever the session writes. */
  readonly real: SaveStore;
  /** Switches the session to the sandbox. Synchronous and idempotent. */
  enterSandbox(): void;
  inSandbox(): boolean;
  /** Starts the sandbox over from the real progress; the real save is never touched. */
  resetSandbox(): void;
  /** Merges a "save a copy" file into the real save (and the sandbox, when in use). */
  importText(text: string): Promise<boolean>;
  /**
   * Joins a save that arrived from elsewhere (the online copy) into the real save, and into the
   * sandbox when one is in use. Writes nothing when it adds nothing. True when progress changed.
   */
  mergeIn(save: SaveV1): boolean;
}

export function createSaveSession(real: SaveStore, opts: Pick<SaveStoreOptions, 'device' | 'build' | 'now'>): SaveSession {
  let sandbox: SaveStore | null = null;
  const freshSandbox = (): SaveStore => openMemoryStore(real.current(), opts);
  return {
    real,
    active: () => sandbox ?? real,
    enterSandbox() {
      sandbox ??= freshSandbox();
    },
    inSandbox: () => sandbox !== null,
    resetSandbox() {
      if (sandbox) sandbox = freshSandbox();
    },
    async importText(text) {
      const ok = await real.importText(text);
      if (ok && sandbox) {
        const merged = real.current();
        sandbox.update((s) => mergeSaves(s, merged));
      }
      return ok;
    },
    mergeIn(save) {
      const joinInto = (store: SaveStore): boolean => {
        const cur = store.current();
        if (sameProgress(mergeSaves(cur, save), cur)) return false;
        store.update((s) => mergeSaves(s, save));
        return true;
      };
      const changed = joinInto(real);
      if (sandbox) joinInto(sandbox);
      return changed;
    },
  };
}
