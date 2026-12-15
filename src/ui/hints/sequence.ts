/**
 * First-run hints, logic only (the pattern of the old game's jump hint). One card at a time:
 * the first shows a moment after the home is ready, each stays up for a while or until the
 * player does what it teaches, then the next follows after a pause. Each shows at most once
 * per device: its id is recorded when it shows. Doing the thing before its card appears skips
 * it for this session only, so a later session can still teach it. Every countdown stops while
 * paused (settings open, phone turned sideways, page hidden), so a card is never spent unseen.
 */
import type { OnceStore } from '../storage';

export const HINT_FIRST_MS = 2500;
export const HINT_SHOWN_MS = 7000;
export const HINT_GAP_MS = 5000;

export interface HintSequenceOptions<T extends string> {
  readonly store: OnceStore;
  readonly setTimeout: (run: () => void, ms: number) => number;
  readonly clearTimeout: (handle: number) => void;
  readonly now: () => number;
  /** Cards with their own button: they stay until done(). */
  readonly sticky?: readonly T[];
  readonly onChange: (current: T | null) => void;
}

export interface HintSequence<T extends string> {
  /** The home is ready: begin the first countdown. Repeated calls change nothing. */
  start(): void;
  /** The player did what `id` teaches (or dismissed its card). */
  done(id: T): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

interface Countdown {
  readonly run: () => void;
  left: number;
  since: number;
  handle: number | undefined;
}

export function createHintSequence<T extends string>(ids: readonly T[], opts: HintSequenceOptions<T>): HintSequence<T> {
  const { setTimeout, clearTimeout, now } = opts;
  const queue = ids.filter((id) => !opts.store.has(id));
  let current: T | null = null;
  let started = false;
  let paused = false;
  let disposed = false;
  let countdown: Countdown | null = null;

  const stop = () => {
    if (countdown?.handle === undefined) return;
    clearTimeout(countdown.handle);
    countdown.left -= now() - countdown.since;
    countdown.handle = undefined;
  };
  const go = () => {
    const c = countdown;
    if (!c || paused || c.handle !== undefined) return;
    c.since = now();
    c.handle = setTimeout(() => {
      countdown = null;
      c.run();
    }, Math.max(0, c.left));
  };
  const cancel = () => {
    stop();
    countdown = null;
  };
  const after = (ms: number, run: () => void) => {
    cancel();
    countdown = { run, left: ms, since: 0, handle: undefined };
    go();
  };

  const show = () => {
    const id = queue.shift();
    if (id === undefined || disposed) return;
    current = id;
    opts.store.add(id);
    opts.onChange(id);
    if (!opts.sticky?.includes(id)) after(HINT_SHOWN_MS, hide);
  };
  const hide = () => {
    cancel();
    if (current === null) return;
    current = null;
    opts.onChange(null);
    if (queue.length > 0) after(HINT_GAP_MS, show);
  };

  return {
    start() {
      if (started || disposed) return;
      started = true;
      if (queue.length > 0) after(HINT_FIRST_MS, show);
    },
    done(id) {
      if (current === id) {
        hide();
        return;
      }
      const waiting = queue.indexOf(id);
      if (waiting >= 0) queue.splice(waiting, 1);
    },
    setPaused(next) {
      if (next === paused) return;
      paused = next;
      if (paused) stop();
      else go();
    },
    dispose() {
      disposed = true;
      cancel();
    },
  };
}
