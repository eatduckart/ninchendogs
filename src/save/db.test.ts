import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { applyEvents } from './apply';
import { connectSaveDb, lastGoodKey, STORE_NAME, type SaveDb } from './db';
import { openSaveStore } from './store';
import type { SaveV1 } from './types';

const stroke = (s: SaveV1) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'pet' }], 1000);
const options = { device: 'device-a', build: 'build-1', now: () => 1000 };
let db: SaveDb;

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const connection = await connectSaveDb(() => undefined);
  if (!connection) throw new Error('The test store did not open');
  db = connection;
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The test database holds each request until its success event. Count what is queued
// before each reply, since waiting for another reply can take a full draw on a busy page.
function observeWrite(interruptAt?: number) {
  const connection = unwrap(db);
  const turns: string[][] = [];
  let pending: string[] = [];
  let count = 0;
  function observe<T>(request: IDBRequest<T>, label: string) {
    const tx = request.transaction;
    if (!tx || tx.db !== connection || tx.mode !== 'readwrite') return request;
    if (!pending.length) turns.push(pending);
    pending.push(label);
    const index = ++count;
    request.addEventListener('success', () => {
      pending = [];
      if (index === interruptAt) tx.abort();
    });
    return request;
  }
  const { get, put } = IDBObjectStore.prototype;
  vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
    return observe(get.call(this, key), `read ${String(key)}`);
  });
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
    return observe(put.call(this, value, key), `write ${String(key)}`);
  });
  return turns;
}

it.each(['main', 'preview'] as const)('queues both copies of counted care together in %s', async (slot) => {
  const store = await openSaveStore(slot, { ...options, connect: async () => db });
  const guest = store.guestKey(slot)!;
  const backup = lastGoodKey(guest);
  const before = store.current();
  const turns = observeWrite();
  store.update(stroke);
  await store.flush();
  expect(turns).toEqual([
    [`read ${slot}:current-guest`],
    [`read ${guest}`, `read ${backup}`],
    [`write ${guest}`, `write ${backup}`],
  ]);
  expect(await db.get(STORE_NAME, guest)).toMatchObject({ dogs: { 'dog-a': { pets: 1, bond: 1 } } });
  expect(await db.get(STORE_NAME, backup)).toEqual(before);
});

it.each([1, 2, 3, 4, 5])('keeps both copies together across an interruption at request %i', async (at) => {
  const store = await openSaveStore('main', { ...options, connect: async () => db });
  const guest = store.guestKey('main')!;
  const copies = () => Promise.all([db.get(STORE_NAME, guest), db.get(STORE_NAME, lastGoodKey(guest))]);
  store.update(stroke);
  await store.flush();
  const before = await copies();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  observeWrite(at);
  store.update(stroke);
  await store.flush();
  expect(store.writeFailed.value).toBe(true);
  expect(await copies()).toEqual(before);
  await store.flush();
  expect(store.status.value).toBe('saved');
  const [current, backup] = await copies();
  expect(current).toMatchObject({ dogs: { 'dog-a': { pets: 2, bond: 2 } } });
  expect(backup).toEqual(before[0]);
});

it('joins care from two tabs once at sign-in and keeps later guest edits separate', async () => {
  const peer = await connectSaveDb(() => undefined);
  if (!peer) throw new Error('The other test store did not open');
  try {
    const first = await openSaveStore('main', { ...options, connect: async () => db });
    const second = await openSaveStore('main', { ...options, connect: async () => peer });
    const guest = first.guestKey('main')!;
    expect(second.guestKey('main')).toBe(guest);
    first.update(stroke);
    second.update(stroke);
    await Promise.all([first.flush(), second.flush()]);
    expect(await db.get(STORE_NAME, lastGoodKey(guest))).toMatchObject({ dogs: { 'dog-a': { pets: 1 } } });
    const player = 'main:player:test-a';
    const claim = await first.claimFor('main', player, () => true);
    expect(claim).toMatchObject({ dogs: { 'dog-a': { pets: 2, bond: 2 } } });
    second.update(stroke);
    await second.flush();
    expect(second.unavailableReason.value).toBe('separate');
    expect(second.current().dogs['dog-a']?.pets).toBe(1);
    const next = await openSaveStore('main', { ...options, connect: async () => db });
    expect(next.guestKey('main')).not.toBe(guest);
    expect(next.current().dogs).toEqual({});
    expect(await db.get(STORE_NAME, player)).toEqual(claim);
    expect(await db.get(STORE_NAME, lastGoodKey(player))).toEqual(claim);
  } finally {
    peer.close();
  }
});
