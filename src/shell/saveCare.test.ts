import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { applyEvents } from '../save/apply';
import { connectSaveDb, lastGoodKey, replayChanges, STORE_NAME } from '../save/db';
import { emptySave } from '../save/schema';
import { beginSaveStore, openMemoryStore, openSaveStore, type SaveStore } from '../save/store';
import { withWallet } from '../save/wallet';
import { SIM_HZ } from '../sim';
import type { SimEvent } from '../sim/types';
import { createCareWriter } from './saveCare';

type Care = Extract<SimEvent, { kind: 'care' }>;
const pet = (dog: string): Care => ({ kind: 'care', dog, what: 'pet' });
const water: Care = { kind: 'care', dog: 'a', what: 'drink' };
const game: Care = { kind: 'care', dog: 'a', what: 'play' };
const writer = { device: 'tablet', build: 'test', now: () => 1_000 };
const fresh = () => emptySave(writer.device, writer.build, 0);
const memory = () => openMemoryStore(fresh(), writer);

function play(step: ReturnType<typeof createCareWriter>, store: SaveStore, steps: number) {
  for (let i = 0; i < steps; i++) step(store, { events: [], playerCareKinds: [] });
}

describe('saving each step of care', () => {
  it('counts both drinks and solo play, earning only for the one pour', () => {
    const step = createCareWriter();
    const store = memory();
    step(store, { events: [water, game], playerCareKinds: [] });
    expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { drinks: 1, plays: 1 } } });
    const second = { ...water, dog: 'b' };
    step(store, { events: [water, second], playerCareKinds: [water] });
    expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { drinks: 2 }, b: { drinks: 1 } } });
    step(store, { events: [game], playerCareKinds: [game] });
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { plays: 2 } } });
  });

  it('keeps one stroke per dog per twenty seconds of play with independent saves', () => {
    const step = createCareWriter();
    const a = memory(), b = memory();
    const start = [pet('a'), pet('a'), pet('b')];
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    step(a, { events: start, playerCareKinds: start });
    expect(a.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 2 }, b: { pets: 1 } } });
    step(b, stroke);
    expect(b.current()).toMatchObject({ earned: 1 });
    play(step, a, 20 * SIM_HZ - 2);
    step(a, stroke);
    expect(a.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 3 } } });
    step(a, stroke);
    expect(a.current()).toMatchObject({ earned: 3, dogs: { a: { pets: 4 } } });
    step(b, stroke);
    expect(b.current()).toMatchObject({ earned: 1, dogs: { a: { pets: 2 } } });
  });

  it('replays exactly the eligible changes on another copy without advancing time', () => {
    const step = createCareWriter();
    const store = memory();
    const update = vi.spyOn(store, 'update');
    const touches = [pet('a'), game];
    step(store, { events: touches, playerCareKinds: touches });
    step(store, { events: touches, playerCareKinds: touches });
    const changes = update.mock.calls.map(([change]) => change);
    expect(changes).toHaveLength(2);
    expect(store.current()).toMatchObject({ earned: 3 });
    play(step, store, 30 * SIM_HZ);
    expect(update).toHaveBeenCalledTimes(2);
    const other = { ...withWallet(fresh()), earned: 12 };
    const joined = replayChanges(other, changes, store.current());
    expect(joined).toMatchObject({ earned: 15, dogs: { a: { pets: 2, plays: 2 } } });
    expect(replayChanges(other, changes, store.current())).toEqual(joined);
  });

  it('keeps the stroke and its earnings through a prompt reopen and a later visit', async () => {
    const options = { ...writer, writeDelayMs: 60_000 };
    const first = await openSaveStore('preview', options);
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    const progress = (count: number, earned: number) => ({ dogs: { a: { pets: count } }, earned });
    createCareWriter()(first, stroke);
    expect(first.current()).toMatchObject(progress(1, 1));

    // Reopen before explicitly flushing. A visit starts its own active-play interval.
    const next = await openSaveStore('preview', options);
    try {
      expect(next.current()).toMatchObject(progress(1, 1));
      const step = createCareWriter();
      step(next, stroke);
      expect(next.current()).toMatchObject(progress(2, 1));
      play(step, next, 20 * SIM_HZ - 2);
      step(next, stroke);
      expect(next.current()).toMatchObject(progress(3, 2));
    } finally {
      await first.flush();
      await next.flush();
    }
    const later = await openSaveStore('preview', options);
    expect(later.current()).toMatchObject(progress(3, 2));
  });

  it('allows the first stroke with earlier care and no earnings at the start of a visit', () => {
    const prior = applyEvents(fresh(), [pet('a')], 400);
    const store = openMemoryStore(prior, writer);
    const step = createCareWriter();
    step(store, { events: [water], playerCareKinds: [water] });
    step(store, { events: [pet('a')], playerCareKinds: [pet('a')] });
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 2, drinks: 1 } } });
  });

  it.each([false, true])('keeps the earned strokes in the opening transaction, returning %s', async (returning) => {
    const key = `preview:guest:blocked-${returning}` as const;
    const first = await openSaveStore(key, writer);
    if (returning) first.update((s) => ({ ...withWallet(applyEvents(s, [pet('a')], 400)), earned: 7 }));
    await first.flush();
    const db = await connectSaveDb(() => undefined);
    if (!db) throw new Error('the test store is not ready');
    const before = await db.get(STORE_NAME, key);
    const reader = db.transaction(STORE_NAME, 'readonly');
    let reading = true;
    const hold = async () => {
      while (reading) await reader.store.count(key);
    };
    const held = hold();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { store, ready } = beginSaveStore(key, { ...writer, connect: async () => db });
    const progress = { earned: returning ? 8 : 2, dogs: { a: { pets: returning ? 2 : 1 }, b: { pets: 1 } } };
    try {
      await vi.advanceTimersByTimeAsync(8_001);
      await ready;
      expect(store.status.peek()).toBe('opening');
      const step = createCareWriter();
      for (const dog of ['a', 'b']) step(store, { events: [pet(dog)], playerCareKinds: [pet(dog)] });
      expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 1 }, b: { pets: 1 } } });
      const immediate = db.get(STORE_NAME, key);
      reading = false;
      await held;
      expect(await immediate).toMatchObject(progress);
    } finally {
      reading = false;
      vi.useRealTimers();
      await held;
      await store.flush();
    }
    expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(before);
    const next = await openSaveStore(key, writer);
    expect(next.current()).toMatchObject(progress);
    expect(await db.get(STORE_NAME, key)).toEqual(next.current());
    db.close();
  });

  it.each([false, true])('keeps both device copies and counts once through an interrupted opening write, returning %s', async (returning) => {
    const key = `preview:guest:retry-${returning}` as const;
    const first = await openSaveStore(key, writer);
    if (returning) first.update((s) => ({ ...withWallet(applyEvents(s, [pet('a')], 400)), earned: 7 }));
    await first.flush();
    const db = await connectSaveDb(() => undefined);
    if (!db) throw new Error('the test store is not ready');
    const before = await db.get(STORE_NAME, key);
    const backup = await db.get(STORE_NAME, lastGoodKey(key));
    const original = IDBObjectStore.prototype.put;
    let attempted: unknown;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, where) {
      if (where === key) attempted = value;
      if (where === lastGoodKey(key)) {
        this.transaction.abort();
        throw new DOMException('The transaction was interrupted', 'AbortError');
      }
      return original.call(this, value, where);
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, ready } = beginSaveStore(key, writer);
    const step = createCareWriter();
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    try {
      step(store, stroke);
      play(step, store, 20 * SIM_HZ - 1);
      step(store, stroke);
      await ready;
    } finally {
      put.mockRestore();
      warn.mockRestore();
    }
    const pets = returning ? 3 : 2;
    expect(attempted).toMatchObject({ earned: returning ? 8 : 2, dogs: { a: { pets } } });
    expect(store.status.peek()).toBe('unavailable');
    expect(await db.get(STORE_NAME, key)).toEqual(before);
    expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(backup);
    // Without a completed open only the stroke after twenty seconds earns.
    expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { pets: 2 } } });
    expect(await store.retryStorage()).toBe(true);
    const earned = returning ? 8 : 1;
    const joined = { earned, dogs: { a: { pets } } };
    expect(store.current()).toMatchObject(joined);
    expect(await db.get(STORE_NAME, key)).toMatchObject(joined);
    expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(before);
    await store.flush();
    expect((await openSaveStore(key, writer)).current()).toMatchObject(joined);
    step(store, stroke);
    await store.flush();
    expect(store.current()).toMatchObject({ earned, dogs: { a: { pets: pets + 1 } } });
    db.close();
  });

  it('keeps later care separate from the strokes already in the opening write', async () => {
    const key = 'preview:guest:late';
    const { store, ready } = beginSaveStore(key, writer);
    const step = createCareWriter();
    const original = IDBObjectStore.prototype.put;
    let opening: unknown;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, where) {
      if (where === key && !opening) {
        opening = value;
        const pair = [pet('a'), pet('b')];
        step(store, { events: pair, playerCareKinds: pair });
      }
      return original.call(this, value, where);
    });
    try {
      step(store, { events: [pet('a')], playerCareKinds: [pet('a')] });
      await ready;
      await store.flush();
    } finally {
      put.mockRestore();
    }
    expect(opening).toMatchObject({ earned: 1, dogs: { a: { pets: 1 } } });
    const all = { earned: 2, dogs: { a: { pets: 2 }, b: { pets: 1 } } };
    expect(store.current()).toMatchObject(all);
    const next = await openSaveStore(key, writer);
    expect(next.current()).toMatchObject(all);
  });

  it('respects earlier strokes even while the device record opens', async () => {
    const first = await openSaveStore('main', writer);
    first.update((s) => ({ ...withWallet(applyEvents(s, [pet('a')], 400)), earned: 7 }));
    await first.flush();
    const { store, ready } = beginSaveStore('main', writer);
    const step = createCareWriter();
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    expect(store.status.peek()).toBe('opening');
    step(store, stroke);
    await ready;
    await store.flush();
    expect(store.current()).toMatchObject({ earned: 7, dogs: { a: { pets: 2 } } });
    play(step, store, 20 * SIM_HZ - 1);
    step(store, stroke);
    await store.flush();
    expect(store.current()).toMatchObject({ earned: 8, dogs: { a: { pets: 3 } } });
  });

  it.each([false, true])('counts care during an opening and settles each eligible action once, returning %s', async (returning) => {
    const key = `preview:guest:slow-${returning}` as const;
    if (returning) {
      const prior = await openSaveStore(key, writer);
      prior.update((s) => ({ ...withWallet(applyEvents(s, [pet('a')], 400)), earned: 7 }));
      await prior.flush();
    }
    const { store, ready } = beginSaveStore(key, writer);
    const step = createCareWriter();
    const meal: Care = { kind: 'care', dog: 'a', what: 'meal' };
    const start = [pet('a'), pet('b'), meal];
    const pair = [pet('a'), pet('b')];
    step(store, { events: start, playerCareKinds: start });
    step(store, { events: pair, playerCareKinds: pair });
    expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 2, meals: 1 }, b: { pets: 2 } } });
    await ready;
    const earned = returning ? 9 : 3;
    expect(store.current()).toMatchObject({ earned, dogs: { a: { pets: returning ? 3 : 2 }, b: { pets: 2 } } });
    await store.flush();
    play(step, store, 20 * SIM_HZ - 3);
    step(store, { events: pair, playerCareKinds: pair });
    expect(store.current()).toMatchObject({ earned: returning ? earned + 1 : earned });
    step(store, { events: pair, playerCareKinds: pair });
    await store.flush();
    await store.flush();
    const later = await openSaveStore(key, writer);
    expect(later.current()).toMatchObject({ earned: earned + 2, dogs: { a: { pets: returning ? 5 : 4 }, b: { pets: 4 } } });
  });

  it('keeps counting care and waits for active play when device storage is unavailable', async () => {
    const { store, ready } = beginSaveStore('preview', { ...writer, connect: async () => null });
    const step = createCareWriter();
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    step(store, stroke);
    await ready;
    expect(store.status.peek()).toBe('unavailable');
    expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 1 } } });
    play(step, store, 20 * SIM_HZ - 3);
    step(store, stroke);
    expect(store.current()).toMatchObject({ schema: 1, dogs: { a: { pets: 2 } } });
    step(store, stroke);
    expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { pets: 3 } } });
  });

  it('keeps earlier strokes in mind when opening a saved home', () => {
    const prior = { ...withWallet(applyEvents(fresh(), [pet('a')], 400)), earned: 7 };
    const store = openMemoryStore(prior, writer);
    const step = createCareWriter();
    const pair = [pet('a'), pet('b')];
    step(store, { events: pair, playerCareKinds: pair });
    expect(store.current()).toMatchObject({ earned: 8, dogs: { a: { pets: 2 }, b: { pets: 1 } } });
    play(step, store, 20 * SIM_HZ - 3);
    step(store, { events: pair, playerCareKinds: pair });
    expect(store.current()).toMatchObject({ earned: 8 });
    step(store, { events: pair, playerCareKinds: pair });
    expect(store.current()).toMatchObject({ earned: 9 });
    step(store, { events: pair, playerCareKinds: pair });
    expect(store.current()).toMatchObject({ earned: 10 });
  });

  it('keeps the earlier tally with the switch off', () => {
    const before = { ...withWallet(fresh()), earned: 7 };
    const store = openMemoryStore(before, writer);
    createCareWriter()(store, { events: [pet('a'), game] });
    expect(store.current()).toMatchObject({ earned: 7, dogs: { a: { pets: 1, plays: 1 } } });
  });
});
