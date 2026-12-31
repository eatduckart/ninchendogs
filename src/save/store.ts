/**
 * The session's save. Boot opens one store. It batches updates for about a second, starting
 * the read-merge-write transaction (db.ts) promptly when care has just been counted.
 * Nothing here throws to callers: while IndexedDB is still opening, status is 'opening' and
 * changes queue up; when IndexedDB is missing or refuses, play goes on with the progress held in
 * memory and status 'unavailable'.
 *
 * Before navigating away (a version refresh or an installed sign-in redirect), callers confirm
 * durability with flushDurable(), which flushes pending changes and resolves `{ ok: true }` only
 * once the latest change is confirmed stored in IndexedDB (or no unpersisted change exists).
 *
 * Cloud sync (src/save/sync.ts) sits beside the device write: it reads users/{uid}/saves/<slot>,
 * joins it with mergeSaves, writes the result stamped with a higher rev, and hands the join
 * back through joinCopy() (SaveSession.mergeIn). The sandbox slot never syncs.
 */
import { batch, signal, type ReadonlySignal } from '@preact/signals';
import {
  claimGuest,
  commitSave,
  connectSaveDb,
  isGuestKey,
  keepAsideOnce,
  replayChanges,
  type CommitRequest,
  type DeviceRead,
  type GuestKey,
  type SaveChange,
  type SaveCloseReason,
  type SaveDb,
} from './db';
import { exportText, parseExportText } from './exportFile';
import { joinChange, mergeSaves } from './merge';
import { canonicalJson, dogEntry, emptySave, hasProgress, stableJson } from './schema';
import type { CloudSlot } from './slot';
import { WALLET_SCHEMA, type SaveKey, type Save } from './types';
import { spendable, withWallet } from './wallet';

export type SaveStatus = 'opening' | 'saved' | 'saving' | 'unsaved' | 'unavailable';

/** Why a store is keeping progress for this visit only. */
export type SaveUnavailableReason = 'unavailable' | 'newer' | 'sandbox' | 'separate';

/** Result of flushDurable(): whether the latest change is confirmed written to this device. */
export type DurableSaveResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'opening' | 'timeout' | 'failed' | 'other-profile' | SaveUnavailableReason };

export const DEFAULT_DURABLE_TIMEOUT_MS = 2000;

/** Only a completed device write supplies a new base. */
type CreditRead =
  | { kind: 'saved'; read: DeviceRead; saved: Save; movedGuest: boolean }
  | { kind: 'copy'; before: Save; after: Save; compare?: (read: DeviceRead) => DeviceRead }
  | { kind: 'opening'; known: Save };

/** Freeze the waiting steps with the care batch. Only the read in that transaction supplies the record. */
type OpeningCredit = () => (known: Save) => SaveChange | undefined;

export interface SaveStore {
  /** The exact guest record this visit opened, if it can be claimed on this device. */
  guestKey(slot: CloudSlot): GuestKey | null;
  /** On return, show pending guest actions alone until the original record is checked. */
  resumeGuest(slot: CloudSlot): Promise<void>;
  /** A deliberate sign-in can claim a durable guest record once. No memory-only fallback. */
  claimFor(slot: CloudSlot, player: SaveKey, current: () => boolean): ReturnType<typeof claimGuest>;
  /** The save as play sees it now, including changes not yet written. */
  current(): Save;
  /** A view for display and explicit export alone must never take part in sync. */
  syncHold(): 'capacity' | 'newer' | null;
  /** A balance needs this visit's complete record. A later interruption alone keeps it. */
  walletBalance(): number | null;
  /**
   * Applies a change now. Counted care brings the next write forward. The result is
   * joined with the current save, so nothing can go down. A change that throws or returns an
   * invalid save is skipped. A new purchase or arrangement is declined while walletBalance() is null.
   * `fn` must be pure (capture `now` and events outside it): the store
   * may run it again on top of what another tab stored, which keeps both tabs' counts exact.
   * Only the device transaction supplies the second argument, to settle any credits together.
   * The third argument can only withhold a credit when replaying the view.
   * A confirmation runs once if the queued entry commits. Entries set aside never confirm.
   * A waiting stroke may need that check even when it shows no provisional credit.
   * A guest that separates keeps its own care, without a credit against the earlier record.
   */
  update(fn: SaveChange, confirmed?: (read: DeviceRead) => void, separate?: SaveChange): void;
  /** The game's single care writer follows this store, including reads between active steps. */
  onCreditRead(receive: (event: CreditRead) => void): void;
  /** Waiting credits stay in memory through a capacity hold. Each retry takes a fresh snapshot. */
  prepareOnOpen(capture: OpeningCredit): void;
  /** Copies can bring existing purchases, including while this store is still opening. */
  joinCopy(copy: Save): boolean;
  /** Writes every change made so far. Resolves, never rejects, once that attempt is over. */
  flush(): Promise<void>;
  /**
   * Flushes pending changes and confirms that the latest change is written to this device,
   * waiting at most `timeoutMs` (default 2000 ms). Never rejects. Resolves `{ ok: true }` only
   * when every change made so far is confirmed stored in IndexedDB (or no unpersisted change
   * exists in memory); otherwise `{ ok: false, reason }` so navigation can pause safely.
   */
  flushDurable(timeoutMs?: number): Promise<DurableSaveResult>;
  /**
   * Attempts to reopen device storage when unavailable (or flush after a write error), merging
   * any in-memory progress into IndexedDB. Resolves true once progress is durable on disk.
   * Never rejects.
   */
  retryStorage(): Promise<boolean>;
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
  /** Why status is 'unavailable', or null when opening or writing to this device. */
  readonly unavailableReason: ReadonlySignal<SaveUnavailableReason | null>;
  /** True when changes made in this visit are not yet confirmed written to this device. */
  readonly hasUnsavedChanges: ReadonlySignal<boolean>;
  /** True when the last write attempt to IndexedDB did not finish and is queued for retry. */
  readonly writeFailed: ReadonlySignal<boolean>;
}

export interface SaveStoreOptions {
  readonly device: string;
  readonly build: string;
  now(): number;
  /** Test seams; the defaults suit the game. */
  readonly writeDelayMs?: number;
  readonly openTimeoutMs?: number;
  readonly connect?: (onClosed: (reason?: SaveCloseReason) => void) => Promise<SaveDb | null>;
}

const WRITE_DELAY_MS = 1000;
/** A stuck IndexedDB open must never hold up boot. A connection that arrives later is still used. */
const OPEN_TIMEOUT_MS = 8000;
const RETRY_FIRST_MS = 2000;
const RETRY_MAX_MS = 60_000;

/** Opens the slot's save, repairing what it can. Resolves within OPEN_TIMEOUT_MS and never rejects. */
export async function openSaveStore(slot: SaveKey, opts: SaveStoreOptions): Promise<SaveStore> {
  const opening = beginSaveStore(slot, opts);
  await opening.ready;
  return opening.store;
}

/** Switching player must detach the prior record synchronously. While the new record opens,
 * play queues changes against its own store, exactly as during a delayed initial open. */
export function beginSaveStore(slot: SaveKey, opts: SaveStoreOptions): { store: SaveStore; ready: Promise<void> } {
  const session = createSession(slot, opts);
  return { store: session.store, ready: within(session.startOpen(), opts.openTimeoutMs ?? OPEN_TIMEOUT_MS) };
}

/**
 * A store that keeps progress for this visit only, starting from `seed`, and never touches the
 * device's saves. The dev sandbox uses it, so cheats can never reach a real save. Status stays
 * 'unavailable' (nothing is written anywhere).
 */
export function openMemoryStore(
  seed: Save, opts: Pick<SaveStoreOptions, 'device' | 'build' | 'now'>, sourceReady?: () => boolean,
) {
  const session = createSession('sandbox', opts, seed, sourceReady);
  session.toMemory('sandbox');
  return session.store;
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

function createSession(slot: SaveKey, opts: SaveStoreOptions, seed?: Save, sourceReady?: () => boolean) {
  let record: SaveKey | null = null;
  // Until the first successful open, a key identifies the visit but cannot be claimed.
  let openingKey: SaveKey | null = null;
  const writeDelay = opts.writeDelayMs ?? WRITE_DELAY_MS;
  const openTimeout = opts.openTimeoutMs ?? OPEN_TIMEOUT_MS;
  const status = signal<SaveStatus>('opening');
  const unavailableReason = signal<SaveUnavailableReason | null>(null);
  const hasUnsavedChanges = signal<boolean>(false);
  const writeFailed = signal<boolean>(false);
  // opening: waiting for IndexedDB (changes queue up); ready: writing; memory: this visit only.
  let mode: 'opening' | 'ready' | 'memory' = 'opening';
  let db: SaveDb | null = null;
  /** The last save read from or written to the device (or the empty start). */
  let base = seed ?? emptySave(opts.device, opts.build, opts.now());
  /** Changes since `base`, kept as functions so they can be replayed on whatever another tab stored. */
  const queue: {
    change: SaveChange;
    separate?: SaveChange;
    confirmed?: (read: DeviceRead) => void;
    earlier?: DeviceRead;
  }[] = [];
  // Keep the view provisional. A stroke another tab already credited must
  // stay out of the view too, since the final join keeps the larger total.
  const viewChanges = (read?: DeviceRead): SaveChange[] => queue.map(({ change, earlier }) => {
    const replay = read ? { ...read, earlier } : earlier;
    return replay ? (save) => change(save, undefined, replay) : change;
  });
  const forDevice = (): SaveChange[] => queue.map(({ change, earlier }) =>
    earlier ? (save, write) => change(save, write && { ...write, earlier }) : change);
  const onOpen: OpeningCredit[] = [];
  let creditRead: ((event: CreditRead) => void) | undefined;
  // A first read can arrive before the writer starts and the transaction
  // can still be interrupted. Use it for comparison alone.
  let openingRead: Save | undefined;
  /** Only accepted visit changes go into a retry, even while a device copy is on screen. */
  let view = base;
  // Wait for acceptStored to finish, even when the visit already has a key.
  let hasCompleteRecord = seed !== undefined;
  // The displayed record is for play and export. Only the prior complete record
  // of this visit can take part in a retry, even after browser storage is cleared.
  let displayCopy: { save: Save; prior: Save | null; otherGuest: boolean } | null = null;
  const visible = () => displayCopy?.save ?? view;
  function walletReady(): boolean {
    const reason = unavailableReason.peek();
    return hasCompleteRecord && mode !== 'opening' && !displayCopy && reason !== 'newer' && reason !== 'separate'
      && (sourceReady?.() ?? true);
  }
  /** A purchase, or the whole room as one list: neither can be made from part of a record. */
  const needsRecord = (a: Save, b: Save) => {
    const x = withWallet(a), y = withWallet(b);
    return stableJson([x.owned, x.placement]) !== stableJson([y.owned, y.placement]);
  };
  /** A prior device record may need restoring as well as the pending changes. */
  let restoreBase = false;
  let saving = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();
  let queuedFor: number | null = null;
  let openPromise: Promise<void> = Promise.resolve();
  let generation = 0;

  function snapshot(known: Save | null): CommitRequest {
    return {
      slot: record ?? slot, guest: slot === 'main' || slot === 'preview' ? slot : undefined,
      base: known, changes: forDevice(), accepted: queue.length ? view : null,
      device: opts.device, build: opts.build, now: opts.now(),
    };
  }

  function acceptStored(save: Save, committed: number, read: DeviceRead, movedGuest = false): boolean {
    base = save;
    restoreBase = false;
    const done = queue.splice(0, committed);
    // Every remaining input arrived while this write was in progress.
    for (const entry of queue) entry.earlier = read;
    // The transaction committed exactly its snapshot. Changes made during it still need to
    // fit on the new base. If they do not, keep the previous live view available for export.
    openingRead = undefined;
    creditRead?.({ kind: 'saved', read, saved: save, movedGuest });
    for (const entry of done) entry.confirmed?.(read);
    const next = queue.length ? replayChanges(base, viewChanges(), view) : base;
    if (!next && save.schema === WALLET_SCHEMA) {
      // The transaction already finished. Only the remaining edits need a retry.
      // The visit fits by itself, but neither sync nor a purchase can use it yet.
      showCopy('capacity', null, save);
      return false;
    }
    if (!next) throw new Error('save: newer changes are kept here until they can be saved together');
    view = next;
    displayCopy = null;
    failures = 0;
    hasCompleteRecord = true;
    return true;
  }

  function settle(reason: SaveUnavailableReason | null = unavailableReason.peek()): void {
    const pending = restoreBase || queue.length > 0;
    batch(() => {
      status.value = mode === 'opening' ? 'opening' : mode === 'memory' ? 'unavailable'
        : saving ? 'saving' : pending ? 'unsaved' : 'saved';
      unavailableReason.value = mode === 'memory' ? reason : null;
      hasUnsavedChanges.value = pending;
      writeFailed.value = mode === 'ready' && failures > 0;
    });
  }

  function clearTimer(): void {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  }

  function schedule(delay = writeDelay): void {
    if (mode !== 'ready') return;
    // Care can be followed by a reload before the usual batch timer fires. Include
    // earlier changes, let a write in progress finish and preserve the retry delay.
    if (!saving && failures === 0 && Object.entries(view.dogs).some(([id, dog]) => {
      const before = dogEntry(base.dogs, id);
      return dog.plays > (before?.plays ?? 0) || dog.pets > (before?.pets ?? 0) ||
        dog.meals > (before?.meals ?? 0) || dog.drinks > (before?.drinks ?? 0);
    })) {
      void flush();
      return;
    }
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      void enqueue();
    }, delay);
  }

  /** Commits run one after another; each takes every change queued when it starts. */
  function enqueue(): Promise<void> {
    const token = generation;
    // Before the snapshot, one transaction covers the whole batch. A second
    // queued attempt would otherwise bypass the retry delay on an interruption.
    if (queuedFor === token) return chain;
    queuedFor = token;
    chain = chain.then(() => commitOnce(token)).catch(() => undefined);
    return chain;
  }

  /** Keep pending changes, including any interrupted write. A retry replays them on the device's copy. */
  function toMemory(reason: SaveUnavailableReason, terminated = false): void {
    generation += 1;
    mode = 'memory';
    if (!displayCopy || reason !== 'unavailable') onOpen.length = 0;
    db?.close();
    db = null;
    if (terminated && hasProgress(base)) restoreBase = true;
    chain = Promise.resolve();
    saving = false;
    clearTimer();
    settle(reason);
  }

  /** Another guest is now current. Keep just this tab's pending edits in a separate, exportable visit. */
  function keepSeparate(): void {
    const changes = queue.map((entry) => entry.separate ?? entry.change);
    const own = replayChanges(emptySave(opts.device, opts.build, opts.now()), changes, null);
    if (!own) throw new Error('save: the separate guest copy is not ready');
    displayCopy = null;
    base = view = own;
    queue.length = 0;
    restoreBase = true;
    toMemory('separate');
  }

  function showCopy(reason: 'newer' | 'capacity', readable: Save | null, prior: Save | null, otherGuest = false): void {
    const known = prior && readable ? mergeSaves(prior, readable) : readable;
    // A late edit may already be part of the copy on screen, including its care counts.
    const previous = otherGuest || displayCopy?.otherGuest ? null : displayCopy?.save;
    const changes = known && viewChanges({ base: prior, stored: known });
    const save = (known && changes && replayChanges(known, changes, queue.length ? view : null)) ?? previous ?? view;
    displayCopy = { save, prior, otherGuest };
    console.warn(reason === 'newer'
      ? 'save: a newer version saved here, so the device copy stays in place until this visit updates'
      : 'save: this visit keeps progress separate until the records fit together');
    toMemory(reason === 'newer' ? 'newer' : 'unavailable');
  }

  // A returning guest keeps its original snapshot. For a first read, take it only once both
  // copies arrive. In either case a late step belongs to the next write, credit and care together.
  function openingBatch(changes: readonly SaveChange[], accepted: Save | null) {
    const pending = onOpen.map((capture) => capture());
    return (known: Save) => {
      const batch = changes.slice();
      for (const prepare of pending) {
        const extra = prepare(known);
        if (extra) batch.push(extra);
      }
      return { changes: batch, accepted };
    };
  }

  async function open(token: number): Promise<void> {
    const onClosed = (reason: SaveCloseReason = 'terminated'): void => {
      if (generation !== token) return;
      if (reason === 'blocking') toMemory('newer');
      else toMemory('unavailable', true);
    };
    let connection: SaveDb | null = null;
    try {
      connection = await (opts.connect ?? connectSaveDb)(onClosed);
      if (token !== generation) return;
      if (!connection) {
        console.warn('save: this browser is not keeping saves, so progress is kept for this visit');
        toMemory('unavailable');
        return;
      }
      // The first read can outlast the wait at startup. Take the queue inside its
      // transaction once the stored record and backup are available. Keep a
      // returning connection bound to its original guest and its original batch.
      // On a retry, edits during the read need the next write if the guest is the same.
      const request = snapshot(displayCopy ? displayCopy.prior : restoreBase ? base : null);
      let taken = request.changes.length;
      const result = await commitSave(connection, {
        ...request,
        matchesOpeningGuest: record === null ? (key) => {
          if (token !== generation) throw new Error('save: the visit has changed');
          openingKey ??= key;
          return openingKey === key;
        } : undefined,
        openingChanges: record === null ? (known) => {
          if (token !== generation) throw new Error('save: the visit has changed');
          openingRead = known;
          creditRead?.({ kind: 'opening', known });
          taken = queue.length;
          return openingBatch(forDevice(), taken ? view : null)(known);
        } : onOpen.length ? openingBatch(request.changes, request.accepted) : undefined,
      });
      if (token !== generation) return;
      // Even a retry with no edits at the snapshot can have some by the time the read completes.
      if (result.kind === 'separate' || (result.movedGuest && queue.length > 0)) return keepSeparate();
      if (result.kind !== 'stored') {
        if (result.movedGuest) {
          // Another guest's copy may be shown but never adopted here. Keep the
          // original key so new care stays separate, without restoring its base.
          restoreBase = false;
          view = emptySave(opts.device, opts.build, opts.now());
        }
        return showCopy(result.kind, result.readable, result.movedGuest ? null : request.base, result.movedGuest);
      }
      onOpen.length = 0;
      record = result.key;
      if (!acceptStored(result.save, taken, result.read, result.movedGuest)) return;
      db = connection;
      mode = 'ready';
      if (queue.length > 0) schedule();
      settle();
    } catch (error) {
      if (token !== generation) return;
      console.warn('save: could not read saves on this device; progress is kept for this visit', error);
      toMemory('unavailable');
    } finally {
      if (db !== connection) connection?.close();
    }
  }

  function startOpen(): Promise<void> {
    mode = 'opening';
    openPromise = open(++generation);
    settle();
    return openPromise;
  }

  async function commitOnce(token: number): Promise<void> {
    if (queuedFor === token) queuedFor = null;
    if (token !== generation || mode !== 'ready' || !db || queue.length === 0) return;
    // Keep the whole queue until tx.done. Changes made while the transaction runs follow it.
    try {
      const request = snapshot(base);
      saving = true;
      settle();
      const result = await commitSave(db, request);
      if (token !== generation) return;
      if (result.kind === 'separate') return keepSeparate();
      if (result.kind !== 'stored') return showCopy(result.kind, result.readable, base);
      acceptStored(result.save, request.changes.length, result.read);
    } catch (error) {
      if (token !== generation) return;
      failures += 1;
      console.warn('save: could not write to this device yet; trying again soon', error);
      schedule(Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** (failures - 1)));
    } finally {
      if (token === generation) {
        saving = false;
        if (queue.length > 0) schedule();
        settle();
      }
    }
  }

  /** False when the change was skipped (it threw or did not produce a valid save). */
  function change(fn: SaveChange, source: 'visit' | 'copy' = 'visit', confirmed?: (read: DeviceRead) => void, separate?: SaveChange): boolean {
    const current = visible();
    const shown = joinChange(current, fn);
    if (!shown) return false;
    // Only the wallet asks for a confirmation. A second stroke can be waiting
    // for the device transaction with all its care already in the queue.
    if (!confirmed && (shown === current || canonicalJson(shown) === canonicalJson(current))) return true;
    // The same pure edit can be displayed on a device copy without adopting its history.
    const next = displayCopy ? joinChange(view, fn) : shown;
    if (!next) return false;
    // Existing purchases and rooms can come in from another copy. A new one needs a complete
    // record, even when the confirmation arrived after the balance was withdrawn.
    if (source === 'visit' && !walletReady() &&
        (needsRecord(current, shown) || (displayCopy && needsRecord(view, next)))) return true;
    if (displayCopy) displayCopy.save = shown;
    view = next;
    const boundGuest = (slot === 'main' || slot === 'preview') && isGuestKey(record, slot);
    if (mode === 'memory' && unavailableReason.peek() !== 'unavailable' &&
        !(boundGuest && unavailableReason.peek() === 'newer')) {
      // A bound guest may need to replay only the changes since the last known record.
      // The sandbox and a separate visit can keep just the latest view.
      base = view;
      queue.length = 0;
      restoreBase = true;
    } else {
      queue.push({ change: fn, confirmed, separate });
      schedule();
    }
    settle();
    return true;
  }

  function flush(): Promise<void> {
    clearTimer();
    return enqueue();
  }

  async function flushDurable(timeoutMs = DEFAULT_DURABLE_TIMEOUT_MS): Promise<DurableSaveResult> {
    if (!hasUnsavedChanges.peek()) return { ok: true };
    let timerHandle: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<'timeout'>((resolve) => {
      timerHandle = setTimeout(() => resolve('timeout'), Math.max(0, timeoutMs));
    });
    try {
      while (hasUnsavedChanges.peek()) {
        const unavailable = unavailableReason.peek();
        if (unavailable) return { ok: false, reason: unavailable };
        const opening = mode === 'opening';
        const step = await Promise.race([opening ? openPromise : flush(), deadline]);
        if (step === 'timeout') return { ok: false, reason: opening ? 'opening' : 'timeout' };
        if (writeFailed.peek()) return { ok: false, reason: 'failed' };
      }
      return { ok: true };
    } finally {
      clearTimeout(timerHandle);
    }
  }

  async function retryStorage(): Promise<boolean> {
    if (mode === 'memory') {
      if (unavailableReason.peek() !== 'unavailable') return false;
      startOpen();
    }
    if (mode === 'opening') await within(openPromise, openTimeout);
    if (mode !== 'ready') return false;
    return (await flushDurable()).ok;
  }

  function joinCopy(copy: Save): boolean {
    const before = visible();
    // While the record is incomplete, the view may give the file credit for
    // strokes already on the device. Freeze only the edits ahead of this file.
    const prefix = creditRead && !walletReady() ? forDevice() : undefined;
    const accepted = change((s) => mergeSaves(s, copy), 'copy');
    if (accepted && creditRead && visible() !== before) {
      const after = visible();
      const compare = prefix && ((read: DeviceRead) => {
        const prior = replayChanges(read.stored, prefix, null, read);
        return prior ? { base: prior, stored: mergeSaves(prior, copy) } : { base: before, stored: after };
      });
      creditRead({ kind: 'copy', before, after, compare });
    }
    return accepted;
  }

  const store: SaveStore = {
    guestKey: (site) => mode === 'ready' && isGuestKey(record, site) ? record : null,
    async resumeGuest(site) {
      if (!isGuestKey(record, site) || unavailableReason.peek() === 'separate') return;
      // A different tab could have adopted the last saved copy while this one was away.
      // Keep only this tab's pending choices visible, including in exports and the sandbox.
      const fresh = emptySave(opts.device, opts.build, opts.now());
      hasCompleteRecord = false;
      view = replayChanges(fresh, viewChanges(), null) ?? fresh;
      if (displayCopy) displayCopy.save = view;
      if (mode === 'memory') startOpen();
      if (mode === 'opening') await within(openPromise, openTimeout);
      else await within(flush(), openTimeout);
    },
    async claimFor(site, player, current) {
      const key = store.guestKey(site);
      if (!key || !(await flushDurable()).ok || !db || !current()) return null;
      try {
        return await claimGuest(db, site, key, player, { device: opts.device, build: opts.build, now: opts.now() }, current);
      } catch {
        return null;
      }
    },
    current: visible,
    joinCopy,
    walletBalance: () => walletReady() ? spendable(view) : null,
    syncHold: () => unavailableReason.peek() === 'newer' ? 'newer' : displayCopy ? 'capacity' : null,
    onCreditRead(receive) {
      creditRead = receive;
      if (openingRead) receive({ kind: 'opening', known: openingRead });
    },
    prepareOnOpen(capture) {
      if ((mode === 'opening' && record === null) || displayCopy) onOpen.push(capture);
    },
    update(fn, confirmed, separate) {
      if (!change(fn, 'visit', confirmed, separate)) console.warn('save: skipped an update that did not produce a valid save');
    },
    flush,
    flushDurable,
    retryStorage,
    exportBlob: () => new Blob([exportText(visible(), opts.now())], { type: 'application/json' }),
    async importText(text) {
      const copy = parseExportText(text);
      if (!copy || !joinCopy(copy)) return false;
      // A valid copy is already in the live view. Keep file controls available if the write
      // takes longer, and let the storage notice describe what is still pending.
      await flushDurable();
      return true;
    },
    async keepAside(label, raw) {
      if (mode !== 'ready' || !db) return false;
      try {
        const kept = await keepAsideOnce(db, `${record ?? slot}:${label}:`, raw, opts.now());
        if (kept) console.warn('save: kept a copy this version cannot read aside on this device');
        return kept;
      } catch (error) {
        console.warn('save: could not keep a copy aside on this device', error);
        return false;
      }
    },
    status,
    unavailableReason,
    hasUnsavedChanges,
    writeFailed,
  };

  return { store, startOpen, toMemory };
}
