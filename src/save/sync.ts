/**
 * Cloud sync of the real save with users/{uid}/saves/{slot}. The device save stays the source of
 * truth: the online copy is joined in with mergeSaves (additive, so nothing is ever lost), the
 * join is parsed, and a stamped save with a strictly higher rev is written inside a transaction
 * (firestore.rules refuses any update that does not raise rev). An online copy this build cannot
 * read, or one a newer build wrote, is never overwritten: it is left as it is (an unreadable one
 * is also kept aside on this device) and sync waits for an update.
 *
 * Only the real save syncs. The sandbox is memory-only and `CloudSlot` cannot name it, so
 * nothing a dev cheat causes can reach the cloud; pulled progress reaches the sandbox too.
 *
 * Nothing here talks to Firebase directly: `CloudSaves` is the port (src/account/firebase.ts
 * implements it with Firestore lite), so the whole algorithm is unit-tested with fakes.
 */
import { signal, type ReadonlySignal } from '@preact/signals';
import type { SaveSession } from '../shell/saveSession';
import type { SyncState } from '../ui/types';
import { mergeSaves, sameProgress, stampSave } from './merge';
import { isFutureSave, parseSave } from './schema';
import type { CloudSlot } from './slot';
import { WALLET_SCHEMA, type Save } from './types';
import { wireSave } from './wallet';

export { CLOUD_SLOTS, cloudSlotFor, type CloudSlot } from './slot';

/** Why a sync ran (shown in the dev Save tab). */
export type SyncReason = 'sign-in' | 'changed' | 'hidden' | 'visible' | 'online' | 'retry' | 'dev' | 'sign-out';

export interface SyncReport {
  /** ms epoch when the attempt ended. */
  readonly at: number;
  readonly result: 'in-step' | 'pushed' | 'pulled' | 'pushed-and-pulled' | 'held-newer' | 'held-unreadable' | 'not-reached';
  /** Firestore or Auth error code when not reached (e.g. 'unavailable'); never a message with user data. */
  readonly code: string | null;
  readonly cloudRev: number | null;
  readonly deviceRev: number;
  readonly reason: SyncReason;
}

export interface CloudSaves {
  /**
   * One transaction on users/{uid}/saves/{slot}. `decide` sees the stored data (undefined when
   * there is none) and returns the save to write, or null to write nothing. It may run more than
   * once when another device writes meanwhile, so it must be pure. Rejects as the transaction
   * does (offline included: lite transactions need the server).
   */
  exchange(slot: CloudSlot, decide: (raw: unknown) => Save | null): Promise<void>;
  /** Removes the requested online copies together in one atomic batch. Missing copies are fine. */
  removeSlots(slots: readonly CloudSlot[]): Promise<void>;
}

export type CloudDecision =
  /** Leave later schemas and unfamiliar room choices online for their own build. */
  | { readonly kind: 'newer' }
  /** This build cannot parse it: leave it, and keep a copy aside on this device. */
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'joined'; readonly merged: Save; readonly write: Save | null; readonly cloud: Save | null };

/** A join that falls outside the schema is a bug, not a save: nothing is written. */
export class UnwritableJoin extends Error {
  readonly code = 'join-outside-schema';
}

interface Writer {
  readonly device: string;
  readonly build: string;
}

/** Pure: what one sync does with the device's save and the stored doc. */
export function reconcileCloud(local: Save, raw: unknown, writer: Writer, now: number): CloudDecision {
  let cloud: Save | null = null;
  if (raw !== undefined) {
    if (isFutureSave(raw)) return { kind: 'newer' };
    cloud = parseSave(raw);
    if (!cloud) return { kind: 'unreadable' };
  }
  const checked = parseSave(cloud ? mergeSaves(local, cloud) : local);
  if (!checked) throw new UnwritableJoin('sync: the joined save did not validate, so nothing was written');
  // The online copy already holds everything: writing nothing is what keeps two devices from
  // bouncing rev bumps back and forth.
  if (cloud && sameProgress(checked, cloud)) return { kind: 'joined', merged: checked, write: null, cloud };
  // checked.rev is at least cloud.rev, so the stamp is strictly higher, as the rules require.
  const written = parseSave(stampSave(checked, writer, now));
  if (!written) throw new UnwritableJoin('sync: the stamped save did not validate, so nothing was written');
  // A device can still use the original shape, but a cloud record never moves to a lower schema.
  const write = cloud?.schema === WALLET_SCHEMA ? written : wireSave(written);
  return { kind: 'joined', merged: checked, write, cloud };
}

/** A Firebase error's code (e.g. 'unavailable', 'auth/network-request-failed'), never its message. */
export function codeOf(error: unknown): string {
  if (error instanceof UnwritableJoin) return error.code;
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[a-z0-9/_-]{1,64}$/i.test(code) ? code : 'unknown';
}

export interface CloudSyncDeps {
  readonly slot: CloudSlot;
  readonly cloud: CloudSaves;
  readonly session: Pick<SaveSession, 'real' | 'mergeIn'>;
  readonly writer: Writer & { now(): number };
  /** Progress arrived from the online copy: re-dress outfits and redraw the HUD. */
  readonly onPulled: () => void;
  /** A session that ended during an exchange can no longer publish, merge or retry it. */
  readonly isCurrent?: () => boolean;
  readonly setTimeout: (run: () => void, ms: number) => number;
  readonly clearTimeout: (handle: number) => void;
  /** Test seams; the defaults suit the game. */
  readonly checkEveryMs?: number;
  readonly retryFirstMs?: number;
  readonly retryMaxMs?: number;
}

export interface CloudSync {
  readonly state: ReadonlySignal<SyncState>;
  readonly last: ReadonlySignal<SyncReport | null>;
  /** Runs now, or once more right after the sync in flight. Resolves when that run is over; never rejects. */
  run(reason: SyncReason): Promise<void>;
  /** Runs only if the device's progress changed since the last sync (or the last one was not reached). */
  runIfChanged(reason: SyncReason): void;
  /** Starts the periodic change check (while the page is visible). */
  resumeChecks(): void;
  pauseChecks(): void;
  /**
   * Never runs again. Waits for a run in flight to finish (what it pulled is kept, as every join
   * only adds); a follow-up it had queued does not run.
   */
  stop(): Promise<void>;
}

const CHECK_EVERY_MS = 20_000;
const RETRY_FIRST_MS = 10_000;
const RETRY_MAX_MS = 300_000;

const revOf = (raw: unknown): number | null => {
  const rev = (raw as { rev?: unknown } | null | undefined)?.rev;
  return typeof rev === 'number' && Number.isSafeInteger(rev) ? rev : null;
};

export function createCloudSync(deps: CloudSyncDeps): CloudSync {
  const { slot, cloud, session, writer } = deps;
  const isCurrent = deps.isCurrent ?? (() => true);
  const checkEvery = deps.checkEveryMs ?? CHECK_EVERY_MS;
  const retryFirst = deps.retryFirstMs ?? RETRY_FIRST_MS;
  const retryMax = deps.retryMaxMs ?? RETRY_MAX_MS;
  const state = signal<SyncState>('off');
  const last = signal<SyncReport | null>(null);
  let stopped = false;
  /** Bumped by stop(): a run that ends after it changes nothing. */
  let generation = 0;
  let running: Promise<void> | null = null;
  let queued: SyncReason | null = null;
  let failures = 0;
  let retryTimer: number | null = null;
  let checkTimer: number | null = null;
  let checking = false;
  /** The progress the last reached sync left the device and the cloud agreeing on (or holding). */
  let lastChecked: Save | null = null;
  /** The unreadable online copy last kept aside (as JSON), so a held sync keeps each one once. */
  let keptAside: string | null = null;

  const report = (result: SyncReport['result'], reason: SyncReason, code: string | null, cloudRev: number | null): void => {
    last.value = { at: writer.now(), result, code, cloudRev, deviceRev: session.real.current().rev, reason };
  };

  function clearRetry(): void {
    if (retryTimer === null) return;
    deps.clearTimeout(retryTimer);
    retryTimer = null;
  }

  function scheduleRetry(): void {
    clearRetry();
    if (stopped) return;
    const delay = Math.min(retryMax, retryFirst * 2 ** Math.min(30, failures - 1));
    retryTimer = deps.setTimeout(() => {
      retryTimer = null;
      void run('retry');
    }, delay);
  }

  /** Keep a held view out of sync in both directions. A blocking close
   * means another tab is upgrading storage, so wait then too, even before
   * this visit has read the replacement record. */
  function holdDevice(reason: SyncReason): boolean {
    const hold = session.real.syncHold();
    if (!hold) return false;
    if (hold === 'newer') {
      state.value = 'held';
      report('held-newer', reason, null, null);
    } else {
      state.value = 'waiting';
      report('not-reached', reason, 'join-outside-schema', null);
    }
    return true;
  }

  async function once(reason: SyncReason): Promise<void> {
    const token = generation;
    clearRetry();
    if (holdDevice(reason)) return;
    state.value = 'syncing';
    const local = session.real.current();
    let decision: CloudDecision | null = null;
    let seen: unknown;
    try {
      await cloud.exchange(slot, (raw) => {
        if (!isCurrent() || session.real.syncHold()) return null;
        seen = raw;
        decision = reconcileCloud(local, raw, writer, writer.now());
        return decision.kind === 'joined' ? decision.write : null;
      });
    } catch (error) {
      if (token !== generation || !isCurrent() || holdDevice(reason)) return;
      const code = codeOf(error);
      state.value = 'waiting';
      report('not-reached', reason, code, null);
      if (error instanceof UnwritableJoin) {
        console.warn('sync: a joined save did not validate, so nothing was written; sync waits for the next change', code);
        return;
      }
      failures += 1;
      console.warn('sync: the online copy was not reached; trying again later', code);
      scheduleRetry();
      return;
    }
    if (token !== generation || !isCurrent() || holdDevice(reason)) return;
    failures = 0;
    const done = decision as CloudDecision | null;
    if (!done) {
      // The transaction finished without asking: treat it as not reached and try again later.
      state.value = 'waiting';
      report('not-reached', reason, 'no-decision', null);
      return;
    }
    if (done.kind === 'newer') {
      lastChecked = local;
      state.value = 'held';
      report('held-newer', reason, null, revOf(seen));
      console.warn('sync: a newer version of the game wrote the online copy; it is left as it is until this one updates');
      return;
    }
    if (done.kind === 'unreadable') {
      lastChecked = local;
      state.value = 'held';
      report('held-unreadable', reason, null, revOf(seen));
      console.warn('sync: this version cannot read the online copy; it is left as it is and a copy is kept on this device');
      const text = JSON.stringify(seen) ?? null;
      if (text !== keptAside && (await session.real.keepAside('cloud-unreadable', seen))) keptAside = text;
      return;
    }
    // An import or another choice may have changed the device save during the
    // exchange. Check that the whole reply still fits before reporting a full copy.
    const current = session.real.current();
    if (current !== local && !parseSave(mergeSaves(current, done.merged))) {
      state.value = 'waiting';
      report('not-reached', reason, 'join-outside-schema', revOf(seen));
      return;
    }
    const pulled = session.mergeIn(done.merged);
    if (pulled) deps.onPulled();
    lastChecked = done.merged;
    state.value = 'synced';
    const result = done.write ? (pulled ? 'pushed-and-pulled' : 'pushed') : pulled ? 'pulled' : 'in-step';
    report(result, reason, null, done.write?.rev ?? done.cloud?.rev ?? null);
  }

  function run(reason: SyncReason): Promise<void> {
    if (stopped || !isCurrent()) return Promise.resolve();
    if (running) {
      queued = reason;
      return running;
    }
    running = (async () => {
      let next: SyncReason | null = reason;
      while (next && !stopped && isCurrent()) {
        queued = null;
        await once(next).catch((error: unknown) => console.warn('sync: a sync did not finish', codeOf(error)));
        next = queued;
      }
    })().finally(() => {
      running = null;
    });
    return running;
  }

  function changed(): boolean {
    // While held (newer schema or unreadable online copy), periodic local changes do not reread
    // Firestore; an explicit run() (e.g. dev Sync now, sign-in, or returning after a minute) still checks.
    if (state.peek() === 'held') return false;
    if (last.peek()?.result === 'not-reached' || !lastChecked) return true;
    return !sameProgress(session.real.current(), lastChecked);
  }

  function runIfChanged(reason: SyncReason): void {
    if (stopped || !changed()) return;
    void run(reason);
  }

  function scheduleCheck(): void {
    if (!checking || stopped || checkTimer !== null) return;
    checkTimer = deps.setTimeout(() => {
      checkTimer = null;
      runIfChanged('changed');
      scheduleCheck();
    }, checkEvery);
  }

  function pauseChecks(): void {
    checking = false;
    if (checkTimer === null) return;
    deps.clearTimeout(checkTimer);
    checkTimer = null;
  }

  return {
    state,
    last,
    run,
    runIfChanged,
    resumeChecks() {
      checking = true;
      scheduleCheck();
    },
    pauseChecks,
    async stop() {
      stopped = true;
      pauseChecks();
      clearRetry();
      await running;
      generation += 1;
    },
  };
}
