import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOOD_IDS } from '../game/ids';
import { MAX_OWNED, MAX_PLACED } from '../game/items';
import { createSaveSession, playerKey, watchSaveProgress } from '../shell/saveSession';
import { applyEvents, chooseOutfit, markSeen } from './apply';
import { connectSaveDb, lastGoodKey, STORE_NAME, type SaveDb } from './db';
import { EXPORT_APP, parseExportText } from './exportFile';
import { mergeSaves } from './merge';
import { emptySave, MAX_DOGS, MAX_SEEN, parseSave } from './schema';
import { beginSaveStore, openSaveStore, type SaveStore } from './store';
import { createCloudSync, reconcileCloud, type CloudSaves } from './sync';
import { SAVE_SCHEMA, WALLET_SCHEMA, type SaveV1, type SaveV2 } from './types';

const writer = { device: 'device-1', build: 'build-1', now: () => 900 };
const meal = (s: SaveV1) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 700);
const start = emptySave('device-2', 'build-2', 100);
const earlier = markSeen(chooseOutfit(meal(start), 'dog-a', 'scarf', 600), 'hint.call');
const care: SaveV1 = {
  ...markSeen(meal(meal(start)), 'hint.feed'), rev: 8, householdId: 'home-1',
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

async function visibleCopy(store: SaveStore, expected: SaveV1) {
  const text = await store.exportBlob().text();
  expect(store.current()).toEqual(expected);
  expect(parseExportText(text)).toEqual(expected);
  expect(JSON.parse(text)).toMatchObject({ schema: SAVE_SCHEMA });
  expect(text).not.toMatch(/"(earned|owned|placement)":/);
  return text;
}

describe('Care from a newer device copy', () => {
  const both = mergeSaves(earlier, care);
  it.each([
    ['main', wallet, earlier, both],
    ['backup', earlier, wallet, both],
    ['two newer copies', wallet, { ...wallet, ...earlier, schema: WALLET_SCHEMA }, both],
    ['only the main copy', { ...wallet, placement: null }, undefined, care],
    ['only the backup', undefined, { ...wallet, placement: { ...plan, placed: [] } }, care],
    ['a later build alongside', { schema: 3 }, wallet, care],
  ] as const)('shows the whole Care view from %s and keeps both originals', async (_, main, backup, expected) => {
    const before = await copies(main, backup);
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('newer');
    expect(store.guestKey('main')).toBeNull();
    await visibleCopy(store, expected);
    store.update(meal);
    expect(await store.flushDurable()).toEqual({ ok: false, reason: 'newer' });
    expect(await store.retryStorage()).toBe(false);
    const file = await visibleCopy(store, meal(expected));
    expect(await originals()).toBe(before);

    const target = await openSaveStore('preview', writer);
    target.update((s) => markSeen(s, 'hint.water'));
    await target.flush();
    const wanted = mergeSaves(target.current(), meal(expected));
    expect(await target.importText(file)).toBe(true);
    const once = target.current();
    expect(once).toMatchObject({ dogs: wanted.dogs, pantry: wanted.pantry, seen: wanted.seen, householdId: wanted.householdId });
    expect(await target.importText(file)).toBe(true);
    expect((await openSaveStore('preview', writer)).current()).toEqual(once);
  });

  const history = Array.from({ length: MAX_SEEN }, (_, i) => 'hint.' + i).sort();
  const full = { ...earlier, seen: history };
  const fullWallet = { ...wallet, seen: history };
  const fullRoster = Object.fromEntries(Array.from({ length: MAX_DOGS }, (_, i) => ['guest-' + i, care.dogs['dog-a']]));
  it.each([
    ['current main', full, wallet, full],
    ['current backup', wallet, full, full],
    ['two newer records', fullWallet, wallet, { ...care, seen: history }],
    ['full roster', { ...wallet, dogs: fullRoster }, earlier, earlier],
  ] as const)('keeps a complete copy from %s when the histories together exceed a bound', async (_, main, backup, expected) => {
    const before = await copies(main, backup);
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('newer');
    await visibleCopy(store, expected);
    expect(await originals()).toBe(before);
  });

  it.each([true, false])('retains an accepted edit with space in the preferred copy set to %s', async (room) => {
    const preferred = room ? { ...full, seen: history.slice(1) } : full;
    const before = await copies(fullWallet, preferred);
    const { store, ready } = beginSaveStore('main', writer);
    store.update((s) => markSeen(meal(s), 'hint.new'));
    const accepted = store.current();
    await ready;
    await visibleCopy(store, room ? mergeSaves(meal(preferred), accepted) : accepted);
    expect(await originals()).toBe(before);
  });

  it('includes care during opening and keeps shape 2 out of the import path', async () => {
    const before = await copies(wallet, earlier);
    const { store, ready } = beginSaveStore('main', writer);
    store.update(meal);
    const accepted = store.current();
    await ready;
    expect(parseSave(wallet)).toBeNull();
    for (const schema of [SAVE_SCHEMA, WALLET_SCHEMA]) {
      const text = JSON.stringify({ app: EXPORT_APP, schema, exportedAt: 'now', save: wallet });
      expect(await store.importText(text)).toBe(false);
    }
    await visibleCopy(store, mergeSaves(meal(both), accepted));
    expect(await originals()).toBe(before);
  });

  it('replays the pending visit once when a newer copy arrives during play', async () => {
    await copies(earlier, earlier);
    const store = await openSaveStore('main', writer);
    const before = await copies(wallet, earlier);
    store.update(meal);
    await store.flush();
    expect(store.unavailableReason.value).toBe('newer');
    await visibleCopy(store, meal(both));
    expect(await originals()).toBe(before);
  });

  it('keeps the active guest apart from a player, a second guest, the other slot and the sandbox', async () => {
    const player = playerKey('main', 'player-a');
    const profile = markSeen(start, 'hint.pet');
    await db.put(STORE_NAME, { ...wallet, ...profile, schema: WALLET_SCHEMA }, player);
    await db.put(STORE_NAME, wallet, 'main:guest:def');
    await db.put(STORE_NAME, wallet, 'preview');
    const before = await copies({ ...wallet, ...earlier, schema: WALLET_SCHEMA });
    const session = createSaveSession(await openSaveStore('main', writer), writer);
    await visibleCopy(session.real, earlier);
    await session.selectPlayer('main', 'player-a');
    session.enterSandbox();
    session.active().update(meal);
    await visibleCopy(session.real, profile);
    await session.selectPlayer('main', null);
    await visibleCopy(session.real, earlier);
    expect(await originals()).toBe(before);
  });
});

describe('later room choices', () => {
  const original = { ...piece, piece: 'bed-3', copy: 1 };
  const laterHome = { ...wallet, placement: { ...plan, placed: [original] } };
  it.each([
    ['main', laterHome, earlier, earlier],
    ['backup', earlier, laterHome, earlier],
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
    expect(reconcileCloud(earlier, laterHome, writer, writer.now())).toEqual({ kind: 'newer' });
    expect(JSON.stringify(laterHome)).toBe(before);
  });

  it.each([
    ['owned piece', later],
    ['extra detail', { ...wallet, placement: { ...plan, colour: 'blue' } }],
    ['piece detail', { ...wallet, placement: { ...plan, placed: [{ ...piece, style: 1 }] } }],
    ['cell detail', { ...wallet, placement: { ...plan, placed: [{ ...piece, cell: { ...piece.cell, level: 1 } }] } }],
  ])('leaves a later %s for its own build, including online', async (_, record) => {
    const before = await copies(record, earlier);
    const store = await openSaveStore('main', writer);
    expect(store.unavailableReason.value).toBe('newer');
    await visibleCopy(store, earlier);
    expect(reconcileCloud(earlier, record, writer, 900)).toEqual({ kind: 'newer' });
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
    await copies(record, earlier);
    const store = await openSaveStore('main', writer);
    expect(store.status.value).toBe('saved');
    expect(store.current().dogs).toEqual(earlier.dogs);
    expect(store.current().seen).toEqual(earlier.seen);
    expect(parseSave(await db.get(STORE_NAME, guest))).toEqual(store.current());
    const keys = (await db.getAllKeys(STORE_NAME)).filter((key) => key.includes(':unreadable:'));
    expect(keys).toHaveLength(1);
    expect(await db.get(STORE_NAME, keys[0])).toEqual(record);
    expect(reconcileCloud(earlier, record, writer, 900)).toEqual({ kind: 'unreadable' });
  });
});

describe('drawing progress during play', () => {
  it.each([
    ['the later outfit', false, 'none'],
    ['the pending outfit from this visit', true, 'everyday'],
  ] as const)('redraws %s when newer progress arrives', async (_, pending, expected) => {
    await copies(earlier, earlier);
    const store = await openSaveStore('main', { ...writer, writeDelayMs: 60_000 });
    const session = createSaveSession(store, writer);
    const draw = vi.fn(() => session.active().current().dogs['dog-a']?.outfit);
    const stop = watchSaveProgress(session, draw);
    try {
      expect(store.status.value).toBe('saved');
      expect(store.current().dogs['dog-a']?.outfit).toBe('scarf');
      const choice = chooseOutfit(care, 'dog-a', 'none', 800);
      if (pending) {
        store.update((s) => chooseOutfit(s, 'dog-a', 'everyday', 850));
        expect(store.status.value).toBe('unsaved');
      }
      const before = await copies({ ...wallet, dogs: choice.dogs }, earlier);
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
    await copies(incomplete, earlier);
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
    await copies(earlier, earlier);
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

describe('online copies', () => {
  it('waits for the next visit when another tab upgrades the database', async () => {
    await copies(earlier, earlier);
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
    await visibleCopy(store, meal(earlier));
    expect(await originals()).toBe(before);
    await sync.stop();
  });

  it.each([
    'online', 'device', 'during exchange', 'during a rejected exchange',
  ] as const)('holds a newer copy %s without a write', async (where) => {
    const local = where === 'device';
    const online = where === 'online';
    const rejected = where === 'during a rejected exchange';
    const cloudCopy = online ? wallet : start;
    const bytes = JSON.stringify(cloudCopy);
    await copies(local ? wallet : earlier, earlier);
    const store = await openSaveStore('main', writer);
    let before = await originals();
    let proposed: SaveV1 | null = null;
    const exchange = vi.fn<CloudSaves['exchange']>(async (_slot, decide) => {
      if (where === 'during exchange' || rejected) {
        before = await copies(wallet, earlier);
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
