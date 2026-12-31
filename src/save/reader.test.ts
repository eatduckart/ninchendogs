import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOOD_IDS } from '../game/ids';
import { MAX_OWNED, MAX_PLACED } from '../game/items';
import { createSaveSession, playerKey, watchSaveProgress } from '../shell/saveSession';
import { applyEvents, chooseOutfit, markSeen } from './apply';
import * as deviceDb from './db';
import { connectSaveDb, lastGoodKey, STORE_NAME, type SaveDb } from './db';
import { EXPORT_APP, exportText, parseExportText } from './exportFile';
import { mergeSaves } from './merge';
import { emptySave, MAX_DOGS, MAX_SEEN, parseSave } from './schema';
import { beginSaveStore, openSaveStore, type SaveStore } from './store';
import { createCloudSync, reconcileCloud, type CloudSaves } from './sync';
import { SAVE_SCHEMA, WALLET_SCHEMA, type Save, type SaveV2 } from './types';
import { spendable, withWallet } from './wallet';

const writer = { device: 'device-1', build: 'build-1', now: () => 900 };
const meal = (s: Save) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 700);
const start = emptySave('device-2', 'build-2', 100);
const earlier = markSeen(chooseOutfit(meal(start), 'dog-a', 'scarf', 600), 'hint.call');
const care: Save = {
  ...markSeen(meal(meal(start)), 'hint.feed'), schema: SAVE_SCHEMA, rev: 8, householdId: 'home-1',
  pantry: { [FOOD_IDS[0]]: 5 },
};
const piece = { piece: 'linen-box', copy: 2, cell: { x: 1, z: -1 }, turns: 3 } as const;
const plan = { chosenAt: 800, placed: [piece] };
const wallet: SaveV2 = {
  ...care, schema: WALLET_SCHEMA, earned: 12, owned: { 'linen-box': { count: 2, paid: 8 } }, placement: plan,
};
const later = {
  ...wallet, owned: { 'future-box': { count: 2, paid: 10 } },
  placement: { ...plan, placed: [{ ...piece, piece: 'future-box' }] },
};
const guest = 'main:guest:abc';
let db: SaveDb;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const connection = await connectSaveDb(() => undefined);
  if (!connection) throw new Error('the test database did not open');
  db = connection;
  await db.put(STORE_NAME, guest, 'main:current-guest');
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

async function copies(main: unknown, backup?: unknown) {
  if (main !== undefined) await db.put(STORE_NAME, main, guest);
  if (backup !== undefined) await db.put(STORE_NAME, backup, lastGoodKey(guest));
  return originals();
}

async function originals() {
  return JSON.stringify([await db.getAllKeys(STORE_NAME), await db.getAll(STORE_NAME)]);
}

async function visibleCopy(store: SaveStore, expected: Save) {
  const text = await store.exportBlob().text();
  expect(store.current()).toEqual(expected);
  expect(parseExportText(text)).toEqual(expected);
  expect(JSON.parse(text)).toMatchObject({ schema: expected.schema });
  if (expected.schema === SAVE_SCHEMA) expect(text).not.toMatch(/"(earned|owned|placement)":/);
  return text;
}

function progress(actual: Save, expected: Save) {
  const { rev: _rev, device: _device, build: _build, updatedAt: _updated, ...fields } = expected;
  expect(actual).toMatchObject(fields);
  expect(actual.dogs).toEqual(expected.dogs);
  expect(actual.pantry).toEqual(expected.pantry);
  if (expected.schema === WALLET_SCHEMA && actual.schema === WALLET_SCHEMA) {
    expect(actual.owned).toEqual(expected.owned);
    expect(actual.placement).toEqual(expected.placement);
  }
}

it.each(['main', 'preview'] as const)('writes Care in shape 1 and keeps a populated import in %s', async (slot) => {
  const store = await openSaveStore(slot, writer);
  store.update(meal);
  await store.flush();
  const key = store.guestKey(slot)!;
  expect(await db.get(STORE_NAME, key)).toMatchObject({ schema: SAVE_SCHEMA });
  expect(await store.importText(exportText(wallet, 990))).toBe(true);
  const imported = { schema: WALLET_SCHEMA, earned: wallet.earned, owned: wallet.owned, placement: plan };
  expect(await db.get(STORE_NAME, key)).toMatchObject(imported);
  store.update(meal);
  await store.flush();
  expect(await db.get(STORE_NAME, key)).toMatchObject(imported);
  expect(await db.get(STORE_NAME, lastGoodKey(key))).toMatchObject(imported);
});

describe.each([care, wallet])('a readable copy of shape $schema', (source) => {
  const other = source.schema === WALLET_SCHEMA ? { ...wallet, ...earlier, schema: WALLET_SCHEMA } : earlier;
  it.each([
    ['main', source, earlier],
    ['backup', earlier, source],
    ['two records', source, other],
    ['only the main copy', source.schema === WALLET_SCHEMA ? { ...source, placement: null } : source, undefined],
    ['only the backup', undefined, source.schema === WALLET_SCHEMA ? { ...source, placement: { ...plan, placed: [] } } : source],
  ] as const)('keeps the complete progress from %s across care, file and reload', async (_, main, backup) => {
    const expected = main && backup ? mergeSaves(main, backup) : (main ?? backup)!;
    await copies(main, backup);
    const store = await openSaveStore('main', writer);
    expect(store.status.value).toBe('saved');
    expect(store.guestKey('main')).toBe(guest);
    progress(store.current(), expected);
    const first = store.current();
    const initial = await visibleCopy(store, first);
    expect(JSON.parse(initial).schema).toBe(source.schema);
    store.update(meal);
    expect(await store.flushDurable()).toEqual({ ok: true });
    const saved = store.current();
    progress(saved, meal(expected));
    expect(await db.get(STORE_NAME, guest)).toEqual(saved);
    expect(await db.get(STORE_NAME, lastGoodKey(guest))).toEqual(first);
    const file = await visibleCopy(store, saved);
    expect((await openSaveStore('main', writer)).current()).toEqual(saved);

    const target = await openSaveStore('preview', writer);
    target.update((s) => markSeen(s, 'hint.water'));
    await target.flush();
    const wanted = mergeSaves(target.current(), saved);
    expect(await target.importText(file)).toBe(true);
    const once = target.current();
    progress(once, wanted);
    expect(await target.importText(file)).toBe(true);
    expect((await openSaveStore('preview', writer)).current()).toEqual(once);
  });

  it('includes care during opening and imports only a matching file', async () => {
    await copies(source, earlier);
    const { store, ready } = beginSaveStore('main', writer);
    store.update(meal);
    const accepted = store.current();
    await ready;
    const expected = mergeSaves(meal(mergeSaves(source, earlier)), accepted);
    progress(store.current(), expected);
    expect(parseSave(source)).toEqual(source);
    for (const schema of [SAVE_SCHEMA, WALLET_SCHEMA, 3]) {
      const text = JSON.stringify({ app: EXPORT_APP, schema, exportedAt: 'now', save: source });
      expect(await store.importText(text)).toBe(schema === source.schema);
    }
    progress((await openSaveStore('main', writer)).current(), expected);
  });

  it.each(['main', 'backup'] as const)('keeps the readable part beside a future %s', async (which) => {
    const future = { schema: 3 };
    const before = await (which === 'main' ? copies(future, source) : copies(source, later));
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('newer');
    expect(store.guestKey('main')).toBeNull();
    await visibleCopy(store, source);
    store.update(meal);
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'newer' });
    expect(await store.retryStorage()).toBe(false);
    await visibleCopy(store, meal(source));
    expect(await originals()).toBe(before);
  });

  it('replays the pending visit once when a later copy arrives during play', async () => {
    await copies(earlier, earlier);
    const store = await openSaveStore('main', writer);
    const before = await copies(later, source);
    store.update(meal);
    await store.flush();
    expect(store.unavailableReason.value).toBe('newer');
    await visibleCopy(store, meal(mergeSaves(earlier, source)));
    expect(await originals()).toBe(before);
  });

  it('keeps the active guest apart from a player, a second guest, the other slot and the sandbox', async () => {
    const player = playerKey('main', 'player-a');
    const profile = markSeen(source, 'hint.pet');
    await db.put(STORE_NAME, profile, player);
    await db.put(STORE_NAME, later, lastGoodKey(player));
    await db.put(STORE_NAME, source, 'main:guest:def');
    await db.put(STORE_NAME, source, 'preview');
    const before = await copies(other, later);
    const session = createSaveSession(await openSaveStore('main', writer), writer);
    await visibleCopy(session.real, other);
    await session.selectPlayer('main', 'player-a');
    session.enterSandbox();
    session.active().update(meal);
    await visibleCopy(session.real, profile);
    await session.selectPlayer('main', null);
    await visibleCopy(session.real, other);
    expect(await originals()).toBe(before);
  });
});

it.each([false, true])('keeps an online piece and Care through a slow first read, local edit %s', async (edit) => {
  const guestStore = await openSaveStore('main', writer);
  const player = playerKey('main', 'player-a');
  let resume!: () => void;
  const waiting = new Promise<void>((resolve) => { resume = resolve; });
  const session = createSaveSession(guestStore, {
    ...writer, connect: async (closed) => { await waiting; return connectSaveDb(closed); },
  });
  const exchange = vi.fn<CloudSaves['exchange']>(async (_slot, decide) => { decide(wallet); });
  const onPulled = vi.fn();
  const sync = createCloudSync({
    slot: 'main', writer, session, cloud: { exchange, removeSlots: vi.fn() }, onPulled,
    setTimeout: vi.fn(), clearTimeout: vi.fn(),
  });
  const expected = edit ? markSeen(wallet, 'hint.local') : wallet;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const selected = session.selectPlayer('main', 'player-a');
    await vi.advanceTimersByTimeAsync(8_001);
    await selected;
    expect(session.real.status.value).toBe('opening');
    if (edit) session.real.update((save) => markSeen(save, 'hint.local'));
    await sync.run('sign-in');
    expect(exchange).toHaveBeenCalledOnce();
    expect(sync.state.value).toBe('synced');
    progress(session.real.current(), expected);
    expect(session.real.walletBalance()).toBeNull();
    expect(onPulled).toHaveBeenCalledOnce();
    expect(sync.last.value?.result).toBe(edit ? 'pushed-and-pulled' : 'pulled');
  } finally {
    vi.useRealTimers();
    resume();
    await sync.stop();
    await session.real.flushDurable();
  }
  expect(session.real.status.value).toBe('saved');
  expect(session.real.walletBalance()).toBe(14);
  progress(session.real.current(), expected);
  progress(await db.get(STORE_NAME, player) as Save, expected);
  progress(await db.get(STORE_NAME, lastGoodKey(player)) as Save, expected);
  expect(guestStore.current().schema).toBe(SAVE_SCHEMA);
});

it.each(['main', 'preview'] as const)('joins an arriving online copy while reopening %s', async (slot) => {
  const guestStore = await openSaveStore(slot, writer);
  const player = playerKey(slot, 'player-a');
  let resume!: () => void;
  const waiting = new Promise<void>((resolve) => { resume = resolve; });
  const connect = vi.fn<typeof connectSaveDb>(async (closed) => { await waiting; return connectSaveDb(closed); })
    .mockResolvedValueOnce(null);
  const session = createSaveSession(guestStore, { ...writer, connect });
  await session.selectPlayer(slot, 'player-a');
  session.real.update((save) => markSeen(save, 'hint.local'));
  const exchange = vi.fn<CloudSaves['exchange']>(async (_slot, decide) => { decide(wallet); });
  const sync = createCloudSync({
    slot, writer, session, cloud: { exchange, removeSlots: vi.fn() }, onPulled: vi.fn(),
    setTimeout: vi.fn(), clearTimeout: vi.fn(),
  });
  const retry = session.real.retryStorage();
  const expected = markSeen(wallet, 'hint.local');
  try {
    expect(session.real.status.value).toBe('opening');
    await sync.run('sign-in');
    expect(exchange).toHaveBeenCalledOnce();
    expect(sync.last.value?.result).toBe('pushed-and-pulled');
    expect(session.real.walletBalance()).toBeNull();
    progress(session.real.current(), expected);
  } finally {
    resume();
    await sync.stop();
    await retry;
  }
  expect(await retry).toBe(true);
  expect(session.real.walletBalance()).toBe(14);
  progress(session.real.current(), expected);
  progress(await db.get(STORE_NAME, player) as Save, expected);
  progress(await db.get(STORE_NAME, lastGoodKey(player)) as Save, expected);
});

describe('one whole device copy when a join needs more room', () => {
  const history = Array.from({ length: MAX_SEEN }, (_, i) => 'hint.' + i).sort();
  const full = { ...earlier, seen: history };
  const fullWallet = { ...wallet, seen: history };
  const fullRoster = Object.fromEntries(Array.from({ length: MAX_DOGS }, (_, i) => ['guest-' + i, care.dogs['dog-a']]));
  it.each([
    ['current main', full, wallet, full],
    ['current backup', wallet, full, full],
    ['two wallet records', fullWallet, wallet, fullWallet],
    ['full roster', { ...wallet, dogs: fullRoster }, earlier, earlier],
  ] as const)('shows and exports a complete copy from %s', async (_, main, backup, expected) => {
    const before = await copies(main, backup);
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('unavailable');
    expect(store.guestKey('main')).toBeNull();
    await visibleCopy(store, expected);
    expect(await store.retryStorage()).toBe(false);
    await visibleCopy(store, expected);
    expect(await originals()).toBe(before);
  });

  it('keeps both originals when the preferred copy has the smaller wallet', async () => {
    const smaller = { ...fullWallet, earned: 1 };
    const before = await copies(smaller, wallet);
    const store = await openSaveStore('main', writer);
    await visibleCopy(store, smaller);
    expect([spendable(store.current()), spendable(wallet)]).toEqual([3, 14]);
    expect(await originals()).toBe(before);
  });

  const addBook = (save: Save): Save => {
    const current = withWallet(save);
    const book = current.owned['book-stack'];
    if (book?.count === MAX_OWNED) return save;
    return {
      ...current, owned: {
        ...current.owned, 'book-stack': { count: (book?.count ?? 0) + 1, paid: (book?.paid ?? 0) + 3 },
      },
    };
  };

  describe.each(['main', 'preview'] as const)('a complete read in %s', (slot) => {
    const key = `${slot}:guest:abc` as const;
    beforeEach(async () => {
      await db.put(STORE_NAME, key, slot + ':current-guest');
      await db.put(STORE_NAME, wallet, key);
      await db.put(STORE_NAME, wallet, lastGoodKey(key));
    });

    it('keeps care but waits for a complete record and a fresh sandbox', async () => {
      const before = await originals();
      const connect = vi.fn(connectSaveDb).mockResolvedValueOnce(null);
      const real = await openSaveStore(slot, { ...writer, connect });
      const session = createSaveSession(real, writer);
      expect(real.status.value).toBe('unavailable');
      session.enterSandbox();
      const held = session.active();
      real.update(meal);
      real.update(addBook);
      held.update(addBook);
      expect(real.walletBalance()).toBeNull();
      expect(held.walletBalance()).toBeNull();
      expect(held.current().schema).toBe(SAVE_SCHEMA);
      await visibleCopy(real, meal(emptySave(writer.device, writer.build, writer.now())));
      expect(await originals()).toBe(before);
      expect(await real.retryStorage()).toBe(true);
      progress(real.current(), meal(wallet));
      expect(real.walletBalance()).toBe(14);
      expect(held.walletBalance()).toBeNull();
      session.resetSandbox();
      expect(held.walletBalance()).toBeNull();
      expect(session.active().walletBalance()).toBe(14);
      progress(session.active().current(), meal(wallet));
    });

    it.each([
      ['begin', 'saving'], ['reset', 'saving'], ['begin', 'unsaved'], ['reset', 'unsaved'],
    ])('holds the sandbox on %s while a returning guest is %s', async (action, status) => {
      const real = await openSaveStore(slot, writer);
      const session = createSaveSession(real, writer);
      expect(real.walletBalance()).toBe(14);
      const { put } = IDBObjectStore.prototype;
      const writes = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, where) {
        const request = put.call(this, value, where);
        if (where === key) request.addEventListener('success', () => this.transaction.abort());
        return request;
      });
      try {
        real.update(meal);
        await session.selectPlayer(slot, 'player-a');
        await real.flush();
        expect(real.writeFailed.peek()).toBe(true);
        if (action === 'reset') session.enterSandbox();
        const returning = session.selectPlayer(slot, null);
        // The queued transaction starts in a microtask. Its reply comes in a later task.
        if (status === 'saving') await Promise.resolve();
        else await returning;
        expect(real.status.peek()).toBe(status);
        expect(real.walletBalance()).toBeNull();
        if (action === 'reset') session.resetSandbox();
        else session.enterSandbox();
        expect(session.active().walletBalance()).toBeNull();
        await returning;
        expect(await db.get(STORE_NAME, key)).toEqual(wallet);
        expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(wallet);
      } finally {
        writes.mockRestore();
      }
      const held = session.active();
      expect(await real.retryStorage()).toBe(true);
      progress(real.current(), meal(wallet));
      expect(real.walletBalance()).toBe(14);
      expect(held.walletBalance()).toBeNull();
      const saved = await originals();
      const before = held.current();
      held.update(addBook);
      held.update(meal);
      expect(held.current()).toEqual(meal(before));
      session.resetSandbox();
      expect(held.walletBalance()).toBeNull();
      expect(session.active().walletBalance()).toBe(14);
      session.active().update(addBook);
      expect(session.active().walletBalance()).toBe(11);
      expect(await originals()).toBe(saved);
    });

    it('restores only the last complete guest and pending care after storage is cleared during a hold', async () => {
      const first = { ...wallet, seen: [] };
      await db.put(STORE_NAME, first, key);
      await db.put(STORE_NAME, first, lastGoodKey(key));
      const store = await openSaveStore(slot, writer);
      await db.put(STORE_NAME, full, key);
      await db.put(STORE_NAME, wallet, lastGoodKey(key));
      store.update(meal);
      await store.flush();
      expect(store.syncHold()).toBe('capacity');
      expect(store.walletBalance()).toBeNull();
      expect(store.current().seen).toEqual(history);
      await db.clear(STORE_NAME);
      expect(await store.retryStorage()).toBe(true);
      expect(store.guestKey(slot)).toBeNull();
      expect(await db.get(STORE_NAME, slot + ':current-guest')).toBe('local-only');
      expect(store.hasUnsavedChanges.peek()).toBe(false);
      expect(store.walletBalance()).toBe(14);
      progress(store.current(), meal(first));
      progress(await db.get(STORE_NAME, lastGoodKey(slot)) as Save, meal(first));
      progress((await openSaveStore(slot, writer)).current(), meal(first));
    });

    it.each([false, true])('keeps a different guest apart through a hold, storage cleared %s', async (clear) => {
      const connect = vi.fn(connectSaveDb);
      const store = await openSaveStore(slot, { ...writer, connect });
      connect.mock.calls[0]![0]('terminated');
      const other = `${slot}:guest:def` as const;
      await db.put(STORE_NAME, other, slot + ':current-guest');
      await db.put(STORE_NAME, full, other);
      await db.put(STORE_NAME, wallet, lastGoodKey(other));
      const before = await originals();
      expect(await store.retryStorage()).toBe(false);
      expect(store.syncHold()).toBe('capacity');
      expect(store.walletBalance()).toBeNull();
      expect(store.guestKey(slot)).toBeNull();
      await visibleCopy(store, full);
      expect(await originals()).toBe(before);
      store.update(meal);
      if (clear) await db.clear(STORE_NAME);
      const retry = vi.spyOn(deviceDb, 'commitSave');
      expect(await store.retryStorage()).toBe(false);
      expect(retry.mock.calls[0]![1].base).toBeNull();
      expect(store.unavailableReason.peek()).toBe('separate');
      expect(store.walletBalance()).toBeNull();
      await visibleCopy(store, meal(emptySave(writer.device, writer.build, writer.now())));
      if (clear) {
        expect(await db.get(STORE_NAME, slot)).toBeUndefined();
        expect(await db.get(STORE_NAME, lastGoodKey(slot))).toBeUndefined();
      } else expect(await originals()).toBe(before);
    });

    it('keeps the whole displayed copy when a late edit needs more room on retry', async () => {
      const preferred = meal(care);
      await db.put(STORE_NAME, preferred, key);
      await db.put(STORE_NAME, fullWallet, lastGoodKey(key));
      const store = await openSaveStore(slot, writer);
      expect(store.syncHold()).toBe('capacity');
      expect(store.hasUnsavedChanges.peek()).toBe(false);
      await visibleCopy(store, preferred);
      store.update(meal);
      await db.put(STORE_NAME, fullWallet, key);
      const commit = deviceDb.commitSave;
      vi.spyOn(deviceDb, 'commitSave').mockImplementationOnce(async (connection, request) => {
        const result = await commit(connection, request);
        store.update((s) => markSeen(meal(s), 'hint.call'));
        return result;
      });
      expect(await store.retryStorage()).toBe(false);
      const shown = markSeen(meal(meal(preferred)), 'hint.call');
      await visibleCopy(store, shown);
      progress(await db.get(STORE_NAME, key) as Save, meal(fullWallet));
      expect(await db.get(STORE_NAME, lastGoodKey(key))).toEqual(fullWallet);
      const after = await originals();
      expect(await store.retryStorage()).toBe(false);
      expect(store.syncHold()).toBe('capacity');
      expect(store.walletBalance()).toBeNull();
      await visibleCopy(store, shown);
      expect(await originals()).toBe(after);
    });

    it('reports a copy that cannot join the whole visit', async () => {
      const store = await openSaveStore(slot, writer);
      const session = createSaveSession(store, writer);
      const before = await originals();
      expect(session.mergeIn(full)).toBe(false);
      expect(console.warn).toHaveBeenCalledWith('save: the complete copy needs more room to join this visit');
      progress(store.current(), wallet);
      expect(await originals()).toBe(before);
    });

    it('keeps the accepted payment and next meal when two visits reach the piece limit', async () => {
      const first = {
        ...wallet, earned: 350, owned: { ...wallet.owned, 'book-stack': { count: MAX_OWNED - 1, paid: 294 } },
      };
      expect(parseSave(first)).toEqual(first);
      await db.put(STORE_NAME, first, key);
      await db.put(STORE_NAME, first, lastGoodKey(key));
      const a = await openSaveStore(slot, writer);
      const b = await openSaveStore(slot, writer);
      a.update(addBook);
      await a.flush();
      b.update(addBook);
      b.update(meal);
      await b.flush();
      expect(b.hasUnsavedChanges.peek()).toBe(false);
      const saved = (await openSaveStore(slot, writer)).current();
      expect(saved).toMatchObject({ owned: { 'book-stack': { count: MAX_OWNED, paid: 297 } } });
      progress(saved, meal(addBook(first)));
      progress(await db.get(STORE_NAME, lastGoodKey(key)) as Save, addBook(first));
    });

    it('keeps a completed balance through an interruption but withholds it on guest return', async () => {
      const connect = vi.fn(connectSaveDb);
      const real = await openSaveStore(slot, { ...writer, connect });
      expect(real.walletBalance()).toBe(14);
      connect.mock.calls[0]![0]('terminated');
      expect(real.status.value).toBe('unavailable');
      expect(real.walletBalance()).toBe(14);
      real.update(meal);
      connect.mockResolvedValueOnce(null);
      await real.resumeGuest(slot);
      expect(real.walletBalance()).toBeNull();
      real.update(addBook);
      expect(real.current().schema).toBe(SAVE_SCHEMA);
      expect(real.current().dogs['dog-a']?.meals).toBe(1);
      expect(await real.retryStorage()).toBe(true);
      progress(real.current(), meal(wallet));
      expect(real.walletBalance()).toBe(14);
    });
  });

  it.each([full, { ...fullWallet, earned: 1 }])(
    'holds purchases on a display copy of shape $schema while counting care immediately', async (preferred) => {
      const before = await copies(preferred, wallet);
      const store = await openSaveStore('main', writer);
      store.update(addBook);
      expect(withWallet(store.current()).owned['book-stack']).toBeUndefined();
      store.update(meal);
      await visibleCopy(store, meal(preferred));
      expect(store.walletBalance()).toBeNull();
      expect(await store.retryStorage()).toBe(false);
      const accepted = meal(emptySave(writer.device, writer.build, writer.now()));
      await visibleCopy(store, mergeSaves(meal(preferred), accepted));
      expect(await originals()).toBe(before);

      await copies(wallet, wallet);
      expect(await store.retryStorage()).toBe(true);
      progress(store.current(), meal(wallet));
      expect(store.walletBalance()).toBe(14);
      progress((await openSaveStore('main', writer)).current(), meal(wallet));
    },
  );

  it('withdraws the figure mid-visit but keeps an accepted purchase through the hold', async () => {
    const first = { ...wallet, seen: ['hint.0'] };
    await copies(first, first);
    const store = await openSaveStore('main', writer);
    expect(store.walletBalance()).toBe(14);
    store.update(addBook);
    expect(store.walletBalance()).toBe(11);
    const before = await copies({ ...fullWallet, earned: 1 }, wallet);
    await store.flush();
    expect(store.walletBalance()).toBeNull();
    expect(store.hasUnsavedChanges.value).toBe(true);
    store.update(addBook);
    const file = parseExportText(await store.exportBlob().text());
    expect(file).toMatchObject({ owned: { 'book-stack': { count: 1, paid: 3 } } });
    expect(await store.retryStorage()).toBe(false);
    expect(store.walletBalance()).toBeNull();
    expect(await originals()).toBe(before);

    await copies(first, first);
    expect(await store.retryStorage()).toBe(true);
    expect(store.walletBalance()).toBe(11);
    expect(store.hasUnsavedChanges.value).toBe(false);
    progress(store.current(), addBook(first));
    progress((await openSaveStore('main', writer)).current(), addBook(first));
  });

  describe('the sandbox follows a held source', () => {
    const small = { ...fullWallet, earned: 1 };
    const first = { ...wallet, seen: [] };
    const book = addBook(meal(first));

    function checkPlay(store: SaveStore) {
      const prior = store.current();
      store.update(addBook);
      store.update(meal);
      expect(store.current()).toEqual(meal(prior));
      expect(store.walletBalance()).toBeNull();
    }

    it.each([false, true])('keeps a separate visit on its own with an earlier hold set to %s', async (held) => {
      await copies(held ? small : first, held ? wallet : first);
      const real = await openSaveStore('main', writer);
      expect(real.walletBalance()).toBe(held ? null : 14);
      if (held) real.update(meal);
      await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
      await db.put(STORE_NAME, first, 'main:guest:def');
      const before = await originals();
      if (held) expect(await real.retryStorage()).toBe(false);
      else {
        real.update(meal);
        await real.flush();
      }
      expect(real.unavailableReason.value).toBe('separate');
      expect(real.walletBalance()).toBeNull();
      real.update(addBook);
      const own = meal(emptySave(writer.device, writer.build, writer.now()));
      await visibleCopy(real, own);
      const visit = createSaveSession(real, writer);
      visit.enterSandbox();
      checkPlay(visit.active());
      visit.resetSandbox();
      expect(visit.active().walletBalance()).toBeNull();
      await visibleCopy(real, own);
      expect(await originals()).toBe(before);
    });

    it('allows the fresh record after a browser clear, keeping the earlier sandbox on hold', async () => {
      await copies(small, wallet);
      const real = await openSaveStore('main', writer);
      const session = createSaveSession(real, writer);
      session.enterSandbox();
      const earlierSandbox = session.active();
      real.update(meal);
      await db.delete(STORE_NAME, 'main:current-guest');
      await db.delete(STORE_NAME, guest);
      await db.delete(STORE_NAME, lastGoodKey(guest));
      expect(await real.retryStorage()).toBe(true);
      expect(real.walletBalance()).toBe(10);
      expect(real.current().dogs).toEqual(meal(start).dogs);
      expect(earlierSandbox.walletBalance()).toBeNull();
      const after = await originals();
      session.resetSandbox();
      expect(session.active().walletBalance()).toBe(10);
      checkPlay(earlierSandbox);
      expect(await originals()).toBe(after);
      expect((await openSaveStore('main', writer)).current()).toEqual(real.current());
    });

    it.each([false, true])('holds a sandbox begun during the first read, returning %s', async (returning) => {
      const before = await copies(returning ? first : start, returning ? first : start);
      const { store, ready } = beginSaveStore('main', writer);
      const session = createSaveSession(store, writer);
      session.enterSandbox();
      const initial = session.active();
      checkPlay(initial);
      await ready;
      const expected = returning ? 14 : 10;
      expect(store.walletBalance()).toBe(expected);
      checkPlay(initial);
      session.resetSandbox();
      expect(session.active().walletBalance()).toBe(expected);
      expect(session.active().current()).toEqual(store.current());
      checkPlay(initial);
      const separate = createSaveSession(store, writer);
      separate.enterSandbox();
      expect(separate.active().walletBalance()).toBe(expected);
      expect(await originals()).toBe(before);
    });

    it('holds a sandbox begun while the device is opening again', async () => {
      const before = await copies(first, first);
      let available = false;
      const real = await openSaveStore('main', {
        ...writer, connect: (closed) => available ? connectSaveDb(closed) : Promise.resolve(null),
      });
      const session = createSaveSession(real, writer);
      available = true;
      const opening = real.retryStorage();
      expect(real.status.value).toBe('opening');
      session.enterSandbox();
      checkPlay(session.active());
      expect(await opening).toBe(true);
      expect(real.walletBalance()).toBe(14);
      checkPlay(session.active());
      session.resetSandbox();
      expect(session.active().walletBalance()).toBe(14);
      expect(await originals()).toBe(before);
    });

    it('joins care but keeps the sandbox held across a player change during the first read', async () => {
      const player = playerKey('main', 'player-a');
      await db.put(STORE_NAME, book, player);
      await db.put(STORE_NAME, book, lastGoodKey(player));
      const before = await copies(first, first);
      const { store, ready } = beginSaveStore('main', writer);
      const session = createSaveSession(store, writer);
      session.enterSandbox();
      const initial = session.active();
      const selected = session.selectPlayer('main', 'player-a');
      checkPlay(session.active());
      await Promise.all([ready, selected]);
      expect(session.real.walletBalance()).toBe(11);
      expect(session.active().current().dogs).toEqual(book.dogs);
      checkPlay(session.active());
      session.resetSandbox();
      expect(session.active().walletBalance()).toBe(11);
      checkPlay(initial);
      expect(await originals()).toBe(before);
    });

    it('starts an ordinary fresh save with the welcome amount', async () => {
      const real = await openSaveStore('main', writer);
      expect(real.walletBalance()).toBe(10);
      real.update(addBook);
      expect(real.walletBalance()).toBe(7);
      expect(await real.flushDurable()).toEqual({ ok: true });
      expect((await openSaveStore('main', writer)).walletBalance()).toBe(7);
    });

    it('keeps a copied view and later imports on hold until a complete reset', async () => {
      const before = await copies(small, wallet);
      const real = await openSaveStore('main', writer);
      const session = createSaveSession(real, writer);
      session.enterSandbox();
      checkPlay(session.active());
      session.resetSandbox();
      expect(session.active().walletBalance()).toBeNull();
      expect(await session.importText(exportText(book, 955))).toBe(true);
      expect(session.active().current().dogs).toEqual(book.dogs);
      expect(withWallet(session.active().current()).owned).toEqual(withWallet(book).owned);
      checkPlay(session.active());
      expect(await originals()).toBe(before);

      await copies(first, first);
      expect(await real.retryStorage()).toBe(true);
      expect(real.walletBalance()).toBe(11);
      const recovered = await originals();
      const retired = session.active();
      checkPlay(retired);
      session.resetSandbox();
      expect(session.active().walletBalance()).toBe(11);
      checkPlay(retired);
      session.active().update(addBook);
      expect(session.active().walletBalance()).toBe(8);
      expect(real.walletBalance()).toBe(11);
      expect(await originals()).toBe(recovered);
    });

    it('remembers a hold between readings, including across a later sync', async () => {
      await copies(first, first);
      const real = await openSaveStore('main', writer);
      const session = createSaveSession(real, writer);
      session.enterSandbox();
      expect(session.active().walletBalance()).toBe(14);
      const before = await copies(small, wallet);
      real.update(meal);
      await real.flush();
      expect(real.syncHold()).toBe('capacity');
      expect(await originals()).toBe(before);
      await copies(first, first);
      expect(await real.retryStorage()).toBe(true);
      expect(session.active().walletBalance()).toBeNull();
      expect(session.mergeIn(meal(book))).toBe(true);
      expect(await real.flushDurable()).toEqual({ ok: true });
      const recovered = await originals();
      expect(real.walletBalance()).toBe(11);
      expect(session.active().current().dogs).toEqual(meal(book).dogs);
      expect(withWallet(session.active().current()).owned).toEqual(withWallet(book).owned);
      checkPlay(session.active());
      session.resetSandbox();
      expect(session.active().walletBalance()).toBe(11);
      expect(await originals()).toBe(recovered);
    });

    it('keeps the hold through a player change without carrying care to another profile', async () => {
      const player = playerKey('main', 'player-a');
      await db.put(STORE_NAME, small, player);
      await db.put(STORE_NAME, wallet, lastGoodKey(player));
      const before = await copies(first, first);
      const session = createSaveSession(await openSaveStore('main', writer), writer);
      session.enterSandbox();
      expect(session.active().walletBalance()).toBe(14);
      await session.selectPlayer('main', 'player-a');
      expect(session.real.walletBalance()).toBeNull();
      checkPlay(session.active());
      await session.selectPlayer('main', null);
      expect(session.real.walletBalance()).toBe(14);
      expect(session.active().current().dogs).toEqual(first.dogs);
      checkPlay(session.active());
      session.resetSandbox();
      expect(session.active().walletBalance()).toBe(14);
      expect(await originals()).toBe(before);
    });
  });

  it('keeps prior purchases in a requested import separate from a new purchase', async () => {
    const before = await copies(fullWallet, wallet);
    const store = await openSaveStore('main', writer);
    const file = exportText(addBook({ ...wallet, seen: [] }), 950);
    expect(await store.importText(file)).toBe(true);
    store.update(addBook);
    expect(store.current()).toMatchObject({ owned: { 'book-stack': { count: 1, paid: 3 } } });
    expect(store.walletBalance()).toBeNull();
    expect(await originals()).toBe(before);
    await copies(wallet, wallet);
    expect(await store.retryStorage()).toBe(true);
    progress(store.current(), addBook(wallet));
    expect(store.walletBalance()).toBe(11);
  });

  it('keeps the last accepted view when a later edit cannot fit the completed write', async () => {
    const first = { ...wallet, seen: ['hint.0'] };
    await copies(first, first);
    const store = await openSaveStore('main', writer);
    await copies(fullWallet, first);
    const commit = deviceDb.commitSave;
    vi.spyOn(deviceDb, 'commitSave').mockImplementationOnce(async (connection, request) => {
      const result = await commit(connection, request);
      store.update((s) => markSeen(s, 'hint.call'));
      return result;
    });
    store.update(meal);
    await store.flush();
    const saved = await db.get(STORE_NAME, guest) as Save;
    progress(saved, meal(fullWallet));
    expect(await db.get(STORE_NAME, lastGoodKey(guest))).toEqual(fullWallet);
    expect(store.syncHold()).toBe('capacity');
    expect(store.walletBalance()).toBeNull();
    const accepted = markSeen(meal(first), 'hint.call');
    await visibleCopy(store, accepted);
    const after = await originals();
    expect(await store.retryStorage()).toBe(false);
    expect(await originals()).toBe(after);
    await visibleCopy(store, accepted);
  });

  it.each(['shown hint', 'full roster'])('counts later Care once after an unchanged entry, %s', async (which) => {
    const displayed = { ...fullWallet, dogs: fullRoster };
    const before = await copies(displayed, wallet);
    const store = await openSaveStore('main', writer);
    expect(store.syncHold()).toBe('capacity');
    const seen = (s: Save) => markSeen(s, 'hint.0');
    store.update(which === 'shown hint' ? seen : meal);
    await visibleCopy(store, displayed);
    expect(store.hasUnsavedChanges.value).toBe(false);

    // An entry already on this copy can still receive Care.
    const feed = (s: Save) => applyEvents(s, [{ kind: 'care', dog: 'guest-0', what: 'meal' }], 700);
    store.update(feed);
    await visibleCopy(store, feed(displayed));
    expect(await store.retryStorage()).toBe(false);
    expect(await originals()).toBe(before);

    // A replacement gets the meal once. The unchanged entry is not a separate edit.
    const next = { ...wallet, dogs: { 'guest-0': fullRoster['guest-0']! } };
    await copies(next, next);
    expect(await store.retryStorage()).toBe(true);
    expect(store.hasUnsavedChanges.value).toBe(false);
    progress(store.current(), feed(next));
    progress((await openSaveStore('main', writer)).current(), feed(next));
    expect(await db.get(STORE_NAME, lastGoodKey(guest))).toEqual(next);
  });

  it('declines the whole file that only fits the visit and tries it afresh after recovery', async () => {
    const before = await copies(fullWallet, wallet);
    const store = await openSaveStore('main', writer);
    store.update(meal);
    const shown = store.current();
    const text = await visibleCopy(store, shown);
    const file = exportText(earlier, 950);
    expect(store.hasUnsavedChanges.value).toBe(true);
    expect(await store.importText(file)).toBe(false);
    expect(store.hasUnsavedChanges.value).toBe(true);
    expect(await visibleCopy(store, shown)).toBe(text);
    expect(await store.importText(exportText(addBook({ ...wallet, seen: [] }), 950))).toBe(true);
    expect(await store.retryStorage()).toBe(false);
    expect(await originals()).toBe(before);
    expect(store.walletBalance()).toBeNull();
    await copies(wallet, wallet);
    expect(await store.retryStorage()).toBe(true);
    const pending = addBook(meal(wallet));
    progress(store.current(), pending);
    expect(await store.importText(file)).toBe(true);
    const joined = mergeSaves(pending, earlier);
    progress(store.current(), joined);
    progress((await openSaveStore('main', writer)).current(), joined);
  });

  it.each(['main', 'backup'])('keeps the unreadable %s in place while a join is held', async (which) => {
    const odd = { ...care, pantry: { 'uncatalogued-food': 2 } };
    const before = which === 'main' ? await copies(odd, fullWallet) : await copies(fullWallet, odd);
    const { store, ready } = beginSaveStore('main', writer);
    store.update((s) => markSeen(meal(s), 'hint.call'));
    await ready;
    expect(store.syncHold()).toBe('capacity');
    expect(await store.retryStorage()).toBe(false);
    expect(await store.retryStorage()).toBe(false);
    expect(await originals()).toBe(before);
    const next = await openSaveStore('main', writer);
    progress(next.current(), fullWallet);
    const keys = (await db.getAllKeys(STORE_NAME)).filter((key) => key.includes(':unreadable:'));
    expect(keys).toHaveLength(1);
    expect(await db.get(STORE_NAME, keys[0]!)).toEqual(odd);
  });

  it('tells a known zero apart from a balance not yet read', async () => {
    const spent = { ...wallet, earned: 0, owned: { 'linen-box': { count: 2, paid: 10 } } };
    await copies(spent, spent);
    const { store, ready } = beginSaveStore('main', writer);
    expect(store.walletBalance()).toBeNull();
    store.update(addBook);
    await ready;
    expect(store.walletBalance()).toBe(0);
    await visibleCopy(store, spent);
  });

  describe.each(['main', 'backup'] as const)('with one readable %s record', (which) => {
    async function one(copy: Save) {
      const key = lastGoodKey(guest);
      await db.delete(STORE_NAME, which === 'main' ? key : guest);
      await db.put(STORE_NAME, copy, which === 'main' ? guest : key);
      return originals();
    }

    function online(store: SaveStore, exchange: CloudSaves['exchange']) {
      return createCloudSync({
        slot: 'main', writer, session: createSaveSession(store, writer),
        cloud: { exchange, removeSlots: vi.fn() }, onPulled: vi.fn(), setTimeout: vi.fn(), clearTimeout: vi.fn(),
      });
    }

    it.each([full, fullWallet])('checks a late edit against the completed shape $schema read', async (source) => {
      // Opening the backup alone restores the missing main with a fresh revision.
      // Pin that ordinary recovery first. A late edit cannot change either record.
      await one(source);
      const control = await openSaveStore('main', writer);
      progress(control.current(), source);
      const recovered = await originals();
      await one(source);
      const commit = deviceDb.commitSave;
      vi.spyOn(deviceDb, 'commitSave').mockImplementationOnce((connection, request) => commit(connection, {
        ...request,
        openingChanges: (known) => {
          const batch = request.openingChanges!(known);
          opening.store.update((s) => markSeen(meal(s), 'hint.call'));
          return batch;
        },
      }));
      const opening = beginSaveStore('main', writer);
      const { store } = opening;
      await opening.ready;
      expect(store.unavailableReason.value).toBe('unavailable');
      const accepted = markSeen(meal(emptySave(writer.device, writer.build, writer.now())), 'hint.call');
      await visibleCopy(store, accepted);
      expect(await originals()).toBe(recovered);
      if (source.schema === SAVE_SCHEMA) {
        expect(store.walletBalance()).toBeNull();
        expect(store.syncHold()).toBeNull();
        return;
      }
      const after = await originals();
      const exchange = vi.fn<CloudSaves['exchange']>(async (_slot, decide) => { decide(undefined); });
      const sync = online(store, exchange);
      await sync.run('sign-in');
      await sync.stop();
      expect(exchange).not.toHaveBeenCalled();
      expect(store.syncHold()).toBe('capacity');
      expect(store.walletBalance()).toBeNull();
      expect(sync.last.value).toMatchObject({ result: 'not-reached', code: 'join-outside-schema' });
      expect(await store.retryStorage()).toBe(false);
      await visibleCopy(store, accepted);
      expect(await originals()).toBe(after);
    });

    it('keeps an opening edit out of an empty online slot until a full join fits', async () => {
      const before = await one(fullWallet);
      const { store, ready } = beginSaveStore('main', writer);
      store.update((s) => markSeen(meal(s), 'hint.call'));
      const accepted = store.current();
      await ready;
      const writes: Save[] = [];
      const exchange = vi.fn<CloudSaves['exchange']>(async (_slot, decide) => {
        const write = decide(writes.at(-1));
        if (write) writes.push(write);
      });
      const sync = online(store, exchange);
      await sync.run('sign-in');
      await sync.stop();
      expect(exchange).not.toHaveBeenCalled();
      expect(store.walletBalance()).toBeNull();
      expect(sync.last.value).toMatchObject({ result: 'not-reached', code: 'join-outside-schema' });
      expect(await store.retryStorage()).toBe(false);
      await visibleCopy(store, accepted);
      expect(await originals()).toBe(before);

      // The next visit can fit a meal without adding a history entry.
      const next = await openSaveStore('main', writer);
      next.update(meal);
      expect(await next.flushDurable()).toEqual({ ok: true });
      const resumed = online(next, exchange);
      await resumed.run('sign-in');
      await resumed.run('visible');
      await resumed.stop();
      expect(writes).toHaveLength(1);
      progress(writes[0]!, meal(fullWallet));
      progress((await openSaveStore('main', writer)).current(), meal(fullWallet));
    });

    it('holds an exchange if the record and a new edit together need more room', async () => {
      await copies(earlier, earlier);
      const store = await openSaveStore('main', writer);
      let before = '';
      let offered: Save | null | undefined;
      const sync = online(store, async (_slot, decide) => {
        before = await one(fullWallet);
        store.update(meal);
        await store.flush();
        offered = decide(undefined);
      });
      await sync.run('sign-in');
      await sync.stop();
      expect(offered).toBeNull();
      expect(sync.last.value).toMatchObject({ result: 'not-reached', code: 'join-outside-schema' });
      await visibleCopy(store, meal(earlier));
      expect(await originals()).toBe(before);
    });

    it('leaves a single shape 1 record on its usual path', async () => {
      const before = await one(full);
      const { store, ready } = beginSaveStore('main', writer);
      store.update((s) => markSeen(meal(s), 'hint.call'));
      const accepted = store.current();
      await ready;
      expect(store.unavailableReason.value).toBe('unavailable');
      expect(store.syncHold()).toBeNull();
      await visibleCopy(store, accepted);
      expect(await originals()).toBe(before);
    });
  });

  it('writes the entire join at the exact history bound', async () => {
    expect(MAX_SEEN).toBe(1024);
    const oneFewer = { ...earlier, seen: history.slice(1) };
    await copies(oneFewer, wallet);
    const store = await openSaveStore('main', writer);
    expect(store.status.value).toBe('saved');
    const joined = store.current();
    expect(joined.seen).toEqual([...oneFewer.seen, 'hint.feed'].sort());
    expect(joined).toMatchObject({ schema: WALLET_SCHEMA, earned: 12, owned: wallet.owned, placement: plan });
    expect(joined.dogs['dog-a']).toMatchObject({ meals: 2, outfit: 'scarf' });
    expect(await db.get(STORE_NAME, guest)).toEqual(joined);
    expect(await db.get(STORE_NAME, lastGoodKey(guest))).toEqual(oneFewer);
    await visibleCopy(store, joined);
  });

  it.each(['main', 'backup'])('keeps a shape 1 write and retry quiet with a full %s', async (source) => {
    const base = { ...earlier, seen: [] };
    await copies(base, base);
    const store = await openSaveStore('main', writer);
    const draw = vi.fn();
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      const choice = chooseOutfit(full, 'dog-a', 'none', 800);
      const before = source === 'main' ? await copies(choice, care) : await copies(care, choice);
      store.update(meal);
      await store.flush();
      expect(store.status.value).toBe('unsaved');
      expect(store.writeFailed.value).toBe(true);
      expect(store.syncHold()).toBeNull();
      expect(store.current().dogs['dog-a'].outfit).toBe('scarf');
      expect(await store.retryStorage()).toBe(false);
      expect(store.syncHold()).toBeNull();
      expect(await originals()).toBe(before);
      expect(draw).not.toHaveBeenCalled();
      await copies(base, base);
      expect(await store.retryStorage()).toBe(true);
      expect(store.current().dogs['dog-a'].outfit).toBe('scarf');
      expect(draw).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  it('keeps the earlier path for two shape 1 copies', async () => {
    const before = await copies(full, care);
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('unavailable');
    await visibleCopy(store, emptySave(writer.device, writer.build, writer.now()));
    expect(await originals()).toBe(before);
  });

  it.each([true, false])('retains an accepted edit with space in the preferred copy set to %s', async (room) => {
    const preferred = room ? { ...full, seen: history.slice(1) } : full;
    const before = await copies(fullWallet, preferred);
    const { store, ready } = beginSaveStore('main', writer);
    store.update((s) => markSeen(meal(s), 'hint.new'));
    const accepted = store.current();
    await ready;
    expect(store.unavailableReason.value).toBe('unavailable');
    await visibleCopy(store, room ? mergeSaves(meal(preferred), accepted) : accepted);
    expect(await originals()).toBe(before);
  });

  it('replays just the visit on retry and leaves the displayed record out of the write', async () => {
    const before = await copies(full, wallet);
    const store = await openSaveStore('main', writer);
    store.update(meal);
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'unavailable' });
    expect(await store.retryStorage()).toBe(false);
    await visibleCopy(store, mergeSaves(meal(full), meal(emptySave(writer.device, writer.build, writer.now()))));
    expect(await originals()).toBe(before);

    // Another tab supplied a complete history. Only this visit's meal follows it.
    await copies(wallet, wallet);
    expect(await store.retryStorage()).toBe(true);
    const result = store.current();
    expect(result.seen).toEqual(wallet.seen);
    expect(result.dogs).toEqual(meal(wallet).dogs);
    expect(result).toMatchObject({ schema: WALLET_SCHEMA, earned: 12, owned: wallet.owned, placement: plan });
    expect((await openSaveStore('main', writer)).current()).toEqual(result);
  });

  it('keeps the on-screen wallet out of a retry after care during opening and during play', async () => {
    const before = await copies(fullWallet, wallet);
    const { store, ready } = beginSaveStore('main', writer);
    store.update(meal);
    await ready;
    store.update(meal);
    expect(await store.retryStorage()).toBe(false);
    expect(store.current().dogs).toEqual(meal(meal(fullWallet)).dogs);
    await visibleCopy(store, store.current());
    expect(await originals()).toBe(before);

    await copies(earlier, earlier);
    expect(await store.retryStorage()).toBe(true);
    const saved = store.current();
    expect(saved.schema).toBe(SAVE_SCHEMA);
    expect(saved.dogs).toEqual(meal(meal(earlier)).dogs);
    expect(saved.seen).toEqual(earlier.seen);
    expect(await db.get(STORE_NAME, guest)).toEqual(saved);
    expect(await db.get(STORE_NAME, lastGoodKey(guest))).toEqual(earlier);
  });

  it('keeps only the pending care if a new guest opens before retry', async () => {
    const before = await copies(full, wallet);
    const store = await openSaveStore('main', writer);
    store.update(meal);
    expect(await originals()).toBe(before);
    await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
    await db.put(STORE_NAME, wallet, 'main:guest:def');
    const after = await originals();
    expect(await store.retryStorage()).toBe(false);
    expect(store.unavailableReason.value).toBe('separate');
    await visibleCopy(store, meal(emptySave(writer.device, writer.build, writer.now())));
    expect(await originals()).toBe(after);
  });

  it('keeps an accepted visit and the preferred copy when both arrive during play', async () => {
    await copies(earlier, earlier);
    const store = await openSaveStore('main', writer);
    const preferred = { ...earlier, seen: [...history.slice(1), 'hint.call'].sort() };
    const before = await copies(wallet, preferred);
    store.update(meal);
    await store.flush();
    expect(store.unavailableReason.value).toBe('unavailable');
    await visibleCopy(store, meal(preferred));
    expect(await originals()).toBe(before);
  });

  it.each(['open', 'during exchange', 'after reply', 'when offline'] as const)(
    'keeps a display copy out of online saves %s', async (when) => {
      const first = when === 'open';
      await copies(first ? full : earlier, first ? wallet : earlier);
      const store = await openSaveStore('main', writer);
      let before = await originals();
      const cloudCopy = markSeen(start, 'hint.online');
      let proposed: Save | null = null;
      const exchange = vi.fn<CloudSaves['exchange']>(async (_slot, decide) => {
        if (when === 'after reply') expect(decide(cloudCopy)).not.toBeNull();
        before = await copies(wallet, full);
        store.update(meal);
        await store.flush();
        if (when === 'when offline') throw new Error('offline');
        if (when !== 'after reply') proposed = decide(cloudCopy);
      });
      const onPulled = vi.fn();
      const later = vi.fn();
      const sync = createCloudSync({
        slot: 'main', writer, session: createSaveSession(store, writer),
        cloud: { exchange, removeSlots: vi.fn() }, onPulled, setTimeout: later, clearTimeout: vi.fn(),
      });
      try {
        await sync.run('sign-in');
        expect(proposed).toBeNull();
        expect(exchange).toHaveBeenCalledTimes(first ? 0 : 1);
        expect(sync.last.value).toMatchObject({ result: 'not-reached', code: 'join-outside-schema' });
        expect(onPulled).not.toHaveBeenCalled();
        expect(later).not.toHaveBeenCalled();
        expect(store.current().seen).not.toContain('hint.online');
        expect(await originals()).toBe(before);
      } finally {
        await sync.stop();
      }
    },
  );
});

describe.each([earlier, wallet])('later room choices beside shape $schema', (readable) => {
  const original = { ...piece, piece: 'bed-3', copy: 1 };
  const laterHome = { ...wallet, placement: { ...plan, placed: [original] } };
  it.each([
    ['main', laterHome, readable, readable],
    ['backup', readable, laterHome, readable],
    ['both', laterHome, laterHome, emptySave(writer.device, writer.build, writer.now())],
  ] as const)('keeps a later original piece intact in %s', async (_, main, backup, expected) => {
    const before = await copies(main, backup);
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('newer');
    await visibleCopy(store, expected);
    store.update(meal);
    await visibleCopy(store, meal(expected));
    expect(await store.retryStorage()).toBe(false);
    expect(await originals()).toBe(before);
  });

  it('keeps a later original piece online for its own build', () => {
    const before = JSON.stringify(laterHome);
    expect(reconcileCloud(readable, laterHome, writer, writer.now())).toEqual({ kind: 'newer' });
    expect(JSON.stringify(laterHome)).toBe(before);
  });

  it.each([
    ['owned piece', later],
    ['extra detail', { ...wallet, placement: { ...plan, colour: 'blue' } }],
    ['piece detail', { ...wallet, placement: { ...plan, placed: [{ ...piece, style: 1 }] } }],
    ['cell detail', { ...wallet, placement: { ...plan, placed: [{ ...piece, cell: { ...piece.cell, level: 1 } }] } }],
  ])('leaves a later %s for its own build, including online', async (_, record) => {
    const before = await copies(record, readable);
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('newer');
    await visibleCopy(store, readable);
    expect(reconcileCloud(readable, record, writer, 900)).toEqual({ kind: 'newer' });
    expect(await originals()).toBe(before);
  });

  const row = later.placement.placed[0];
  const withRows = (...placed: unknown[]) => ({ ...later, placement: { ...plan, placed } });
  it.each([
    ['required fields', { ...care, schema: WALLET_SCHEMA }],
    ['additional save field', { ...wallet, balance: 5 }],
    ['Care fields', { ...later, dogs: { 'dog-a': {} } }],
    ['whole amounts', { ...later, earned: 3.5 }],
    ['item limit', { ...wallet, owned: Object.fromEntries(Array.from({ length: 129 }, (_, i) => [i, { count: 1, paid: 0 }])), placement: null }],
    ['item id', { ...wallet, owned: { '-box': { count: 2, paid: 0 } }, placement: null }],
    ['count bound', { ...later, owned: { 'future-box': { count: MAX_OWNED + 1, paid: 0 } } }],
    ['payment', { ...later, owned: { 'future-box': { count: 2, paid: -1 } } }],
    ['stamp', { ...later, placement: { ...later.placement, chosenAt: -1 } }],
    ['copy', withRows({ ...row, copy: 3 })],
    ['known copy', { ...wallet, placement: { ...plan, placed: [{ ...piece, copy: 3 }] } }],
    ['duplicate copy', withRows(row, row)],
    ['later original id', withRows({ ...original, piece: '-bed' })],
    ['later original copy', withRows({ ...original, copy: 2 })],
    ['later original twice', withRows(original, original)],
    ['later original turn', withRows({ ...original, turns: 4 })],
    ['later original cell', withRows({ ...original, cell: { x: 0.1, z: 0 } })],
    ['missing purchase', withRows({ ...piece, copy: 1 })],
    ['fixed furniture', withRows({ ...row, piece: 'window', copy: 1 })],
    ['cell', withRows({ ...row, cell: { x: 0.1, z: 1 } })],
    ['turn', withRows({ ...row, turns: 4 })],
    ['piece limit', {
      ...withRows(...Array.from({ length: MAX_PLACED + 1 }, (_, i) => ({ ...row, copy: i + 1 }))),
      owned: { 'future-box': { count: MAX_OWNED, paid: 10 } },
    }],
  ])('checks the entire record including %s before reading any progress', async (_, record) => {
    await copies(record, readable);
    const store = await openSaveStore('main', writer);
    expect(store.status.value).toBe('saved');
    expect(store.current().dogs).toEqual(readable.dogs);
    expect(store.current().seen).toEqual(readable.seen);
    expect(parseSave(await db.get(STORE_NAME, guest))).toEqual(store.current());
    const keys = (await db.getAllKeys(STORE_NAME)).filter((key) => key.includes(':unreadable:'));
    expect(keys).toHaveLength(1);
    expect(await db.get(STORE_NAME, keys[0])).toEqual(record);
    expect(reconcileCloud(readable, record, writer, 900)).toEqual({ kind: 'unreadable' });
  });
});

describe.each([earlier, wallet])('drawing progress beside shape $schema', (readable) => {
  const first = chooseOutfit(readable, 'dog-a', 'scarf', 600);

  it.each([
    ['stored choice', false, false],
    ['pending choice after storing', false, true],
    ['choice in a whole copy', true, false],
    ['pending choice beside a whole copy', true, true],
  ] as const)('draws only a change to the %s', async (_, held, pending) => {
    const base = { ...first, seen: [] };
    await copies(base, base);
    const store = await openSaveStore('main', { ...writer, writeDelayMs: 60_000 });
    const draw = vi.fn(() => store.current().dogs['dog-a']?.outfit);
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      expect(store.current().dogs['dog-a']?.outfit).toBe('scarf');
      if (pending) store.update((s) => chooseOutfit(s, 'dog-a', 'everyday', 850));
      const choice = chooseOutfit(base, 'dog-a', 'none', 800);
      const seen = Array.from({ length: MAX_SEEN }, (_, i) => 'hint.' + i).sort();
      const before = held ? await copies({ ...choice, seen }, wallet) : await copies(choice, base);
      store.update(meal);
      await store.flush();
      expect(store.status.value).toBe(held ? 'unavailable' : 'saved');
      expect(store.syncHold()).toBe(held ? 'capacity' : null);
      if (held) expect(await originals()).toBe(before);
      const visible = store.current();
      expect(visible.schema).toBe(readable.schema);
      expect(visible.dogs['dog-a'].outfit).toBe(pending ? 'everyday' : 'none');
      await visibleCopy(store, visible);
      expect(draw).toHaveBeenCalledTimes(pending ? 0 : 1);
      if (!pending) expect(draw).toHaveReturnedWith('none');
    } finally {
      stop();
    }
  });

  it.each([
    ['the later outfit', false, 'none'],
    ['the pending outfit from this visit', true, 'everyday'],
  ] as const)('redraws %s when newer progress arrives', async (_, pending, expected) => {
    await copies(first, first);
    const store = await openSaveStore('main', { ...writer, writeDelayMs: 60_000 });
    const session = createSaveSession(store, writer);
    const draw = vi.fn(() => session.active().current().dogs['dog-a']?.outfit);
    const stop = watchSaveProgress(session, draw);
    try {
      expect(store.status.value).toBe('saved');
      expect(store.current().dogs['dog-a']?.outfit).toBe('scarf');
      const choice = chooseOutfit(first, 'dog-a', 'none', 800);
      if (pending) {
        store.update((s) => chooseOutfit(s, 'dog-a', 'everyday', 850));
        expect(store.status.value).toBe('unsaved');
      }
      const before = await copies({ schema: 3 }, choice);
      store.update(meal);
      await store.flush();
      expect(store.unavailableReason.value).toBe('newer');
      expect(draw).toHaveBeenCalledTimes(1);
      expect(draw).toHaveReturnedWith(expected);
      expect(await originals()).toBe(before);
    } finally {
      stop();
    }
  });

  it('redraws once when a retry sets one copy aside', async () => {
    const incomplete = { schema: 2 };
    await copies(incomplete, first);
    const connect = vi.fn<typeof connectSaveDb>().mockResolvedValueOnce(null).mockImplementation(connectSaveDb);
    const store = await openSaveStore('main', { ...writer, connect });
    const draw = vi.fn(() => store.current().dogs['dog-a']?.outfit);
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      expect(await store.retryStorage()).toBe(true);
      expect(draw).toHaveBeenCalledTimes(1);
      expect(draw).toHaveReturnedWith('scarf');
      const keys = (await db.getAllKeys(STORE_NAME)).filter((key) => key.includes(':unreadable:'));
      expect(keys).toHaveLength(1);
      expect(await db.get(STORE_NAME, keys[0])).toEqual(incomplete);
    } finally {
      stop();
    }
  });

  it('redraws once for a separate guest and stays quiet on retry', async () => {
    await copies(first, first);
    const store = await openSaveStore('main', writer);
    const draw = vi.fn();
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      await db.put(STORE_NAME, 'main:guest:def', 'main:current-guest');
      const before = await originals();
      store.update(meal);
      await store.flush();
      expect(store.unavailableReason.value).toBe('separate');
      expect(await store.retryStorage()).toBe(false);
      expect(draw).toHaveBeenCalledTimes(1);
      expect(await originals()).toBe(before);
    } finally {
      stop();
    }
  });
});

describe.each([earlier, wallet])('online copies beside shape $schema', (readable) => {
  it('waits for the next visit when another tab upgrades the database', async () => {
    await copies(readable, readable);
    let upgrade!: () => void;
    const store = await openSaveStore('main', {
      ...writer, connect(onClosed) {
        upgrade = () => onClosed('blocking');
        return connectSaveDb(onClosed);
      },
    });
    const before = await originals();
    const exchange = vi.fn<CloudSaves['exchange']>();
    const schedule = vi.fn();
    const sync = createCloudSync({
      slot: 'main', writer, session: createSaveSession(store, writer),
      cloud: { exchange, removeSlots: vi.fn() }, onPulled: vi.fn(), setTimeout: schedule, clearTimeout: vi.fn(),
    });
    upgrade();
    store.update(meal);
    await sync.run('visible');
    expect(exchange).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
    expect(sync.last.value?.result).toBe('held-newer');
    await visibleCopy(store, meal(readable));
    expect(await originals()).toBe(before);
    await sync.stop();
  });

  it.each([
    'online', 'device', 'during exchange', 'during a rejected exchange',
  ] as const)('holds a newer copy %s without a write', async (where) => {
    const local = where === 'device';
    const online = where === 'online';
    const rejected = where === 'during a rejected exchange';
    const cloudCopy = online ? later : start;
    const bytes = JSON.stringify(cloudCopy);
    await copies(local ? { schema: 3 } : readable, readable);
    const store = await openSaveStore('main', writer);
    let before = await originals();
    let proposed: Save | null = null;
    const exchange = vi.fn<CloudSaves['exchange']>(async (_slot, decide) => {
      if (where === 'during exchange' || rejected) {
        before = await copies(later, readable);
        store.update(meal);
        await store.flush();
      }
      proposed = decide(cloudCopy);
      if (rejected) throw new Error('the exchange ended before confirmation');
    });
    const schedule = vi.fn();
    const sync = createCloudSync({
      slot: 'main', writer, session: createSaveSession(store, writer),
      cloud: { exchange, removeSlots: vi.fn() }, onPulled: vi.fn(), setTimeout: schedule, clearTimeout: vi.fn(),
    });
    await sync.run('sign-in');
    expect(proposed).toBeNull();
    expect(exchange).toHaveBeenCalledTimes(local ? 0 : 1);
    expect(sync.state.value).toBe('held');
    expect(sync.last.value?.result).toBe('held-newer');
    expect(schedule).not.toHaveBeenCalled();
    expect(JSON.stringify(cloudCopy)).toBe(bytes);
    expect(await originals()).toBe(before);
    await sync.stop();
  });
});
