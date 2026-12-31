import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM_IDS, type ItemId } from '../game/ids';
import { MAX_OWNED, PIECES } from '../game/items';
import { applyEvents, earn } from '../save/apply';
import { connectSaveDb, lastGoodKey, STORE_NAME, type SaveDb } from '../save/db';
import { parseExportText } from '../save/exportFile';
import { emptySave, MAX_SEEN } from '../save/schema';
import { openSaveStore, type SaveStoreOptions } from '../save/store';
import type { OwnedItem, Save } from '../save/types';
import { withWallet } from '../save/wallet';
import type { ShopOffer, ShopView } from '../ui/types';
import { createSaveSession, type SaveSession } from './saveSession';
import { createShop, type Shop } from './shop';

const writer = { device: 'tablet', build: 'test', now: () => 1000 };
const key = 'main:guest:abc';
const box = { id: 'linen-box', price: PIECES['linen-box'].price } as const;
const book = { id: 'book-stack', price: PIECES['book-stack'].price } as const;
const record = (earned: number, owned: Record<string, OwnedItem> = {}) =>
  ({ ...withWallet(emptySave(writer.device, writer.build, 0)), earned, owned });
const meal = (save: Save): Save => applyEvents(save, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1000);
let db: SaveDb;

async function keep(save: Save, where = key) {
  await db.put(STORE_NAME, save, where);
  await db.put(STORE_NAME, save, lastGoodKey(where as typeof key));
}
const stored = async (where = key) => withWallet(await db.get(STORE_NAME, where) as Save);
const records = async () => JSON.stringify([await db.getAllKeys(STORE_NAME), await db.getAll(STORE_NAME)]);

async function visit(options: Partial<SaveStoreOptions> = {}) {
  const opts = { ...writer, writeDelayMs: 60_000, ...options };
  const session = createSaveSession(await openSaveStore('main', opts), opts);
  return { session, shop: createShop() };
}
const offer = (view: ShopView, piece: { id: ItemId; price: number }): ShopOffer =>
  ({ ...piece, visit: view.visit, owned: view.owned[piece.id] });
const buy = (
  { session, shop }: { session: SaveSession; shop: Shop }, piece: { id: ItemId; price: number } = box, kept = () => {},
) => shop.buy(session, offer(shop.read(session), piece), kept);
const owned = (session: SaveSession) => withWallet(session.active().current()).owned;

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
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

describe('the shop reading', () => {
  it('shows the spendable figure and a count for every piece', async () => {
    await keep(record(5, { 'linen-box': { count: 2, paid: 8 } }));
    const { session, shop } = await visit();
    const view = shop.read(session);
    expect(view.balance).toBe(7);
    expect(view.owned).toEqual({ ...Object.fromEntries(ITEM_IDS.map((id) => [id, 0])), 'linen-box': 2 });
    expect(shop.read(session)).toEqual(view);
  });

  it('starts a new visit for another profile, a sandbox and each sandbox reset, even with equal figures', async () => {
    const { session, shop } = await visit();
    const seen = [shop.read(session).visit];
    const next = () => {
      const { visit: now, balance } = shop.read(session);
      expect(balance).toBe(10);
      expect(seen).not.toContain(now);
      seen.push(now);
      expect(shop.read(session).visit).toBe(now);
    };
    await session.selectPlayer('main', 'one');
    next();
    await session.selectPlayer('main', 'two');
    next();
    await session.selectPlayer('main', 'one');
    next();
    session.enterSandbox();
    next();
    session.resetSandbox();
    next();
  });

  it('notices a profile that was left and chosen again between two readings', async () => {
    const { session, shop } = await visit();
    await session.selectPlayer('main', 'one');
    const { visit: before } = shop.read(session);
    await session.selectPlayer('main', 'two');
    await session.selectPlayer('main', 'one');
    expect(shop.read(session).visit).not.toBe(before);
  });

  it('starts a new visit when the same store returns to another guest', async () => {
    const connect = vi.fn(connectSaveDb);
    const v = await visit({ connect });
    const before = v.shop.read(v.session);
    const first = v.session.real.guestKey('main');
    connect.mock.calls[0]![0]('terminated');
    // The interruption alone keeps the visit and its figure.
    expect(v.shop.read(v.session)).toEqual(before);
    await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
    await keep(record(0), 'main:guest:def');
    const store = v.session.real;
    expect(await store.retryStorage()).toBe(true);
    expect(v.session.real).toBe(store);
    expect([first, store.guestKey('main')]).toEqual([key, 'main:guest:def']);
    expect(v.shop.buy(v.session, offer(before, box), () => {})).toBe(false);
    const after = v.shop.read(v.session);
    expect(after).toEqual({ ...before, visit: after.visit });
    expect(after.visit).not.toBe(before.visit);
    expect(buy(v)).toBe(true);
  });
});

describe('accepting one piece', () => {
  it('adds one copy, takes its price and keeps both on the device at once', async () => {
    await keep(record(0));
    const v = await visit();
    expect(buy(v)).toBe(true);
    expect(v.shop.read(v.session)).toMatchObject({ balance: 6, owned: { 'linen-box': 1 } });
    await v.session.real.flush();
    expect((await stored()).owned).toEqual({ 'linen-box': { count: 1, paid: 4 } });
    const again = await visit();
    expect(again.shop.read(again.session)).toMatchObject({ balance: 6, owned: { 'linen-box': 1 } });
  });

  it('starts the write without waiting for the usual batch', async () => {
    await keep(record(0));
    const v = await visit({ writeDelayMs: 60_000 });
    expect(buy(v)).toBe(true);
    await vi.waitFor(async () => expect((await stored()).owned).toHaveProperty('linen-box'));
  });

  it('takes the same offer once', async () => {
    await keep(record(20));
    const v = await visit();
    const once = offer(v.shop.read(v.session), box);
    expect([v.shop.buy(v.session, once, () => {}), v.shop.buy(v.session, once, () => {})]).toEqual([true, false]);
    expect(owned(v.session)).toEqual({ 'linen-box': { count: 1, paid: 4 } });
  });

  it.each([
    ['another visit', { visit: 99 }],
    ['another price', { price: 3 }],
    ['another count', { owned: 1 }],
    ['an unknown piece', { id: 'later-piece' as ItemId }],
    ['a piece of the original room', { id: 'sofa' as unknown as ItemId, price: 0 }],
    ['an inherited name', { id: 'constructor' as ItemId }],
  ])('changes nothing for %s', async (_, change) => {
    await keep(record(20));
    const v = await visit();
    const before = v.session.active().current();
    const update = vi.spyOn(v.session.active(), 'update');
    expect(v.shop.buy(v.session, { ...offer(v.shop.read(v.session), box), ...change }, () => {})).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(v.session.active().current()).toBe(before);
  });

  it('takes an exact balance and nothing above it', async () => {
    await keep(record(0, { 'low-shelf': { count: 1, paid: 6 } }));
    const v = await visit();
    expect(buy(v)).toBe(true);
    expect(v.shop.read(v.session).balance).toBe(0);
    expect(buy(v, book)).toBe(false);
    expect(owned(v.session)).toEqual({ 'low-shelf': { count: 1, paid: 6 }, 'linen-box': { count: 1, paid: 4 } });
  });

  it('stops at the most copies a home can hold', async () => {
    await keep(record(500, { 'linen-box': { count: MAX_OWNED - 1, paid: 392 } }));
    const v = await visit();
    expect([buy(v), buy(v)]).toEqual([true, false]);
    expect(owned(v.session)).toEqual({ 'linen-box': { count: MAX_OWNED, paid: 396 } });
  });

  it('needs a fresh confirmation once a joined copy changes the count', async () => {
    await keep(record(20));
    const v = await visit();
    const before = offer(v.shop.read(v.session), box);
    expect(v.session.mergeIn(record(20, { 'linen-box': { count: 1, paid: 4 } }))).toBe(true);
    expect(v.shop.buy(v.session, before, () => {})).toBe(false);
    expect(buy(v)).toBe(true);
    expect(owned(v.session)).toEqual({ 'linen-box': { count: 2, paid: 8 } });
  });

  it('stays apart from care recorded beside it', async () => {
    await keep(record(0));
    const v = await visit();
    v.session.active().update((save) => earn(meal(save), ['meal'], 1000));
    expect(buy(v)).toBe(true);
    v.session.active().update((save) => earn(meal(save), ['meal'], 1000));
    await v.session.real.flushDurable();
    expect(await stored()).toMatchObject({
      earned: 2, owned: { 'linen-box': { count: 1, paid: 4 } }, dogs: { 'dog-a': { meals: 2 } },
    });
  });
});

describe('purchases on a shared or interrupted device', () => {
  it('counts one piece from each of two tabs, once each', async () => {
    await keep(record(20));
    const [a, b] = [await visit(), await visit()];
    expect([buy(a), buy(b)]).toEqual([true, true]);
    await a.session.real.flushDurable();
    await b.session.real.flushDurable();
    expect((await stored()).owned).toEqual({ 'linen-box': { count: 2, paid: 8 } });
    expect(b.shop.read(b.session)).toMatchObject({ balance: 22, owned: { 'linen-box': 2 } });
    // The first tab catches up with its next write, and its earlier offer is out of date.
    const old = offer(a.shop.read(a.session), box);
    a.session.active().update(meal);
    await a.session.real.flushDurable();
    expect(a.shop.buy(a.session, old, () => {})).toBe(false);
    expect(a.shop.read(a.session)).toMatchObject({ balance: 22, owned: { 'linen-box': 2 } });
  });

  it('keeps both accepted pieces when two tabs spend the same figure, and shows zero, never less', async () => {
    await keep(record(0, { 'round-weave': { count: 1, paid: 5 } }));
    const [a, b] = [await visit(), await visit()];
    expect([buy(a), buy(b, book)]).toEqual([true, true]);
    await a.session.real.flushDurable();
    await b.session.real.flushDurable();
    expect((await stored()).owned).toEqual({
      'round-weave': { count: 1, paid: 5 }, 'linen-box': { count: 1, paid: 4 }, 'book-stack': { count: 1, paid: 3 },
    });
    expect(b.shop.read(b.session).balance).toBe(0);
    expect(buy(b, { id: 'round-weave', price: 2 })).toBe(false);
  });

  it.each(['current', 'backup'] as const)('keeps one copy through an interruption at the %s reply and a retry', async (turn) => {
    await keep(record(0));
    const v = await visit();
    const original = IDBObjectStore.prototype.put;
    const where = turn === 'current' ? key : lastGoodKey(key);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, at) {
      const request = original.call(this, value, at);
      if (at === where) request.addEventListener('success', () => this.transaction.abort());
      return request;
    });
    const before = await records();
    expect(buy(v)).toBe(true);
    await vi.waitFor(() => expect(v.session.real.writeFailed.peek()).toBe(true));
    put.mockRestore();
    expect(await records()).toBe(before);
    expect(v.shop.read(v.session)).toMatchObject({ balance: 6, owned: { 'linen-box': 1 } });
    // A second piece joins the same retry instead of bypassing its delay.
    const flush = vi.spyOn(v.session.real, 'flush');
    const kept = vi.fn();
    expect(buy(v, book, kept)).toBe(true);
    expect(flush).not.toHaveBeenCalled();
    // With a retry already in line it answers at once, and not again when the retry stores the piece.
    expect(kept).toHaveBeenCalledOnce();
    expect(await v.session.real.retryStorage()).toBe(true);
    expect(kept).toHaveBeenCalledOnce();
    expect((await stored()).owned).toEqual({ 'linen-box': { count: 1, paid: 4 }, 'book-stack': { count: 1, paid: 3 } });
  });

  it('buys through an ordinary interruption after a complete read, and stores it once on return', async () => {
    await keep(record(0));
    const connect = vi.fn(connectSaveDb);
    const v = await visit({ connect });
    connect.mock.calls[0]![0]('terminated');
    expect(buy(v)).toBe(true);
    expect(v.session.real.hasUnsavedChanges.peek()).toBe(true);
    expect(await v.session.real.retryStorage()).toBe(true);
    expect((await stored()).owned).toEqual({ 'linen-box': { count: 1, paid: 4 } });
    expect(v.shop.read(v.session)).toMatchObject({ balance: 6, owned: { 'linen-box': 1 } });
  });

  it('keeps an accepted piece in its own visit when another guest is current, and takes no more', async () => {
    await keep(record(30, { 'linen-box': { count: 3, paid: 12 } }));
    const connect = vi.fn(connectSaveDb);
    const v = await visit({ connect });
    connect.mock.calls[0]![0]('terminated');
    expect(buy(v)).toBe(true);
    await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
    await keep(record(0), 'main:guest:def');
    const before = await records();
    expect(await v.session.real.retryStorage()).toBe(false);
    expect(v.session.real.unavailableReason.peek()).toBe('separate');
    const file = parseExportText(await v.session.real.exportBlob().text());
    expect(file && withWallet(file)).toMatchObject({ earned: 0, owned: { 'linen-box': { count: 1, paid: 4 } } });
    expect(v.shop.read(v.session).balance).toBeNull();
    expect(buy(v)).toBe(false);
    expect(await records()).toBe(before);
  });
});

describe('when a piece counts as kept', () => {
  it('waits until the device holds it', async () => {
    await keep(record(0));
    const v = await visit();
    const kept = vi.fn();
    expect(buy(v, box, kept)).toBe(true);
    expect(v.shop.read(v.session).owned['linen-box']).toBe(1);
    while (!kept.mock.calls.length) {
      expect(v.session.real.hasUnsavedChanges.peek()).toBe(true);
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect((await stored()).owned).toEqual({ 'linen-box': { count: 1, paid: 4 } });
    expect(kept).toHaveBeenCalledOnce();
  });

  it('waits through an interrupted write for the retry that stores it', async () => {
    await keep(record(0));
    const v = await visit();
    const original = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, at) {
      const request = original.call(this, value, at);
      request.addEventListener('success', () => { try { this.transaction.abort(); } catch { /* Already over. */ } });
      return request;
    });
    const kept = vi.fn();
    expect(buy(v, box, kept)).toBe(true);
    await vi.waitFor(() => expect(v.session.real.writeFailed.peek()).toBe(true));
    expect(kept).not.toHaveBeenCalled();
    put.mockRestore();
    expect(await v.session.real.retryStorage()).toBe(true);
    expect(kept).toHaveBeenCalledOnce();
    expect((await stored()).owned).toEqual({ 'linen-box': { count: 1, paid: 4 } });
  });

  it('answers at once, and once, in a visit that is not reaching the device', async () => {
    await keep(record(0));
    const connect = vi.fn(connectSaveDb);
    const v = await visit({ connect });
    connect.mock.calls[0]![0]('terminated');
    const kept = vi.fn();
    expect(buy(v, box, kept)).toBe(true);
    expect(kept).toHaveBeenCalledOnce();
    expect(await v.session.real.retryStorage()).toBe(true);
    expect(kept).toHaveBeenCalledOnce();
    v.session.enterSandbox();
    expect(buy(v, book, kept)).toBe(true);
    expect(kept).toHaveBeenCalledTimes(2);
  });

  it('says nothing once another guest is current before the write', async () => {
    await keep(record(0));
    const v = await visit();
    await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
    await keep(record(0), 'main:guest:def');
    const before = await records();
    const kept = vi.fn();
    expect(buy(v, box, kept)).toBe(true);
    await vi.waitFor(() => expect(v.session.real.unavailableReason.peek()).toBe('separate'));
    await v.session.real.flush();
    expect(kept).not.toHaveBeenCalled();
    expect(owned(v.session)).toEqual({ 'linen-box': { count: 1, paid: 4 } });
    expect(await records()).toBe(before);
  });

  it('says nothing for an offer that is not taken', async () => {
    await keep(record(0));
    const v = await visit();
    const kept = vi.fn();
    expect(v.shop.buy(v.session, { ...offer(v.shop.read(v.session), box), owned: 1 }, kept)).toBe(false);
    await v.session.real.flush();
    expect(kept).not.toHaveBeenCalled();
  });
});

describe('while the record is not ready', () => {
  const full = { ...emptySave(writer.device, writer.build, 0), seen: Array.from({ length: MAX_SEEN }, (_, i) => 'hint.' + i).sort() };

  async function refuses(v: Awaited<ReturnType<typeof visit>>) {
    const before = owned(v.session);
    expect(v.shop.read(v.session).balance).toBeNull();
    for (const piece of [box, book]) expect(buy(v, piece)).toBe(false);
    expect(owned(v.session)).toEqual(before);
  }

  it('waits for the first complete read, then sells', async () => {
    await keep(record(0));
    const v = await visit({ connect: vi.fn(connectSaveDb).mockResolvedValueOnce(null) });
    await refuses(v);
    v.session.enterSandbox();
    await refuses(v);
    expect(await v.session.real.retryStorage()).toBe(true);
    // A sandbox started before the read stays on hold until a reset.
    await refuses(v);
    v.session.resetSandbox();
    expect(buy(v)).toBe(true);
    expect((await stored()).owned).toEqual({});
  });

  it('declines while a returning guest or a delayed first read is still opening', async () => {
    await keep(record(0));
    const connect = vi.fn(connectSaveDb);
    const v = await visit({ connect });
    connect.mock.calls[0]![0]('terminated');
    v.session.active().update(meal);
    connect.mockResolvedValueOnce(null);
    await v.session.real.resumeGuest('main');
    await refuses(v);
    expect(await v.session.real.retryStorage()).toBe(true);
    expect(buy(v)).toBe(true);
  });

  it('declines through a capacity hold and keeps the piece accepted before it', async () => {
    const first = { ...record(0), seen: ['hint.meal'] };
    await keep(first);
    const v = await visit({ writeDelayMs: 60_000 });
    await keep({ ...full, seen: full.seen });
    await db.put(STORE_NAME, first, lastGoodKey(key));
    expect(buy(v)).toBe(true);
    await vi.waitFor(() => expect(v.session.real.syncHold()).toBe('capacity'));
    await refuses(v);
    await keep(first);
    expect(await v.session.real.retryStorage()).toBe(true);
    expect((await stored()).owned).toEqual({ 'linen-box': { count: 1, paid: 4 } });
  });

  it('declines beside a newer record and leaves that record whole', async () => {
    await keep(record(0));
    const v = await visit();
    await db.put(STORE_NAME, { ...record(0), schema: 9 }, key);
    const before = await records();
    v.session.active().update(meal);
    await v.session.real.flush();
    expect(v.session.real.unavailableReason.peek()).toBe('newer');
    await refuses(v);
    expect(await records()).toBe(before);
  });
});
