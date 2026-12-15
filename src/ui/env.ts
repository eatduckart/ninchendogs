/**
 * The browser facilities the UI touches, gathered in one place so tests can supply their
 * own clock, timers, storage and media queries.
 */
import { saveFile, type SaveFileResult } from './settings/saveFile';

export type MediaQueryLike = Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>;

export interface UiEnv {
  readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly matchMedia: ((query: string) => MediaQueryLike) | null;
  readonly setTimeout: (run: () => void, ms: number) => number;
  readonly clearTimeout: (handle: number) => void;
  /** Milliseconds on a monotonic clock. */
  readonly now: () => number;
  /** Hands a file to the player; `share` prefers the share sheet (iPhone "Save to Files"). */
  readonly saveFile: (blob: Blob, name: string, options: { readonly share: boolean }) => Promise<SaveFileResult>;
}

/** Blocked storage (private modes, SecurityError) means nothing is remembered, never a crash. */
export function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function browserEnv(): UiEnv {
  return {
    storage: safeLocalStorage(),
    matchMedia: typeof window.matchMedia === 'function' ? (query) => window.matchMedia(query) : null,
    // Called unbound: window.setTimeout throws "Illegal invocation" when `this` is another object.
    setTimeout: (run, ms) => window.setTimeout(run, ms),
    clearTimeout: (handle) => window.clearTimeout(handle),
    now: () => performance.now(),
    saveFile,
  };
}
