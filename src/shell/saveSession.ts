/**
 * Which save this session writes. Play writes the real slot until a developer cheat runs; from
 * then on the session writes a sandbox that starts from a copy of the real progress and lives
 * in memory only, so nothing a cheat causes can ever reach a real save (on this device or in the
 * cloud). "Save a copy" and "load a copy" always work on the real save.
 */
import { effect, signal } from '@preact/signals';
import type { GuestKey } from '../save/db';
import { mergeSaves, sameProgress } from '../save/merge';
import { dogEntry, hasProgress } from '../save/schema';
import type { CloudSlot } from '../save/slot';
import { beginSaveStore, openMemoryStore, type DurableSaveResult, type SaveStore, type SaveStoreOptions } from '../save/store';
import type { SaveKey, Save } from '../save/types';

export interface SaveSession {
  /** The save play reads and writes now: the real one, or the sandbox after a cheat. */
  active(): SaveStore;
  /** The real save, whatever the session writes. */
  readonly real: SaveStore;
  /** Changes on every profile switch, including leaving and returning to the same player. */
  readonly revision: number;
  /** Selects this player's device record immediately and resolves after the bounded open. */
  selectPlayer(slot: CloudSlot, uid: string | null): Promise<void>;
  /** The guest generation on screen before a sign-in. A different generation cannot follow it. */
  guestRecord(slot: CloudSlot): GuestKey | null;
  claimGuest(slot: CloudSlot, uid: string, key: GuestKey | null, current: () => boolean): Promise<'claimed' | 'kept' | 'none'>;
  /** A navigation must also protect any previous profile with local changes still in memory. */
  flushDurable(timeoutMs?: number): Promise<DurableSaveResult>;
  /** Whether any of those records has a change that is not on this device. Followed as it changes. */
  hasUnsavedChanges(): boolean;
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
  mergeIn(save: Save): boolean;
}

/** Delimiters in a provider ID cannot address another player's backup or recovery records. */
export const playerKey = (slot: CloudSlot, uid: string): SaveKey => `${slot}:player:${encodeURIComponent(uid)}`;

function joinInto(store: SaveStore, save: Save): boolean {
  const cur = store.current();
  if (sameProgress(mergeSaves(cur, save), cur)) return false;
  if (!store.joinCopy(save)) {
    console.warn('save: the complete copy needs more room to join this visit');
    return false;
  }
  return store.current() !== cur;
}

export function createSaveSession(initial: SaveStore, opts: SaveStoreOptions): SaveSession {
  type Profile = ReturnType<typeof beginSaveStore>;
  let guest: Profile | null = { store: initial, ready: Promise.resolve() };
  const players = new Map<SaveKey, Profile>();
  const selected = signal<Profile>(guest);
  let player: SaveKey | null = null;
  let revision = 0;
  let sandbox: ReturnType<typeof openMemoryStore> | null = null;
  let stopWatching: (() => void) | undefined;
  let walletHeld = false;
  function freshSandbox(reset = false) {
    const real = selected.peek().store;
    stopWatching?.();
    const status = real.status.peek();
    // A returning guest can still show only pending edits while saving.
    // A sandbox also waits through an interruption even if the real visit has a figure.
    if (status === 'opening' || status === 'unavailable' || real.walletBalance() === null) walletHeld = true;
    else if (reset) walletHeld = false;
    // A hold can start and finish between two reads. A sandbox seeded from that
    // visit needs a deliberate reset from a complete record before it can spend.
    stopWatching = real.unavailableReason.subscribe((reason) => {
      if (real.syncHold() || reason === 'separate') walletHeld = true;
    });
    const copy: ReturnType<typeof openMemoryStore> = openMemoryStore(
      real.current(), opts, () => sandbox === copy && !walletHeld && real.walletBalance() !== null,
    );
    return copy;
  }

  function joinSandbox(save: Save) {
    if (sandbox) joinInto(sandbox, save);
  }

  const session: SaveSession = {
    get real() { return selected.value.store; },
    get revision() { return revision; },
    active: () => sandbox ?? selected.peek().store,
    guestRecord: (slot) => guest?.store.guestKey(slot) ?? null,
    async selectPlayer(slot, uid) {
      const key = uid === null ? null : playerKey(slot, uid);
      if (key === player) return selected.peek().ready;
      const turn = ++revision;
      const previous = selected.peek().store;
      void previous.flush();
      player = key;
      let active: Profile;
      if (key) {
        active = players.get(key) ?? beginSaveStore(key, opts);
        players.set(key, active);
      } else {
        // A different tab may already have claimed the guest record. Reopen its successor.
        // Memory-only guest play stays available here for export and a later retry.
        if (!guest || guest.store.status.peek() === 'saved') guest = beginSaveStore(slot, opts);
        else guest = { store: guest.store, ready: guest.store.resumeGuest(slot) };
        active = guest;
      }
      selected.value = active;
      if (sandbox) sandbox = freshSandbox();
      await active.ready;
      if (turn === revision && sandbox) joinSandbox(active.store.current());
    },
    async claimGuest(slot, uid, key, current) {
      const target = playerKey(slot, uid);
      const source = guest?.store;
      const turn = revision;
      const matches = () => turn === revision && player === target && current();
      await selected.peek().ready;
      if (!matches() || !source || !hasProgress(source.current())) return 'none';
      if (!key || session.real.unavailableReason.peek() || session.real.status.peek() === 'opening') return 'kept';
      if (source.guestKey(slot) !== key) return 'none';
      const claimed = await source.claimFor(slot, target, matches);
      // A confirmed handover retires this exact guest, even if its connection closes
      // or another player arrives before the transaction result reaches this tab.
      if (claimed && guest?.store === source && session.real !== source) guest = null;
      if (claimed === 'claimed-elsewhere' || !matches()) return 'none';
      if (!claimed) return 'kept';
      session.mergeIn(claimed);
      return 'claimed';
    },
    async flushDurable(timeoutMs) {
      const turn = revision;
      const active = session.real;
      const stores = Array.from(players.values(), (p) => p.store);
      if (guest) stores.unshift(guest.store);
      const results = await Promise.all(stores.map((store) => {
        // An inactive record has no Try again button. Reopen it on this explicit attempt
        // to leave, within the same time allowance, without exposing it to another player.
        if (store !== active && store.hasUnsavedChanges.peek() && store.unavailableReason.peek() === 'unavailable') {
          void store.retryStorage();
        }
        return store.flushDurable(timeoutMs);
      }));
      if (turn !== revision) return { ok: false, reason: 'other-profile' };
      const current = results[stores.indexOf(active)];
      if (!current.ok) return current;
      if (results.some((result) => !result.ok)) return { ok: false, reason: 'other-profile' };
      // While the last record was writing, play may have changed a record already checked.
      if (stores.some((store) => store.hasUnsavedChanges.peek())) {
        return { ok: false, reason: 'failed' };
      }
      return { ok: true };
    },
    // Every record is read, so whoever asks follows them all.
    hasUnsavedChanges: () => [selected.value, ...(guest ? [guest] : []), ...players.values()]
      .filter(({ store }) => store.hasUnsavedChanges.value).length > 0,
    enterSandbox() {
      sandbox ??= freshSandbox();
    },
    inSandbox: () => sandbox !== null,
    resetSandbox() {
      if (sandbox) sandbox = freshSandbox(true);
    },
    async importText(text) {
      const turn = revision;
      const real = session.real;
      const ok = await real.importText(text);
      if (turn !== revision) return false;
      if (ok && sandbox) joinSandbox(real.current());
      return ok;
    },
    mergeIn(save) {
      const changed = joinInto(session.real, save);
      joinSandbox(save);
      return changed;
    },
  };
  return session;
}

/** A Care entry has a placeholder until a player chooses an outfit.
 * A later timestamp for the same selection needs no redraw. */
function outfitChanged(before: Save, after: Save): boolean {
  return Object.entries(after.dogs).some(([id, entry]) => {
    if (entry.outfitChosenAt === 0) return false;
    const prior = dogEntry(before.dogs, id);
    return !prior?.outfitChosenAt || prior.outfit !== entry.outfit;
  });
}

/** Keep the drawn outfits and the HUD together when progress arrives.
 * A profile switch can select a cached record with the same storage status. */
export function watchSaveProgress(session: SaveSession, redraw: () => void): () => void {
  let profile = session.revision;
  let opening = false;
  let writing: Save | null = null;
  return effect(() => {
    const status = session.real.status.value;
    const reason = session.real.unavailableReason.value;
    // A successful write can end with more edits queued. A newer-version
    // hold also redraws a changed view, including edits made during the write.
    const current = session.real.current();
    const stored = status === 'saved' || (status === 'unsaved' && !session.real.writeFailed.peek());
    // A capacity hold can show one complete copy with a different selection.
    // A local choice made mid-write can draw again here with the same selection.
    const compare = stored || session.real.syncHold() === 'capacity';
    const joined = writing !== null && writing !== current &&
      (reason === 'newer' || (compare && outfitChanged(writing, current)));
    if (profile !== session.revision || (opening && status !== 'opening') || reason === 'separate' || joined) {
      queueMicrotask(redraw);
    }
    profile = session.revision;
    opening = status === 'opening';
    writing = status === 'saving' ? current : null;
  });
}
