/**
 * A small ring-buffer logger, installed at boot in every build so the dev panel's Log tab
 * can show what happened before dev mode was opened, on a phone with no devtools attached.
 * It records console.warn, console.error, uncaught errors (including resources that did not
 * load) and unhandled promise rejections. Console calls always pass through unchanged.
 *
 * This module is imported by the boot path, so it stays dependency-free and tiny; the
 * panel that shows the entries is a separate lazy chunk.
 */

export type LogLevel = 'info' | 'warn' | 'error';
export type LogSource = 'console' | 'error' | 'rejection' | 'dev';

export interface LogEntry {
  /** ms epoch of the first occurrence. */
  readonly at: number;
  /** ms epoch of the latest repeat (equal to `at` when it happened once). */
  readonly lastAt: number;
  readonly level: LogLevel;
  readonly source: LogSource;
  readonly message: string;
  /** Stack or location, when known. */
  readonly detail: string | null;
  /** Identical lines in a row fold into one entry, so a per-frame warning cannot flush the buffer. */
  readonly count: number;
}

export interface LoggerTargets {
  readonly console: Pick<Console, 'warn' | 'error'>;
  /** Usually window; null where there is none (tests, workers). */
  readonly events: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null;
  readonly now: () => number;
}

export interface Logger {
  /** Starts capturing. Idempotent; returns a function that restores everything it wrapped. */
  install(targets?: Partial<LoggerTargets>): () => void;
  entries(): readonly LogEntry[];
  /** Entries pushed out of the full buffer since the last clear. */
  dropped(): number;
  clear(): void;
  /** Calls `listener` (batched, after the current task step) whenever entries change. */
  subscribe(listener: () => void): () => void;
  /** A developer note from the dev panel itself (for example "moved to the sandbox save"). */
  note(message: string): void;
}

export const LOG_CAPACITY = 200;
/** Long messages are cut so a logged blob cannot hold on to megabytes. */
export const MAX_TEXT = 2000;

export function createLogger(capacity = LOG_CAPACITY): Logger {
  const size = Math.max(1, Math.floor(capacity));
  const slots: (LogEntry | undefined)[] = new Array<LogEntry | undefined>(size);
  let next = 0; // where the next new entry goes
  let length = 0;
  let droppedCount = 0;
  let snapshot: readonly LogEntry[] | null = null;
  const listeners = new Set<() => void>();
  let notifyQueued = false;
  let uninstall: (() => void) | null = null;
  let now: () => number = Date.now;

  function notify(): void {
    snapshot = null;
    if (notifyQueued || listeners.size === 0) return;
    notifyQueued = true;
    // Deferred so a listener that logs cannot re-enter push(), and bursts cost one update.
    queueMicrotask(() => {
      notifyQueued = false;
      for (const listener of [...listeners]) {
        try {
          listener();
        } catch {
          // A listener that throws must never stop logging for everyone else.
        }
      }
    });
  }

  function push(level: LogLevel, source: LogSource, message: string, detail: string | null): void {
    const at = now();
    const text = clip(message);
    const extra = detail === null ? null : clip(detail);
    const lastIndex = (next - 1 + size) % size;
    const last = length > 0 ? slots[lastIndex] : undefined;
    if (last && last.level === level && last.source === source && last.message === text && last.detail === extra) {
      slots[lastIndex] = { ...last, lastAt: at, count: last.count + 1 };
    } else {
      if (length === size) droppedCount += 1;
      slots[next] = { at, lastAt: at, level, source, message: text, detail: extra, count: 1 };
      next = (next + 1) % size;
      length = Math.min(length + 1, size);
    }
    notify();
  }

  let recording = false;
  /** Describing runs inside the guard too: an odd value (a Proxy, a getter that logs) must not escape. */
  function record(level: LogLevel, source: LogSource, read: () => Described): void {
    if (recording) return; // something inside record() logged; never loop
    recording = true;
    try {
      const { message, detail } = read();
      push(level, source, message, detail);
    } catch {
      // Logging must never throw into the code that logged.
    } finally {
      recording = false;
    }
  }

  return {
    install(targets = {}) {
      if (uninstall) return uninstall; // a second install would record every line twice
      const con = targets.console ?? console;
      const events = targets.events !== undefined ? targets.events : typeof window === 'undefined' ? null : window;
      now = targets.now ?? Date.now;

      const originalWarn = con.warn;
      const originalError = con.error;
      const warn = (...args: unknown[]): void => {
        record('warn', 'console', () => describeArgs(args));
        originalWarn.apply(con, args);
      };
      const error = (...args: unknown[]): void => {
        record('error', 'console', () => describeArgs(args));
        originalError.apply(con, args);
      };
      con.warn = warn;
      con.error = error;

      const onError = (event: Event): void => record('error', 'error', () => describeErrorEvent(event));
      const onRejection = (event: Event): void =>
        record('error', 'rejection', () => {
          const reason: unknown = (event as Partial<PromiseRejectionEvent>).reason;
          return { message: describe(reason), detail: reason instanceof Error ? reason.stack ?? null : null };
        });
      // Capture phase so resources that did not load (they do not bubble) are seen too.
      events?.addEventListener('error', onError, true);
      events?.addEventListener('unhandledrejection', onRejection);

      uninstall = () => {
        // Only unwrap what is still ours, so a later wrapper is never thrown away.
        if (con.warn === warn) con.warn = originalWarn;
        if (con.error === error) con.error = originalError;
        events?.removeEventListener('error', onError, true);
        events?.removeEventListener('unhandledrejection', onRejection);
        uninstall = null;
      };
      return uninstall;
    },

    entries() {
      if (!snapshot) {
        const out: LogEntry[] = [];
        for (let i = 0; i < length; i += 1) {
          const entry = slots[(next - length + i + size) % size];
          if (entry) out.push(entry);
        }
        snapshot = Object.freeze(out);
      }
      return snapshot;
    },

    dropped: () => droppedCount,

    clear() {
      slots.fill(undefined);
      next = 0;
      length = 0;
      droppedCount = 0;
      notify();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    note(message) {
      record('info', 'dev', () => ({ message, detail: null }));
    },
  };
}

interface Described {
  readonly message: string;
  readonly detail: string | null;
}

function clip(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

/** One line for all the arguments, plus the stack of the first Error among them. */
function describeArgs(args: readonly unknown[]): Described {
  const error = args.find((a): a is Error => a instanceof Error);
  return { message: args.map(describe).join(' '), detail: error?.stack ?? null };
}

/** Text for any logged value without walking large object graphs (scenes, meshes, events). */
function describe(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message ? `${value.name}: ${value.message}` : value.name;
  if (value === null || typeof value !== 'object') {
    return typeof value === 'function' ? `[function ${value.name || 'anonymous'}]` : String(value);
  }
  const proto: unknown = Object.getPrototypeOf(value);
  if (Array.isArray(value) || proto === Object.prototype || proto === null) return plainJson(value);
  return `[${value.constructor?.name || 'object'}]`;
}

/** JSON for plain data, with a visit budget so a huge or cyclic value stays cheap. */
function plainJson(value: object): string {
  let budget = 200;
  const seen = new WeakSet<object>();
  try {
    return JSON.stringify(value, (_key, v: unknown) => {
      budget -= 1;
      if (budget < 0) return '…';
      if (typeof v === 'bigint') return `${v}n`;
      if (typeof v === 'object' && v !== null) {
        if (seen.has(v)) return '[seen]';
        seen.add(v);
      }
      return v;
    }) ?? String(value);
  } catch {
    return '[object]';
  }
}

function describeErrorEvent(event: Event): Described {
  const e = event as Partial<ErrorEvent>;
  const error: unknown = e.error;
  if (typeof e.message === 'string' || error !== undefined) {
    const message = e.message || (error === undefined ? 'An error was reported' : describe(error));
    const where = e.filename ? `${e.filename}:${e.lineno ?? 0}:${e.colno ?? 0}` : null;
    return { message, detail: error instanceof Error && error.stack ? error.stack : where };
  }
  // A resource (script, image, stylesheet) did not load: a plain Event on the element.
  const target = event.target as Partial<HTMLImageElement & HTMLLinkElement> | null;
  const tag = typeof target?.tagName === 'string' ? ` (${target.tagName.toLowerCase()})` : '';
  const url = target?.src || target?.href || null;
  return { message: `A resource did not load${tag}`, detail: url };
}

/** The logger the boot path installs; the dev panel reads the same instance. */
const bootLogger = createLogger();

export const installLogger = (targets?: Partial<LoggerTargets>): (() => void) => bootLogger.install(targets);
export const entries = (): readonly LogEntry[] => bootLogger.entries();
export const dropped = (): number => bootLogger.dropped();
export const clear = (): void => bootLogger.clear();
export const subscribe = (listener: () => void): (() => void) => bootLogger.subscribe(listener);
export const note = (message: string): void => bootLogger.note(message);
