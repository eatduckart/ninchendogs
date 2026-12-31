/**
 * Where saves live on this device: IndexedDB database "ninchendogs", object store "saves",
 * one record and a last-good copy per player or guest generation, scoped to the site slot.
 *
 * Every write is one read-merge-write transaction: IndexedDB runs read-write transactions on a
 * store one at a time across tabs, so two tabs writing together both keep their progress.
 * Local changes are replayed on top of whatever is stored, so counters stay exact across tabs.
 * A later schema or room choice leaves both copies untouched. Otherwise unreadable
 * records are set aside under a dated key and never deleted.
 */
import { openDB, type DBSchema, type IDBPDatabase, type IDBPObjectStore } from 'idb';
import { joinChange, mergeSaves, stampSave } from './merge';
import { canonicalJson, emptySave, hasProgress, isFutureSave, isoTime, parseSave } from './schema';
import type { CloudSlot } from './slot';
import { WALLET_SCHEMA, type Save, type SaveKey } from './types';
import { wireSave } from './wallet';

export const DB_NAME = 'ninchendogs';
export const STORE_NAME = 'saves';
const DB_VERSION = 1;

interface SaveDbSchema extends DBSchema {
  saves: { key: string; value: unknown };
}

export type SaveDb = IDBPDatabase<SaveDbSchema>;
/** Every change in one write sees the same two records, before its own batch. */
export interface DeviceRead {
  readonly base: Save | null;
  readonly stored: Save;
}

export interface DeviceWrite extends DeviceRead {
  /** The previous read, only for changes queued before its confirmation. */
  readonly earlier?: DeviceRead;
}

/** Only a device write can settle pending credits. A replay can withhold a
 * provisional credit already covered by the read, but cannot grant one. */
export type SaveChange = (save: Save, write?: DeviceWrite, replay?: DeviceWrite) => Save;
type SavesStore = IDBPObjectStore<SaveDbSchema, ['saves'], 'saves', 'readwrite'>;

/** Why the browser closed the database connection. */
export type SaveCloseReason = 'blocking' | 'terminated';

/** The copy that was last read back and parsed successfully, one write behind the slot itself. */
export const lastGoodKey = (slot: SaveKey): string => `${slot}:last-good`;

export type GuestKey = `${CloudSlot}:guest:${string}`;

/** Every guest, even the first one, has a fresh record. An older tab may still be writing
 * to the original site slot after the current app opens it for the first time. */
const newGuest = (slot: CloudSlot): GuestKey => `${slot}:guest:${crypto.randomUUID()}`;
const guestPointer = (slot: CloudSlot): string => `${slot}:current-guest`;
export function isGuestKey(key: unknown, slot: CloudSlot): key is GuestKey {
  const prefix = `${slot}:guest:`;
  return typeof key === 'string' && key.startsWith(prefix) && /^[a-f0-9-]+$/.test(key.slice(prefix.length));
}

/** Before profiles, one slot could include a previous player's progress. A sign-in flag
 * cannot identify them. The original stays playable and exportable but never auto-joins. */
async function currentGuest(store: SavesStore, slot: CloudSlot, key: unknown): Promise<GuestKey | null> {
  if (key === undefined || key === slot) {
    const original = [await store.get(slot), await store.get(lastGoodKey(slot))];
    const keep = original.some((raw) => {
      const save = parseSave(raw);
      return save ? hasProgress(save) : raw !== undefined;
    });
    const next = keep ? null : newGuest(slot);
    await store.put(next ?? 'local-only', guestPointer(slot));
    return next;
  }
  if (key === 'local-only') return null;
  if (!isGuestKey(key, slot)) throw new Error('save: this guest record is not ready');
  return key;
}

/** Null when this browser has no usable IndexedDB. `onClosed` fires if the connection goes away later. Never rejects. */
export async function connectSaveDb(onClosed: (reason: SaveCloseReason) => void): Promise<SaveDb | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    return await openDB<SaveDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore(STORE_NAME);
      },
      // A newer build wants to upgrade the database: step aside so it can, and stop writing here.
      blocking(_current, nextVersion, event) {
        (event.target as IDBDatabase).close();
        onClosed(nextVersion === null ? 'terminated' : 'blocking');
      },
      // The browser closed the connection, for example because site data was cleared.
      terminated() {
        onClosed('terminated');
      },
    });
  } catch {
    return null;
  }
}

export interface CommitRequest {
  readonly slot: SaveKey;
  /** A guest chooses its generation only on first open. Later writes stay bound to it. */
  readonly guest?: CloudSlot;
  /** While opening, remember the first stored key and compare it on every retry. */
  readonly matchesOpeningGuest?: (key: SaveKey) => boolean;
  /** What this session already holds (null when opening). */
  readonly base: Save | null;
  /** Local changes made since `base`, replayed in order on top of what is stored. */
  readonly changes: readonly SaveChange[];
  /** The progress play already saw from these changes, before any newer device record arrived. */
  readonly accepted: Save | null;
  /** On first open, include every change queued by the time both stored copies have been read. */
  readonly openingChanges?: (known: Save) => Pick<CommitRequest, 'changes' | 'accepted'>;
  readonly device: string;
  readonly build: string;
  readonly now: number;
}

type ReadResult =
  | { readonly kind: 'stored'; readonly save: Save; readonly key: SaveKey; readonly read: DeviceRead }
  /** A whole copy for this visit while the device cannot hold the join. */
  | { readonly kind: 'capacity'; readonly readable: Save }
  /** A newer build wrote this slot; nothing was written. `readable` is whatever this build could still read. */
  | { readonly kind: 'newer'; readonly readable: Save | null };

export type CommitResult =
  /** The guest can change after a retry has taken its snapshot, even an empty one. */
  | (ReadResult & { readonly movedGuest?: true })
  /** Pending changes belong to neither a player who claimed the guest nor the next guest. */
  | { readonly kind: 'separate' };

/**
 * Reapply a visit's changes to the latest record. A change can be valid in isolation but no
 * longer fit alongside another visit. Some changes even return their input at a schema limit.
 * Join the accepted progress back in *after* replaying increments, then check the whole result.
 */
export function replayChanges(known: Save, changes: readonly SaveChange[], accepted: Save | null, write?: DeviceWrite): Save | null {
  let next = known;
  for (const change of changes) {
    const joined = joinChange(next, (save) => change(save, write));
    if (!joined) return null;
    next = joined;
  }
  return parseSave(accepted ? mergeSaves(next, accepted) : next);
}

/** One read-merge-write transaction. Writes nothing when nothing changed. Rejects only when IndexedDB does. */
export async function commitSave(db: SaveDb, request: CommitRequest): Promise<CommitResult> {
  return withSaveTransaction(db, async (store) => {
    if (!request.guest) return reconcile(store, request);
    const pointer = await store.get(guestPointer(request.guest));
    // A browser clear can leave this tab with the only copy. Restore it for local
    // play, keeping it out of automatic claims when the ownership record is gone.
    if (!request.matchesOpeningGuest && request.base && pointer === undefined &&
        await store.get(request.guest) === undefined && await store.get(lastGoodKey(request.guest)) === undefined) {
      await store.put('local-only', guestPointer(request.guest));
      return reconcile(store, { ...request, slot: request.guest });
    }
    const key = await currentGuest(store, request.guest, pointer) ?? request.guest;
    // A fresh key exists only inside this transaction until it commits. Only the
    // stored pointer or a local-only guest in the site slot identifies an earlier visit.
    const existing = key === pointer || key === request.guest;
    const moved = request.matchesOpeningGuest
      ? existing && !request.matchesOpeningGuest(key)
      : request.slot !== key;
    if (moved) {
      if (request.changes.length) return { kind: 'separate' };
      // A late edit still belongs to the first visit. Check for it back in the store.
      const result = await reconcile(store, { ...request, slot: key, base: null, openingChanges: undefined });
      return { ...result, movedGuest: true };
    }
    return reconcile(store, { ...request, slot: key });
  });
}

/** Claim exactly the guest on screen at sign-in. The player's copy, backup and the next
 * guest pointer change together or stay as they were. Never move a newer save. */
export function claimGuest(
  db: SaveDb, slot: CloudSlot, guest: GuestKey, player: SaveKey,
  writer: Pick<CommitRequest, 'device' | 'build' | 'now'>, current: () => boolean,
): Promise<Save | 'claimed-elsewhere' | null> {
  return withSaveTransaction(db, async (store) => {
    const pointer = await store.get(guestPointer(slot));
    const active = await currentGuest(store, slot, pointer);
    if (!active || !player.startsWith(`${slot}:player:`) || !current()) return null;
    if (guest !== active) return 'claimed-elsewhere';
    const read = { ...writer, changes: [], accepted: null };
    const source = await reconcile(store, { ...read, slot: guest, base: null });
    if (source.kind !== 'stored') return null;
    const claimed = await reconcile(store, { ...read, slot: player, base: source.save });
    if (claimed.kind !== 'stored') return null;
    // This is the first complete copy of the joined profile. Keep a readable backup before
    // the source guest stops being selectable on this device.
    const verified = parseSave(await store.get(player));
    if (!verified) throw new Error('save: the new profile could not be read yet');
    await store.put(wireSave(verified), lastGoodKey(player));
    await store.put(newGuest(slot), guestPointer(slot));
    if (!current()) throw new Error('save: this sign-in changed while the guest copy was opening');
    return claimed.save;
  });
}

async function withSaveTransaction<T>(db: SaveDb, work: (store: SavesStore) => Promise<T>): Promise<T> {
  const tx = db.transaction(STORE_NAME, 'readwrite');
  try {
    const result = await work(tx.store);
    await tx.done;
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // The transaction had already finished.
    }
    tx.done.catch(() => undefined);
    throw error;
  }
}

async function reconcile(store: SavesStore, request: CommitRequest): Promise<ReadResult> {
  const { slot, now } = request;
  // A reply can take a whole draw. Queue each pair together in this transaction so a
  // quick reload after care need not wait for one copy before we ask for the other.
  const [rawMain, rawLastGood] = await Promise.all([store.get(slot), store.get(lastGoodKey(slot))]);
  const main = parseSave(rawMain);
  const lastGood = parseSave(rawLastGood);
  if (isFutureSave(rawMain) || isFutureSave(rawLastGood)) return { kind: 'newer', readable: joinAll([main, lastGood]) };

  const known = joinAll([main, lastGood, request.base]) ?? emptySave(request.device, request.build, now);
  const { changes, accepted } = request.openingChanges?.(known) ?? request;
  const read = { base: request.base, stored: known };
  const joined = replayChanges(known, changes, accepted, read);
  if (!joined) {
    // As in the earlier reader, prefer shape 1, then main, then backup.
    // A single shape 2 copy also stays separate when the visit cannot fit.
    const readable = lastGood?.schema === WALLET_SCHEMA ? main ?? lastGood
      : main?.schema === WALLET_SCHEMA ? lastGood ?? main : null;
    if (readable && !parseSave(accepted ? mergeSaves(known, accepted) : known)) {
      return { kind: 'capacity', readable };
    }
    throw new Error('save: the combined progress needs more room, so the device copy is unchanged');
  }
  // A held join leaves both keys in place. Set a copy aside only before replacing it.
  if (rawMain !== undefined && !main) await setAside(store, slot, rawMain, now);
  if (rawLastGood !== undefined && !lastGood) await setAside(store, lastGoodKey(slot), rawLastGood, now);
  const next = wireSave(joined);
  if (main && canonicalJson(next) === canonicalJson(main)) {
    if (!lastGood) await store.put(wireSave(main), lastGoodKey(slot));
    return { kind: 'stored', save: main, key: slot, read };
  }
  const written = stampSave(next, request, now);
  // Never write anything that would not read back: a merge that falls outside the schema is a bug, not a save.
  if (!parseSave(written)) throw new Error('save: the merged save did not validate, so nothing was written');
  await Promise.all([store.put(written, slot), store.put(wireSave(main ?? written), lastGoodKey(slot))]);
  return { kind: 'stored', save: written, key: slot, read };
}

function joinAll(saves: readonly (Save | null)[]): Save | null {
  return saves.reduce<Save | null>((joined, save) => (save ? (joined ? mergeSaves(joined, save) : save) : joined), null);
}

/** Keeps an unreadable record under a dated key before its own key is rewritten. Nothing here is ever deleted. */
async function setAside(store: SavesStore, key: string, raw: unknown, now: number): Promise<void> {
  const dated = `${key}:unreadable:${isoTime(now)}`;
  for (let n = 1; n <= 100; n++) {
    const aside = n === 1 ? dated : `${dated}:${n}`;
    if ((await store.count(aside)) === 0) {
      await store.put(raw, aside);
      console.warn('save: kept an unreadable copy aside on this device');
      return;
    }
  }
  throw new Error('save: found no free key to keep an unreadable copy aside');
}

/**
 * Keeps a copy of something this build cannot read (an online copy it cannot parse) under
 * `<prefix><ISO time>`, in its own transaction, and never overwrites anything. A copy identical
 * to one already kept under `prefix` is not kept twice. The value is stored as plain JSON data
 * (class instances such as timestamps become plain fields). Resolves to true when a copy is kept
 * now or was kept before; rejects only when IndexedDB does.
 */
export async function keepAsideOnce(db: SaveDb, prefix: string, raw: unknown, now: number): Promise<boolean> {
  const text = JSON.stringify(raw);
  if (text === undefined) return false;
  const plain: unknown = JSON.parse(text);
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  for (const key of await tx.store.getAllKeys(range)) {
    if (JSON.stringify(await tx.store.get(key)) === text) {
      await tx.done;
      return true;
    }
  }
  const dated = `${prefix}${isoTime(now)}`;
  for (let n = 1; n <= 100; n++) {
    const key = n === 1 ? dated : `${dated}:${n}`;
    if ((await tx.store.count(key)) === 0) {
      await tx.store.put(plain, key);
      await tx.done;
      return true;
    }
  }
  tx.abort();
  tx.done.catch(() => undefined);
  return false;
}
