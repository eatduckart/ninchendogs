/**
 * Where saves live on this device: IndexedDB database "ninchendogs", object store "saves",
 * one record per slot (key = slot) plus a last-good copy per slot.
 *
 * Every write is one read-merge-write transaction: IndexedDB runs read-write transactions on a
 * store one at a time across tabs, so two tabs writing together both keep their progress.
 * Local changes are replayed on top of whatever is stored, so counters stay exact across tabs.
 * Unreadable records are set aside under a dated key and never deleted; a record written by a
 * newer build is left exactly as it is.
 */
import { openDB, type DBSchema, type IDBPDatabase, type IDBPObjectStore } from 'idb';
import { joinChange, mergeSaves, stampSave } from './merge';
import { canonicalJson, emptySave, isFutureSave, isoTime, parseSave } from './schema';
import type { SaveKey, SaveV1 } from './types';

export const DB_NAME = 'ninchendogs';
export const STORE_NAME = 'saves';
const DB_VERSION = 1;

interface SaveDbSchema extends DBSchema {
  saves: { key: string; value: unknown };
}

export type SaveDb = IDBPDatabase<SaveDbSchema>;
export type SaveChange = (save: SaveV1) => SaveV1;
type SavesStore = IDBPObjectStore<SaveDbSchema, ['saves'], 'saves', 'readwrite'>;

/** Why the browser closed the database connection. */
export type SaveCloseReason = 'blocking' | 'terminated';

/** The copy that was last read back and parsed successfully, one write behind the slot itself. */
export const lastGoodKey = (slot: SaveKey): string => `${slot}:last-good`;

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
  /** What this session already holds (null when opening). */
  readonly base: SaveV1 | null;
  /** Local changes made since `base`, replayed in order on top of what is stored. */
  readonly changes: readonly SaveChange[];
  /** The progress play already saw from these changes, before any newer device record arrived. */
  readonly accepted: SaveV1 | null;
  readonly device: string;
  readonly build: string;
  readonly now: number;
}

export type CommitResult =
  | { readonly kind: 'stored'; readonly save: SaveV1 }
  /** A newer build wrote this slot; nothing was written. `readable` is whatever this build could still read. */
  | { readonly kind: 'newer'; readonly readable: SaveV1 | null };

/**
 * Reapply a visit's changes to the latest record. A change can be valid in isolation but no
 * longer fit alongside another visit. Some changes even return their input at a schema limit.
 * Join the accepted progress back in *after* replaying increments, then check the whole result.
 */
export function replayChanges(known: SaveV1, changes: readonly SaveChange[], accepted: SaveV1 | null): SaveV1 | null {
  let next = known;
  for (const change of changes) {
    const joined = joinChange(next, change);
    if (!joined) return null;
    next = joined;
  }
  return parseSave(accepted ? mergeSaves(next, accepted) : next);
}

/** One read-merge-write transaction. Writes nothing when nothing changed. Rejects only when IndexedDB does. */
export async function commitSave(db: SaveDb, request: CommitRequest): Promise<CommitResult> {
  const tx = db.transaction(STORE_NAME, 'readwrite');
  try {
    const result = await reconcile(tx.store, request);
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

async function reconcile(store: SavesStore, request: CommitRequest): Promise<CommitResult> {
  const { slot, now } = request;
  const rawMain: unknown = await store.get(slot);
  const rawLastGood: unknown = await store.get(lastGoodKey(slot));
  const main = parseSave(rawMain);
  const lastGood = parseSave(rawLastGood);
  if (isFutureSave(rawMain) || isFutureSave(rawLastGood)) return { kind: 'newer', readable: joinAll([main, lastGood]) };
  if (rawMain !== undefined && !main) await setAside(store, slot, rawMain, now);
  if (rawLastGood !== undefined && !lastGood) await setAside(store, lastGoodKey(slot), rawLastGood, now);

  const known = joinAll([main, lastGood, request.base]) ?? emptySave(request.device, request.build, now);
  const next = replayChanges(known, request.changes, request.accepted);
  if (!next) throw new Error('save: the combined progress needs more room, so the device copy is unchanged');
  if (main && canonicalJson(next) === canonicalJson(main)) {
    if (!lastGood) await store.put(main, lastGoodKey(slot));
    return { kind: 'stored', save: main };
  }
  const written = stampSave(next, request, now);
  // Never write anything that would not read back: a merge that falls outside the schema is a bug, not a save.
  if (!parseSave(written)) throw new Error('save: the merged save did not validate, so nothing was written');
  await store.put(written, slot);
  await store.put(main ?? written, lastGoodKey(slot));
  return { kind: 'stored', save: written };
}

function joinAll(saves: readonly (SaveV1 | null)[]): SaveV1 | null {
  return saves.reduce<SaveV1 | null>((joined, save) => (save ? (joined ? mergeSaves(joined, save) : save) : joined), null);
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
