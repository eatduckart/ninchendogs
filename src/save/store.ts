/**
 * The session's save. Boot opens one store; play changes it with update(), and the store writes
 * about a second after the first unsaved change, in one read-merge-write transaction (db.ts).
 * Nothing here throws to callers: when IndexedDB is missing or refuses, play goes on with the
 * progress held in memory and status 'unavailable'.
 *
 * Cloud sync (src/save/sync.ts) sits beside the device write: it reads users/{uid}/saves/<slot>,
 * joins it with mergeSaves, writes the result stamped with a higher rev, and hands the join
 * back through update() (SaveSession.mergeIn). The sandbox slot never syncs.
 */
import { signal, type ReadonlySignal } from '@preact/signals';
import { commitSave, connectSaveDb, keepAsideOnce, type CommitResult, type SaveChange, type SaveDb } from './db';
import { exportText, parseExportText } from './exportFile';
import { joinChange, mergeSaves } from './merge';
import { canonicalJson, emptySave } from './schema';
import type { SaveSlot, SaveV1 } from './types';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'unavailable';

export interface SaveStore {
  /** The save as play sees it now, including changes not yet written. */
  current(): SaveV1;
  /**
   * Applies a change now and writes it about a second later. Changes only add: the result is
   * joined with the current save, so nothing can go down. A change that throws or returns an
   * invalid save is skipped. `fn` must be pure (capture `now` and events outside it): the store
   * may run it again on top of what another tab stored, which keeps both tabs' counts exact.
   */
  update(fn: (s: SaveV1) => SaveV1): void;
  /** Writes every change made so far. Resolves, never rejects, once that attempt is over. */
  flush(): Promise<void>;
  /** A copy of the save as a JSON file ("save a copy"). */
  exportBlob(): Blob;
  /** Merges a copy made by exportBlob() into this save, never replacing it. False when the text is not such a copy. */
  importText(text: string): Promise<boolean>;
  /**
   * Keeps a copy of something this build cannot read (an online copy it cannot parse) on this
   * device, under `<slot>:<label>:<ISO time>`, and never overwrites anything. An identical copy
   * already kept under the same label is not kept twice. False when nothing could be kept
   * (memory-only mode, or IndexedDB refused). Never rejects.
   */
  keepAside(label: string, raw: unknown): Promise<boolean>;
  readonly status: ReadonlySignal<SaveStatus>;
}

export interface SaveStoreOptions {
  readonly device: string;
  readonly build: string;
  now(): number;
  /** Test seams; the defaults suit the game. */
  readonly writeDelayMs?: number;
  readonly openTimeoutMs?: number;
  readonly connect?: (onClosed: () => void) => Promise<SaveDb | null>;
}

const WRITE_DELAY_MS = 1000;
/** A stuck IndexedDB open must never hold up boot. A connection that arrives later is still used. */
const OPEN_TIMEOUT_MS = 8000;
const RETRY_FIRST_MS = 2000;
const RETRY_MAX_MS = 60_000;

interface Opened {
  readonly db: SaveDb | null;
  readonly result: CommitResult | null;
}

/** Opens the slot's save, repairing what it can. Resolves within OPEN_TIMEOUT_MS and never rejects. */
export async function openSaveStore(slot: SaveSlot, opts: SaveStoreOptions): Promise<SaveStore> {
  const session = createSession(slot, opts);
  const opened = load(slot, opts, session.toMemory).then(session.adopt);
  await within(opened, opts.openTimeoutMs ?? OPEN_TIMEOUT_MS);
  return session.store;
}

/**
 * A store that keeps progress for this visit only, starting from `seed`, and never touches the
 * device's saves. The dev sandbox uses it, so cheats can never reach a real save. Status stays
 * 'unavailable' (nothing is written anywhere).
 */
export function openMemoryStore(seed: SaveV1, opts: Pick<SaveStoreOptions, 'device' | 'build' | 'now'>): SaveStore {
  const session = createSession('sandbox', opts, seed);
  session.toMemory();
  return session.store;
}

async function load(slot: SaveSlot, opts: SaveStoreOptions, onClosed: () => void): Promise<Opened> {
  const db = await (opts.connect ?? connectSaveDb)(onClosed).catch(() => null);
  if (!db) return { db: null, result: null };
  try {
    const result = await commitSave(db, { slot, base: null, changes: [], device: opts.device, build: opts.build, now: opts.now() });
    return { db, result };
  } catch (error) {
    console.warn('save: could not read saves on this device; progress is kept for this visit', error);
    db.close();
    return { db: null, result: null };
  }
}

/** Waits for `promise`, but no longer than `ms`; the promise carries on either way. */
function within(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = (): void => {
      clearTimeout(timer);
      resolve();
    };
    void promise.then(done, done);
  });
}

function createSession(slot: SaveSlot, opts: SaveStoreOptions, seed?: SaveV1) {
  const writeDelay = opts.writeDelayMs ?? WRITE_DELAY_MS;
  const status = signal<SaveStatus>('unavailable');
  // opening: waiting for IndexedDB (changes queue up); ready: writing; memory: this visit only.
  let mode: 'opening' | 'ready' | 'memory' = 'opening';
  let db: SaveDb | null = null;
  /** The last save read from or written to the device (or the empty start). */
  let base = seed ?? emptySave(opts.device, opts.build, opts.now());
  /** Changes since `base`, kept as functions so they can be replayed on whatever another tab stored. */
  let queue: SaveChange[] = [];
  /** `base` with `queue` applied: what current() returns. */
  let view = base;
  let saving = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();

  const replay = (from: SaveV1, changes: readonly SaveChange[]): SaveV1 =>
    changes.reduce((save, change) => joinChange(save, change) ?? save, from);

  function settle(): void {
    status.value = mode !== 'ready' ? 'unavailable' : saving ? 'saving' : queue.length > 0 ? 'unsaved' : 'saved';
  }

  function clearTimer(): void {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  }

  function schedule(delay = writeDelay): void {
    if (timer !== undefined || mode !== 'ready') return;
    timer = setTimeout(() => {
      timer = undefined;
      void enqueue();
    }, delay);
  }

  /** Commits run one after another; each takes every change queued when it starts. */
  function enqueue(): Promise<void> {
    chain = chain.then(commitOnce).catch(() => undefined);
    return chain;
  }

  /** From here on progress lives in memory for this visit; everything play has is kept. */
  function toMemory(): void {
    if (mode === 'memory') return;
    mode = 'memory';
    db?.close();
    db = null;
    base = view;
    queue = [];
    clearTimer();
    settle();
  }

  function adopt({ db: connection, result }: Opened): void {
    if (mode === 'memory') {
      connection?.close();
      return;
    }
    if (result?.kind === 'stored') base = result.save;
    else if (result?.kind === 'newer' && result.readable) base = result.readable;
    view = replay(base, queue);
    if (connection && result?.kind === 'stored') {
      db = connection;
      mode = 'ready';
      if (queue.length > 0) schedule();
      settle();
      return;
    }
    connection?.close();
    console.warn(result?.kind === 'newer'
      ? 'save: a newer version of the game saved here, so this tab keeps progress in memory until it updates'
      : 'save: this browser is not keeping saves, so progress is kept for this visit');
    toMemory();
  }

  async function commitOnce(): Promise<void> {
    if (mode !== 'ready' || !db || queue.length === 0) return;
    const batch = queue;
    queue = [];
    saving = true;
    settle();
    try {
      const result = await commitSave(db, { slot, base, changes: batch, device: opts.device, build: opts.build, now: opts.now() });
      if (mode !== 'ready') return;
      if (result.kind === 'newer') {
        console.warn('save: a newer version of the game saved here, so this tab keeps progress in memory until it updates');
        toMemory();
        return;
      }
      base = result.save;
      view = replay(base, queue);
      failures = 0;
    } catch (error) {
      if (mode !== 'ready') return;
      queue = [...batch, ...queue];
      failures += 1;
      console.warn('save: could not write to this device yet; trying again soon', error);
      schedule(Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** (failures - 1)));
    } finally {
      saving = false;
      if (queue.length > 0) schedule();
      settle();
    }
  }

  /** False when the change was skipped (it threw or did not produce a valid save). */
  function change(fn: SaveChange): boolean {
    const next = joinChange(view, fn);
    if (!next) return false;
    if (next === view || canonicalJson(next) === canonicalJson(view)) return true;
    view = next;
    if (mode === 'memory') {
      base = view;
      return true;
    }
    queue.push(fn);
    schedule();
    settle();
    return true;
  }

  function flush(): Promise<void> {
    clearTimer();
    return enqueue();
  }

  const store: SaveStore = {
    current: () => view,
    update(fn) {
      if (!change(fn)) console.warn('save: skipped an update that did not produce a valid save');
    },
    flush,
    exportBlob: () => new Blob([exportText(view, opts.now())], { type: 'application/json' }),
    async importText(text) {
      const copy = parseExportText(text);
      if (!copy || !change((s) => mergeSaves(s, copy))) return false;
      await flush();
      return true;
    },
    async keepAside(label, raw) {
      if (mode !== 'ready' || !db) return false;
      try {
        const kept = await keepAsideOnce(db, `${slot}:${label}:`, raw, opts.now());
        if (kept) console.warn(`save: kept a copy this version cannot read aside under ${slot}:${label}`);
        return kept;
      } catch (error) {
        console.warn('save: could not keep a copy aside on this device', error);
        return false;
      }
    },
    status,
  };

  return { store, adopt, toMemory };
}
