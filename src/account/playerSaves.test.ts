import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEvents } from '../save/apply';
import { connectSaveDb, lastGoodKey, STORE_NAME } from '../save/db';
import { emptySave } from '../save/schema';
import { openSaveStore, type SaveStoreOptions } from '../save/store';
import type { CloudSlot } from '../save/slot';
import type { SaveV1 } from '../save/types';
import { createSaveSession, playerKey } from '../shell/saveSession';
import { FakeClock, MemoryStorage } from '../ui/test-fakes';
import { createAccount } from './account';
import { writeMarker } from './marker';
import type { AuthUser, FirebaseClient } from './types';

// These are the sign-in and sync paths for when hosted sign-in is available.
vi.mock('./guestPlay', () => ({ guestOnlyFor: () => false }));

const clock = new FakeClock();
const writer = { device: 'device-a', build: 'build-1', now: clock.read, writeDelayMs: 5 };
const first: AuthUser = { uid: 'first', displayName: 'Player', email: null, providers: [] };
const second = { ...first, uid: 'second' };
const meal = (s: SaveV1) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 100);
const drink = (s: SaveV1) => applyEvents(s, [{ kind: 'care', dog: 'dog-b', what: 'drink' }], 101);
const database = new Map<string, SaveV1>();
const cloud = (player: AuthUser, slot: CloudSlot = 'main') => database.get(playerKey(slot, player.uid))?.dogs;
let local: MemoryStorage;
let tab: MemoryStorage;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  local = new MemoryStorage();
  tab = new MemoryStorage();
  database.clear();
});

/** Real save sessions and IndexedDB transactions, with a separate in-memory cloud per player. */
async function visit(slot: CloudSlot = 'main', installed = false, options: Pick<SaveStoreOptions, 'connect' | 'openTimeoutMs'> = {}) {
  const session = createSaveSession(await openSaveStore(slot, writer), { ...writer, ...options });
  const hostname = slot === 'main' ? 'ninchendogs.com' : 'ninchendogs--pr1-check-abc123.web.app';
  let report: (player: AuthUser | null) => void = () => undefined;
  const popup = vi.fn(async () => first);
  const result = vi.fn(async (): Promise<AuthUser | null> => null);
  const redirect = vi.fn(async () => undefined);
  const client: FirebaseClient = {
    authDomain: hostname,
    watch(handler) {
      report = handler;
      return () => undefined;
    },
    signInWithPopup: popup,
    signInWithRedirect: redirect,
    redirectResult: result,
    reauthWithPopup: async () => undefined,
    reauthWithRedirect: async () => undefined,
    signOut: async () => report(null),
    deleteUser: async () => report(null),
    saves: (uid) => ({
      async exchange(selected, decide) {
        const key = playerKey(selected, uid);
        const next = decide(database.get(key));
        if (next) database.set(key, next);
      },
      async removeSlots(slots) {
        for (const key of slots) database.delete(playerKey(key, uid));
      },
    }),
  };
  const account = createAccount({
    hostname, origin: `https://${hostname}`, search: '', devBuild: false, devMode: () => false,
    standalone: () => installed, userAgent: '', local, session: tab, slot, saves: Promise.resolve(session),
    writer, load: async () => client, onPulled: () => undefined, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    clipboard: async () => false,
  });
  const view = () => account.api.view.peek();
  const ready = () => vi.waitFor(() => expect(view().sync).toBe('synced'));
  const signIn = async (player: AuthUser, watchFirst = false) => {
    popup.mockResolvedValueOnce(player);
    account.api.signIn();
    if (watchFirst) report(player);
    await ready();
  };
  return { session, account, view, popup, redirect, result, signIn, ready, report: (player: AuthUser | null) => report(player) };
}

describe('Google sign-in and the device save', () => {
  it('syncs only the watched player when the popup takes longer than a minute', async () => {
    const a = await visit();
    a.account.api.prepare();
    await vi.waitFor(() => expect(a.view().status).toBe('signed-out'));
    a.session.real.update(meal);
    await a.session.real.flush();
    let finish!: (player: AuthUser) => void;
    a.popup.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    a.account.api.signIn();
    a.report(first);
    clock.advanceBy(59_999);
    a.report(first);
    expect(cloud(first)).toBeUndefined();
    clock.advanceBy(1);
    await a.ready();
    expect(cloud(first)).toEqual({});
    finish(first);
    await Promise.resolve();
    await a.account.api.signOut();
    expect(cloud(first)).toEqual({});
    await vi.waitFor(() => expect(a.session.real.current().dogs['dog-a']?.meals).toBe(1));
  });

  it.each(['deleteAccount', 'deleteCloudSave'] as const)('waits for the returning device copy before %s even after a bounded open', async (action) => {
    const prior = await openSaveStore(playerKey('main', first.uid), writer);
    prior.update(meal);
    await prior.flush();
    writeMarker(local, { signedIn: true, redirect: null });
    let resume!: () => void;
    const opening = new Promise<void>((resolve) => { resume = resolve; });
    const a = await visit('main', false, {
      openTimeoutMs: 1,
      connect: async (closed) => {
        await opening;
        return connectSaveDb(closed);
      },
    });
    a.account.resume();
    await Promise.resolve();
    a.report(first);
    const waiting = a.view();
    await a.account.api[action]();
    expect(a.view().status).toBe('signed-in');
    expect(waiting).toMatchObject({ status: 'signed-in', busy: false, removalWait: 'device' });
    await a.ready();
    expect(a.session.real.status.value).toBe('opening');
    expect(a.view().removalWait).toBe('device');
    await a.account.api[action]();
    expect(cloud(first)).toEqual({});
    expect(a.view().status).toBe('signed-in');
    resume();
    await vi.waitFor(() => expect(a.view().removalWait).toBeUndefined());
    expect(a.session.real.current().dogs['dog-a']?.meals).toBe(1);
    expect(await a.session.real.exportBlob().text()).toContain('dog-a');
    await a.account.api[action]();
    expect(a.view().status).toBe('signed-out');
    expect(cloud(first)).toBeUndefined();
  });

  it('keeps removal waiting for a readable player record while local storage can be retried', async () => {
    let available = false;
    const a = await visit('main', false, { connect: async (closed) => available ? connectSaveDb(closed) : null });
    a.account.api.prepare();
    await vi.waitFor(() => expect(a.view().status).toBe('signed-out'));
    await a.signIn(first);
    expect(a.view().removalWait).toBe('device');
    await a.account.api.deleteAccount();
    a.session.real.update(meal);
    expect(await a.session.real.exportBlob().text()).toContain('dog-a');
    expect(cloud(first)).toEqual({});
    available = true;
    expect(await a.session.real.retryStorage()).toBe(true);
    expect(a.view().removalWait).toBeUndefined();
    await a.account.api.signOut();
    expect(cloud(first)?.['dog-a']?.meals).toBe(1);
  });

  it.each(['main', 'preview'] as const)('keeps guest → first → guest → second → first independent in %s', async (slot) => {
    const a = await visit(slot);
    a.account.api.prepare();
    await vi.waitFor(() => expect(a.view().status).toBe('signed-out'));
    a.session.real.update(meal);
    await a.signIn(first, true);
    expect(cloud(first, slot)?.['dog-a']?.meals).toBe(1);
    await a.account.api.signOut();
    await vi.waitFor(() => expect(a.session.real.status.value).toBe('saved'));
    expect(a.session.real.current().dogs).toEqual({});
    await a.signIn(second);
    expect(cloud(second, slot)).toEqual({});
    a.session.real.update(drink);
    await a.account.api.signOut();
    expect(cloud(second, slot)?.['dog-b']?.drinks).toBe(1);
    await a.signIn(first);
    expect(a.session.real.current().dogs['dog-a']?.meals).toBe(1);
    expect(a.session.real.current().dogs['dog-b']).toBeUndefined();
    expect((await a.session.flushDurable()).ok).toBe(true);
    for (const player of [first, second]) {
      const localCopy = (await openSaveStore(playerKey(slot, player.uid), writer)).current();
      expect(localCopy.dogs).toEqual(cloud(player, slot));
      expect(cloud(player, slot === 'main' ? 'preview' : 'main')).toBeUndefined();
    }
    expect((await openSaveStore(slot, writer)).current().dogs).toEqual({});
  });

  it('keeps an older shared record local through restoration, a same-label switch and later intentional sign-in', async () => {
    const db = (await connectSaveDb(() => undefined))!;
    await db.put(STORE_NAME, meal(emptySave(writer.device, writer.build, 0)), 'main');
    db.close();
    const personal = await openSaveStore(playerKey('main', first.uid), writer);
    personal.update(drink);
    await personal.flush();
    writeMarker(local, { signedIn: true, redirect: null });
    const a = await visit();
    a.account.resume();
    await Promise.resolve();
    a.report(first);
    await a.ready();
    expect(a.session.real.current().dogs['dog-b']?.drinks).toBe(1);
    expect(cloud(first)?.['dog-a']).toBeUndefined();
    a.report(second);
    expect(a.session.real.current().dogs).toEqual({});
    await a.ready();
    expect(cloud(second)).toEqual({});
    await a.account.api.signOut();
    await vi.waitFor(() => expect(a.session.real.current().dogs['dog-a']?.meals).toBe(1));
    expect(await a.session.real.exportBlob().text()).toContain('dog-a');
    const b = await visit();
    b.account.api.prepare();
    await vi.waitFor(() => expect(b.view().status).toBe('signed-out'));
    await b.signIn(second);
    expect(cloud(second)).toEqual({});
    expect(b.view().notice).toBe('guest-kept');
    await b.account.api.signOut();
    await vi.waitFor(() => expect(b.session.real.current().dogs['dog-a']?.meals).toBe(1));
  });

  it('keeps older progress from an earlier sign-out separate even when only the backup remains', async () => {
    const db = (await connectSaveDb(() => undefined))!;
    await db.put(STORE_NAME, meal(emptySave(writer.device, writer.build, 0)), lastGoodKey('main'));
    db.close();
    const b = await visit();
    b.account.api.prepare();
    await vi.waitFor(() => expect(b.view().status).toBe('signed-out'));
    await b.signIn(second);
    expect(cloud(second)).toEqual({});
    expect(b.view().notice).toBe('guest-kept');
    await b.account.api.signOut();
    await vi.waitFor(() => expect(b.session.real.current().dogs['dog-a']?.meals).toBe(1));
  });

  it('does not give a mismatched watcher or a cancelled popup permission to claim a guest', async () => {
    const a = await visit();
    a.account.api.prepare();
    await vi.waitFor(() => expect(a.view().status).toBe('signed-out'));
    a.session.real.update(meal);
    a.account.api.signIn();
    a.report(second);
    await a.ready();
    expect(cloud(second)).toEqual({});
    await a.account.api.signOut();
    await vi.waitFor(() => expect(a.session.real.status.value).toBe('saved'));
    a.account.api.signIn();
    a.account.api.cancelSignIn();
    await a.ready();
    expect(cloud(first)).toEqual({});
    expect((await openSaveStore('main', writer)).current().dogs['dog-a']?.meals).toBe(1);
  });

  it.each([false, true])('binds a returning sign-in to its own guest generation (changed while away = %s)', async (rotate) => {
    const a = await visit('main', true);
    a.account.api.prepare();
    await vi.waitFor(() => expect(a.view().status).toBe('signed-out'));
    a.session.real.update(meal);
    a.account.api.signIn();
    await vi.waitFor(() => expect(a.redirect).toHaveBeenCalledOnce());
    if (rotate) {
      const other = await visit();
      other.account.api.prepare();
      await vi.waitFor(() => expect(other.view().status).toBe('signed-out'));
      await other.signIn(second);
      await other.account.api.signOut();
      other.session.real.update(drink);
      await other.session.flushDurable();
    }
    const back = await visit('main', true);
    back.result.mockResolvedValueOnce(first);
    back.account.resume();
    await back.ready();
    expect(cloud(first)?.['dog-a']?.meals).toBe(rotate ? undefined : 1);
    expect(cloud(first)?.['dog-b']).toBeUndefined();
    if (rotate) expect((await openSaveStore('main', writer)).current().dogs['dog-b']?.drinks).toBe(1);
  });
});
