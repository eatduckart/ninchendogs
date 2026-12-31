import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { effect } from '@preact/signals';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEvents, chooseOutfit, markSeen, outfitChoice } from '../save/apply';
import { connectSaveDb, lastGoodKey, STORE_NAME, type SaveChange, type SaveDb } from '../save/db';
import { parseExportText } from '../save/exportFile';
import { openSaveStore, type SaveStore, type SaveStoreOptions } from '../save/store';
import type { Save } from '../save/types';
import { createSaveSession, playerKey, watchSaveProgress } from './saveSession';

const writer = { device: 'device-a', build: 'build-1', now: () => 1_000 };
const feed = (s: Save): Save => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000);
const meals = (s: Save): number => s.dogs['dog-a']?.meals ?? 0;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('the session save', () => {
  it('writes the real save until a cheat moves it to the sandbox', async () => {
    const session = createSaveSession(await openSaveStore('main', { ...writer, writeDelayMs: 5 }), writer);
    session.active().update(feed);
    expect(session.inSandbox()).toBe(false);
    expect(meals(session.real.current())).toBe(1);

    session.enterSandbox();
    session.enterSandbox();
    expect(session.inSandbox()).toBe(true);
    expect(meals(session.active().current())).toBe(1);
    session.active().update(feed);
    session.active().update(feed);
    expect(meals(session.active().current())).toBe(3);
    expect(meals(session.real.current())).toBe(1);

    await session.real.flush();
    const again = await openSaveStore('main', writer);
    expect(meals(again.current())).toBe(1);
  });

  it('resets the sandbox to the real progress, leaving the real save alone', async () => {
    const session = createSaveSession(await openSaveStore('main', writer), writer);
    session.active().update(feed);
    session.resetSandbox();
    expect(session.inSandbox()).toBe(false);
    session.enterSandbox();
    session.active().update(feed);
    session.resetSandbox();
    expect(meals(session.active().current())).toBe(1);
    expect(meals(session.real.current())).toBe(1);
  });

  it('loads a copy into the real save, and into the sandbox too while one is in use', async () => {
    const source = await openSaveStore('preview', writer);
    source.update(feed);
    source.update(feed);
    const text = await source.exportBlob().text();

    const session = createSaveSession(await openSaveStore('main', writer), writer);
    session.enterSandbox();
    expect(await session.importText(text)).toBe(true);
    expect(meals(session.real.current())).toBe(2);
    expect(meals(session.active().current())).toBe(2);
    expect(await session.importText('not a copy')).toBe(false);
  });

  it('joins a save from elsewhere into the real save and the sandbox, and writes nothing when it adds nothing', async () => {
    const session = createSaveSession(await openSaveStore('main', { ...writer, writeDelayMs: 5 }), writer);
    session.active().update(feed);
    await session.real.flush();
    const before = session.real.current();
    expect(session.mergeIn(before)).toBe(false);
    expect(session.real.current()).toBe(before);
    expect(session.real.status.value).toBe('saved');

    session.enterSandbox();
    session.active().update(feed);
    const elsewhere = feed(feed(feed(before)));
    expect(session.mergeIn(elsewhere)).toBe(true);
    expect(meals(session.real.current())).toBe(4);
    expect(meals(session.active().current())).toBe(4);
    expect(session.mergeIn(elsewhere)).toBe(false);
  });
});

describe('wardrobe choices after a write', () => {
  const options = { ...writer, writeDelayMs: 60_000 };

  async function editDuringWrite(store: SaveStore, edit: SaveChange) {
    let stop!: () => void;
    const started = new Promise<void>((resolve) => {
      stop = store.status.subscribe((status) => {
        if (status === 'saving') resolve();
      });
    });
    try {
      store.update(feed);
      const written = store.flush();
      await Promise.race([started, written]);
      expect(store.status.value).toBe('saving');
      store.update(edit);
      await written;
    } finally {
      stop();
    }
  }

  describe.each(['main', 'preview'] as const)('in %s', (slot) => {
    it.each(['main', 'backup'] as const)('draws the later outfit from %s', async (source) => {
      const store = await openSaveStore(slot, options);
      store.update((s) => chooseOutfit(s, 'dog-a', 'everyday', 300));
      await store.flush();
      const draw = vi.fn(() => store.current().dogs['dog-a']?.outfit);
      const stop = watchSaveProgress(createSaveSession(store, writer), draw);
      const db = await connectSaveDb(() => undefined);
      if (!db) throw new Error('the test database did not open');
      try {
        const key = store.guestKey(slot)!;
        const next = chooseOutfit(store.current(), 'dog-a', 'none', 500);
        await db.put(STORE_NAME, next, source === 'main' ? key : lastGoodKey(key));
        store.update(feed);
        await store.flush();
        expect(store.status.value).toBe('saved');
        expect(store.current().dogs['dog-a']?.outfit).toBe('none');
        expect(draw).toHaveBeenCalledTimes(1);
        expect(draw).toHaveReturnedWith('none');
        store.update(feed);
        await store.flush();
        expect(draw).toHaveBeenCalledTimes(1);
      } finally {
        stop();
        db.close();
      }
    });
  });

  it('follows a first choice and a return to the seasons for another dog at home', async () => {
    const store = await openSaveStore('main', options);
    const other = await openSaveStore('main', options);
    const draw = vi.fn(() => store.current().dogs['dog-b']?.outfit);
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      store.update(feed);
      await store.flush();
      expect(draw).not.toHaveBeenCalled();
      for (const choice of ['everyday', 'seasonal'] as const) {
        other.update((s) => chooseOutfit(s, 'dog-b', choice, 600));
        await other.flush();
        store.update(feed);
        await store.flush();
        expect(draw).toHaveLastReturnedWith(choice);
      }
      expect(draw).toHaveBeenCalledTimes(2);
    } finally {
      stop();
    }
  });

  it('distinguishes a first selection of the seasons from the default on a Care entry', async () => {
    const store = await openSaveStore('main', options);
    store.update(feed);
    await store.flush();
    const other = await openSaveStore('main', options);
    const choice = () => outfitChoice(store.current(), 'dog-a', 'none');
    const draw = vi.fn(choice);
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      expect(choice()).toBe('none');
      other.update((s) => chooseOutfit(s, 'dog-a', 'seasonal', 500));
      await other.flush();
      store.update(feed);
      await store.flush();
      expect(choice()).toBe('seasonal');
      expect(draw).toHaveBeenCalledTimes(1);
      expect(draw).toHaveReturnedWith('seasonal');
    } finally {
      stop();
    }
  });

  it('keeps a later local choice made during the write', async () => {
    const store = await openSaveStore('main', options);
    const other = await openSaveStore('main', options);
    other.update((s) => chooseOutfit(s, 'dog-a', 'none', 400));
    await other.flush();
    const draw = vi.fn(() => store.current().dogs['dog-a']?.outfit);
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      await editDuringWrite(store, (s) => chooseOutfit(s, 'dog-a', 'everyday', 600));
      expect(store.current().dogs['dog-a']?.outfit).toBe('everyday');
      expect(draw).toHaveBeenCalledTimes(1);
      expect(draw).toHaveReturnedWith('everyday');
      await store.flush();
      expect(draw).toHaveBeenCalledTimes(1);
      expect((await openSaveStore('main', options)).current().dogs['dog-a']?.outfit).toBe('everyday');
    } finally {
      stop();
    }
  });

  it('draws a choice for the other dog while a local edit remains queued', async () => {
    const store = await openSaveStore('main', options);
    const other = await openSaveStore('main', options);
    other.update((s) => chooseOutfit(s, 'dog-b', 'scarf', 400));
    await other.flush();
    const draw = vi.fn(() => store.current().dogs['dog-b']?.outfit);
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      await editDuringWrite(store, (s) => markSeen(s, 'hint.pet'));
      expect(store.status.value).toBe('unsaved');
      expect(store.writeFailed.value).toBe(false);
      expect(draw).toHaveBeenCalledTimes(1);
      expect(draw).toHaveReturnedWith('scarf');
      await store.flush();
      expect(draw).toHaveBeenCalledTimes(1);
      const fresh = await openSaveStore('main', options);
      expect(fresh.current().seen).toContain('hint.pet');
      expect(fresh.current().dogs['dog-b']?.outfit).toBe('scarf');
    } finally {
      stop();
    }
  });

  it('keeps a choice made during an interrupted write without another draw', async () => {
    const store = await openSaveStore('main', options);
    const draw = vi.fn();
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    const { get } = IDBObjectStore.prototype;
    const reads = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
      const request = get.call(this, key);
      if (key === store.guestKey('main')) {
        request.addEventListener('success', () => this.transaction.abort());
      }
      return request;
    });
    try {
      await editDuringWrite(store, (s) => chooseOutfit(s, 'dog-a', 'everyday', 600));
      expect(store.status.value).toBe('unsaved');
      expect(store.writeFailed.value).toBe(true);
      expect(store.current().dogs['dog-a']?.outfit).toBe('everyday');
      expect(draw).not.toHaveBeenCalled();
    } finally {
      reads.mockRestore();
      stop();
    }
    expect(await store.retryStorage()).toBe(true);
    const fresh = await openSaveStore('main', options);
    expect(fresh.current().dogs['dog-a']?.outfit).toBe('everyday');
    expect(meals(fresh.current())).toBe(1);
  });

  it.each(['upgrade', 'later copies'] as const)('stays quiet without an arriving choice on %s', async (event) => {
    let close!: () => void;
    const store = await openSaveStore('main', {
      ...writer, connect(onClosed) {
        close = () => onClosed('blocking');
        return connectSaveDb(onClosed);
      },
    });
    const draw = vi.fn();
    const stop = watchSaveProgress(createSaveSession(store, writer), draw);
    try {
      if (event === 'upgrade') {
        close();
      } else {
        const db = await connectSaveDb(() => undefined);
        if (!db) throw new Error('the test database did not open');
        const key = store.guestKey('main')!;
        await db.put(STORE_NAME, { schema: 3 }, key);
        await db.put(STORE_NAME, { schema: 3 }, lastGoodKey(key));
        db.close();
        store.update(feed);
        await store.flush();
      }
      await Promise.resolve();
      expect(store.unavailableReason.value).toBe('newer');
      expect(draw).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });
});

describe('one local record per player', () => {
  async function visit(options: SaveStoreOptions = writer) {
    return createSaveSession(await openSaveStore('main', options), options);
  }

  it.each(['main', 'preview'] as const)('keeps later play in an older tab separate on %s', async (slot) => {
    const db = await connectSaveDb(() => undefined);
    if (!db) throw new Error('The test store is still opening');
    // An older tab can stay open across Refresh. Its slot is initially empty.
    const current = await openSaveStore(slot, writer);
    const original = current.current();
    const earlier = feed(original);
    await db.put(STORE_NAME, earlier, slot);
    await db.put(STORE_NAME, earlier, lastGoodKey(slot));
    const guest = createSaveSession(await openSaveStore(slot, writer), writer);
    guest.real.update((save) => applyEvents(save, [{ kind: 'care', dog: 'dog-b', what: 'drink' }], 2000));
    const key = guest.guestRecord(slot);
    await guest.selectPlayer(slot, 'another');
    expect(await guest.claimGuest(slot, 'another', key, () => true)).toBe('claimed');
    expect(meals(guest.real.current())).toBe(0);
    expect(guest.real.current().dogs['dog-b']?.drinks).toBe(1);
    expect(await db.get(STORE_NAME, slot)).toEqual(earlier);
    expect(await db.get(STORE_NAME, lastGoodKey(slot))).toEqual(earlier);
    db.close();
  });

  it.each(['terminated', 'blocking'] as const)('retires a joined guest across a %s connection', async (reason) => {
    let closeFirst!: Parameters<typeof connectSaveDb>[0];
    const first = await visit({
      ...writer,
      connect: (close) => {
        closeFirst ??= close;
        return connectSaveDb(close);
      },
    });
    first.real.update(feed);
    const guest = first.guestRecord('main');
    await first.selectPlayer('main', 'first');
    expect(await first.claimGuest('main', 'first', guest, () => true)).toBe('claimed');
    await first.real.flush();
    closeFirst(reason);
    await first.selectPlayer('main', null);
    expect(meals(first.real.current())).toBe(0);
    expect(meals(parseExportText(await first.real.exportBlob().text())!)).toBe(0);
    expect(first.guestRecord('main')).toEqual((await visit()).guestRecord('main'));
    expect(await first.flushDurable()).toEqual({ ok: true });
    await first.selectPlayer('main', 'second');
    expect(meals(first.real.current())).toBe(0);
    await first.selectPlayer('main', 'first');
    expect(meals(first.real.current())).toBe(1);
  });

  it.each(['terminated', 'blocking'] as const)('rechecks a peer guest before showing the prior copy after a %s connection', async (reason) => {
    const first = await visit();
    first.real.update(feed);
    await first.real.flush();
    const key = first.guestRecord('main');
    let closePeer!: Parameters<typeof connectSaveDb>[0];
    let resume!: () => void;
    let pause = false;
    const peer = await visit({
      ...writer,
      connect: async (close) => {
        closePeer ??= close;
        if (pause) await new Promise<void>((resolve) => { resume = resolve; });
        return connectSaveDb(close);
      },
    });
    await first.selectPlayer('main', 'first');
    expect(await first.claimGuest('main', 'first', key, () => true)).toBe('claimed');
    closePeer(reason);
    peer.real.update((save) => applyEvents(save, [{ kind: 'care', dog: 'dog-b', what: 'drink' }], 2000));
    await peer.selectPlayer('main', 'second');
    expect(meals(peer.real.current())).toBe(0);
    pause = true;
    const returning = peer.selectPlayer('main', null);
    const copy = () => peer.real.exportBlob().text().then(parseExportText);
    expect(meals(peer.real.current())).toBe(0);
    expect(meals((await copy())!)).toBe(0);
    expect((await copy())?.dogs['dog-b']?.drinks).toBe(1);
    resume();
    await returning;
    expect(peer.real.unavailableReason.value).toBe('separate');
    expect(meals((await copy())!)).toBe(0);
    expect((await copy())?.dogs['dog-b']?.drinks).toBe(1);
    expect((await visit()).real.current().dogs).toEqual({});
    expect(meals(first.real.current())).toBe(1);
  });

  it('returns the earlier guest and a new choice once after a brief interruption', async () => {
    let closeFirst!: Parameters<typeof connectSaveDb>[0];
    const peer = await visit({
      ...writer,
      connect: (close) => {
        closeFirst ??= close;
        return connectSaveDb(close);
      },
    });
    peer.real.update(feed);
    await peer.real.flush();
    closeFirst('terminated');
    peer.real.update(feed);
    await peer.selectPlayer('main', 'first');
    await peer.selectPlayer('main', null);
    expect(meals(peer.real.current())).toBe(2);
    expect((await peer.flushDurable()).ok).toBe(true);
    expect(meals((await visit()).real.current())).toBe(2);
  });

  it('separates late edits from both the adopted record and the next guest', async () => {
    const first = await visit();
    first.real.update(feed);
    await first.real.flush();
    const peer = await visit();
    const old = peer.real;
    const key = first.guestRecord('main')!;
    expect(peer.guestRecord('main')).toBe(key);
    await first.selectPlayer('main', 'player-a');
    await peer.selectPlayer('main', 'player-b');
    expect(await first.claimGuest('main', 'player-a', key, () => true)).toBe('claimed');
    old.update((s) => applyEvents(s, [{ kind: 'care', dog: 'dog-b', what: 'drink' }], 2000));
    await old.flush();
    expect(old.unavailableReason.value).toBe('separate');
    expect(old.hasUnsavedChanges.value).toBe(true);
    expect(await old.retryStorage()).toBe(false);
    expect(await peer.flushDurable()).toEqual({ ok: false, reason: 'other-profile' });
    expect(await peer.claimGuest('main', 'player-b', key, () => true)).toBe('none');
    expect(meals(first.real.current())).toBe(1);
    expect(meals(peer.real.current())).toBe(0);
    await peer.selectPlayer('main', null);
    expect(peer.guestRecord('main')).toBeNull();
    expect(meals(peer.real.current())).toBe(0);
    expect(parseExportText(await peer.real.exportBlob().text())?.dogs['dog-b']?.drinks).toBe(1);
    expect(await peer.flushDurable()).toEqual({ ok: false, reason: 'separate' });
    const next = await visit();
    expect(next.real.current().dogs).toEqual({});
    expect(next.guestRecord('main')).not.toBe(key);
    expect((await openSaveStore(playerKey('main', 'player-a'), writer)).current().dogs['dog-b']).toBeUndefined();
    expect(meals((await openSaveStore(playerKey('main', 'player-b'), writer)).current())).toBe(0);
  });

  it('lets just one of two concurrent sign-ins claim the same generation', async () => {
    const one = await visit();
    one.real.update(feed);
    await one.real.flush();
    const two = await visit();
    const key = one.guestRecord('main')!;
    await Promise.all([one.selectPlayer('main', 'a'), two.selectPlayer('main', 'b')]);
    const result = await Promise.all([one.claimGuest('main', 'a', key, () => true), two.claimGuest('main', 'b', key, () => true)]);
    expect(result.sort()).toEqual(['claimed', 'none']);
    expect([meals(one.real.current()), meals(two.real.current())].sort()).toEqual([0, 1]);
    expect(meals((await visit()).real.current())).toBe(0);
  });

  it('can read the joined account from its own backup after the guest has rotated', async () => {
    const first = await visit();
    const key = first.guestRecord('main')!;
    first.real.update(feed);
    await first.selectPlayer('main', 'first');
    first.real.update((s) => applyEvents(s, [{ kind: 'care', dog: 'dog-b', what: 'drink' }], 2000));
    await first.real.flush();
    expect(await first.claimGuest('main', 'first', key, () => true)).toBe('claimed');
    await first.flushDurable();
    const db = (await connectSaveDb(() => undefined))!;
    await db.put(STORE_NAME, { partial: true }, playerKey('main', 'first'));
    db.close();
    const recovered = await openSaveStore(playerKey('main', 'first'), writer);
    expect(meals(recovered.current())).toBe(1);
    expect(recovered.current().dogs['dog-b']?.drinks).toBe(1);
  });

  it('leaves guest progress available after an interrupted claim or a newer player record', async () => {
    const first = await visit();
    first.real.update(feed);
    const key = first.guestRecord('main')!;
    await first.selectPlayer('main', 'a');
    let allowed = 3;
    expect(await first.claimGuest('main', 'a', key, () => allowed-- > 0)).toBe('none');
    expect(meals((await openSaveStore(playerKey('main', 'a'), writer)).current())).toBe(0);
    const db = (await connectSaveDb(() => undefined))!;
    const future = { schema: 3, newer: true };
    await db.put(STORE_NAME, future, lastGoodKey(playerKey('main', 'b')));
    await first.selectPlayer('main', 'b');
    expect(await first.claimGuest('main', 'b', key, () => true)).toBe('kept');
    expect(first.real.unavailableReason.value).toBe('newer');
    expect(await db.get(STORE_NAME, lastGoodKey(playerKey('main', 'b')))).toEqual(future);
    db.close();
    await first.selectPlayer('main', null);
    expect(meals(first.real.current())).toBe(1);
    expect(first.guestRecord('main')).toBe(key);
  });

  it('separates memory-only play, keeps earlier changes exportable and protects navigation', async () => {
    const first = await visit({ ...writer, connect: async () => null });
    first.real.update(feed);
    expect(first.guestRecord('main')).toBeNull();
    await first.selectPlayer('main', 'a');
    first.real.update(feed);
    first.real.update(feed);
    await first.selectPlayer('main', 'b');
    expect(meals(first.real.current())).toBe(0);
    expect(await first.flushDurable()).toEqual({ ok: false, reason: 'other-profile' });
    expect([first.real.hasUnsavedChanges.peek(), first.hasUnsavedChanges()]).toEqual([false, true]);
    await first.selectPlayer('main', null);
    expect(meals(first.real.current())).toBe(1);
    await first.selectPlayer('main', 'a');
    expect(meals(parseExportText(await first.real.exportBlob().text())!)).toBe(2);
  });

  it('retries an inactive player’s pending write before navigation without showing it to a guest', async () => {
    const connect = vi.fn<NonNullable<SaveStoreOptions['connect']>>()
      .mockResolvedValueOnce(null).mockImplementation(connectSaveDb);
    const visit = createSaveSession(await openSaveStore('main', writer), { ...writer, connect });
    await visit.selectPlayer('main', 'first');
    visit.real.update(feed);
    await visit.selectPlayer('main', null);
    expect(await visit.flushDurable()).toEqual({ ok: true });
    expect(meals(visit.real.current())).toBe(0);
    expect(meals((await openSaveStore(playerKey('main', 'first'), writer)).current())).toBe(1);
  });

  it.each(['switch', 'new care'])('holds a refresh when there is a %s while another record finishes', async (when) => {
    const first = await visit({ ...writer, writeDelayMs: 60_000 });
    let release!: () => void;
    vi.spyOn(first.real, 'flushDurable').mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ ok: true });
    }));
    await first.selectPlayer('main', 'a');
    const refreshing = first.flushDurable();
    if (when === 'switch') await first.selectPlayer('main', 'b');
    first.real.update(feed);
    release();
    expect(await refreshing).toMatchObject({ ok: false });
    expect(await first.flushDurable()).toEqual({ ok: true });
    expect(meals(first.real.current())).toBe(1);
  });

  it('selects the new record immediately and keeps late opens, status and sandbox play separate', async () => {
    let release!: (db: SaveDb | null) => void;
    const pending = new Promise<SaveDb | null>((resolve) => { release = resolve; });
    const first = createSaveSession(await openSaveStore('main', writer), {
      ...writer, connect: vi.fn<NonNullable<SaveStoreOptions['connect']>>().mockReturnValueOnce(pending).mockImplementation(connectSaveDb),
    });
    const statuses: string[] = [];
    const stop = effect(() => { statuses.push(first.real.status.value); });
    first.enterSandbox();
    first.active().update(feed);
    const opening = first.selectPlayer('main', 'a');
    expect(first.inSandbox()).toBe(true);
    expect(meals(first.active().current())).toBe(0);
    expect(statuses.at(-1)).toBe('opening');
    first.real.update(feed);
    await first.selectPlayer('main', 'b');
    expect(statuses.at(-1)).toBe('saved');
    const settled = statuses.length;
    release(await connectSaveDb(() => undefined));
    await opening;
    expect(statuses).toHaveLength(settled);
    expect(meals(first.real.current())).toBe(0);
    expect(meals(first.active().current())).toBe(0);
    await first.selectPlayer('main', 'a');
    expect(meals(first.real.current())).toBe(1);
    expect(meals(first.active().current())).toBe(1);
    first.active().update(feed);
    await first.flushDurable();
    expect(meals(first.real.current())).toBe(1);
    stop();
  });

  it('keeps provider identifiers out of backup and recovery key suffixes', () => {
    expect(playerKey('main', 'a:last-good')).not.toBe(lastGoodKey(playerKey('main', 'a')));
    expect(playerKey('main', 'a:unreadable:today')).not.toContain(':unreadable:');
    expect(playerKey('main', 'a%3Alast-good')).not.toBe(playerKey('main', 'a:last-good'));
  });
});
