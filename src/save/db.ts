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
import type { SaveSlot, SaveV1 } from './types';

export const DB_NAME = 'ninchendogs';
export const STORE_NAME = 'saves';
const DB_VERSION = 1;

interface SaveDbSchema extends DBSchema {
  saves: { key: string; value: unknown };
}

export type SaveDb = IDBPDatabase<SaveDbSchema>;
export type SaveChange = (save: SaveV1) => SaveV1;
type SavesStore = IDBPObjectStore<SaveDbSchema, ['saves'], 'saves', 'readwrite'>;

/** The copy that was last read back and parsed successfully, one write behind the slot itself. */
export const lastGoodKey = (slot: SaveSlot): string => `${slot}:last-good`;

/** Null when this browser has no usable IndexedDB. `onClosed` fires if the connection goes away later. Never rejects. */
export async function connectSaveDb(onClosed: () => void): Promise<SaveDb | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    return await openDB<SaveDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore(STORE_NAME);
      },
      // A newer build wants to upgrade the database: step aside so it can, and stop writing here.
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase).close();
        onClosed();
      },
      // The browser closed the connection, for example because site data was cleared.
      terminated: onClosed,
    });
  } catch {
    return null;
  }
}

export interface CommitRequest {
  readonly slot: SaveSlot;
  /** What this session already holds (null when opening). */
  readonly base: SaveV1 | null;
  /** Local changes made since `base`, replayed in order on top of what is stored. */
  readonly changes: readonly SaveChange[];
  readonly device: string;
  readonly build: string;
  readonly now: number;
}

export type CommitResult =
  | { readonly kind: 'stored'; readonly save: SaveV1 }
  /** A newer build wrote this slot; nothing was written. `readable` is whatever this build could still read. */
  | { readonly kind: 'newer'; readonly readable: SaveV1 | null };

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
  const next = request.changes.reduce((save, change) => joinChange(save, change) ?? save, known);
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
      console.warn(`save: kept an unreadable copy aside as ${aside}`);
      return;
    }
  }
  throw new Error('save: found no free key to keep an unreadable copy aside');
}
