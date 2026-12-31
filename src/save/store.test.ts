import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEvents, arrangeRoom, chooseOutfit, markSeen, roomStamp } from './apply';
import * as deviceDb from './db';
import { DB_NAME, STORE_NAME, connectSaveDb, lastGoodKey, type SaveDb } from './db';
import { exportText, parseExportText } from './exportFile';
import { canonicalJson, emptySave, EMPTY_DOG_PROGRESS, MAX_DOGS, MAX_SEEN, parseSave } from './schema';
import { beginSaveStore, openMemoryStore, openSaveStore, type SaveStatus, type SaveStore, type SaveStoreOptions } from './store';
import type { Save } from './types';
import { withWallet } from './wallet';
import original from './schema1.fixture.json';

let clockMs = 1_000;
const options = (extra: Partial<SaveStoreOptions> = {}): SaveStoreOptions => ({
  device: 'device-a',
  build: 'build-1',
  now: () => clockMs,
  writeDelayMs: 5,
  ...extra,
});
const feed = (dog = 'dog-a') => (s: Save): Save => applyEvents(s, [{ kind: 'care', dog, what: 'meal' }], clockMs);
const play = (s: Save): Save => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'play' }], clockMs);
const mealsOf = (save: Save, dog = 'dog-a'): number => save.dogs[dog]?.meals ?? 0;

async function testDb(): Promise<SaveDb> {
  const db = await connectSaveDb(() => undefined);
  if (!db) throw new Error('the test database did not open');
  return db;
}

async function asideKeys(db: SaveDb): Promise<string[]> {
  return (await db.getAllKeys(STORE_NAME)).filter((key) => key.includes(':unreadable:'));
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

/** Pause only this visit's first write. Another visit's timers may still be finishing. */
async function pausedWrite() {
  const connect = vi.fn(connectSaveDb);
  const store = await openSaveStore('main', options({ connect, writeDelayMs: 60_000 }));
  const connection = connect.mock.results[0]!;
  if (connection.type !== 'return') throw new Error('the test database did not open');
  const initial = await connection.value;
  const original = deviceDb.commitSave;
  const start = deferred<void>();
  const hold = deferred<'commit' | 'abort'>();
  let count = 0;
  vi.spyOn(deviceDb, 'commitSave').mockImplementation(async (db, request) => {
    if (db === initial) {
      count += 1;
      if (count === 1) {
        start.resolve();
        if (await hold.promise === 'abort') throw new DOMException('The transaction was interrupted', 'AbortError');
      }
    }
    return original(db, request);
  });
  return { store, closed: connect.mock.calls[0]![0], writing: start.promise, finish: hold.resolve, writes: () => count };
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  clockMs = 1_000;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('openSaveStore round trip', () => {
  it('keeps progress from one visit to the next', async () => {
    const store = await openSaveStore('main', options());
    expect(store.status.value).toBe('saved');
    store.update(feed());
    expect(mealsOf(store.current())).toBe(1);
    expect(store.status.value).toBe('unsaved');
    await store.flush();
    expect(store.status.value).toBe('saved');

    const next = await openSaveStore('main', options({ device: 'device-b' }));
    expect(mealsOf(next.current())).toBe(1);
    expect(canonicalJson(next.current())).toBe(canonicalJson(store.current()));
  });

  it.each(['main', 'preview'] as const)('keeps a counted play through an immediate reopen and after the write (%s)', async (slot) => {
    const store = await openSaveStore(slot, options({ writeDelayMs: 60_000 }));
    store.update((s) => markSeen(s, 'hint.care'));
    store.update(play);
    try {
      expect(store.current().dogs['dog-a']?.plays).toBe(1);
      // Start a new visit without asking the first one to flush or waiting for its timer.
      const reopened = await openSaveStore(slot, options());
      expect(reopened.current().dogs['dog-a']?.plays).toBe(1);
      expect(reopened.current().seen).toContain('hint.care');
    } finally {
      await store.flush();
    }
    const later = await openSaveStore(slot, options());
    expect(later.current().dogs['dog-a']?.plays).toBe(1);
  });

  it.each([
    ['pet', 'pets'], ['meal', 'meals'], ['drink', 'drinks'],
  ] as const)('keeps a counted %s through an immediate reopen and after the write', async (what, counter) => {
    for (const slot of ['main', 'preview'] as const) {
      const store = await openSaveStore(slot, options({ writeDelayMs: 60_000 }));
      store.update((s) => markSeen(s, 'hint.care'));
      store.update((s) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what }], clockMs));
      const sessions = [store];
      try {
        expect(store.current().dogs['dog-a']?.[counter]).toBe(1);
        const reopened = await openSaveStore(slot, options());
        sessions.push(reopened);
        expect(reopened.current().dogs['dog-a']?.[counter]).toBe(1);
        expect(reopened.current().seen).toContain('hint.care');
        await store.flush();
        const later = await openSaveStore(slot, options());
        sessions.push(later);
        expect(later.current().dogs['dog-a']?.[counter]).toBe(1);
      } finally {
        await Promise.all(sessions.map((session) => session.flush()));
      }
    }
  });

  it.each([false, true])('keeps two strokes in the first device write after a slow open, returning %s', async (returning) => {
    const stroke = (s: Save) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'pet' }], clockMs);
    const prior = await openSaveStore('preview', options());
    const key = prior.guestKey('preview')!;
    if (returning) prior.update(stroke);
    await prior.flush();
    const before = prior.current();

    // A read in another tab holds the opening transaction past the normal start of play.
    const db = await testDb();
    const reader = db.transaction(STORE_NAME, 'readonly');
    let reading = true;
    const hold = async () => {
      while (reading) await reader.store.count(key);
    };
    const held = hold();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const opening = beginSaveStore('preview', options({ connect: async () => db }));
    try {
      await vi.advanceTimersByTimeAsync(8_001);
      await opening.ready;
      expect(opening.store.status.value).toBe('opening');
      opening.store.update(stroke);
      opening.store.update(stroke);
      expect(opening.store.current().dogs['dog-a']?.pets).toBe(2);
      // Read right behind the opening transaction, before a second write can start.
      const immediate = db.get(STORE_NAME, key);
      reading = false;
      await held;
      expect(await immediate).toMatchObject({ dogs: { 'dog-a': { pets: returning ? 3 : 2 } } });
      expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(before);
    } finally {
      reading = false;
      vi.useRealTimers();
      await held;
      await opening.store.flush();
    }
    const next = await openSaveStore('preview', options());
    expect(next.current().dogs['dog-a']?.pets).toBe(returning ? 3 : 2);
  });

  it('writes care counted just after the opening batch once in the next transaction', async () => {
    const commit = deviceDb.commitSave;
    const writes = vi.spyOn(deviceDb, 'commitSave').mockImplementationOnce((db, request) => commit(db, {
      ...request,
      openingChanges: (known) => {
        const batch = request.openingChanges!(known);
        opening.store.update(feed());
        return batch;
      },
    }));
    const opening = beginSaveStore('preview', options({ writeDelayMs: 60_000 }));
    opening.store.update(feed());
    try {
      await opening.ready;
      await vi.waitFor(() => expect(opening.store.status.value).toBe('saved'));
      expect(writes).toHaveBeenCalledTimes(2);
      expect(writes.mock.calls[1]![1].changes).toHaveLength(1);
      expect(mealsOf(opening.store.current())).toBe(2);
      const key = opening.store.guestKey('preview')!;
      const db = await testDb();
      try {
        expect(await db.get(STORE_NAME, lastGoodKey(key))).toMatchObject({ dogs: { 'dog-a': { meals: 1 } } });
        expect(await db.get(STORE_NAME, key)).toMatchObject({ dogs: { 'dog-a': { meals: 2 } } });
      } finally {
        db.close();
      }
    } finally {
      await opening.store.flush();
    }
  });

  it('writes a stroke and a drink together as soon as an earlier write completes', async () => {
    const { store, writing, finish, writes } = await pausedWrite();
    store.update(play);
    await writing;
    store.update((s) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'pet' }], clockMs));
    store.update((s) => applyEvents(s, [{ kind: 'care', dog: 'dog-b', what: 'drink' }], clockMs));
    finish('commit');
    try {
      await vi.waitFor(() => expect(store.status.value).toBe('saved'));
      expect(writes()).toBe(2);
      const reopened = await openSaveStore('main', options());
      expect(reopened.current().dogs['dog-a']).toMatchObject({ plays: 1, pets: 1 });
      expect(reopened.current().dogs['dog-b']?.drinks).toBe(1);
    } finally {
      await store.flush();
    }
  });

  it('saves a play counted during another write as soon as that write completes', async () => {
    const { store, writing, finish, writes } = await pausedWrite();
    store.update(feed());
    const prior = store.flush();
    await writing;
    store.update(play);
    store.update(play);
    finish('commit');
    await prior;
    try {
      await vi.waitFor(() => expect(store.status.value).toBe('saved'));
      expect(writes()).toBe(2);
      const reopened = await openSaveStore('main', options());
      expect(reopened.current().dogs['dog-a']).toMatchObject({ meals: 1, plays: 2 });
    } finally {
      await store.flush();
    }
  });

  it('keeps two quick plays together if the device needs a later try', async () => {
    const { store, writing, finish, writes } = await pausedWrite();
    store.update(play);
    store.update(play);
    await writing;
    finish('abort');
    try {
      await vi.waitFor(() => expect(store.writeFailed.value).toBe(true));
      expect(writes()).toBe(1);
      expect(store.current().dogs['dog-a']?.plays).toBe(2);
    } finally {
      await store.flush();
    }
    expect((await openSaveStore('main', options())).current().dogs['dog-a']?.plays).toBe(2);
  });

  it('batches quick hints on the usual timer without starting an immediate write', async () => {
    const store = await openSaveStore('main', { device: 'device-a', build: 'build-1', now: () => clockMs });
    const rev = store.current().rev;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      store.update((s) => markSeen(s, 'hint.feed'));
      store.update((s) => markSeen(s, 'hint.care'));
      await vi.advanceTimersByTimeAsync(999);
      expect(store.status.value).toBe('unsaved');
      expect(store.current().rev).toBe(rev);
      await vi.advanceTimersByTimeAsync(1);
      expect(store.status.value).not.toBe('unsaved');
    } finally {
      vi.useRealTimers();
      await store.flush();
    }
    expect(store.current().rev).toBe(rev + 1);
    expect(store.current().seen).toEqual(['hint.care', 'hint.feed']);
  });

  it('keeps the retry delay for care counted while the device waits', async () => {
    const { store, writing, finish, writes } = await pausedWrite();
    store.update(play);
    await writing;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      finish('abort');
      await vi.advanceTimersByTimeAsync(0);
      expect(store.writeFailed.value).toBe(true);
      store.update((s) => applyEvents(s, [
        { kind: 'care', dog: 'dog-a', what: 'pet' },
        { kind: 'care', dog: 'dog-a', what: 'meal' },
        { kind: 'care', dog: 'dog-a', what: 'drink' },
      ], clockMs));
      await vi.advanceTimersByTimeAsync(1_999);
      expect(writes()).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(writes()).toBe(2);
    } finally {
      vi.useRealTimers();
      await store.flush();
    }
    const next = await openSaveStore('main', options());
    expect(next.current().dogs['dog-a']).toMatchObject({ plays: 1, pets: 1, meals: 1, drinks: 1 });
  });

  it('brings two meals and a hint into one prompt write', async () => {
    const store = await openSaveStore('main', options());
    const rev = store.current().rev;
    const seen: SaveStatus[] = [];
    store.status.subscribe((value) => void seen.push(value));
    store.update(feed());
    store.update(feed());
    store.update((s) => markSeen(s, 'hint.feed'));
    await vi.waitFor(() => expect(store.status.value).toBe('saved'));
    expect(store.current().rev).toBe(rev + 1);
    expect(seen).toEqual(['saved', 'unsaved', 'saving', 'saved']);
    const next = await openSaveStore('main', options());
    expect(mealsOf(next.current())).toBe(2);
    expect(next.current().seen).toEqual(['hint.feed']);
  });

  it('keeps each slot separate', async () => {
    const main = await openSaveStore('main', options());
    main.update(feed());
    await main.flush();
    const preview = await openSaveStore('preview', options());
    expect(mealsOf(preview.current())).toBe(0);
  });

  it('keeps a separate device record and backup for each player in each slot', async () => {
    const keys = ['main', 'main:player:first', 'main:player:second', 'preview:player:first'] as const;
    for (const [index, key] of keys.entries()) {
      const visit = await openSaveStore(key, options());
      expect(mealsOf(visit.current())).toBe(0);
      for (let i = 0; i <= index; i++) visit.update(feed());
      expect(await visit.flushDurable()).toEqual({ ok: true });
      visit.update(feed());
      expect(await visit.flushDurable()).toEqual({ ok: true });
    }
    const db = await testDb();
    for (const [index, key] of keys.entries()) {
      const record = key === 'main' ? (await openSaveStore(key, options())).guestKey(key)! : key;
      expect(mealsOf(parseSave(await db.get(STORE_NAME, record))!)).toBe(index + 2);
      expect(mealsOf(parseSave(await db.get(STORE_NAME, lastGoodKey(record)))!)).toBe(index + 1);
    }
    db.close();
  });

  it('keeps the last-good copy one write behind the slot', async () => {
    const store = await openSaveStore('main', options());
    store.update(feed());
    await store.flush();
    const earlier = store.current();
    store.update(feed());
    await store.flush();
    const db = await testDb();
    const record = store.guestKey('main')!;
    expect(canonicalJson(parseSave(await db.get(STORE_NAME, lastGoodKey(record)))!)).toBe(canonicalJson(earlier));
    expect(mealsOf(parseSave(await db.get(STORE_NAME, record))!)).toBe(2);
  });
});

describe('changes only add', () => {
  it('never lets an update take progress away', async () => {
    const store = await openSaveStore('main', options());
    store.update(feed());
    store.update((s) => ({ ...s, dogs: {}, seen: [] }));
    expect(mealsOf(store.current())).toBe(1);
    await store.flush();
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(1);
  });

  it('skips an update that throws or produces an invalid save, without throwing', async () => {
    const store = await openSaveStore('main', options());
    const before = canonicalJson(store.current());
    expect(() => store.update(() => { throw new Error('change failed'); })).not.toThrow();
    store.update((s) => ({ ...s, rev: -1 }));
    expect(canonicalJson(store.current())).toBe(before);
    expect(store.status.value).toBe('saved');
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('wallet compatibility on the device', () => {
  it('keeps a pending wallet change with a counted play on an immediate reopen', async () => {
    const store = await openSaveStore('main', options({ writeDelayMs: 60_000 }));
    store.update((s) => ({ ...withWallet(s), earned: 5, owned: { 'linen-box': { count: 1, paid: 4 } } }));
    store.update(play);
    try {
      const next = await openSaveStore('main', options());
      expect(next.current()).toMatchObject({
        schema: 2, earned: 5, owned: { 'linen-box': { count: 1, paid: 4 } }, dogs: { 'dog-a': { plays: 1 } },
      });
    } finally {
      await store.flush();
    }
  });

  it('keeps the original shape in both copies until wallet data is actually written', async () => {
    const db = await testDb();
    const key = 'main:player:first';
    const backup = lastGoodKey(key);
    await db.put(STORE_NAME, original, key);
    const visit = await openSaveStore(key, options());
    expect(visit.current()).toEqual(original);
    expect(await db.get(STORE_NAME, key)).toEqual(original);
    expect(await db.get(STORE_NAME, backup)).toEqual(original);
    visit.update((s) => withWallet(feed()(s)));
    await visit.flush();
    expect(await db.get(STORE_NAME, key)).toMatchObject({ schema: 1, dogs: { 'dog-a': { meals: 5 } } });
    expect(await db.get(STORE_NAME, backup)).toEqual(original);
    visit.update((s) => ({ ...withWallet(s), earned: 5 }));
    await visit.flush();
    expect(await db.get(STORE_NAME, key)).toMatchObject({ schema: 2, earned: 5 });
    expect(await db.get(STORE_NAME, backup)).toMatchObject({ schema: 1, dogs: { 'dog-a': { meals: 5 } } });
    visit.update(feed());
    await visit.flush();
    expect(await db.get(STORE_NAME, backup)).toMatchObject({ schema: 2, earned: 5 });
    const again = await openSaveStore(key, options());
    expect(again.current()).toMatchObject({ schema: 2, earned: 5, dogs: { 'dog-a': { meals: 6 } } });
    expect(await again.importText(exportText(parseSave(original)!, 123))).toBe(true);
    expect(again.current()).toMatchObject({ schema: 2, earned: 5, dogs: { 'dog-a': { meals: 6 } } });
    db.close();
  });

  it.each([1, 2])('copies a guest and its backup into a profile with schema %i', async (schema) => {
    const db = await testDb();
    const key = 'main:player:joined';
    const profile = parseSave(original)!;
    await db.put(STORE_NAME, profile, key);
    const guest = await openSaveStore('main', options());
    const generation = guest.guestKey('main');
    expect(generation).not.toBeNull();
    guest.update(feed('dog-c'));
    guest.update((save) => {
      const wallet = withWallet(save);
      return schema === 1 ? wallet : { ...wallet, earned: 16, owned: { 'book-stack': { count: 2, paid: 6 } } };
    });
    const joined = await guest.claimFor('main', key, () => true);
    expect(joined).toMatchObject({ schema, dogs: { 'dog-a': { meals: 4 }, 'dog-c': { meals: 1 } } });
    if (schema === 2) expect(joined).toMatchObject({ earned: 16, owned: { 'book-stack': { count: 2, paid: 6 } } });
    expect(await db.get(STORE_NAME, key)).toEqual(joined);
    expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(joined);
    const next = await openSaveStore('main', options());
    expect(next.guestKey('main')).not.toBe(generation);
    expect(next.current()).toMatchObject({ schema: 1, dogs: {} });
    db.close();
  });

  it('replays each local increment once across simultaneous writes and repeated imports', async () => {
    const a = await openSaveStore('main', options());
    const b = await openSaveStore('main', options({ device: 'device-b' }));
    for (const visit of [a, b]) {
      visit.update((s) => {
        const before = withWallet(s);
        return { ...before, earned: before.earned + 3 };
      });
    }
    await Promise.all([a.flush(), b.flush()]);
    const later = await openSaveStore('main', options());
    expect(later.current()).toMatchObject({ schema: 2, earned: 6 });
    const copy = exportText({ ...withWallet(later.current()), owned: { 'linen-box': { count: 2, paid: 5 } } }, 321);
    for (let i = 0; i < 2; i++) expect(await later.importText(copy)).toBe(true);
    await later.flush();
    expect((await openSaveStore('main', options())).current()).toMatchObject({
      schema: 2, earned: 6, owned: { 'linen-box': { count: 2, paid: 5 } },
    });
  });
});

describe('the arranged room on the device', () => {
  const box = { piece: 'linen-box', copy: 1, cell: { x: 4, z: 3 }, turns: 0 } as const;
  const shelf = { ...box, cell: { x: -4, z: 3 } };
  const owning = (s: Save): Save => ({ ...withWallet(s), owned: { 'linen-box': { count: 1, paid: 4 } } });
  const roomOf = (save: Save) => withWallet(save).placement?.placed;
  const choose = (store: SaveStore, placed: Parameters<typeof arrangeRoom>[1]) => {
    const stamp = roomStamp(store.current(), clockMs);
    store.update((s) => arrangeRoom(s, placed, stamp));
  };

  it('comes back after a reload, in storage as well as in the room', async () => {
    const store = await openSaveStore('main', options());
    store.update(owning);
    choose(store, [box]);
    await store.flush();
    expect(roomOf((await openSaveStore('main', options())).current())).toEqual([box]);
    choose(store, []);
    await store.flush();
    const later = (await openSaveStore('main', options())).current();
    expect(later).toMatchObject({ owned: { 'linen-box': { count: 1, paid: 4 } }, placement: { placed: [] } });
  });

  it('keeps the latest of two tabs, whichever writes last', async () => {
    const a = await openSaveStore('main', options());
    a.update(owning);
    await a.flush();
    const b = await openSaveStore('main', options({ device: 'device-b' }));
    const slow = options({ writeDelayMs: 60_000 });
    const early = await openSaveStore('main', slow);
    clockMs = 2_000;
    choose(early, [box]);
    clockMs = 3_000;
    choose(b, [shelf]);
    await b.flush();
    await early.flush();
    expect(roomOf((await openSaveStore('main', options())).current())).toEqual([shelf]);
    expect(roomOf(early.current())).toEqual([shelf]);
  });

  it('waits for the whole record, as a purchase does, and leaves the stored room alone', async () => {
    const first = await openSaveStore('main', options());
    first.update(owning);
    choose(first, [box]);
    await first.flush();
    const held = deferred<SaveDb | null>();
    const opening = beginSaveStore('main', options({ connect: () => held.promise }));
    expect(opening.store.walletBalance()).toBeNull();
    clockMs = 9_000;
    opening.store.update((s) => ({ ...withWallet(s), placement: { chosenAt: 9_000, placed: [] } }));
    opening.store.update(feed());
    expect(roomOf(opening.store.current())).toBeUndefined();
    held.resolve(await connectSaveDb(() => undefined));
    await opening.ready;
    await opening.store.flush();
    expect(opening.store.current()).toMatchObject({ placement: { placed: [box] }, dogs: { 'dog-a': { meals: 1 } } });
  });
});

describe('two tabs', () => {
  it('keeps both tabs’ progress when they write at the same time', async () => {
    const a = await openSaveStore('main', options({ device: 'device-a' }));
    const b = await openSaveStore('main', options({ device: 'device-b' }));
    a.update(feed());
    a.update((s) => markSeen(s, 'hint.feed'));
    b.update(feed());
    b.update((s) => markSeen(s, 'hint.pet'));
    await Promise.all([a.flush(), b.flush()]);

    const later = await openSaveStore('main', options({ device: 'device-c' }));
    expect(mealsOf(later.current())).toBe(2);
    expect(later.current().seen).toEqual(['hint.feed', 'hint.pet']);
  });
});

describe('unreadable data', () => {
  it('sets an unreadable save aside under a dated key and starts a fresh one', async () => {
    const db = await testDb();
    const broken = { schema: 1, rev: 'not a number' };
    await db.put(STORE_NAME, broken, 'main');

    const store = await openSaveStore('main', options());
    expect(Object.keys(store.current().dogs)).toEqual([]);
    expect(store.status.value).toBe('saved');
    const aside = await asideKeys(db);
    expect(aside).toEqual(['main:unreadable:1970-01-01T00:00:01.000Z']);
    expect(await db.get(STORE_NAME, aside[0]!)).toEqual(broken);
    expect(parseSave(await db.get(STORE_NAME, 'main'))).not.toBeNull();
  });

  it('recovers from the last-good copy when the main record is unreadable', async () => {
    const db = await testDb();
    const good = applyEvents(emptySave('device-a', 'build-1', 500), [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 600);
    await db.put(STORE_NAME, 'garbled', 'main');
    await db.put(STORE_NAME, good, lastGoodKey('main'));

    const store = await openSaveStore('main', options());
    expect(mealsOf(store.current())).toBe(1);
    expect(await db.get(STORE_NAME, (await asideKeys(db))[0]!)).toBe('garbled');
  });

  it.each([
    ['current', 'piece'], ['current', 'field'], ['backup', 'piece'], ['backup', 'field'],
  ])('keeps both copies intact with a later %s copy and an unfamiliar %s', async (slot, extension) => {
    const db = await testDb();
    const readable = feed()(emptySave('device-a', 'build-1', 500));
    const future = {
      ...withWallet(emptySave('device-b', 'build-2', 600)), earned: 3,
      owned: { 'later-piece': { count: 1, paid: 1 } },
      placement: extension === 'field'
        ? { chosenAt: 700, placed: [], floor: 1 }
        : { chosenAt: 700, placed: [{ piece: 'later-piece', copy: 1, turns: 1, cell: { x: 1, z: 2 } }] },
    };
    const current = slot === 'current' ? future : readable;
    const backup = slot === 'current' ? readable : future;
    await db.put(STORE_NAME, current, 'main');
    await db.put(STORE_NAME, backup, lastGoodKey('main'));
    const store = await openSaveStore('main', options());
    expect(store.unavailableReason.value).toBe('newer');
    expect(mealsOf(store.current())).toBe(1);
    store.update(feed());
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'newer' });
    expect(await store.retryStorage()).toBe(false);
    expect(mealsOf(store.current())).toBe(2);
    expect(JSON.stringify(await db.get(STORE_NAME, 'main'))).toBe(JSON.stringify(current));
    expect(JSON.stringify(await db.get(STORE_NAME, lastGoodKey('main')))).toBe(JSON.stringify(backup));
    expect(await asideKeys(db)).toEqual([]);
  });

  it('sets aside a repeated copy even when a new placement field is present', async () => {
    const db = await testDb();
    const piece = { piece: 'later-piece', copy: 1, turns: 1, cell: { x: 1, z: 2 } };
    const repeated = {
      ...withWallet(emptySave('device-b', 'build-2', 600)), earned: 3,
      owned: { 'later-piece': { count: 1, paid: 1 } },
      placement: { chosenAt: 700, placed: [piece, piece], floor: 1 },
    };
    await db.put(STORE_NAME, repeated, 'main');
    await db.put(STORE_NAME, feed()(emptySave('device-a', 'build-1', 500)), lastGoodKey('main'));
    const store = await openSaveStore('main', options());
    expect(store.status.value).toBe('saved');
    expect(mealsOf(store.current())).toBe(1);
    const aside = await asideKeys(db);
    expect(aside).toHaveLength(1);
    expect(await db.get(STORE_NAME, aside[0]!)).toEqual(repeated);
  });

  it('never overwrites a save from a newer build, and keeps this visit in memory', async () => {
    const db = await testDb();
    const future = { schema: 3, somethingNew: true };
    const older = applyEvents(emptySave('device-a', 'build-1', 500), [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 600);
    await db.put(STORE_NAME, future, 'main');
    await db.put(STORE_NAME, older, lastGoodKey('main'));

    const store = await openSaveStore('main', options());
    expect(store.status.value).toBe('unavailable');
    expect(store.unavailableReason.value).toBe('newer');
    expect(mealsOf(store.current())).toBe(1);
    store.update(feed());
    await store.flush();
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'newer' });
    expect(await store.retryStorage()).toBe(false);
    expect(mealsOf(store.current())).toBe(2);
    expect(store.status.value).toBe('unavailable');

    const after = await testDb();
    expect(await after.get(STORE_NAME, 'main')).toEqual(future);
    expect(await asideKeys(after)).toEqual([]);
  });
});

describe('export and import', () => {
  it('keeps a loaded copy available for export while a slow device catches up', async () => {
    const source = await openSaveStore('preview', options());
    source.update(feed());
    await source.flush();
    const copy = await source.exportBlob().text();
    const { store, finish } = await pausedWrite();
    vi.useFakeTimers();
    try {
      const loading = store.importText(copy);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await loading).toBe(true);
      expect(store.hasUnsavedChanges.value).toBe(true);
      expect(mealsOf(parseExportText(await store.exportBlob().text())!)).toBe(1);
    } finally {
      vi.useRealTimers();
      finish('commit');
    }
    expect(await store.flushDurable()).toEqual({ ok: true });
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(1);
  });

  it('merges an imported copy into the current save, never replacing it', async () => {
    const other = await openSaveStore('preview', options({ device: 'device-b' }));
    other.update(feed('dog-a'));
    other.update(feed('dog-a'));
    other.update((s) => markSeen(s, 'hint.pet'));
    const copy = await other.exportBlob().text();
    await other.flush();

    const store = await openSaveStore('main', options());
    store.update(feed('dog-b'));
    store.update((s) => markSeen(s, 'hint.feed'));
    expect(await store.importText(copy)).toBe(true);
    expect(mealsOf(store.current(), 'dog-a')).toBe(2);
    expect(mealsOf(store.current(), 'dog-b')).toBe(1);
    expect(store.current().seen).toEqual(['hint.feed', 'hint.pet']);
    expect(store.status.value).toBe('saved');

    const next = await openSaveStore('main', options());
    expect(canonicalJson(next.current())).toBe(canonicalJson(store.current()));
  });

  it('refuses text that is not a save copy and changes nothing', async () => {
    const store = await openSaveStore('main', options());
    store.update(feed());
    await store.flush();
    const before = canonicalJson(store.current());
    expect(await store.importText('not a save copy')).toBe(false);
    expect(await store.importText(JSON.stringify(store.current()))).toBe(false);
    expect(canonicalJson(store.current())).toBe(before);
  });

  it('exporting and then importing changes nothing, however often it is repeated', async () => {
    const store = await openSaveStore('main', options());
    store.update(feed());
    store.update((s) => markSeen(s, 'hint.pet'));
    await store.flush();
    const before = canonicalJson(store.current());
    const blob = store.exportBlob();
    expect(blob.type).toBe('application/json');
    const copy = await blob.text();

    expect(await store.importText(copy)).toBe(true);
    expect(await store.importText(copy)).toBe(true);
    expect(canonicalJson(store.current())).toBe(before);
    expect(canonicalJson((await openSaveStore('main', options())).current())).toBe(before);
  });
});

describe('flush', () => {
  it('resolves when there is nothing to write', async () => {
    const store = await openSaveStore('main', options());
    await expect(store.flush()).resolves.toBeUndefined();
    expect(store.status.value).toBe('saved');
  });

  it('resolves when a write fails, keeps the change, and writes it on the next try', async () => {
    let failNext = false;
    const connect = async (onClosed: () => void): Promise<SaveDb | null> => {
      const db = await connectSaveDb(onClosed);
      if (!db) return null;
      return new Proxy(db, {
        get(target, prop) {
          if (prop === 'transaction' && failNext) {
            failNext = false;
            return () => { throw new DOMException('The disk is full', 'QuotaExceededError'); };
          }
          const value: unknown = Reflect.get(target, prop, target);
          return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        },
      });
    };
    const store = await openSaveStore('main', options({ connect }));
    failNext = true;
    store.update(feed());
    await expect(store.flush()).resolves.toBeUndefined();
    expect(store.status.value).toBe('unsaved');
    expect(mealsOf(store.current())).toBe(1);
    expect(store.writeFailed.value).toBe(true);

    await store.flush();
    expect(store.status.value).toBe('saved');
    expect(store.writeFailed.value).toBe(false);
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(1);
  });
});

describe('confirming a save before leaving', () => {
  it('waits for the transaction and for changes made while it runs', async () => {
    const { store, writing, finish, writes } = await pausedWrite();
    expect(await store.flushDurable()).toEqual({ ok: true });
    expect(writes()).toBe(0);
    store.update(feed());
    const confirmation = store.flushDurable();
    await writing;
    expect(store.status.value).toBe('saving');
    expect(store.hasUnsavedChanges.value).toBe(true);
    store.update(feed());
    finish('commit');
    expect(await confirmation).toEqual({ ok: true });
    expect(writes()).toBe(2);
    expect(store.status.value).toBe('saved');
    expect(store.hasUnsavedChanges.value).toBe(false);
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(2);
  });

  it('a slow write pauses navigation, then finishes without replaying its changes twice', async () => {
    const { store, finish, writes } = await pausedWrite();
    store.update(feed());
    expect(await store.flushDurable(5)).toEqual({ ok: false, reason: 'timeout' });
    expect(store.hasUnsavedChanges.value).toBe(true);
    expect(store.status.value).toBe('saving');
    expect(store.writeFailed.value).toBe(false);
    expect(mealsOf(parseExportText(await store.exportBlob().text())!)).toBe(1);
    finish('commit');
    expect(await store.flushDurable()).toEqual({ ok: true });
    expect(writes()).toBe(1);
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(1);
  });

  it('an interrupted write keeps the whole batch available through retry', async () => {
    const { store, writing, finish } = await pausedWrite();
    store.update(feed());
    const attempt = store.flushDurable();
    await writing;
    store.update(feed());
    finish('abort');
    expect(await attempt).toEqual({ ok: false, reason: 'failed' });
    expect(store.status.value).toBe('unsaved');
    expect(store.writeFailed.value).toBe(true);
    expect(mealsOf(parseExportText(await store.exportBlob().text())!)).toBe(2);
    expect(await store.retryStorage()).toBe(true);
    expect(store.writeFailed.value).toBe(false);
    expect(store.hasUnsavedChanges.value).toBe(false);
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(2);
  });
});

describe('when IndexedDB is unavailable', () => {
  async function expectMemoryOnly(): Promise<void> {
    const store = await openSaveStore('main', options());
    expect(store.status.value).toBe('unavailable');
    expect(store.unavailableReason.value).toBe('unavailable');
    expect(store.hasUnsavedChanges.value).toBe(false);
    expect(await store.flushDurable()).toEqual({ ok: true });
    store.update(feed());
    expect(store.hasUnsavedChanges.value).toBe(true);
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'unavailable' });
    expect(mealsOf(store.current())).toBe(1);
    await expect(store.flush()).resolves.toBeUndefined();
    expect(store.status.value).toBe('unavailable');
    const copy = await store.exportBlob().text();
    expect(mealsOf(parseExportText(copy)!)).toBe(1);
    expect(await store.importText(copy)).toBe(true);
    expect(mealsOf(store.current())).toBe(1);
  }

  it('plays on in memory when the browser has no IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expectMemoryOnly();
  });

  it('plays on in memory when opening IndexedDB is refused', async () => {
    vi.stubGlobal('indexedDB', { open: () => { throw new DOMException('Storage is turned off', 'SecurityError'); } });
    await expectMemoryOnly();
  });

  it('replays care and outfit changes exactly once on a larger existing save after a retry', async () => {
    const previous = await openSaveStore('main', options());
    previous.update(feed());
    previous.update(feed());
    await previous.flush();

    const late = deferred<SaveDb | null>();
    const connect = vi.fn<NonNullable<SaveStoreOptions['connect']>>()
      .mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockReturnValueOnce(late.promise);
    const store = await openSaveStore('main', options({ connect }));
    store.update(feed());
    store.update((save) => chooseOutfit(save, 'dog-a', 'everyday', 1000));
    expect(await store.retryStorage()).toBe(false);
    const copy = parseExportText(await store.exportBlob().text())!;
    expect(mealsOf(copy)).toBe(1);
    expect(copy.dogs['dog-a']?.outfit).toBe('everyday');
    const retry = store.retryStorage();
    const simultaneous = store.retryStorage();
    expect(connect).toHaveBeenCalledTimes(3);
    expect(store.status.value).toBe('opening');
    expect(store.unavailableReason.value).toBeNull();
    store.update(feed());
    late.resolve(await testDb());
    expect(await Promise.all([retry, simultaneous])).toEqual([true, true]);
    expect(store.hasUnsavedChanges.value).toBe(false);
    expect(store.status.value).toBe('saved');
    const next = await openSaveStore('main', options());
    expect(mealsOf(next.current())).toBe(4);
    expect(next.current().dogs['dog-a']?.outfit).toBe('everyday');
  });

  it('keeps a newer record untouched when retry finds it, including changes in the export', async () => {
    const db = await testDb();
    const future = { schema: 3, different: true };
    await db.put(STORE_NAME, future, 'main');
    await db.put(STORE_NAME, feed()(emptySave('device-a', 'build-1', 500)), lastGoodKey('main'));
    const connect = vi.fn<NonNullable<SaveStoreOptions['connect']>>()
      .mockResolvedValueOnce(null).mockImplementationOnce(connectSaveDb);
    const store = await openSaveStore('main', options({ connect }));
    store.update(feed());
    expect(await store.retryStorage()).toBe(false);
    expect(store.unavailableReason.value).toBe('newer');
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'newer' });
    expect(mealsOf(parseExportText(await store.exportBlob().text())!)).toBe(2);
    expect(await db.get(STORE_NAME, 'main')).toEqual(future);
    db.close();
  });
});

describe('a guest on the first device read', () => {
  type Site = 'main' | 'preview';

  async function interrupted(slot: Site, stopAt: (key: string) => boolean) {
    const { get } = IDBObjectStore.prototype;
    let paused = false;
    const reads = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
      const request = get.call(this, key);
      if (typeof key === 'string' && stopAt(key)) {
        request.addEventListener('success', () => {
          paused = true;
          this.transaction.abort();
        });
      }
      return request;
    });
    const visit = await openSaveStore(slot, options());
    reads.mockRestore();
    expect(paused).toBe(true);
    expect(visit.unavailableReason.value).toBe('unavailable');
    return visit;
  }

  async function counted(slot: Site, dog = 'dog-a', count = 1) {
    const visit = await openSaveStore(slot, options());
    for (let n = 0; n < count; n++) visit.update(feed(dog));
    expect(await visit.flushDurable()).toEqual({ ok: true });
    return visit;
  }

  async function records() {
    const db = await testDb();
    try {
      return JSON.stringify([await db.getAllKeys(STORE_NAME), await db.getAll(STORE_NAME)]);
    } finally {
      db.close();
    }
  }

  it.each([
    ['main', 'current'], ['main', 'backup'], ['preview', 'current'], ['preview', 'backup'],
  ] as const)('keeps a meal with its own visit across a new guest on %s, %s read', async (slot, copy) => {
    const original = await counted(slot);
    const key = original.guestKey(slot)!;
    const before = await records();
    const visit = await interrupted(slot, (k) => k === (copy === 'current' ? key : lastGoodKey(key)));
    expect(await records()).toBe(before);

    globalThis.indexedDB = new IDBFactory();
    const other = await counted(slot, 'dog-b', 5);
    expect(other.guestKey(slot)).not.toBe(key);
    const later = await records();
    visit.update(feed());
    expect(await visit.retryStorage()).toBe(false);
    expect(visit.unavailableReason.value).toBe('separate');
    expect(visit.guestKey(slot)).toBeNull();
    expect(await records()).toBe(later);
    const file = parseExportText(await visit.exportBlob().text())!;
    expect([mealsOf(file), mealsOf(file, 'dog-b')]).toEqual([1, 0]);
    const next = (await openSaveStore(slot, options())).current();
    expect([mealsOf(next), mealsOf(next, 'dog-b')]).toEqual([0, 5]);
  });

  it.each(['main', 'preview'] as const)('recovers a meal on an empty browser in %s', async (slot) => {
    const key = (await counted(slot)).guestKey(slot);
    const visit = await interrupted(slot, (k) => k === key);
    globalThis.indexedDB = new IDBFactory();
    visit.update(feed());
    expect(await visit.retryStorage()).toBe(true);
    expect(mealsOf((await openSaveStore(slot, options())).current())).toBe(1);
  });

  it('leaves a guest key created in an interrupted transaction unbound', async () => {
    const before = await records();
    const visit = await interrupted('main', (k) => deviceDb.isGuestKey(k, 'main'));
    expect(await records()).toBe(before);
    visit.update(feed());
    expect(await visit.retryStorage()).toBe(true);
    const next = await openSaveStore('main', options());
    expect(visit.guestKey('main')).toEqual(next.guestKey('main'));
    expect(mealsOf(next.current())).toBe(1);
  });

  it.each(['main', 'preview'] as const)('uses the first stored guest after an interrupted creation in %s', async (slot) => {
    const visit = await interrupted(slot, (key) => deviceDb.isGuestKey(key, slot));
    visit.update(feed());
    const stored = await counted(slot, 'dog-b', 2);
    const key = stored.guestKey(slot);
    expect(key).not.toBeNull();
    expect(await visit.retryStorage()).toBe(true);
    expect(visit.guestKey(slot)).toBe(key);
    const next = await openSaveStore(slot, options());
    expect(next.guestKey(slot)).toBe(key);
    expect([mealsOf(next.current()), mealsOf(next.current(), 'dog-b')]).toEqual([1, 2]);
  });

  async function duringGuestRead(
    visit: SaveStore, match: (key: string) => boolean, act: (tx: IDBTransaction) => void,
  ) {
    const { get } = IDBObjectStore.prototype;
    let calls = 0;
    const reads = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
      const request = get.call(this, key);
      if (typeof key === 'string' && match(key)) {
        request.addEventListener('success', () => {
          calls++;
          act(this.transaction);
        });
      }
      return request;
    });
    try {
      expect(await visit.retryStorage()).toBe(false);
      expect(calls).toBe(1);
    } finally {
      reads.mockRestore();
    }
  }

  describe.each([1, 2] as const)('guest records in shape %i', (schema) => {
    async function withMeals(slot: Site) {
      const store = await counted(slot, 'dog-b', 2);
      if (schema === 2) {
        store.update((s) => ({ ...withWallet(s), earned: 7 }));
        expect(await store.flushDurable()).toEqual({ ok: true });
      }
      expect(store.current().schema).toBe(schema);
      return store;
    }

    it.each(['main', 'preview'] as const)('keeps a late meal apart after a claim in %s', async (slot) => {
      const first = await withMeals(slot);
      const visit = await interrupted(slot, (k) => k === first.guestKey(slot));
      const player = `${slot}:player:a` as const;
      const claimed = await first.claimFor(slot, player, () => true);
      expect(claimed).toMatchObject(schema === 2 ? { schema, earned: 7 } : { schema });
      const db = await testDb();
      try {
        const fresh = await db.get(STORE_NAME, `${slot}:current-guest`);
        if (!deviceDb.isGuestKey(fresh, slot)) throw new Error('the next guest needs a key');
        expect(await db.get(STORE_NAME, fresh)).toBeUndefined();
        await duringGuestRead(visit, (k) => k === lastGoodKey(fresh), () => visit.update(feed()));
        expect(visit.unavailableReason.value).toBe('separate');
        const file = parseExportText(await visit.exportBlob().text())!;
        expect([file.schema, mealsOf(file), mealsOf(file, 'dog-b')]).toEqual([1, 1, 0]);
        expect(await db.get(STORE_NAME, player)).toEqual(claimed);
        expect(await db.get(STORE_NAME, lastGoodKey(player))).toEqual(claimed);
        // The new slot can get its first empty pair, never that meal or the earlier wallet.
        const empty = await db.get(STORE_NAME, fresh);
        const saved = parseSave(empty);
        expect(saved?.schema).toBe(1);
        expect(saved?.dogs).toEqual({});
        expect(await db.get(STORE_NAME, lastGoodKey(fresh))).toEqual(empty);
      } finally {
        db.close();
      }
    });

    it.each(['main', 'preview'] as const)('keeps the key across a second interrupted read in %s', async (slot) => {
      const first = await withMeals(slot);
      const visit = await interrupted(slot, (k) => k === first.guestKey(slot));
      globalThis.indexedDB = new IDBFactory();
      await duringGuestRead(visit, (k) => deviceDb.isGuestKey(k, slot), (tx) => tx.abort());
      expect(visit.unavailableReason.value).toBe('unavailable');
      expect(await records()).toBe('[[],[]]');
      const second = await withMeals(slot);
      expect(second.guestKey(slot)).not.toBe(first.guestKey(slot));
      const before = await records();
      visit.update(feed());
      expect(await visit.retryStorage()).toBe(false);
      expect(visit.unavailableReason.value).toBe('separate');
      expect(await records()).toBe(before);
      const file = parseExportText(await visit.exportBlob().text())!;
      expect([file.schema, mealsOf(file), mealsOf(file, 'dog-b')]).toEqual([1, 1, 0]);
    });
  });

  it('keeps a local-only visit apart from a new guest', async () => {
    const db = await testDb();
    await db.put(STORE_NAME, 'local-only', 'main:current-guest');
    await db.put(STORE_NAME, feed()(emptySave('tablet', 'test', 0)), 'main');
    db.close();
    const visit = await interrupted('main', (k) => k === 'main');
    globalThis.indexedDB = new IDBFactory();
    await counted('main', 'dog-b');
    const before = await records();
    visit.update(feed());
    expect(await visit.retryStorage()).toBe(false);
    expect(visit.unavailableReason.value).toBe('separate');
    expect(await records()).toBe(before);
  });

  it('keeps the visit apart after another tab claims that guest', async () => {
    const original = await counted('main');
    const visit = await interrupted('main', (k) => k === original.guestKey('main'));
    const player = 'main:player:a';
    expect(await visit.claimFor('main', player, () => true)).toBeNull();
    expect(await original.claimFor('main', player, () => true)).toEqual(expect.objectContaining({ schema: 1 }));
    const before = await records();
    visit.update(feed());
    expect(await visit.retryStorage()).toBe(false);
    expect(visit.unavailableReason.value).toBe('separate');
    expect(await records()).toBe(before);
    expect(mealsOf((await openSaveStore(player, options())).current())).toBe(1);
  });

  it.each([false, true])('reads a different guest with a newer record, pending meal %s', async (pending) => {
    const key = (await counted('main')).guestKey('main');
    const visit = await interrupted('main', (k) => k === key);
    globalThis.indexedDB = new IDBFactory();
    const other = await counted('main', 'dog-b');
    const fresh = other.guestKey('main')!;
    const db = await testDb();
    await db.put(STORE_NAME, other.current(), lastGoodKey(fresh));
    await db.put(STORE_NAME, { schema: 99 }, fresh);
    db.close();
    const before = await records();
    if (pending) visit.update(feed());
    expect(await visit.retryStorage()).toBe(false);
    expect(visit.unavailableReason.value).toBe(pending ? 'separate' : 'newer');
    expect(await records()).toBe(before);
    const copy = parseExportText(await visit.exportBlob().text())!;
    expect([mealsOf(copy), mealsOf(copy, 'dog-b')]).toEqual(pending ? [1, 0] : [0, 1]);
  });

  it.each([false, true])('includes care during retry only for the same guest, new guest %s', async (moved) => {
    const original = await counted('preview');
    const visit = await interrupted('preview', (k) => k === original.guestKey('preview'));
    if (moved) globalThis.indexedDB = new IDBFactory();
    const owner = moved ? await counted('preview', 'dog-b') : original;
    const backup = lastGoodKey(owner.guestKey('preview')!);
    const before = await records();
    if (!moved) visit.update(feed());
    const { get } = IDBObjectStore.prototype;
    const reads = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
      const request = get.call(this, key);
      if (key === backup) request.addEventListener('success', () => visit.update(feed()));
      return request;
    });
    expect(await visit.retryStorage()).toBe(!moved);
    reads.mockRestore();
    if (moved) {
      expect(visit.unavailableReason.value).toBe('separate');
      expect(mealsOf(visit.current())).toBe(1);
      expect(await records()).toBe(before);
    } else {
      const db = await testDb();
      expect(mealsOf(visit.current())).toBe(3);
      expect(await db.get(STORE_NAME, backup)).toEqual(original.current());
      db.close();
    }
  });

  it('opens the current guest after a change of visit with no pending care', async () => {
    const key = (await counted('preview')).guestKey('preview');
    const visit = await interrupted('preview', (k) => k === key);
    globalThis.indexedDB = new IDBFactory();
    const next = await counted('preview', 'dog-b');
    expect(await visit.retryStorage()).toBe(true);
    expect(visit.guestKey('preview')).toBe(next.guestKey('preview'));
    expect(visit.current()).toEqual(next.current());
  });
});

describe('edits during a guest retry', () => {
  const stroke = (s: Save) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'pet' }], clockMs);
  const strokes = (s: Save) => s.dogs['dog-a']?.pets ?? 0;

  async function returning(slot: 'main' | 'preview') {
    const connect = vi.fn(connectSaveDb);
    const store = await openSaveStore(slot, options({ connect }));
    store.update(stroke);
    expect(await store.flushDurable()).toEqual({ ok: true });
    const key = store.guestKey(slot)!;
    connect.mock.calls[0]![0]('terminated');
    return { store, key };
  }

  // Pause after the opening snapshot, with the real guest lookup and transaction still to come.
  async function duringRetry(store: Awaited<ReturnType<typeof openSaveStore>>, edit: () => void | Promise<void>) {
    const commit = deviceDb.commitSave;
    const started = deferred<deviceDb.CommitRequest>();
    const read = deferred<void>();
    vi.spyOn(deviceDb, 'commitSave').mockImplementationOnce(async (db, request) => {
      started.resolve(request);
      await read.promise;
      return commit(db, request);
    });
    const retry = store.retryStorage();
    try {
      const request = await started.promise;
      expect(request.changes).toHaveLength(0);
      expect(request.openingChanges).toBeUndefined();
      expect(store.status.value).toBe('opening');
      await edit();
    } finally {
      read.resolve();
    }
    return retry;
  }

  it.each(['main', 'preview'] as const)('keeps a stroke in its own visit when a new guest has opened on %s', async (slot) => {
    const { store, key } = await returning(slot);
    globalThis.indexedDB = new IDBFactory();
    const next = await openSaveStore(slot, options());
    const fresh = next.guestKey(slot)!;
    expect(fresh).not.toBe(key);
    next.update(feed());
    await next.flush();
    const db = await testDb();
    const copies = () => Promise.all([db.get(STORE_NAME, fresh), db.get(STORE_NAME, lastGoodKey(fresh))]);
    const before = await copies();
    const ready = await duringRetry(store, () => {
      store.update(stroke);
      store.update(s => markSeen(s, 'hint.care'));
    });
    expect(await copies()).toEqual(before);
    expect(ready).toBe(false);
    expect(store.unavailableReason.value).toBe('separate');
    expect(store.guestKey(slot)).toBeNull();
    expect(await store.retryStorage()).toBe(false);
    const copy = parseExportText(await store.exportBlob().text())!;
    expect(strokes(copy)).toBe(1);
    expect(copy.seen).toContain('hint.care');
    expect(mealsOf(copy)).toBe(0);
    expect((await openSaveStore(slot, options())).current()).toEqual(next.current());
    db.close();
  });

  it('keeps new edits separate from a newer guest record and its readable backup', async () => {
    const { store } = await returning('main');
    globalThis.indexedDB = new IDBFactory();
    const fresh = (await openSaveStore('main', options())).guestKey('main')!;
    const db = await testDb();
    const newer = { schema: 99 };
    const backup = feed()(emptySave('device-b', 'build-1', 0));
    await db.put(STORE_NAME, newer, fresh);
    await db.put(STORE_NAME, backup, lastGoodKey(fresh));
    expect(await duringRetry(store, () => store.update(stroke))).toBe(false);
    expect(store.unavailableReason.value).toBe('separate');
    expect(strokes(store.current())).toBe(1);
    expect(mealsOf(store.current())).toBe(0);
    expect(await db.get(STORE_NAME, fresh)).toEqual(newer);
    expect(await db.get(STORE_NAME, lastGoodKey(fresh))).toEqual(backup);
    db.close();
  });

  it('keeps a stroke separate when another tab adopts a guest', async () => {
    const { store, key } = await returning('main');
    const other = await openSaveStore('main', options());
    expect(other.guestKey('main')).toBe(key);
    const player = 'main:player:a';
    const ready = await duringRetry(store, async () => {
      expect(await other.claimFor('main', player, () => true)).toBeTruthy();
      store.update(stroke);
    });
    expect(ready).toBe(false);
    expect(store.unavailableReason.value).toBe('separate');
    expect(strokes(parseExportText(await store.exportBlob().text())!)).toBe(1);
    expect(strokes((await openSaveStore('main', options())).current())).toBe(0);
    expect(strokes((await openSaveStore(player, options())).current())).toBe(1);
  });

  it('reads a different guest’s newer copy on its own when there are no pending edits', async () => {
    const { store } = await returning('main');
    globalThis.indexedDB = new IDBFactory();
    const fresh = (await openSaveStore('main', options())).guestKey('main')!;
    const db = await testDb();
    const backup = feed()(emptySave('device-b', 'build-1', 0));
    await db.put(STORE_NAME, { schema: 99 }, fresh);
    await db.put(STORE_NAME, backup, lastGoodKey(fresh));
    expect(await duringRetry(store, () => undefined)).toBe(false);
    expect(store.unavailableReason.value).toBe('newer');
    expect(store.current()).toEqual(backup);
    db.close();
  });

  it.each([false, true])('keeps both strokes with the same visit, browser storage renewed %s', async (renewed) => {
    const { store, key } = await returning('main');
    if (renewed) globalThis.indexedDB = new IDBFactory();
    expect(await duringRetry(store, () => store.update(stroke))).toBe(true);
    const reopened = await openSaveStore('main', options());
    expect(reopened.guestKey('main')).toBe(renewed ? null : key);
    expect(strokes(reopened.current())).toBe(2);
  });

  it('opens the current guest normally when the earlier visit makes no edits', async () => {
    const { store } = await returning('preview');
    globalThis.indexedDB = new IDBFactory();
    const next = await openSaveStore('preview', options());
    expect(await duringRetry(store, () => undefined)).toBe(true);
    expect(store.guestKey('preview')).toBe(next.guestKey('preview'));
    expect(store.current()).toEqual(next.current());
  });
});

describe('a previously accepted change that no longer fits alongside another visit', () => {
  const fullSeen = {
    ...emptySave('device-b', 'build-1', 0),
    seen: Array.from({ length: MAX_SEEN }, (_, i) => `hint.${i}`).sort(),
  };
  const fullRoster = {
    ...emptySave('device-b', 'build-1', 0),
    dogs: Object.fromEntries(Array.from({ length: MAX_DOGS }, (_, i) => [`pack-${i}`, EMPTY_DOG_PROGRESS])),
  };

  it('keeps the live save valid when a proposed change is valid on its own but does not fit here', async () => {
    const store = await openSaveStore('main', options());
    store.update(() => fullSeen);
    await store.flush();
    const before = store.current();
    const extra = markSeen(emptySave('device-a', 'build-1', 10), 'hint.new');
    store.update(() => extra);
    expect(store.current()).toEqual(before);
    expect(store.hasUnsavedChanges.value).toBe(false);
    expect(parseExportText(await store.exportBlob().text())).toEqual(before);
  });

  it.each(['current', 'newer'] as const)('keeps the imported meal exportable alongside a full history from a %s build', async (version) => {
    const db = await testDb();
    const prior = version === 'current' ? fullSeen : { schema: 3, newer: true };
    await db.put(STORE_NAME, prior, 'main');
    await db.put(STORE_NAME, fullSeen, lastGoodKey('main'));
    const connect = vi.fn<NonNullable<SaveStoreOptions['connect']>>()
      .mockResolvedValueOnce(null).mockImplementation(connectSaveDb);
    const store = await openSaveStore('main', options({ connect }));
    const copy = markSeen(feed()(emptySave('device-a', 'build-1', 10)), 'hint.new');
    expect(await store.importText(exportText(copy, clockMs))).toBe(true);
    expect(mealsOf(store.current())).toBe(1);
    expect(await store.retryStorage()).toBe(false);
    expect(store.hasUnsavedChanges.value).toBe(true);
    expect(await store.flushDurable()).toEqual({ ok: false, reason: version === 'current' ? 'unavailable' : 'newer' });
    const exported = parseExportText(await store.exportBlob().text())!;
    expect(mealsOf(exported)).toBe(1);
    expect(exported.seen).toContain('hint.new');
    expect(await db.get(STORE_NAME, 'main')).toEqual(prior);
    expect(await db.get(STORE_NAME, lastGoodKey('main'))).toEqual(fullSeen);
    expect((await openSaveStore('main', options())).current()).toEqual(fullSeen);
    db.close();
  });

  it('preserves new care even when replay on a full roster would return the same save', async () => {
    const db = await testDb();
    const store = await openSaveStore('main', options({ writeDelayMs: 60_000 }));
    const record = store.guestKey('main')!;
    await db.put(STORE_NAME, fullRoster, record);
    store.update(feed());
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'failed' });
    expect(store.writeFailed.value).toBe(true);
    expect(mealsOf(parseExportText(await store.exportBlob().text())!)).toBe(1);
    expect(await db.get(STORE_NAME, record)).toEqual(fullRoster);
    // The other tab restores a copy with room. Retrying writes the pending meal exactly once.
    await db.put(STORE_NAME, emptySave('device-b', 'build-1', 0), record);
    expect(await store.retryStorage()).toBe(true);
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(1);
    db.close();
  });

  it('preserves changes made during a write when the newly stored base has no room for them', async () => {
    const { store, writing, finish, closed } = await pausedWrite();
    const db = await testDb();
    const record = store.guestKey('main')!;
    await db.put(STORE_NAME, fullSeen, record);
    store.update(feed());
    const attempt = store.flushDurable();
    await writing;
    store.update((save) => markSeen(save, 'hint.new'));
    finish('commit');
    expect(await attempt).toEqual({ ok: false, reason: 'failed' });
    expect(store.hasUnsavedChanges.value).toBe(true);
    const exported = parseExportText(await store.exportBlob().text())!;
    expect(mealsOf(exported)).toBe(1);
    expect(exported.seen).toContain('hint.new');
    expect(mealsOf(parseSave(await db.get(STORE_NAME, record))!)).toBe(1);
    closed('terminated');
    db.close();
  });
});

describe('openMemoryStore', () => {
  it('starts from its seed, keeps changes for this visit and never writes to the device', async () => {
    const main = await openSaveStore('main', options());
    main.update(feed());
    await main.flush();
    const sandbox = openMemoryStore(main.current(), options());
    expect(mealsOf(sandbox.current())).toBe(1);
    sandbox.update(feed());
    sandbox.update(feed());
    await sandbox.flush();
    expect(mealsOf(sandbox.current())).toBe(3);
    expect(sandbox.status.value).toBe('unavailable');
    expect(sandbox.unavailableReason.value).toBe('sandbox');
    expect(await sandbox.retryStorage()).toBe(false);
    expect(await sandbox.flushDurable()).toEqual({ ok: false, reason: 'sandbox' });
    expect(mealsOf(main.current())).toBe(1);
    const db = await testDb();
    expect((await db.getAllKeys(STORE_NAME)).filter((key) => key.startsWith('sandbox'))).toEqual([]);
    expect(mealsOf(parseSave(await db.get(STORE_NAME, main.guestKey('main')!))!)).toBe(1);
    db.close();
  });
});

describe('connection changes', () => {
  it('still uses a connection that arrives after the open timeout', async () => {
    const seed = await openSaveStore('main', options());
    seed.update(feed());
    seed.update(feed());
    await seed.flush();

    const late = deferred<SaveDb | null>();
    const store = await openSaveStore('main', options({ connect: () => late.promise, openTimeoutMs: 1 }));
    expect(store.status.value).toBe('opening');
    expect(store.unavailableReason.value).toBeNull();
    store.update(feed());
    expect(mealsOf(store.current())).toBe(1);
    expect(await store.flushDurable(1)).toEqual({ ok: false, reason: 'opening' });
    expect(mealsOf(parseExportText(await store.exportBlob().text())!)).toBe(1);

    const confirm = store.flushDurable();
    late.resolve(await testDb());
    expect(await confirm).toEqual({ ok: true });
    expect(store.status.value).toBe('saved');
    expect(mealsOf(store.current())).toBe(3);
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(3);
  });

  it('retains queued progress when a late connection is refused', async () => {
    const late = deferred<SaveDb | null>();
    const store = await openSaveStore('main', options({ connect: () => late.promise, openTimeoutMs: 1 }));
    store.update(feed());
    const confirm = store.flushDurable();
    late.resolve(null);
    expect(await confirm).toEqual({ ok: false, reason: 'unavailable' });
    expect(store.hasUnsavedChanges.value).toBe(true);
    expect(mealsOf(parseExportText(await store.exportBlob().text())!)).toBe(1);
  });

  it('restores a prior visit after the browser clears its records', async () => {
    const store = await openSaveStore('main', options());
    store.update(feed());
    expect(await store.flushDurable()).toEqual({ ok: true });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DB_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
    expect(store.unavailableReason.value).toBe('unavailable');
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'unavailable' });
    expect(await store.retryStorage()).toBe(true);
    expect(store.guestKey('main')).toBeNull();
    const next = await openSaveStore('main', options());
    expect(mealsOf(next.current())).toBe(1);
    expect(next.guestKey('main')).toBeNull();
  });

  it('ignores late replies from a closed connection after a successful retry', async () => {
    const { store, writing, finish, closed } = await pausedWrite();
    store.update(feed());
    const earlier = store.flush();
    await writing;
    closed('terminated');
    store.update(feed());
    expect(store.hasUnsavedChanges.value).toBe(true);
    expect(await store.retryStorage()).toBe(true);
    closed('blocking');
    finish('abort');
    await earlier;
    expect(store.status.value).toBe('saved');
    expect(store.writeFailed.value).toBe(false);
    expect(mealsOf(store.current())).toBe(2);
    expect(mealsOf((await openSaveStore('main', options())).current())).toBe(2);
  });

  it('keeps progress in memory when the browser closes the connection', async () => {
    const opened: { db?: SaveDb | null } = {};
    const connect = async (onClosed: () => void): Promise<SaveDb | null> => (opened.db = await connectSaveDb(onClosed));
    const store = await openSaveStore('main', options({ connect }));
    forceCloseDatabase(unwrap(opened.db!) as unknown as Parameters<typeof forceCloseDatabase>[0]);
    await vi.waitFor(() => expect(store.status.value).toBe('unavailable'));
    store.update(feed());
    await store.flush();
    expect(mealsOf(store.current())).toBe(1);
  });

  it('steps aside when a newer build upgrades the database', async () => {
    const store = await openSaveStore('main', options());
    store.update(feed());
    const upgraded = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('upgrade failed'));
    });
    expect(store.status.value).toBe('unavailable');
    expect(mealsOf(store.current())).toBe(1);
    await expect(store.flush()).resolves.toBeUndefined();
    upgraded.close();
  });
});

describe('keepAside', () => {
  const odd = { schema: 1, rev: 3, pantry: { 'a-food-from-later': 2 } };

  it('keeps a dated copy once, never overwrites, and leaves the slot and last-good alone', async () => {
    const store = await openSaveStore('main', options());
    store.update(feed());
    await store.flush();
    const db = await testDb();
    const record = store.guestKey('main')!;
    const slotBefore: unknown = await db.get(STORE_NAME, record);
    const lastGoodBefore: unknown = await db.get(STORE_NAME, lastGoodKey(record));

    expect(await store.keepAside('cloud-unreadable', odd)).toBe(true);
    clockMs = 2_000;
    expect(await store.keepAside('cloud-unreadable', { ...odd })).toBe(true);
    const prefix = record + ':cloud-unreadable:';
    const kept = (await db.getAllKeys(STORE_NAME)).filter((key) => key.startsWith(prefix));
    expect(kept).toEqual([prefix + '1970-01-01T00:00:01.000Z']);
    expect(await db.get(STORE_NAME, kept[0])).toEqual(odd);

    expect(await store.keepAside('cloud-unreadable', { ...odd, rev: 4 })).toBe(true);
    const both = (await db.getAllKeys(STORE_NAME)).filter((key) => key.startsWith(prefix));
    expect(both).toHaveLength(2);
    expect(await db.get(STORE_NAME, kept[0])).toEqual(odd);
    expect(await db.get(STORE_NAME, record)).toEqual(slotBefore);
    expect(await db.get(STORE_NAME, lastGoodKey(record))).toEqual(lastGoodBefore);
    expect(mealsOf(store.current())).toBe(1);
    db.close();
  });

  it('stores plain data, so class instances become plain fields', async () => {
    const store = await openSaveStore('main', options());
    class Stamp {
      constructor(readonly seconds: number) {}
    }
    expect(await store.keepAside('cloud-unreadable', { at: new Stamp(5) })).toBe(true);
    const db = await testDb();
    const prefix = store.guestKey('main')! + ':cloud-unreadable:';
    const [key] = (await db.getAllKeys(STORE_NAME)).filter((k) => k.startsWith(prefix));
    expect(Object.getPrototypeOf(((await db.get(STORE_NAME, key)) as { at: object }).at)).toBe(Object.prototype);
    db.close();
  });

  it('keeps nothing in memory-only mode', async () => {
    const store = openMemoryStore(emptySave('device-a', 'build-1', 0), options());
    expect(await store.keepAside('cloud-unreadable', odd)).toBe(false);
  });
});
