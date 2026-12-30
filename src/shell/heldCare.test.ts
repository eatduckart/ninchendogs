import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemId } from '../game/ids';
import { MAX_OWNED } from '../game/items';
import { applyEvents } from '../save/apply';
import { connectSaveDb, lastGoodKey, STORE_NAME, type SaveDb } from '../save/db';
import { exportText, parseExportText } from '../save/exportFile';
import { emptySave, MAX_SEEN } from '../save/schema';
import { beginSaveStore, openSaveStore, type SaveStore } from '../save/store';
import type { Save, SaveKey } from '../save/types';
import { withWallet } from '../save/wallet';
import { SIM_HZ } from '../sim';
import type { SimEvent } from '../sim/types';
import { createCareWriter } from './saveCare';
import { createSaveSession } from './saveSession';

const writer = { device: 'tablet', build: 'test', now: () => 1000 };
const fresh = emptySave(writer.device, writer.build, 0);
const full = { ...fresh, seen: Array.from({ length: MAX_SEEN }, (_, i) => 'hint.' + i).sort() };
const earlier = { ...withWallet(fresh), seen: ['hint.meal'], earned: 7 };
const key = 'main:guest:abc';
const backup = lastGoodKey(key);
let db: SaveDb;

type Care = Extract<SimEvent, { kind: 'care' }>;
const stroke: Care = { kind: 'care', dog: 'a', what: 'pet' };
const second: Care = { ...stroke, dog: 'b' };
const drink: Care = { ...stroke, what: 'drink' };
const meal: Care = { ...stroke, what: 'meal' };
const actions = (...events: Care[]) => ({ events, playerCareKinds: events });
const readFile = async (store: SaveStore) => parseExportText(await store.exportBlob().text());
const records = async () => JSON.stringify([await db.getAllKeys(STORE_NAME), await db.getAll(STORE_NAME)]);

async function copies(current: unknown, previous: unknown = current) {
  await db.put(STORE_NAME, current, key);
  await db.put(STORE_NAME, previous, backup);
  return records();
}

// Model the save change for a single confirmed piece. Only the id and price
// are fixed. A replay may see a different number owned or a separate visit.
function acceptedPiece(id: ItemId, price: number) {
  return (save: Save): Save => {
    const current = withWallet(save);
    const { count, paid } = current.owned[id] ?? { count: 0, paid: 0 };
    if (count >= MAX_OWNED) return save;
    return { ...current, owned: { ...current.owned, [id]: { count: count + 1, paid: paid + price } } };
  };
}

async function interrupted<T>(turn: 'current' | 'backup', work: () => Promise<T>, record: SaveKey = key): Promise<T> {
  let replies = 0;
  const original = IDBObjectStore.prototype.put;
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, where) {
    const request = original.call(this, value, where);
    if (where === (turn === 'current' ? record : lastGoodKey(record))) {
      request.addEventListener('success', () => {
        replies++;
        this.transaction.abort();
      });
    }
    return request;
  });
  try {
    const result = await work();
    expect(replies).toBe(1);
    return result;
  } finally {
    put.mockRestore();
    warn.mockRestore();
  }
}

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const connection = await connectSaveDb(() => undefined);
  if (!connection) throw new Error('the test store is not ready');
  db = connection;
  await db.put(STORE_NAME, key, 'main:current-guest');
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each(['main', 'preview'] as const)('first complete read in %s', (site) => {
  const strokeInterval = 20 * SIM_HZ;

  describe.each(['current', 'backup'] as const)('when the first read paused at the %s reply', (turn) => {
    it.each([false, true])('compares a stroke queued before the first retry, same dog %s', async (same) => {
      const record = `${site}:guest:abc` as const;
      await db.put(STORE_NAME, record, `${site}:current-guest`);
      await db.put(STORE_NAME, earlier, record);
      const original = await records();
      let available = false;
      const store = await openSaveStore(site, {
        ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
      });
      const step = createCareWriter();
      for (let i = 1; i < strokeInterval; i++) step(store, actions());
      step(store, actions(stroke));
      expect(store.current()).toMatchObject({ earned: 1 });
      available = true;
      expect(await interrupted(turn, () => store.retryStorage(), record)).toBe(false);
      expect(store.walletBalance()).toBeNull();
      expect(await records()).toBe(original);

      const sibling = await openSaveStore(site, writer);
      createCareWriter()(sibling, actions(same ? stroke : second));
      await sibling.flush();
      expect(sibling.current()).toMatchObject({ earned: 8 });
      expect(await store.retryStorage()).toBe(true);
      const dogs = same ? { a: { pets: 2 } } : { a: { pets: 1 }, b: { pets: 1 } };
      const joined = { earned: same ? 8 : 9, dogs };
      expect(store.current()).toMatchObject(joined);
      expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
    });

    it.each(['both', 'count', 'tally'])('compares a second opening with a rise in %s', async (change) => {
      const record = `${site}:guest:abc` as const;
      await db.put(STORE_NAME, record, `${site}:current-guest`);
      await db.put(STORE_NAME, earlier, record);
      let available = false;
      const store = await openSaveStore(site, {
        ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
      });
      const step = createCareWriter();
      step(store, actions(drink));
      for (let i = 1; i < strokeInterval - 1; i++) step(store, actions());
      available = true;
      expect(await interrupted(turn, () => {
        const read = store.retryStorage();
        step(store, actions());
        return read;
      }, record)).toBe(false);
      const next = { ...earlier, earned: change === 'count' ? 7 : 8 };
      const remote = change === 'tally' ? next : applyEvents(next, [stroke], 1000);
      await db.put(STORE_NAME, remote, record);
      const read = store.retryStorage();
      step(store, actions(stroke, meal, drink));
      expect(store.walletBalance()).toBeNull();
      expect(await read).toBe(true);
      const earned = change === 'tally' ? 11 : 10;
      const joined = { earned, dogs: { a: { pets: change === 'tally' ? 1 : 2, drinks: 2, meals: 1 } } };
      expect(store.current()).toMatchObject(joined);
      expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
    });
  });

  describe.each(['opening', 'before retry', 'after interruption'])('a file %s', (when) => {
    it.each([false, true])('counts only the stroke the file adds, same dog %s', async (same) => {
      const record = `${site}:guest:abc` as const;
      await db.put(STORE_NAME, record, `${site}:current-guest`);
      const start = applyEvents(earlier, [stroke], 1000);
      await db.put(STORE_NAME, start, record);
      let available = false;
      const store = await openSaveStore(site, {
        ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
      });
      const step = createCareWriter();
      for (let i = 0; i < 1452; i++) step(store, actions());
      available = true;
      const read = when === 'opening' && store.retryStorage();
      if (read) step(store, actions());
      const copy = applyEvents({ ...withWallet(start), earned: 8 }, [same ? stroke : second], 1000);
      expect(store.joinCopy(copy)).toBe(true);
      expect(store.joinCopy(copy)).toBe(true);
      if (when === 'after interruption') {
        expect(await interrupted('backup', () => {
          const trial = store.retryStorage();
          step(store, actions());
          return trial;
        }, record)).toBe(false);
      }
      if (!read) {
        step(store, actions(stroke));
        expect(store.current()).toMatchObject({ earned: 8 });
        expect(store.walletBalance()).toBeNull();
      }
      expect(await (read || store.retryStorage())).toBe(true);
      step(store, actions(stroke));
      await store.flush();
      const earned = same ? 8 : 9;
      const pets = (same ? 3 : 2) + (read ? 0 : 1);
      expect((await openSaveStore(site, writer)).current()).toMatchObject({ earned, dogs: { a: { pets } } });
    });
  });

  it('reads a file after the earlier care in the same queue', async () => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    const start = applyEvents(earlier, [stroke], 1000);
    await db.put(STORE_NAME, start, record);
    let available = false;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    for (let i = 0; i < strokeInterval; i++) step(store, actions());
    available = true;
    const read = store.retryStorage();
    step(store, actions(stroke));
    for (let i = 1; i <= 30; i++) step(store, actions());
    // The earlier stroke already brings the count to two. The file adds only to the total.
    expect(store.joinCopy(applyEvents({ ...withWallet(start), earned: 8 }, [stroke], 1000))).toBe(true);
    expect(await read).toBe(true);
    expect(store.current()).toMatchObject({ earned: 9, dogs: { a: { pets: 2 } } });
    for (let i = 31; i < strokeInterval; i++) step(store, actions());
    step(store, actions(stroke));
    await store.flush();
    expect((await openSaveStore(site, writer)).current()).toMatchObject({ earned: 10, dogs: { a: { pets: 3 } } });
  });

  it.each([false, true])('counts a shared stroke during a drink write, player pour %s', async (player) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    const store = await openSaveStore(site, writer);
    const step = createCareWriter();
    step(store, actions());
    const sibling = await openSaveStore(site, writer);
    createCareWriter()(sibling, actions(stroke));
    await sibling.flush();
    expect(sibling.current()).toMatchObject({ earned: 8 });
    step(store, player ? actions(drink) : { events: [drink], playerCareKinds: [] });
    const writing = store.flush();
    await Promise.resolve();
    expect(store.status.peek()).toBe('saving');
    step(store, actions(stroke));
    const earned = player ? 9 : 8;
    expect(store.current()).toMatchObject({ earned });
    await writing;
    const joined = { earned, dogs: { a: { drinks: 1, pets: 2 } } };
    expect(store.current()).toMatchObject(joined);
    await store.flush();
    expect(await db.get(STORE_NAME, lastGoodKey(record))).toMatchObject({ earned, dogs: { a: { drinks: 1, pets: 1 } } });
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each([false, true])('keeps the complete empty record through a retry, during the read %s', async (during) => {
    let pause: () => void;
    let available = true;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => {
        pause = closed;
        return available ? connectSaveDb(closed) : Promise.resolve(null);
      },
    });
    const step = createCareWriter();
    step(store, actions());
    pause!();
    expect(store.walletBalance()).toBe(10);
    const sibling = await openSaveStore(site, writer);
    createCareWriter()(sibling, actions(stroke));
    await sibling.flush();
    expect(sibling.current()).toMatchObject({ earned: 1 });
    available = false;
    const reading = during && store.retryStorage();
    step(store, actions(stroke));
    if (reading) expect(await reading).toBe(false);
    expect(store.current()).toMatchObject({ earned: 1 });
    available = true;
    expect(await store.retryStorage()).toBe(true);
    const joined = { earned: 1, dogs: { a: { pets: 2 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it('uses only the new guest intervals after a capacity hold', async () => {
    const record = `${site}:guest:abc` as const;
    const pointer = `${site}:current-guest` as const;
    const first = applyEvents(earlier, [stroke], 1000);
    await db.put(STORE_NAME, record, pointer);
    await db.put(STORE_NAME, first, record);
    await db.put(STORE_NAME, full, lastGoodKey(record));
    const { store, ready } = beginSaveStore(site, writer);
    const step = createCareWriter();
    step(store, actions());
    await ready;
    expect(store.syncHold()).toBe('capacity');
    expect(store.hasUnsavedChanges.peek()).toBe(false);

    await db.put(STORE_NAME, `${site}:guest:def`, pointer);
    const next = await openSaveStore(site, writer);
    createCareWriter()(next, actions(second));
    await next.flush();
    expect(await store.retryStorage()).toBe(true);
    expect(store.current()).toMatchObject({ earned: 1, dogs: { b: { pets: 1 } } });
    step(store, actions(stroke));
    await store.flush();
    const joined = { earned: 2, dogs: { a: { pets: 1 }, b: { pets: 1 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
    expect(await db.get(STORE_NAME, record)).toEqual(first);
    expect(await db.get(STORE_NAME, lastGoodKey(record))).toEqual(full);
  });

  it.each([false, true])('starts intervals with the next guest, same stroke %s', async (same) => {
    const record = `${site}:guest:abc` as const;
    const pointer = `${site}:current-guest` as const;
    await db.put(STORE_NAME, record, pointer);
    await db.put(STORE_NAME, applyEvents(earlier, [stroke], 1000), record);
    let pause: () => void;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => {
        pause = closed;
        return connectSaveDb(closed);
      },
    });
    const step = createCareWriter();
    for (let i = 0; i < 3000; i++) step(store, actions());
    if (!same) {
      step(store, actions(stroke));
      await store.flush();
    }
    const original = await db.get(STORE_NAME, record);
    pause!();
    await db.put(STORE_NAME, `${site}:guest:def`, pointer);
    const next = await openSaveStore(site, writer);
    createCareWriter()(next, actions(same ? stroke : second));
    await next.flush();
    expect(await store.retryStorage()).toBe(true);
    expect(store.current()).toMatchObject({ earned: 1 });
    step(store, actions(stroke));
    await store.flush();
    const earned = same ? 1 : 2;
    expect(store.current()).toMatchObject({ earned, dogs: { a: { pets: same ? 2 : 1 } } });
    const due = same ? strokeInterval : strokeInterval + 1;
    for (let i = 2; i < due - 1; i++) step(store, actions());
    step(store, actions(stroke));
    await store.flush();
    expect(store.current()).toMatchObject({ earned });
    step(store, actions(stroke));
    await store.flush();
    expect((await openSaveStore(site, writer)).current()).toMatchObject({ earned: earned + 1 });
    expect(await db.get(STORE_NAME, record)).toEqual(original);
  });

  it('shows only the eligible provisional stroke while copies wait for room', async () => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    const start = { ...earlier, seen: [] };
    await db.put(STORE_NAME, start, record);
    const store = await openSaveStore(site, writer);
    const step = createCareWriter();
    step(store, actions());
    const shared = applyEvents({ ...start, earned: 8 }, [stroke], 1000);
    await db.put(STORE_NAME, { ...shared, seen: full.seen }, record);
    await db.put(STORE_NAME, earlier, lastGoodKey(record));
    const before = await records();
    step(store, actions(drink, stroke, second));
    expect(store.current()).toMatchObject({ earned: 9 });
    await store.flush();
    expect(store.syncHold()).toBe('capacity');
    const dogs = { a: { pets: 2, drinks: 1 }, b: { pets: 1 } };
    expect(await readFile(store)).toMatchObject({ earned: 9, dogs });
    expect(await records()).toBe(before);
    await db.put(STORE_NAME, shared, record);
    expect(await store.retryStorage()).toBe(true);
    expect((await openSaveStore(site, writer)).current()).toMatchObject({ earned: 10, dogs });
  });

  it.each(['current', 'backup'] as const)('compares a later stroke after an interrupted %s reply', async (turn) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    const original = await records();
    let available = false;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    step(store, actions(drink));
    for (let i = 1; i < strokeInterval - 1; i++) step(store, actions());
    available = true;
    expect(await interrupted(turn, () => {
      const read = store.retryStorage();
      step(store, actions());
      return read;
    }, record)).toBe(false);
    expect(store.walletBalance()).toBeNull();
    expect(await records()).toBe(original);
    step(store, actions(stroke));
    expect(store.current()).toMatchObject({ earned: 1 });
    const sibling = await openSaveStore(site, writer);
    createCareWriter()(sibling, actions(stroke));
    await sibling.flush();
    expect(await store.retryStorage()).toBe(true);
    const joined = { earned: 8, dogs: { a: { pets: 2, drinks: 1 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each([false, true])('defers the waiting strokes only for a shared interval, same dog %s', async (same) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    const start = { ...earlier, seen: [] };
    await db.put(STORE_NAME, start, record);
    const store = await openSaveStore(site, writer);
    const step = createCareWriter();
    for (let i = 1; i < 1299; i++) step(store, actions());
    await db.put(STORE_NAME, full, record);
    await db.put(STORE_NAME, earlier, lastGoodKey(record));
    step(store, { events: [drink], playerCareKinds: [] });
    await store.flush();
    expect(store.syncHold()).toBe('capacity');
    step(store, actions(stroke));
    for (let n = 0; n < 2; n++) {
      for (let i = 1; i < strokeInterval; i++) step(store, actions());
      step(store, actions(stroke));
    }
    const remote = applyEvents({ ...start, earned: 8 }, [same ? stroke : second], 1000);
    await db.put(STORE_NAME, remote, record);
    await db.put(STORE_NAME, remote, lastGoodKey(record));
    expect(await store.retryStorage()).toBe(true);
    const joined = { earned: same ? 8 : 11, dogs: { a: { pets: same ? 4 : 3, drinks: 1 } } };
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  describe.each(['opening', 'held'])('an accepted file while %s', (stage) => {
    it.each([false, true])('applies its interval only to later strokes, earlier care %s', async (first) => {
      const record = `${site}:guest:abc` as const;
      await db.put(STORE_NAME, record, `${site}:current-guest`);
      const start = { ...earlier, seen: [] };
      await db.put(STORE_NAME, start, record);
      let available = stage === 'held';
      const store = await openSaveStore(site, {
        ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
      });
      const step = createCareWriter();
      for (let i = 1; i < 1300; i++) step(store, actions());
      available = true;
      if (stage === 'held') {
        await db.put(STORE_NAME, full, record);
        await db.put(STORE_NAME, earlier, lastGoodKey(record));
        step(store, { events: [drink], playerCareKinds: [] });
        await store.flush();
        expect(store.syncHold()).toBe('capacity');
      }
      const opening = stage === 'opening' && store.retryStorage();
      step(store, first ? actions(stroke) : actions());
      for (let i = 0; i < 30; i++) step(store, actions());
      const copy = applyEvents({ ...start, earned: 8 }, [stroke, stroke], 1000);
      expect(store.joinCopy(copy)).toBe(true);
      step(store, actions(stroke));
      if (opening) expect(await opening).toBe(true);
      else {
        await db.put(STORE_NAME, start, record);
        await db.put(STORE_NAME, start, lastGoodKey(record));
        expect(await store.retryStorage()).toBe(true);
      }
      const earned = first ? 9 : 8;
      expect(store.current()).toMatchObject({ earned, dogs: { a: { pets: 3 } } });
      for (let i = 2; i < strokeInterval - 1; i++) step(store, actions());
      step(store, actions(stroke));
      await store.flush();
      expect(store.current()).toMatchObject({ earned });
      step(store, actions(stroke));
      await store.flush();
      expect((await openSaveStore(site, writer)).current()).toMatchObject({ earned: earned + 1, dogs: { a: { pets: 5 } } });
    });
  });

  describe.each(['current', 'backup'] as const)('after the %s reply', (turn) => {
    it.each([false, true])('keeps both intervals over repeated reads, earlier record %s', async (saved) => {
      const record = `${site}:guest:abc` as const;
      await db.put(STORE_NAME, record, `${site}:current-guest`);
      if (saved) await db.put(STORE_NAME, applyEvents(earlier, [stroke], 1000), record);
      const original = await records();
      let available = false;
      const store = await openSaveStore(site, {
        ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
      });
      const step = createCareWriter();
      const wait = () => {
        for (let i = 1; i < strokeInterval; i++) step(store, actions());
      };
      wait();
      step(store, actions(stroke));
      expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { pets: 1 } } });
      wait();
      available = true;
      const retry = () => store.retryStorage();
      expect(await interrupted(turn, () => {
        const read = retry();
        step(store, actions(stroke));
        return read;
      }, record)).toBe(false);
      expect(store.walletBalance()).toBeNull();
      expect(await interrupted(turn, retry, record)).toBe(false);
      expect(await records()).toBe(original);
      expect(await retry()).toBe(true);
      const earned = saved ? 9 : 2;
      const joined = { earned, dogs: { a: { pets: saved ? 3 : 2 } } };
      expect(store.current()).toMatchObject(joined);
      expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
      for (let i = 2; i < strokeInterval; i++) step(store, actions());
      step(store, actions(stroke));
      await store.flush();
      expect(store.current()).toMatchObject({ earned });
      step(store, actions(stroke));
      await store.flush();
      expect(store.current()).toMatchObject({ earned: earned + 1 });
    });
  });

  it.each([false, true])('keeps the earlier guest record through an unavailable return, shared %s', async (shared) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, applyEvents(earlier, [stroke], 1000), record);
    let available = true;
    let pause: () => void;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => {
        pause = closed;
        return available ? connectSaveDb(closed) : Promise.resolve(null);
      },
    });
    const step = createCareWriter();
    const session = createSaveSession(store, writer);
    step(store, actions(drink));
    available = false;
    pause!();
    const away = session.selectPlayer(site, 'local');
    await session.selectPlayer(site, null);
    await away;
    expect(session.active()).toBe(store);
    expect(store.unavailableReason.peek()).toBe('unavailable');
    expect(store.walletBalance()).toBeNull();
    expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { drinks: 1, pets: 0 } } });
    for (let i = 1; i < strokeInterval; i++) step(store, actions());
    step(store, actions(stroke));
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { drinks: 1, pets: 1 } } });
    if (shared) {
      const sibling = await openSaveStore(site, writer);
      const other = createCareWriter();
      for (let i = 1; i < strokeInterval; i++) other(sibling, actions());
      other(sibling, actions(stroke));
      await sibling.flush();
      expect(sibling.current()).toMatchObject({ earned: 8 });
    }
    available = true;
    expect(await store.retryStorage()).toBe(true);
    const joined = { earned: 9, dogs: { a: { drinks: 1, pets: shared ? 3 : 2 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each(['guest', 'session', 'shared'])('returns with a stroke awaiting confirmation (%s)', async (path) => {
    const shared = path === 'shared';
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    const store = await openSaveStore(site, writer);
    const step = createCareWriter();
    const session = createSaveSession(store, writer);
    step(store, actions());
    if (shared) {
      const other = await openSaveStore(site, writer);
      createCareWriter()(other, actions(second));
      await other.flush();
    }
    step(store, actions(drink));
    await Promise.resolve();
    expect(store.status.peek()).toBe('saving');
    step(store, actions(stroke));
    expect(store.current()).toMatchObject({ earned: 9, dogs: { a: { drinks: 1, pets: 1 } } });
    const away = path === 'guest' ? null : session.selectPlayer(site, 'local');
    const back = away ? session.selectPlayer(site, null) : store.resumeGuest(site);
    expect(session.active()).toBe(store);
    expect(store.walletBalance()).toBeNull();
    step(store, actions(second));
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 1 }, b: { pets: 1 } } });
    await Promise.all([away, back]);
    await store.flush();
    const joined = { earned: 10, dogs: { a: { pets: 1, drinks: 1 }, b: { pets: shared ? 2 : 1 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each(['tally', 'stroke', 'both'])('keeps a pending drink separate from a second visit changing %s', async (other) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    const original = { ...earlier, seen: [] };
    await db.put(STORE_NAME, original, record);
    const store = await openSaveStore(site, writer);
    const step = createCareWriter();
    step(store, actions());
    await db.put(STORE_NAME, full, record);
    await db.put(STORE_NAME, earlier, lastGoodKey(record));
    step(store, actions(drink));
    await store.flush();
    expect(store.syncHold()).toBe('capacity');
    step(store, actions(second));
    expect(await readFile(store)).toMatchObject({ earned: 8, dogs: { a: { drinks: 1 }, b: { pets: 1 } } });
    const next = { ...original, earned: other === 'stroke' ? 7 : 8 };
    const remote = other === 'tally' ? next : applyEvents(next, [second], 1000);
    await db.put(STORE_NAME, remote, record);
    await db.put(STORE_NAME, remote, lastGoodKey(record));
    expect(await store.retryStorage()).toBe(true);
    const joined = {
      earned: other === 'tally' ? 10 : 9,
      dogs: { a: { drinks: 1 }, b: { pets: other === 'tally' ? 1 : 2 } },
    };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each([false, true])('resumes meal credit on a complete read, earlier stroke %s', async (saved) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    if (saved) await db.put(STORE_NAME, applyEvents(earlier, [stroke], 1000), record);
    let available = false;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    step(store, actions(stroke, meal));
    expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 1, meals: 1 } } });
    for (let i = 1; i < 99; i++) step(store, actions());
    available = true;
    const read = store.retryStorage();
    step(store, actions(drink));
    expect(store.walletBalance()).toBeNull();
    expect(await read).toBe(true);
    const starting = saved ? 8 : 1;
    expect(store.current()).toMatchObject({ earned: starting, dogs: { a: { meals: 1, drinks: 1 } } });
    step(store, actions(stroke, meal));
    await store.flush();
    const joined = { earned: saved ? 9 : 3, dogs: { a: { pets: saved ? 3 : 2, meals: 2, drinks: 1 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
    for (let i = 102; i < strokeInterval; i++) step(store, actions());
    step(store, actions(stroke));
    await store.flush();
    expect(store.current()).toMatchObject({ earned: saved ? 10 : 3 });
  });

  it.each([false, true])('reads between steps without counting this visit as history, earlier stroke %s', async (saved) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, saved ? applyEvents(earlier, [stroke], 1000) : earlier, record);
    let available = false;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    step(store, actions(stroke, drink));
    available = true;
    expect(await store.retryStorage()).toBe(true);
    expect(store.current()).toMatchObject({ earned: 7, dogs: { a: { pets: saved ? 2 : 1, drinks: 1 } } });
    step(store, actions(stroke, meal));
    await store.flush();
    const joined = { earned: saved ? 8 : 9, dogs: { a: { pets: saved ? 3 : 2, drinks: 1, meals: 1 } } };
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each(['current', 'backup'] as const)('keeps three intervals through two openings at the %s reply', async (turn) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    const original = await records();
    const step = createCareWriter();
    let store!: SaveStore;
    const wait = () => {
      for (let i = 1; i < strokeInterval; i++) step(store, actions());
    };
    await interrupted(turn, () => {
      const opening = beginSaveStore(site, writer);
      store = opening.store;
      step(store, actions(stroke));
      wait();
      step(store, actions(stroke));
      return opening.ready;
    }, record);
    expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { pets: 2 } } });
    wait();
    step(store, actions(stroke));
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 3 } } });
    wait();
    expect(await interrupted(turn, () => {
      const retry = store.retryStorage();
      step(store, actions(stroke));
      return retry;
    }, record)).toBe(false);
    expect(await records()).toBe(original);
    const joined = { earned: 3, dogs: { a: { pets: 4 } } };
    expect(store.current()).toMatchObject(joined);
    expect(await store.retryStorage()).toBe(true);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each([false, true])('keeps a deferred credit apart from a count in another tab, together %s', async (together) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    const store = await openSaveStore(site, writer);
    const step = createCareWriter();
    step(store, actions());
    const third = { ...stroke, dog: 'c' };
    const sibling = await openSaveStore(site, writer);
    createCareWriter()(sibling, { events: [third] });
    await sibling.flush();
    expect(sibling.current()).toMatchObject({ earned: 7, dogs: { c: { pets: 1 } } });
    step(store, actions(stroke));
    step(store, actions(second));
    if (together) step(store, actions(third));
    expect(store.current()).toMatchObject({ earned: 8 });
    await store.flush();
    if (!together) step(store, actions(third));
    await store.flush();
    const joined = { earned: 10, dogs: { a: { pets: 1 }, b: { pets: 1 }, c: { pets: 2 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each([false, true])('uses the complete record for early meals during two retries, guest return %s', async (back) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    let available = true;
    let pause: () => void;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => {
        pause = closed;
        return available ? connectSaveDb(closed) : Promise.resolve(null);
      },
    });
    const step = createCareWriter();
    step(store, actions(drink));
    available = false;
    pause!();
    const session = createSaveSession(store, writer);
    if (back) await session.selectPlayer(site, 'local');
    for (let i = 1; i <= 2; i++) {
      const reading = back && i === 1 ? session.selectPlayer(site, null) : store.retryStorage();
      expect(store.status.peek()).toBe('opening');
      step(store, actions(meal));
      await reading;
      expect(store.unavailableReason.peek()).toBe('unavailable');
      step(store, actions(meal));
      expect(store.walletBalance()).toBe(back ? null : 18 + 2 * i);
      expect(store.current()).toMatchObject({ earned: back ? 1 : 8 + 2 * i, dogs: { a: { meals: 2 * i } } });
    }
    available = true;
    const read = store.retryStorage();
    step(store, actions(meal));
    expect(await read).toBe(true);
    const joined = { earned: back ? 9 : 13, dogs: { a: { drinks: 1, meals: 5 } } };
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each(['during', 'after'])('keeps credit separate from spending %s an interrupted opening', async (when) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    let available = false;
    const { store, ready } = beginSaveStore(site, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    if (when === 'after') await ready;
    for (let i = 0; i < 20 * SIM_HZ - 2; i++) step(store, actions());
    step(store, actions(stroke));
    expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 1 } } });
    step(store, actions(stroke, drink));
    if (when === 'during') expect(store.current().schema).toBe(1);
    await ready;
    expect(store.unavailableReason.peek()).toBe('unavailable');
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 2, drinks: 1 } } });
    expect(store.walletBalance()).toBeNull();
    store.update(acceptedPiece('book-stack', 1));
    expect(store.current()).toMatchObject({ owned: {} });
    expect(await db.get(STORE_NAME, record)).toEqual(earlier);
    available = true;
    const read = store.retryStorage();
    expect(store.walletBalance()).toBeNull();
    expect(await read).toBe(true);
    expect(store.walletBalance()).toBe(19);
    const joined = { earned: 9, dogs: { a: { pets: 2, drinks: 1 } } };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
    // A saved guest reopens on return. Only a pending visit resumes its original store.
    step(store, actions(stroke));
    expect(store.hasUnsavedChanges.peek()).toBe(true);
    const resume = store.resumeGuest(site);
    expect(store.walletBalance()).toBeNull();
    await resume;
    expect(store.walletBalance()).toBe(19);
    expect((await openSaveStore(site, writer)).current()).toMatchObject({
      earned: 9, dogs: { a: { pets: 3, drinks: 1 } },
    });
  });

  it.each([false, true])('keeps the meal and the next stroke during a retry, returning %s', async (returning) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    let available = returning;
    let pause: () => void;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => {
        pause = closed;
        return available ? connectSaveDb(closed) : Promise.resolve(null);
      },
    });
    const step = createCareWriter();
    const interval = 20 * SIM_HZ;
    for (let i = 0; i < interval; i++) step(store, actions());
    step(store, actions(drink));
    if (returning) {
      await store.flush();
      pause!();
    }
    expect(store.unavailableReason.peek()).toBe('unavailable');
    available = true;
    const read = store.retryStorage();
    expect(store.status.peek()).toBe('opening');
    step(store, actions(meal));
    step(store, actions(second));
    expect(store.walletBalance()).toBeNull();
    expect(store.current()).toMatchObject({
      earned: returning ? 8 : 1, dogs: { a: { drinks: 1, meals: 1 }, b: { pets: 1 } },
    });
    expect(await read).toBe(true);
    const joined = { earned: 10, dogs: { a: { drinks: 1, meals: 1 }, b: { pets: 1 } } };
    expect(store.current()).toMatchObject(joined);
    expect(store.walletBalance()).toBe(20);
    expect(await readFile(store)).toMatchObject(joined);
    expect(await db.get(STORE_NAME, record)).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
    for (let i = 0; i < interval - 2; i++) step(store, actions());
    for (const [i, earned] of [10, 11].entries()) {
      step(store, actions(second));
      await store.flush();
      expect(await db.get(STORE_NAME, record)).toMatchObject({ earned, dogs: { b: { pets: 2 + i } } });
    }
  });

  it.each(['stroke', 'pour', 'count'])('compares a returning visit with a %s from another tab', async (other) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    let pause: () => void;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => {
        pause = closed;
        return connectSaveDb(closed);
      },
    });
    const step = createCareWriter();
    for (let i = 0; i < 20 * SIM_HZ; i++) step(store, actions());
    pause!();
    const sibling = await openSaveStore(site, writer);
    createCareWriter()(sibling, other === 'count' ? { events: [second], playerCareKinds: undefined } : actions(other === 'pour' ? drink : second));
    await sibling.flush();
    expect(sibling.current()).toMatchObject({ earned: other === 'count' ? 7 : 8 });
    const reading = store.retryStorage();
    step(store, actions(second, stroke, meal));
    expect(store.walletBalance()).toBeNull();
    expect(await reading).toBe(true);
    // Only a rise in both the stroke count and the tally defers this visit's second stroke.
    const joined = {
      earned: other === 'pour' ? 11 : 10,
      dogs: { a: { meals: 1, pets: 1 }, b: { pets: other === 'pour' ? 1 : 2 } },
    };
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it('settles care once through an interrupted retry and two waits for room', async () => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, full, record);
    await db.put(STORE_NAME, earlier, lastGoodKey(record));
    const before = await records();
    let available = false;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    for (let i = 0; i < 20 * SIM_HZ; i++) step(store, actions());
    const first = store.retryStorage();
    step(store, actions(stroke, drink));
    expect(await first).toBe(false);
    expect(store.current()).toMatchObject({ earned: 2 });
    available = true;
    const retry = store.retryStorage();
    step(store, actions(stroke, second, meal));
    expect(await retry).toBe(false);
    expect(store.syncHold()).toBe('capacity');
    expect(await store.retryStorage()).toBe(false);
    expect(await records()).toBe(before);
    const dogs = { a: { pets: 2, drinks: 1, meals: 1 }, b: { pets: 1 } };
    expect(await readFile(store)).toMatchObject({ earned: 2, dogs });
    await db.put(STORE_NAME, earlier, record);
    expect(await store.retryStorage()).toBe(true);
    expect(store.current()).toMatchObject({ earned: 11, dogs });
    expect((await openSaveStore(site, writer)).current()).toMatchObject({ earned: 11, dogs });
  });

  it.each(['guest', 'session', 'shared'])('keeps care while a guest returns with pending edits (%s)', async (path) => {
    const record = `${site}:guest:abc` as const;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, earlier, record);
    const store = await openSaveStore(site, { ...writer, writeDelayMs: 60_000 });
    const session = createSaveSession(store, writer);
    const step = createCareWriter();
    for (let i = 0; i < 20 * SIM_HZ; i++) step(store, actions());
    if (path === 'shared') {
      const sibling = await openSaveStore(site, writer);
      createCareWriter()(sibling, actions(second));
      await sibling.flush();
      expect(sibling.current()).toMatchObject({ earned: 8 });
    }
    step(store, actions(drink));
    const away = path === 'guest' ? null : session.selectPlayer(site, 'local');
    const resume = away ? session.selectPlayer(site, null) : store.resumeGuest(site);
    expect(session.active()).toBe(store);
    expect(store.walletBalance()).toBeNull();
    step(store, actions(meal));
    step(store, actions(second));
    store.update(acceptedPiece('book-stack', 1));
    expect(store.current()).toMatchObject({
      earned: 1, owned: {}, dogs: { a: { drinks: 1, meals: 1 }, b: { pets: 1 } },
    });
    await resume;
    if (away) await away;
    await store.flush();
    const joined = {
      earned: 10, owned: {}, dogs: { a: { drinks: 1, meals: 1 }, b: { pets: path === 'shared' ? 2 : 1 } },
    };
    expect(store.current()).toMatchObject(joined);
    expect(store.walletBalance()).toBe(20);
    expect(await db.get(STORE_NAME, record)).toMatchObject(joined);
    expect((await openSaveStore(site, writer)).current()).toMatchObject(joined);
  });

  it.each([false, true])('keeps both stroke intervals through a hold, previous stroke %s', async (prior) => {
    const record = `${site}:guest:abc` as const;
    const known = prior ? applyEvents(earlier, [stroke], 1000) : earlier;
    await db.put(STORE_NAME, record, `${site}:current-guest`);
    await db.put(STORE_NAME, full, record);
    await db.put(STORE_NAME, known, lastGoodKey(record));
    const before = await records();
    let available = false;
    const store = await openSaveStore(site, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    const interval = 20 * SIM_HZ;
    for (let i = 0; i < interval - 2; i++) step(store, actions());
    step(store, actions(stroke));
    step(store, actions(stroke, drink));
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 2, drinks: 1 } } });

    available = true;
    expect(await store.retryStorage()).toBe(false);
    expect(store.syncHold()).toBe('capacity');
    step(store, actions(stroke, second, meal));
    for (let i = 0; i < 2; i++) {
      expect(await store.retryStorage()).toBe(false);
      expect(store.walletBalance()).toBeNull();
      expect(await records()).toBe(before);
      expect(await readFile(store)).toMatchObject({
        earned: 2, dogs: { a: { pets: 3, drinks: 1, meals: 1 }, b: { pets: 1 } },
      });
    }

    await db.put(STORE_NAME, known, record);
    expect(await store.retryStorage()).toBe(true);
    expect(store.current()).toMatchObject({ earned: 11 });
    expect(store.walletBalance()).toBe(21);
    // The strokes at steps 1200 and 1201 next earn at 2400 and 2401 respectively.
    for (let i = 0; i < interval - 3; i++) step(store, actions());
    for (const [i, earned] of [11, 12, 13].entries()) {
      step(store, actions(stroke, second));
      await store.flush();
      const dogs = { a: { pets: 4 + Number(prior) + i, drinks: 1, meals: 1 }, b: { pets: 2 + i } };
      expect(store.current()).toMatchObject({ earned, dogs });
      expect((await openSaveStore(site, writer)).current()).toMatchObject({ earned, dogs });
    }
  });

  it.each(['separate', 'newer'])('remembers the accepted stroke when a hold becomes %s', async (next) => {
    const record = `${site}:guest:abc` as const;
    const pointer = `${site}:current-guest` as const;
    const active = applyEvents({ ...earlier, seen: [] }, [stroke], 1000);
    await db.put(STORE_NAME, record, pointer);
    await db.put(STORE_NAME, active, record);
    const store = await openSaveStore(site, writer);
    const step = createCareWriter();
    for (let i = 1; i < 20 * SIM_HZ; i++) step(store, actions());
    await db.put(STORE_NAME, full, record);
    await db.put(STORE_NAME, earlier, lastGoodKey(record));
    step(store, actions(stroke));
    await store.flush();
    expect(store.syncHold()).toBe('capacity');
    step(store, actions(meal));
    if (next === 'separate') {
      await db.put(STORE_NAME, `${site}:guest:def`, pointer);
      await db.put(STORE_NAME, earlier, `${site}:guest:def`);
    } else {
      await db.put(STORE_NAME, { ...earlier, schema: 3 }, lastGoodKey(record));
    }
    const before = await records();
    expect(await store.retryStorage()).toBe(false);
    expect(store.unavailableReason.peek()).toBe(next);
    step(store, actions(stroke));
    expect(store.walletBalance()).toBeNull();
    expect(await records()).toBe(before);
    if (next === 'separate') {
      expect(await readFile(store)).toMatchObject({ schema: 1, dogs: { a: { pets: 2, meals: 1 } } });
      return;
    }

    // The guest may return to a complete record after the newer copy is no longer there.
    await db.put(STORE_NAME, active, record);
    await db.put(STORE_NAME, active, lastGoodKey(record));
    await store.resumeGuest(site);
    expect(store.walletBalance()).toBe(18);
    step(store, actions(stroke));
    await store.flush();
    expect(store.current()).toMatchObject({ earned: 8, dogs: { a: { pets: 4, meals: 1 } } });
  });
});

describe.each(['opening', 'already held'])('care while %s', (when) => {
  it.each([false, true])('chooses credits once on a complete read, returning %s', async (returning) => {
    const known = returning ? applyEvents(earlier, [stroke], 1000) : earlier;
    const before = await copies(full, known);
    const step = createCareWriter();
    const { store, ready } = beginSaveStore('main', writer);
    if (when === 'already held') await ready;
    step(store, actions(stroke, drink));
    await ready;
    expect(store.syncHold()).toBe('capacity');
    expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 1, drinks: 1 } } });
    step(store, actions(stroke, second));
    for (let i = 2; i < 20 * SIM_HZ; i++) step(store, actions());
    step(store, actions(stroke));
    const counts = { a: { pets: 3, drinks: 1 }, b: { pets: 1 } };
    for (let retry = 0; retry < 2; retry++) {
      expect(await store.retryStorage()).toBe(false);
      expect(store.walletBalance()).toBeNull();
      expect(store.current()).toMatchObject({ schema: 1, dogs: counts });
      expect(await readFile(store)).toEqual(store.current());
      expect(await records()).toBe(before);
    }

    // Only the first copy that fits can say whether the first stroke earns.
    await copies(known);
    expect(await store.retryStorage()).toBe(true);
    const earned = returning ? 10 : 11;
    expect(store.current()).toMatchObject({
      earned, dogs: { a: { pets: returning ? 4 : 3, drinks: 1 }, b: { pets: 1 } },
    });
    expect(store.walletBalance()).toBe(10 + earned);
    expect(await db.get(STORE_NAME, backup)).toEqual(known);
    expect(await db.get(STORE_NAME, key)).toEqual(store.current());
    expect((await openSaveStore('main', writer)).current()).toEqual(store.current());

    for (let i = 1; i < 20 * SIM_HZ - 1; i++) step(store, actions());
    step(store, actions(stroke));
    expect(store.current()).toMatchObject({ earned });
    step(store, actions(stroke));
    await store.flush();
    expect(store.current()).toMatchObject({ earned: earned + 1 });
  });
});

it.each(['current', 'backup'] as const)('waits through an interrupted %s write on return', async (turn) => {
  const known = applyEvents(earlier, [stroke], 1000);
  await copies(known);
  const store = await openSaveStore('main', { ...writer, writeDelayMs: 60_000 });
  const step = createCareWriter();
  for (let i = 0; i < 20 * SIM_HZ; i++) step(store, actions());
  step(store, actions(drink));
  await interrupted(turn, async () => {
    const read = store.resumeGuest('main');
    step(store, actions(stroke, meal));
    await read;
  });
  expect(store.status.peek()).toBe('unsaved');
  expect(store.walletBalance()).toBeNull();
  expect(await db.get(STORE_NAME, key)).toEqual(known);
  expect(await db.get(STORE_NAME, backup)).toEqual(known);
  step(store, actions(stroke));
  expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { drinks: 1, meals: 1, pets: 2 } } });
  await store.flush();
  await store.flush();
  // This visit already knew the earlier stroke. Only one new stroke earns.
  const joined = { earned: 10, dogs: { a: { drinks: 1, meals: 1, pets: 3 } } };
  expect(store.current()).toMatchObject(joined);
  expect(store.walletBalance()).toBe(20);
  expect((await openSaveStore('main', writer)).current()).toMatchObject(joined);
});

it('keeps the first stroke and its accepted purchase through a hold mid-visit', async () => {
  const paid = { 'book-stack': { count: 1, paid: 17 } };
  const active = { ...earlier, seen: [], owned: paid };
  await copies(active);
  const store = await openSaveStore('main', writer);
  const step = createCareWriter();
  const before = await copies(full, earlier);
  expect(store.walletBalance()).toBe(0);
  step(store, actions(stroke));
  expect(store.walletBalance()).toBe(1);
  const owned = { ...paid, 'linen-box': { count: 1, paid: 1 } };
  store.update(acceptedPiece('linen-box', 1));
  expect(store.walletBalance()).toBe(0);
  await store.flush();
  expect(store.syncHold()).toBe('capacity');
  expect(store.walletBalance()).toBeNull();

  step(store, actions(stroke, second, meal));
  const accepted = { earned: 8, owned, dogs: { a: { pets: 2, meals: 1 }, b: { pets: 1 } } };
  expect(store.current()).toMatchObject(accepted);
  expect(await readFile(store)).toMatchObject(accepted);
  expect(await store.retryStorage()).toBe(false);
  expect(await records()).toBe(before);
  await copies(active);
  expect(await store.retryStorage()).toBe(true);
  expect(store.walletBalance()).toBe(2);
  expect(store.current()).toMatchObject({ ...accepted, earned: 10 });
  expect((await openSaveStore('main', writer)).current()).toEqual(store.current());
  expect(await db.get(STORE_NAME, backup)).toEqual(active);
});

it('keeps only the care of a visit that separates before its first credit is confirmed', async () => {
  const active = { ...earlier, seen: [] };
  await copies(active);
  const store = await openSaveStore('main', writer);
  const step = createCareWriter();
  await copies(full, earlier);
  step(store, actions(stroke));
  await store.flush();
  expect(store.syncHold()).toBe('capacity');
  expect(store.current()).toMatchObject({ earned: 8 });
  step(store, actions(meal));
  await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
  await db.put(STORE_NAME, earlier, 'main:guest:def');
  const before = await records();
  expect(await store.retryStorage()).toBe(false);
  expect(store.unavailableReason.peek()).toBe('separate');
  step(store, actions(second));
  expect(store.walletBalance()).toBeNull();
  expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 1, meals: 1 }, b: { pets: 1 } } });
  expect(await readFile(store)).toEqual(store.current());
  expect(await records()).toBe(before);
});

it.each(['newer', 'sandbox'])('counts care without a credit in a held %s copy', async (kind) => {
  const before = await copies(full, kind === 'newer' ? { ...earlier, schema: 3 } : earlier);
  const real = await openSaveStore('main', writer);
  const session = createSaveSession(real, writer);
  if (kind === 'sandbox') session.enterSandbox();
  const target = session.active();
  const step = createCareWriter();
  for (let i = 0; i < 20 * SIM_HZ; i++) step(target, actions());
  step(target, actions(stroke, meal));
  expect(target.walletBalance()).toBeNull();
  expect(target.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 1, meals: 1 } } });
  expect(await records()).toBe(before);
});

it.each(['current', 'backup'] as const)('keeps waiting credits through an interruption at the %s reply', async (turn) => {
  await copies(full, earlier);
  const step = createCareWriter();
  const { store, ready } = beginSaveStore('main', writer);
  step(store, actions(stroke, drink));
  await ready;
  expect(store.syncHold()).toBe('capacity');
  const before = await copies(earlier);
  expect(await interrupted(turn, () => store.retryStorage())).toBe(false);
  expect(await records()).toBe(before);
  expect(store.walletBalance()).toBeNull();
  step(store, actions(stroke, second));
  expect(await readFile(store)).toMatchObject({ schema: 1, dogs: { a: { pets: 2, drinks: 1 }, b: { pets: 1 } } });
  expect(await store.retryStorage()).toBe(true);
  expect(store.current()).toMatchObject({ earned: 10, dogs: { a: { pets: 2, drinks: 1 }, b: { pets: 1 } } });
  expect((await openSaveStore('main', writer)).current()).toEqual(store.current());
});

it.each(['more credits', 'another stroke', 'both'])('checks a second visit with %s when both copies fit again', async (mode) => {
  const original = { ...earlier, seen: [] };
  await copies(original);
  const store = await openSaveStore('main', writer);
  const step = createCareWriter();
  step(store, actions());
  await copies(full, earlier);
  store.update((s) => applyEvents(s, [drink], 1000));
  await store.flush();
  expect(store.syncHold()).toBe('capacity');
  step(store, actions(stroke, second));
  const remote = { ...original, earned: mode === 'another stroke' ? 7 : 8 };
  await copies(mode === 'more credits' ? remote : applyEvents(remote, [stroke], 1000));
  expect(await store.retryStorage()).toBe(true);
  expect(store.current()).toMatchObject({
    earned: mode === 'more credits' ? 10 : 9,
    dogs: { a: { pets: mode === 'more credits' ? 1 : 2, drinks: 1 }, b: { pets: 1 } },
  });
});

it.each([0, 15, 16])('keeps the accepted purchase and payment separate from earlier payments of %i', async (paid) => {
  const active = { ...earlier, seen: [], owned: paid ? { 'linen-box': { count: 1, paid } } : {} };
  await copies(active);
  const store = await openSaveStore('main', writer);
  const step = createCareWriter();
  step(store, actions());
  await copies(full, earlier);
  // With 16 already paid, this stroke makes the new piece affordable.
  expect(store.walletBalance()).toBe(17 - paid);
  step(store, actions(stroke));
  expect(store.walletBalance()).toBe(18 - paid);
  const item = { 'book-stack': { count: 1, paid: 2 } };
  store.update(acceptedPiece('book-stack', 2));
  expect(store.walletBalance()).toBe(16 - paid);
  await store.flush();
  expect(store.syncHold()).toBe('capacity');
  step(store, actions(meal));
  await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
  await db.put(STORE_NAME, earlier, 'main:guest:def');
  const before = await records();
  expect(await store.retryStorage()).toBe(false);
  expect(store.unavailableReason.peek()).toBe('separate');
  expect(store.walletBalance()).toBeNull();
  const text = await store.exportBlob().text();
  const file = parseExportText(text);
  expect(file).toMatchObject({ earned: 0, seen: [], dogs: { a: { pets: 1, meals: 1 } } });
  expect(file && withWallet(file).owned).toEqual(item);
  expect(await records()).toBe(before);

  for (const [owned, available, after] of [
    [{}, 17, 15],
    [{ 'linen-box': { count: 1, paid: 16 } }, 1, 0],
    [item, 15, 15],
  ] as const) {
    const guest = 'preview:guest:abc';
    const prior = { ...earlier, owned };
    await db.put(STORE_NAME, prior, guest);
    await db.put(STORE_NAME, prior, lastGoodKey(guest));
    const other = await openSaveStore(guest, writer);
    expect(other.walletBalance()).toBe(available);
    expect(await other.importText(text)).toBe(true);
    const joined = other.current();
    expect(withWallet(joined).owned).toEqual({ ...owned, ...item });
    expect(joined).toMatchObject({ earned: 7, dogs: { a: { pets: 1, meals: 1 } } });
    expect(other.walletBalance()).toBe(after);
    const once = await records();
    expect(await other.importText(text)).toBe(true);
    expect(await records()).toBe(once);
    expect(other.current()).toEqual(joined);
    expect((await openSaveStore(guest, writer)).current()).toEqual(joined);
    if (available === 1) {
      // 10 + 7 less 18 paid. The first credit brings the sum to zero, the next to one.
      const care = createCareWriter();
      care(other, actions(meal));
      expect(other.current()).toMatchObject({ earned: 8 });
      expect(other.walletBalance()).toBe(0);
      care(other, actions(meal));
      await other.flush();
      expect(other.current()).toMatchObject({ earned: 9 });
      expect(other.walletBalance()).toBe(1);
    }
  }
});

describe('one accepted piece on a shared device', () => {
  const buy = acceptedPiece('round-weave', 2);
  const owned = (count: number, paid = 2 * count) => ({ 'round-weave': { count, paid } });
  const holding = (count: number, paid?: number) => ({ ...earlier, seen: [], earned: 200, owned: owned(count, paid) });

  it.each([1, 98])('keeps just the added piece in a separate visit from %i', async (count) => {
    await copies(holding(count));
    const store = await openSaveStore('main', writer);
    await copies(full, earlier);
    store.update(buy);
    expect(withWallet(store.current()).owned).toEqual(owned(count + 1));
    await store.flush();
    expect(store.syncHold()).toBe('capacity');
    await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
    await db.put(STORE_NAME, holding(1), 'main:guest:def');
    const before = await records();
    expect(await store.retryStorage()).toBe(false);
    expect(store.unavailableReason.peek()).toBe('separate');
    const text = await store.exportBlob().text();
    const file = parseExportText(text);
    expect(file).toMatchObject({ earned: 0, seen: [] });
    expect(file && withWallet(file).owned).toEqual(owned(1));
    expect(await records()).toBe(before);

    // A requested file joins by maximum. Two records holding one still give one.
    const next = await openSaveStore('main', writer);
    expect(await next.importText(text)).toBe(true);
    expect(withWallet(next.current()).owned).toEqual(owned(1));
    expect(next.walletBalance()).toBe(208);
    const once = await records();
    expect(await next.importText(text)).toBe(true);
    expect(await records()).toBe(once);
  });

  it.each([1, 97, 98])('counts both tabs up to the limit from %i', async (count) => {
    await copies(holding(count));
    const a = await openSaveStore('main', writer);
    const b = await openSaveStore('main', writer);
    a.update(buy);
    b.update(buy);
    expect((await a.flushDurable()).ok).toBe(true);
    const first = await records();
    expect((await b.flushDurable()).ok).toBe(true);
    const after = Math.min(count + 2, MAX_OWNED);
    expect(withWallet(b.current()).owned).toEqual(owned(after));
    expect((await openSaveStore('main', writer)).current()).toEqual(b.current());
    if (count === 98) expect(await records()).toBe(first);
  });

  async function afterImport(paid: number) {
    await copies(holding(98));
    const other = await openSaveStore('main', writer);
    const visit = await openSaveStore('main', writer);
    const limit = holding(99, paid);
    expect(buy(limit)).toBe(limit);
    expect(await other.importText(exportText(limit, 1000))).toBe(true);
    expect(withWallet(other.current()).owned).toEqual(owned(99, paid));
    visit.update(buy);
    expect(withWallet(visit.current()).owned).toEqual(owned(99, 198));
    return visit;
  }

  it.each([196, 197, 198, 199])('joins the accepted payment at 99 with %i already paid', async (paid) => {
    const visit = await afterImport(paid);
    const before = await records();
    expect((await visit.flushDurable()).ok).toBe(true);
    const total = Math.max(paid, 198);
    expect(withWallet(visit.current()).owned).toEqual(owned(99, total));
    expect(visit.walletBalance()).toBe(210 - total);
    expect((await openSaveStore('main', writer)).current()).toEqual(visit.current());
    if (paid >= 198) expect(await records()).toBe(before);
  });

  it.each(['current', 'backup'] as const)('keeps the next edit through an interruption at the %s reply', async (turn) => {
    const visit = await afterImport(197);
    const before = await records();
    const result = await interrupted(turn, () => visit.flushDurable());
    expect(result).toEqual({ ok: false, reason: 'failed' });
    expect(await records()).toBe(before);
    visit.update(acceptedPiece('book-stack', 3));
    expect(await visit.retryStorage()).toBe(true);
    expect(withWallet(visit.current()).owned).toEqual({ ...owned(99, 198), 'book-stack': { count: 1, paid: 3 } });
    expect(visit.walletBalance()).toBe(9);
    expect((await openSaveStore('main', writer)).current()).toEqual(visit.current());
  });
});

it('keeps waiting credits with this visit alone', async () => {
  const before = await copies(full, earlier);
  const store = await openSaveStore('main', writer);
  createCareWriter()(store, actions(stroke, meal));
  expect(await records()).toBe(before);
  await copies(earlier);
  expect((await openSaveStore('main', writer)).current()).toEqual(earlier);
});
