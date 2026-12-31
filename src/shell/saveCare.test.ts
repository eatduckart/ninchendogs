import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { applyEvents } from '../save/apply';
import * as deviceDb from '../save/db';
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

  it.each(['simultaneous', 'consecutive'])('keeps both strokes and one shared credit across %s visits', async (timing) => {
    const key = `preview:guest:shared-${timing}` as const;
    const first = await openSaveStore(key, writer);
    const other = await openSaveStore(key, writer);
    const a = createCareWriter(), b = createCareWriter();
    play(a, first, 1);
    play(b, other, 1);
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    a(first, stroke);
    if (timing === 'consecutive') {
      await first.flush();
      play(b, other, 1);
    }
    b(other, stroke);
    await Promise.all([first.flush(), other.flush()]);

    const db = await connectSaveDb(() => undefined);
    if (!db) throw new Error('the test store is not ready');
    try {
      expect(await db.get(STORE_NAME, key)).toMatchObject({ earned: 1, dogs: { a: { pets: 2 } } });
      expect(await db.get(STORE_NAME, lastGoodKey(key))).toMatchObject({ earned: 1, dogs: { a: { pets: 1 } } });
    } finally {
      db.close();
    }
    expect((await openSaveStore(key, writer)).current()).toMatchObject({ earned: 1, dogs: { a: { pets: 2 } } });
  });

  it('starts a full interval in each visit when the other has earned a stroke', async () => {
    const key = 'preview:guest:alternating';
    const first = await openSaveStore(key, writer);
    const other = await openSaveStore(key, writer);
    const a = createCareWriter(), b = createCareWriter();
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    const touch = async (step: ReturnType<typeof createCareWriter>, store: SaveStore, count: number, earned: number) => {
      step(store, stroke);
      await store.flush();
      expect(store.current()).toMatchObject({ earned, dogs: { a: { pets: count } } });
    };
    play(b, other, 1);
    await touch(a, first, 1, 1);
    await touch(b, other, 2, 1);
    play(b, other, 20 * SIM_HZ - 2);
    await touch(b, other, 3, 1);
    await touch(b, other, 4, 2);
    play(a, first, 20 * SIM_HZ);
    await touch(a, first, 5, 2);
    play(a, first, 20 * SIM_HZ - 2);
    await touch(a, first, 6, 2);
    await touch(a, first, 7, 3);
  });

  it.each([false, true])('keeps a second interval and the pour through a shared write, together %s', async (together) => {
    const key = `preview:guest:company-${together}` as const;
    const first = await openSaveStore(key, writer);
    const other = await openSaveStore(key, writer);
    const a = createCareWriter(), b = createCareWriter();
    play(b, other, 1);
    a(first, { events: [pet('a')], playerCareKinds: [pet('a')] });
    await first.flush();
    const sets = together ? [[pet('a'), pet('b'), water]] : [[pet('b')], [water], [pet('a')]];
    for (const events of sets) {
      b(other, { events, playerCareKinds: events });
      await other.flush();
    }
    const current = (await openSaveStore(key, writer)).current();
    expect(current).toMatchObject({ earned: 3, dogs: { a: { pets: 2, drinks: 1 }, b: { pets: 1 } } });
  });

  it('keeps the interval when another visit counts care without earning', async () => {
    const key = 'preview:guest:usual';
    const first = await openSaveStore(key, writer);
    const other = await openSaveStore(key, writer);
    const a = createCareWriter(), b = createCareWriter();
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    a(first, stroke);
    await first.flush();
    b(other, { events: stroke.events });
    await other.flush();
    play(a, first, 20 * SIM_HZ - 1);
    a(first, stroke);
    await first.flush();
    expect(first.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 3 } } });
  });

  it.each(['stroke', 'pour', 'only a pour'])('reads a shared tally after another visit earned from %s', async (source) => {
    const key = `preview:guest:choice-${source}` as const;
    const prior = await openSaveStore(key, writer);
    prior.update((s) => ({ ...withWallet(applyEvents(s, [pet('a')], 400)), earned: 1 }));
    await prior.flush();
    const other = await openSaveStore(key, writer);
    const a = createCareWriter(), b = createCareWriter();
    play(b, other, 20 * SIM_HZ);
    const drink: Care = { ...water, dog: 'b' };
    // A self-chosen drink and an earning stroke give the same saved counts as
    // a player pour alongside a stroke within the interval.
    if (source === 'stroke') play(a, prior, 20 * SIM_HZ);
    const events = source === 'only a pour' ? [drink] : [pet('a'), drink];
    a(prior, { events, playerCareKinds: source === 'stroke' ? [pet('a')] : events });
    await prior.flush();
    const count = source === 'only a pour' ? 1 : 2;
    expect(prior.current()).toMatchObject({ earned: 2, dogs: { a: { pets: count }, b: { drinks: 1 } } });

    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    b(other, stroke);
    await other.flush();
    const earned = source === 'only a pour' ? 3 : 2;
    expect(other.current()).toMatchObject({ earned, dogs: { a: { pets: count + 1 }, b: { drinks: 1 } } });
    play(b, other, 20 * SIM_HZ - 2);
    b(other, stroke);
    await other.flush();
    expect(other.current()).toMatchObject({ earned });
    b(other, stroke);
    await other.flush();
    expect(other.current()).toMatchObject({ earned: earned + 1, dogs: { a: { pets: count + 3 } } });
  });

  it.each(['together', 'consecutive', 'writing', 'confirmed'])('checks both intervals against a shared record, %s', async (timing) => {
    const key = `preview:guest:joint-${timing}` as const;
    const first = await openSaveStore(key, writer);
    first.update((s) => ({ ...withWallet(applyEvents(s, [pet('b')], 400)), earned: 1 }));
    await first.flush();
    const other = await openSaveStore(key, writer);
    const a = createCareWriter(), b = createCareWriter();
    play(b, other, 20 * SIM_HZ);
    const pair = [pet('a'), pet('b')];
    a(first, { events: pair, playerCareKinds: pair });
    await first.flush();
    expect(first.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 1 }, b: { pets: 2 } } });
    // This visit can see that both counts and the shared total rose. It
    // cannot tell which stroke earned, so each starts its own interval.
    const batches = timing === 'together' ? [pair] : [[pet('a')], [pet('b')]];
    for (const [index, events] of batches.entries()) {
      b(other, { events, playerCareKinds: events });
      if (index === 0 && timing === 'confirmed') await other.flush();
      // Start the write and queue the next stroke before IndexedDB confirms it.
      if (index === 0 && timing === 'writing') await Promise.resolve();
    }
    const counts = timing === 'confirmed' ? [2, 3] : [1, 2];
    expect(other.current()).toMatchObject({ earned: 2, dogs: { a: { pets: counts[0] }, b: { pets: counts[1] } } });
    await other.flush();
    const joined = { earned: 2, dogs: { a: { pets: 2 }, b: { pets: 3 } } };
    expect(other.current()).toMatchObject(joined);
    expect((await openSaveStore(key, writer)).current()).toMatchObject(joined);
    if (timing === 'writing' || timing === 'confirmed') {
      const db = await connectSaveDb(() => undefined);
      if (!db) throw new Error('the test store is not ready');
      try {
        expect(await db.get(STORE_NAME, lastGoodKey(key))).toMatchObject({
          earned: 2, dogs: { a: { pets: 2 }, b: { pets: 2 } },
        });
      } finally {
        db.close();
      }
    }
  });

  it('counts both eligible strokes in the same write on one device', async () => {
    const key = 'preview:guest:pair';
    const store = await openSaveStore(key, writer);
    const step = createCareWriter();
    const pair = [pet('a'), pet('b')];
    step(store, { events: pair, playerCareKinds: pair });
    const provisional = { earned: 1, dogs: { a: { pets: 1 }, b: { pets: 1 } } };
    expect(store.current()).toMatchObject(provisional);
    const sandbox = memory();
    step(sandbox, { events: pair, playerCareKinds: pair });
    const joined = { earned: 2, dogs: { a: { pets: 1 }, b: { pets: 1 } } };
    expect(sandbox.current()).toMatchObject(joined);
    expect(store.current()).toMatchObject(provisional);
    await store.flush();
    expect(store.current()).toMatchObject(joined);
    expect((await openSaveStore(key, writer)).current()).toMatchObject(joined);
  });

  it('shows the first credit after confirmation even alongside a pending hint', async () => {
    const store = await openSaveStore('preview:guest:hint', writer);
    const step = createCareWriter();
    step(store, { events: [pet('a')], playerCareKinds: [pet('a')] });
    await store.flush();
    store.update((save) => ({ ...save, seen: ['hint.feed'] }));
    step(store, { events: [pet('b')], playerCareKinds: [pet('b')] });
    const shown = store.current();
    await store.flush();
    const both = { earned: 2, dogs: { a: { pets: 1 }, b: { pets: 1 } } };
    expect(shown).toMatchObject(both);
    expect(store.current()).toMatchObject(both);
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

  const openings = [[false, 'quiet'], [true, 'quiet'], [true, 'pour'], [true, 'stroke']] as const;
  const replies = openings.flatMap(([returning, other]) =>
    (['current', 'backup'] as const).map((copy) => ({ returning, other, copy })));
  it.each(replies)('keeps both copies through the $copy reply, returning $returning, second visit $other', async ({ returning, other, copy }) => {
    const key = `preview:guest:retry-${returning}-${other}-${copy}` as const;
    const first = await openSaveStore(key, writer);
    if (returning) first.update((s) => ({ ...withWallet(applyEvents(s, [pet('a')], 400)), earned: 7 }));
    await first.flush();
    const db = await connectSaveDb(() => undefined);
    if (!db) throw new Error('the test store is not ready');
    const before = await db.get(STORE_NAME, key);
    const backup = await db.get(STORE_NAME, lastGoodKey(key));
    const original = IDBObjectStore.prototype.put;
    let attempted: unknown;
    const writes: IDBValidKey[] = [];
    let queued: IDBValidKey[] = [];
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, where) {
      const request = original.call(this, value, where);
      if (where === key) attempted = value;
      if (where === key || where === lastGoodKey(key)) writes.push(where);
      if (where === (copy === 'current' ? key : lastGoodKey(key))) {
        request.addEventListener('success', () => {
          queued = writes.slice();
          this.transaction.abort();
        });
      }
      return request;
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
    expect(queued).toEqual([key, lastGoodKey(key)]);
    const pets = returning ? 3 : 2;
    expect(attempted).toMatchObject({ earned: returning ? 8 : 2, dogs: { a: { pets } } });
    expect(store.status.peek()).toBe('unavailable');
    expect(await db.get(STORE_NAME, key)).toEqual(before);
    expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(backup);
    // Without a completed open only the stroke after twenty seconds earns.
    expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { pets: 2 } } });
    if (other !== 'quiet') {
      const otherStep = createCareWriter();
      play(otherStep, first, 20 * SIM_HZ);
      const events = other === 'stroke' ? [pet('a')] : [water];
      otherStep(first, { events, playerCareKinds: events });
      await first.flush();
    }
    const prior = await db.get(STORE_NAME, key);
    if (other === 'quiet') expect(prior).toEqual(before);
    expect(await store.retryStorage()).toBe(true);
    const earned = other === 'pour' ? 9 : returning ? 8 : 1;
    const total = other === 'stroke' ? pets + 1 : pets;
    const joined = { earned, dogs: { a: { pets: total } } };
    expect(store.current()).toMatchObject(joined);
    expect(await db.get(STORE_NAME, key)).toMatchObject(joined);
    expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(prior);
    await store.flush();
    expect((await openSaveStore(key, writer)).current()).toMatchObject(joined);
    step(store, stroke);
    await store.flush();
    expect(store.current()).toMatchObject({ earned, dogs: { a: { pets: total + 1 } } });
    db.close();
  });

  it.each(['off', 'on'])('counts a meal after the opening batch once in the second write with earning %s', async (earning) => {
    const key = `preview:guest:late-meal-${earning}` as const;
    const db = await connectSaveDb(() => undefined);
    if (!db) throw new Error('the test store is not ready');
    const step = createCareWriter();
    const events: Care[] = [{ kind: 'care', dog: 'a', what: 'meal' }];
    const serve = () => step(opening.store, { events, playerCareKinds: earning === 'on' ? events : undefined });
    const commit = deviceDb.commitSave;
    const writes = vi.spyOn(deviceDb, 'commitSave').mockImplementationOnce((db, request) => commit(db, {
      ...request,
      openingChanges: (known) => {
        const batch = request.openingChanges!(known);
        serve();
        return batch;
      },
    }));
    const opening = beginSaveStore(key, { ...writer, writeDelayMs: 60_000, connect: async () => db });
    try {
      serve();
      await opening.ready;
      await opening.store.flush();
      expect(writes).toHaveBeenCalledTimes(2);
      const first = await db.get(STORE_NAME, lastGoodKey(key));
      const second = await db.get(STORE_NAME, key);
      expect(first).toMatchObject({ dogs: { a: { meals: 1 } } });
      expect(second).toMatchObject({ dogs: { a: { meals: 2 } } });
      if (earning === 'on') {
        expect(first).toMatchObject({ earned: 1 });
        expect(second).toMatchObject({ earned: 2 });
      } else {
        expect(first).toMatchObject({ schema: 1 });
        expect(second).toMatchObject({ schema: 1 });
      }
      expect(opening.store.current()).toEqual(second);
      expect((await openSaveStore(key, writer)).current()).toEqual(second);
    } finally {
      writes.mockRestore();
      db.close();
    }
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

  it('retains a full interval of credit on the first successful read', async () => {
    const key = 'preview:guest:first-read';
    const earlier = await openSaveStore(key, writer);
    const stroke = { events: [pet('a')], playerCareKinds: [pet('a')] };
    createCareWriter()(earlier, stroke);
    await earlier.flush();
    let available = false;
    const store = await openSaveStore(key, {
      ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
    });
    const step = createCareWriter();
    play(step, store, 20 * SIM_HZ - 1);
    step(store, stroke);
    expect(store.current()).toMatchObject({ earned: 1, dogs: { a: { pets: 1 } } });
    available = true;
    expect(await store.retryStorage()).toBe(true);
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 2 } } });
    play(step, store, 20 * SIM_HZ - 2);
    step(store, stroke);
    expect(store.current()).toMatchObject({ earned: 2, dogs: { a: { pets: 3 } } });
    step(store, stroke);
    await store.flush();
    expect(store.current()).toMatchObject({ earned: 3, dogs: { a: { pets: 4 } } });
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

  it.each([fresh(), { ...withWallet(fresh()), earned: 7 }])('keeps the full shape $schema copy after each step with earning off', (initial) => {
    const store = openMemoryStore(initial, writer);
    const step = createCareWriter();
    const time = vi.spyOn(Date, 'now').mockReturnValue(writer.now());
    const meal: Care = { kind: 'care', dog: 'b', what: 'meal' };
    try {
      let expected = initial;
      for (const events of [[pet('a')], [], [water, meal], [pet('a'), game], [pet('b')]]) {
        expected = applyEvents(expected, events, writer.now());
        step(store, { events });
        expect(store.current()).toEqual(expected);
      }
    } finally {
      time.mockRestore();
    }
  });

  it('keeps the earlier tally with the switch off', () => {
    const before = { ...withWallet(fresh()), earned: 7 };
    const store = openMemoryStore(before, writer);
    createCareWriter()(store, { events: [pet('a'), game] });
    expect(store.current()).toMatchObject({ earned: 7, dogs: { a: { pets: 1, plays: 1 } } });
  });
});
