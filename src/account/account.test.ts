import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEvents } from '../save/apply';
import { connectSaveDb } from '../save/db';
import { exportText } from '../save/exportFile';
import { canonicalJson, emptySave, MAX_SEEN } from '../save/schema';
import { openMemoryStore, openSaveStore, type SaveStoreOptions } from '../save/store';
import type { CloudSaves, CloudSlot } from '../save/sync';
import type { SaveV1 } from '../save/types';
import { createSaveSession, playerKey, type SaveSession } from '../shell/saveSession';
import { offerable } from '../ui/hints/signInOffer';
import { copyScope } from '../ui/settings/saveFile';
import { FakeClock, MemoryStorage } from '../ui/test-fakes';
import { createAccount, type AccountDeps } from './account';
import * as guestPlay from './guestPlay';
import * as markers from './marker';
import { MARKER_KEY, takeDeleteReturn, takeSignInReturn, writeDeleteReturn } from './marker';
import type { AuthUser, FirebaseClient } from './types';

const LIVE = 'ninchendogs.com';
const PREVIEW = 'ninchendogs--pr12-branch-abc123.web.app';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const WEB_VIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 361.0.0.35.82';

/** A made-up player; the test checks none of this ever reaches a log line. */
const PLAYER: AuthUser = {
  uid: 'uid-0123456789abcdef',
  displayName: 'Sam Player',
  email: 'sam.player@example.com',
  providers: ['google.com'],
};

const feed = (s: SaveV1): SaveV1 => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000);
const deriveKey = markers.removalKey;
const settling: Promise<unknown>[] = [];
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
async function flushPromises(): Promise<void> {
  await turn();
  // Key derivation and opening a player record can take more than a timer turn.
  while (settling.length) {
    await Promise.all(settling.splice(0));
    await turn();
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const refused = (code: string) => Object.assign(new Error('did not finish'), { code });

class FakeCloud implements CloudSaves {
  readonly docs = new Map<CloudSlot, SaveV1>();
  readonly asked: CloudSlot[] = [];
  hold: Promise<void> | null = null;
  failRemove: unknown = null;
  constructor(private readonly events: string[]) {}

  async exchange(slot: CloudSlot, decide: (raw: unknown) => SaveV1 | null): Promise<void> {
    this.asked.push(slot);
    this.events.push(`sync ${slot}`);
    if (this.hold) await this.hold;
    const next = decide(this.docs.get(slot));
    if (next) this.docs.set(slot, next);
    this.events.push(`synced ${slot}`);
  }

  async removeSlots(slots: readonly CloudSlot[]): Promise<void> {
    if (this.failRemove) throw this.failRemove;
    for (const slot of slots) {
      this.events.push(`remove ${slot}`);
      this.docs.delete(slot);
    }
  }
}

class FakeClient implements FirebaseClient {
  readonly authDomain = 'auth.example.test';
  readonly events: string[] = [];
  readonly cloud = new FakeCloud(this.events);
  readonly watchers = new Set<(user: AuthUser | null) => void>();
  popup = deferred<AuthUser>();
  reauth = deferred<void>();
  redirectAnswer: AuthUser | null = null;
  deleteFailures: unknown[] = [];

  readonly signInWithPopup = vi.fn(() => {
    this.events.push('popup');
    return this.popup.promise;
  });
  readonly signInWithRedirect = vi.fn(async () => {
    this.events.push('redirect');
  });
  readonly redirectResult = vi.fn(async () => this.redirectAnswer);
  readonly reauthWithPopup = vi.fn((expectedUid: string) => {
    this.events.push(`reauth popup ${expectedUid}`);
    return this.reauth.promise;
  });
  readonly reauthWithRedirect = vi.fn(async (expectedUid: string) => {
    this.events.push(`reauth redirect ${expectedUid}`);
  });
  readonly signOut = vi.fn(async (_expectedUid: string) => {
    this.events.push('sign out');
    this.emit(null);
  });
  readonly deleteUser = vi.fn(async (_expectedUid: string) => {
    const failure = this.deleteFailures.shift();
    if (failure) throw failure;
    this.events.push('delete user');
    this.emit(null);
  });

  watch(onUser: (user: AuthUser | null) => void): () => void {
    this.watchers.add(onUser);
    return () => this.watchers.delete(onUser);
  }

  emit(user: AuthUser | null): void {
    for (const watcher of this.watchers) watcher(user);
  }

  saves(_uid: string): CloudSaves {
    return this.cloud;
  }
}

let clock: FakeClock;
let local: MemoryStorage;
let tab: MemoryStorage;
let client: FakeClient;
let session: SaveSession;
let load: ReturnType<typeof vi.fn<AccountDeps['load']>>;
let flush: ReturnType<typeof vi.fn>;

function tabSession(connect?: SaveStoreOptions['connect']): SaveSession {
  const writer = { device: 'device-a', build: 'build-1', now: () => clock.now, connect };
  const saves = createSaveSession(openMemoryStore(emptySave('device-a', 'build-1', 0), writer), writer);
  const select = saves.selectPlayer;
  saves.selectPlayer = (...args) => {
    const opening = select(...args);
    settling.push(opening);
    return opening;
  };
  return saves;
}

function interruptibleStorage() {
  let interrupt!: () => void;
  const saves = tabSession((closed) => {
    interrupt = closed;
    return connectSaveDb(closed);
  });
  return { saves, interrupt: () => interrupt() };
}

function account(extra: Partial<AccountDeps> = {}) {
  // Keep exercising hosted sign-in for when the hold is lifted.
  vi.spyOn(guestPlay, 'guestOnlyFor').mockReturnValue(false);
  return releaseAccount(extra);
}

function releaseAccount(extra: Partial<AccountDeps> = {}) {
  const onPulled = vi.fn();
  const made = createAccount({
    hostname: LIVE,
    origin: `https://${LIVE}`,
    search: '',
    devBuild: false,
    devMode: () => false,
    standalone: () => false,
    userAgent: SAFARI,
    local,
    session: tab,
    saves: Promise.resolve(session),
    writer: { device: 'device-a', build: 'build-1', now: () => clock.now },
    slot: 'main',
    load,
    onPulled,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    clipboard: vi.fn(async () => true),
    ...extra,
  });
  return { ...made, onPulled, view: () => made.api.view.value };
}

/** Prepared (Firebase loaded), with Auth reporting no one signed in. */
async function preparedAccount(extra: Partial<AccountDeps> = {}) {
  const a = account(extra);
  a.api.prepare();
  await flushPromises();
  client.emit(null);
  return a;
}

/** Signed in with a popup (or restored by Auth for the installed app), the first sync done. */
async function signedInAccount(extra: Partial<AccountDeps> = {}) {
  const a = await preparedAccount(extra);
  if (!extra.standalone?.()) {
    a.api.signIn();
    client.popup.resolve(PLAYER);
  }
  client.emit(PLAYER);
  await flushPromises();
  await flushPromises();
  return a;
}

async function prepareDeleteReturn(stillAsked = true): Promise<void> {
  local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: null }));
  const question = 'confirm:first';
  if (stillAsked) markers.writePause(local, await deriveKey('main', PLAYER.uid), question);
  writeDeleteReturn(tab, { uid: PLAYER.uid, question }, clock.now - 1_000);
}

const marker = () => JSON.parse(local.getItem(MARKER_KEY) ?? 'null') as { signedIn: boolean; redirect: { intent: string } | null } | null;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  vi.spyOn(markers, 'removalKey').mockImplementation((slot, uid) => {
    const result = deriveKey(slot, uid);
    settling.push(result);
    return result;
  });
  clock = new FakeClock();
  clock.now = 1_000_000;
  local = new MemoryStorage();
  tab = new MemoryStorage();
  client = new FakeClient();
  session = tabSession();
  flush = vi.spyOn(session, 'flushDurable');
  load = vi.fn<AccountDeps['load']>(async () => client);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('guest play on the release hosts', () => {
  it.each([LIVE, 'www.ninchendogs.com', 'ninchendogs.web.app', 'ninchendogs.firebaseapp.com', PREVIEW, PREVIEW.replace('web.app', 'firebaseapp.com')])(
    'keeps sign-in and the one-time card away on %s, even with a return waiting', async (hostname) => {
      markers.writeMarker(local, { signedIn: false, redirect: { at: clock.now, intent: 'sign-in' } });
      markers.writeSignInReturn(tab, clock.now);
      const a = releaseAccount({ hostname, search: '?dev=1&emulators=1', devMode: () => true, standalone: () => true });
      a.dev.setForcedFlow('redirect');
      a.resume();
      a.api.prepare();
      a.api.signIn();
      a.pageVisibility(true);
      a.pageVisibility(false);
      a.online();
      await flushPromises();
      expect(load).not.toHaveBeenCalled();
      expect(a.view()).toMatchObject({ status: 'unavailable', unavailable: 'guest-only', sync: 'off', returning: false });
      expect(offerable(a.view())).toBe(false);
    },
  );

  it('offers guest play in a messaging app without directing the player to another browser', () => {
    const a = releaseAccount({ userAgent: WEB_VIEW });
    expect(a.view().unavailable).toBe('guest-only');
    expect(offerable(a.view())).toBe(false);
  });

  it('does not start a restoration from a marker added after a guest visit began', async () => {
    const a = releaseAccount();
    a.resume();
    markers.writeMarker(local, { signedIn: true, redirect: null });
    a.online();
    await flushPromises();
    expect(load).not.toHaveBeenCalled();
    expect(session.revision).toBe(0);
  });

  it('leaves local emulator play available on request', async () => {
    const a = releaseAccount({ hostname: 'localhost', search: '?emulators=1' });
    a.api.prepare();
    await flushPromises();
    expect(load).toHaveBeenCalledWith({ hostname: 'localhost', emulators: true });
    expect(a.view()).toMatchObject({ status: 'signed-out', unavailable: null });
    a.api.signIn();
    expect(client.signInWithPopup).toHaveBeenCalledOnce();
  });

  it.each([['main', LIVE], ['preview', PREVIEW]] as const)('keeps the %s device record separate through sign-out and a chosen file transfer', async (slot, hostname) => {
    const writer = { device: 'device-a', build: 'build-1', now: () => clock.now };
    const key = playerKey(slot, PLAYER.uid);
    const previous = await openSaveStore(key, writer);
    previous.update(feed);
    await previous.flush();
    const guest = await openSaveStore(slot, writer);
    guest.update((s) => applyEvents(s, [{ kind: 'care', dog: 'dog-b', what: 'drink' }], clock.now));
    await guest.flush();
    const guestBefore = guest.current().dogs;
    const saves = createSaveSession(guest, writer);
    const online = vi.spyOn(client, 'saves');
    markers.writeMarker(local, { signedIn: true, redirect: null });
    const a = releaseAccount({ hostname, slot, saves: Promise.resolve(saves) });
    a.resume();
    a.resume();
    await flushPromises();
    expect(load).toHaveBeenCalledOnce();
    expect(saves.real).toBe(guest);
    expect(offerable(a.view())).toBe(false);
    client.emit(PLAYER);
    await vi.waitFor(() => expect(saves.real.current().dogs).toEqual(previous.current().dogs));
    expect(a.view()).toMatchObject({ status: 'signed-in', unavailable: 'guest-only', sync: 'off' });
    expect(a.view().removalWait).toBeUndefined();
    saves.real.update(feed);
    const copy = await saves.real.exportBlob().text();
    const privateProgress = saves.real.current().dogs;
    expect(privateProgress['dog-a']?.meals).toBe(2);
    a.api.prepare();
    a.api.signIn();
    a.dev.syncNow();
    a.pageVisibility(true);
    a.pageVisibility(false);
    a.online();
    await a.api.deleteCloudSave();
    await a.api.deleteAccount();
    a.api.keepAccount();
    a.api.confirmWithGoogle();
    expect(a.view().status).toBe('signed-in');
    await a.api.signOut();
    expect(client.signOut).toHaveBeenCalledWith(PLAYER.uid);
    expect(a.view()).toMatchObject({ status: 'unavailable', unavailable: 'guest-only', label: null, notice: 'signed-out' });
    expect(offerable(a.view())).toBe(false);
    await vi.waitFor(() => expect(saves.real.current().dogs).toEqual(guestBefore));
    expect((await openSaveStore(key, writer)).current().dogs).toEqual(privateProgress);
    expect(await saves.importText(copy)).toBe(true);
    expect(saves.real.current().dogs).toEqual({ ...guestBefore, ...privateProgress });
    expect(online).not.toHaveBeenCalled();
    expect(client.events).toEqual(['sign out']);
    expect(marker()).toBeNull();
  });

  it('only opens the private record after Auth confirms it and retries restoration when back online', async () => {
    markers.writeMarker(local, { signedIn: true, redirect: null });
    load.mockRejectedValueOnce(refused('chunk-load'));
    const a = releaseAccount();
    a.resume();
    await flushPromises();
    expect(offerable(a.view())).toBe(false);
    expect(session.revision).toBe(0);
    a.online();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
    client.emit(null);
    a.online();
    client.emit(PLAYER);
    await flushPromises();
    expect(marker()).toBeNull();
    expect(session.revision).toBe(0);
    expect(a.view().status).toBe('unavailable');
  });

  it('stays in guest play after sign-out even if Auth sends a later update', async () => {
    markers.writeMarker(local, { signedIn: true, redirect: null });
    const a = releaseAccount();
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    await a.api.signOut();
    const revision = session.revision;
    client.emit(PLAYER);
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'unavailable', label: null, unavailable: 'guest-only' });
    expect(session.revision).toBe(revision);
    expect(marker()).toBeNull();
  });

  it('can sign out with storage unavailable when this visit has no changes waiting', async () => {
    markers.writeMarker(local, { signedIn: true, redirect: null });
    const a = releaseAccount({ saves: Promise.resolve(tabSession(async () => null)) });
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    expect(a.view().removalWait).toBe('device');
    await a.api.signOut();
    expect(a.view().status).toBe('unavailable');
    expect(client.signOut).toHaveBeenCalledOnce();
  });

  it('keeps a prior removal paused and sign-out available without a Google confirmation', async () => {
    await prepareDeleteReturn();
    const online = vi.spyOn(client, 'saves');
    const a = releaseAccount();
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', deleteStep: null, busy: false });
    expect(client.redirectResult).not.toHaveBeenCalled();
    client.signOut.mockRejectedValueOnce(refused('auth/network-request-failed'));
    await a.api.signOut();
    expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, notice: 'sign-out-unconfirmed' });
    await a.api.signOut();
    expect(a.view().status).toBe('unavailable');
    expect(online).not.toHaveBeenCalled();
    expect(markers.readPause(local, await deriveKey('main', PLAYER.uid))).toBe('confirm:first');
  });

  it('keeps a private visit available for export while its device write waits, then signs out after a retry', async () => {
    let available = false;
    const saves = tabSession((closed) => available ? connectSaveDb(closed) : Promise.resolve(null));
    markers.writeMarker(local, { signedIn: true, redirect: null });
    const a = releaseAccount({ saves: Promise.resolve(saves) });
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    saves.real.update(feed);
    await a.api.signOut();
    expect(client.signOut).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, notice: 'save-not-stored' });
    expect(await saves.real.exportBlob().text()).toContain('dog-a');
    available = true;
    expect(await saves.real.retryStorage()).toBe(true);
    await a.api.signOut();
    expect(client.signOut).toHaveBeenCalledWith(PLAYER.uid);
    expect(a.view().status).toBe('unavailable');
  });

  it('a sign-out waiting on storage stays with the account that asked', async () => {
    markers.writeMarker(local, { signedIn: true, redirect: null });
    const a = releaseAccount();
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    const writing = deferred<{ ok: true }>();
    const save = vi.spyOn(session.real, 'flushDurable').mockReturnValueOnce(writing.promise);
    const leaving = a.api.signOut();
    await Promise.resolve();
    expect(save).toHaveBeenCalledOnce();
    client.emit({ ...PLAYER, uid: 'other' });
    writing.resolve({ ok: true });
    await leaving;
    await flushPromises();
    expect(client.signOut).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, session: 2 });
  });
});

describe('a guest', () => {
  it('never loads Firebase at boot or on resume', async () => {
    const a = account();
    a.resume();
    a.pageVisibility(true);
    a.pageVisibility(false);
    a.online();
    await flushPromises();
    expect(load).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-out', unavailable: null, sync: 'off' });
  });

  it('cannot sign in on a local copy unless the emulators are asked for', async () => {
    const a = account({ hostname: 'localhost', origin: 'http://localhost:5311' });
    expect(a.view()).toMatchObject({ status: 'unavailable', unavailable: 'local' });
    a.api.prepare();
    a.api.signIn();
    a.resume();
    await flushPromises();
    expect(load).not.toHaveBeenCalled();

    const emulated = account({ hostname: '127.0.0.1', search: '?emulators=1' });
    expect(emulated.view().status).toBe('signed-out');
    emulated.api.prepare();
    await flushPromises();
    expect(load).toHaveBeenCalledWith({ hostname: '127.0.0.1', emulators: true });
  });

  it("is pointed to Safari or Chrome in a messaging app's browser", async () => {
    const a = account({ userAgent: WEB_VIEW });
    expect(a.view()).toMatchObject({ status: 'unavailable', unavailable: 'in-app' });
    a.api.prepare();
    a.api.signIn();
    await flushPromises();
    expect(load).not.toHaveBeenCalled();
    expect(await a.api.copyLink()).toBe(true);
  });

  it('says sign-in needs a connection when Firebase cannot load', async () => {
    load.mockRejectedValueOnce(refused('chunk-load'));
    const a = account();
    a.api.prepare();
    expect(a.view().status).toBe('preparing');
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'offline' });
    a.api.prepare();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('signing in with a popup', () => {
  it('opens the popup inside the tap, before anything is awaited', async () => {
    const a = await preparedAccount();
    expect(a.view().status).toBe('signed-out');
    a.api.signIn();
    expect(client.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(a.view().status).toBe('signing-in');
    a.api.signIn();
    expect(client.signInWithPopup).toHaveBeenCalledTimes(1);
  });

  it('signs in, remembers this device, announces it once and syncs', async () => {
    const a = await signedInAccount();
    expect(a.view()).toMatchObject({ status: 'signed-in', label: 'Sam Player', notice: 'signed-in', sync: 'synced' });
    expect(marker()).toEqual({ signedIn: true, redirect: null });
    expect(client.cloud.asked).toEqual(['main']);
    a.api.clearNotice();
    expect(a.view().notice).toBeNull();
  });

  it('waits until sign-in is ready before asking for another tap', async () => {
    const loaded = deferred<FirebaseClient>();
    load.mockImplementationOnce(() => loaded.promise);
    const a = account();
    a.api.signIn();
    expect(client.signInWithPopup).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'preparing', notice: null });
    loaded.resolve(client);
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(1);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'tap-again' });
  });

  it('says sign-in needs a connection instead of tap-again when an early tap cannot load Firebase', async () => {
    load.mockRejectedValueOnce(refused('chunk-load'));
    const a = account();
    a.api.signIn();
    expect(a.view()).toMatchObject({ status: 'preparing', notice: null });
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'offline' });
  });

  it('says sign-in was not finished when the popup is closed', async () => {
    const a = await preparedAccount();
    a.api.signIn();
    client.popup.reject(refused('auth/popup-closed-by-user'));
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'not-finished' });
    expect(marker()).toBeNull();
  });

  it('falls back to a redirect when the popup is blocked on our own host', async () => {
    const a = await preparedAccount();
    a.api.signIn();
    client.popup.reject(refused('auth/popup-blocked'));
    await flushPromises();
    await flushPromises();
    expect(flush).toHaveBeenCalled();
    expect(client.signInWithRedirect).toHaveBeenCalledTimes(1);
    expect(takeSignInReturn(tab, clock.now)).toEqual({ guest: null });
    expect(marker()).toBeNull();
    expect(a.view().status).toBe('signing-in');
  });

  it('asks for another tap when the popup is blocked on a preview, which cannot redirect', async () => {
    const a = await preparedAccount({ hostname: PREVIEW, origin: `https://${PREVIEW}`, slot: 'preview' });
    a.api.signIn();
    client.popup.reject(refused('auth/popup-blocked'));
    await flushPromises();
    expect(client.signInWithRedirect).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'tap-again' });
  });

  it('says sign-in needs a connection when the network is not there', async () => {
    const a = await preparedAccount();
    a.api.signIn();
    client.popup.reject(refused('auth/network-request-failed'));
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'offline' });
  });

  it('offers Try again after about a minute, and Cancel stops waiting', async () => {
    const a = await preparedAccount();
    a.api.signIn();
    clock.advanceBy(59_999);
    expect(a.view().slow).toBe(false);
    clock.advanceBy(1);
    expect(a.view()).toMatchObject({ status: 'signing-in', slow: true });
    a.api.cancelSignIn();
    expect(a.view()).toMatchObject({ status: 'signed-out', slow: false });
    // The SDK's window cannot be closed: a late success still signs in, as the player asked.
    client.popup.resolve(PLAYER);
    await flushPromises();
    expect(a.view().status).toBe('signed-in');
  });

  it('ignores a late refusal from an attempt that was cancelled', async () => {
    const a = await preparedAccount();
    a.api.signIn();
    a.api.cancelSignIn();
    client.popup.reject(refused('auth/popup-closed-by-user'));
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: null });
  });

  it('honours an existing removal pause if only the Auth watcher returns', async () => {
    const a = await preparedAccount();
    markers.writePause(local, await deriveKey('main', PLAYER.uid), 'signed-out');
    a.api.signIn();
    client.emit(PLAYER);
    clock.advanceBy(60_000);
    await flushPromises();
    client.popup.resolve(PLAYER);
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', syncPaused: true, needsSignIn: true });
    expect(client.cloud.asked).toHaveLength(0);
  });

  it('does not start a second sync if the watcher changes player before the popup returns', async () => {
    const a = await preparedAccount();
    a.api.signIn();
    client.emit(PLAYER);
    client.emit({ ...PLAYER, uid: 'other' });
    await flushPromises();
    clock.advanceBy(120_000);
    client.popup.resolve(PLAYER);
    await flushPromises();
    expect(a.view().sync).toBe('synced');
    expect(client.cloud.asked).toEqual(['main']);
  });

  it('syncs a preview to the preview slot', async () => {
    await signedInAccount({ hostname: PREVIEW, origin: `https://${PREVIEW}`, slot: 'preview' });
    expect(client.cloud.asked).toEqual(['preview']);
    expect(client.cloud.docs.has('main')).toBe(false);
  });
});

describe('signing in with a redirect', () => {
  const installed = { standalone: () => true };

  it('writes the save first, then leaves for Google with a marker', async () => {
    const a = await preparedAccount(installed);
    a.api.signIn();
    await flushPromises();
    expect(client.signInWithPopup).not.toHaveBeenCalled();
    expect(flush).toHaveBeenCalled();
    expect(client.signInWithRedirect).toHaveBeenCalledTimes(1);
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(client.signInWithRedirect.mock.invocationCallOrder[0]);
    expect(takeSignInReturn(tab, clock.now)).toEqual({ guest: null });
    expect(marker()).toBeNull();
  });

  it('stays on screen when Cancel is chosen during the last save', async () => {
    const a = await preparedAccount(installed);
    const writing = deferred<void>();
    flush.mockImplementationOnce(() => writing.promise.then(() => ({ ok: true })));
    a.api.signIn();
    await flushPromises();
    expect(flush).toHaveBeenCalledOnce();
    a.api.cancelSignIn();
    writing.resolve();
    await flushPromises();
    expect(client.signInWithRedirect).not.toHaveBeenCalled();
    expect(takeSignInReturn(tab, clock.now)).toBeNull();
    expect(marker()).toBeNull();
    expect(a.view()).toMatchObject({ status: 'signed-out', busy: false, notice: null });
  });

  it.each(['guest', 'prior-player', 'confirmation'] as const)('keeps a redirect here with unsaved progress from %s', async (source) => {
    const a = source === 'guest' ? await preparedAccount(installed) : await signedInAccount(installed);
    session.real.update(feed);
    if (source !== 'guest') vi.spyOn(session.real, 'flushDurable').mockResolvedValue({ ok: false, reason: 'failed' });
    if (source === 'prior-player') await a.api.signOut();
    if (source === 'confirmation') {
      client.deleteFailures = [refused('auth/requires-recent-login')];
      await a.api.deleteAccount();
      a.api.confirmWithGoogle();
    } else {
      a.api.signIn();
    }
    await flushPromises();
    expect(flush).toHaveBeenCalledOnce();
    expect(client.signInWithRedirect).not.toHaveBeenCalled();
    expect(client.reauthWithRedirect).not.toHaveBeenCalled();
    expect(takeSignInReturn(tab, clock.now)).toBeNull();
    expect(takeDeleteReturn(tab, clock.now)).toBeNull();
    expect(a.view()).toMatchObject({
      status: source === 'confirmation' ? 'signed-in' : 'signed-out', busy: false,
      notice: source === 'prior-player' ? 'other-save-not-stored' : 'save-not-stored',
      deleteStep: source === 'confirmation' ? 'confirm-with-google' : null,
    });
    if (source === 'prior-player') client.emit(PLAYER);
    expect(session.real.current().dogs['dog-a']?.meals).toBe(1);
  });

  it('finishes the sign-in on return', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: false, redirect: { at: clock.now - 5_000, intent: 'sign-in' } }));
    client.redirectAnswer = PLAYER;
    const a = account(installed);
    a.resume();
    expect(a.view()).toMatchObject({ status: 'signing-in', returning: true });
    await flushPromises();
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', returning: false, notice: 'signed-in' });
    expect(marker()).toEqual({ signedIn: true, redirect: null });
    expect(client.cloud.asked).toEqual(['main']);
  });

  it('does not treat an older shared redirect as a new choice to restore a removed copy', async () => {
    markers.writePause(local, await deriveKey('main', PLAYER.uid), 'signed-out');
    markers.writeMarker(local, { signedIn: false, redirect: { at: clock.now, intent: 'sign-in' } });
    client.redirectAnswer = PLAYER;
    const a = account(installed);
    a.resume();
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', syncPaused: true, needsSignIn: true, sync: 'off' });
    expect(client.cloud.asked).toHaveLength(0);
  });

  it('leaves the sign-in return for the tab that started it', async () => {
    const a = await preparedAccount(installed);
    a.api.signIn();
    await flushPromises();
    const other = account({ ...installed, session: new MemoryStorage() });
    other.resume();
    await flushPromises();
    expect(client.redirectResult).not.toHaveBeenCalled();
    expect(other.view().status).toBe('signed-out');
    client.redirectAnswer = PLAYER;
    const returned = account(installed);
    returned.resume();
    await flushPromises();
    expect(client.redirectResult).toHaveBeenCalledOnce();
    expect(returned.view()).toMatchObject({ status: 'signed-in', sync: 'synced' });
    expect(takeSignInReturn(tab, clock.now)).toBeNull();
  });

  it('says sign-in was not finished when the player came back without signing in', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: false, redirect: { at: clock.now - 5_000, intent: 'sign-in' } }));
    const a = account(installed);
    a.resume();
    await flushPromises();
    client.emit(null);
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', returning: false, notice: 'not-finished' });
    expect(marker()).toBeNull();
  });

  it('forgets a redirect older than ten minutes', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: false, redirect: { at: clock.now - 11 * 60_000, intent: 'sign-in' } }));
    const a = account(installed);
    a.resume();
    await flushPromises();
    expect(load).not.toHaveBeenCalled();
    expect(client.redirectResult).not.toHaveBeenCalled();
  });

  it('follows a flow forced in dev mode', async () => {
    local.setItem('ninchendogs.dev.signInFlow.v1', 'redirect');
    const a = await preparedAccount({ devMode: () => true });
    expect(a.dev.info().flow).toBe('redirect');
    expect(a.dev.info().forcedFlow).toBe('redirect');
    a.api.signIn();
    await flushPromises();
    expect(client.signInWithRedirect).toHaveBeenCalledTimes(1);
    a.dev.setForcedFlow(null);
    expect(a.dev.info().forcedFlow).toBeNull();
  });
});

describe('a device that was signed in', () => {
  it('restores the session after the home is on screen and syncs', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: null }));
    const a = account();
    expect(load).not.toHaveBeenCalled();
    a.resume();
    a.resume();
    expect(a.view().status).toBe('preparing');
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(1);
    expect(a.view()).toMatchObject({ status: 'signed-in', notice: null });
    expect(client.cloud.asked).toEqual(['main']);
  });

  it('goes back to signed out, and forgets the device, when the session is gone', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: null }));
    const a = account();
    a.resume();
    await flushPromises();
    client.emit(null);
    expect(a.view().status).toBe('signed-out');
    expect(marker()).toBeNull();
  });
});

describe('syncing while signed in', () => {
  it.each(['deleteAccount', 'deleteCloudSave'] as const)('allows %s only after this session has read the online copy', async (action) => {
    const a = await signedInAccount();
    const reading = deferred<void>();
    client.cloud.hold = reading.promise;
    if (action === 'deleteAccount') {
      client.emit(null);
      client.emit(PLAYER);
    } else {
      client.emit({ ...PLAYER, uid: 'another-player' });
    }
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', sync: 'syncing', busy: false, removalWait: 'sync' });
    const delayed = a.api[action]();
    reading.resolve();
    await delayed;
    await flushPromises();
    expect(client.events).not.toContain('remove main');
    expect(a.view().removalWait).toBeUndefined();
    await a.api[action]();
    expect(a.view().status).toBe('signed-out');
  });

  it.each(['waiting', 'held'] as const)('waits for the first successful load after an online copy was %s', async (state) => {
    const exchange = vi.spyOn(client.cloud, 'exchange');
    if (state === 'waiting') exchange.mockRejectedValueOnce(refused('unavailable'));
    else exchange.mockImplementationOnce(async (_slot, decide) => { decide({ schema: 3 }); });
    const a = await signedInAccount();
    expect(a.view()).toMatchObject({ sync: state, removalWait: 'sync' });
    await a.api.deleteAccount();
    await a.api.deleteCloudSave();
    expect(client.events).not.toContain('remove main');
    client.cloud.docs.set('main', feed(emptySave('device-b', 'build-1', 0)));
    a.dev.syncNow();
    await flushPromises();
    expect(session.real.current().dogs['dog-a']?.meals).toBe(1);
    expect(a.view().removalWait).toBeUndefined();
    await a.api.deleteAccount();
    expect(client.deleteUser).toHaveBeenCalledOnce();
  });

  it('still offers removal when a later sync is waiting after a successful first read', async () => {
    const a = await signedInAccount();
    vi.spyOn(client.cloud, 'exchange').mockRejectedValueOnce(refused('unavailable'));
    a.dev.syncNow();
    await flushPromises();
    expect(a.view().sync).toBe('waiting');
    expect(a.view().removalWait).toBeUndefined();
    await a.api.deleteCloudSave();
    expect(a.view().notice).toBe('cloud-deleted');
  });

  it.each([
    ['deleteCloudSave', 'held-newer', { schema: 3 }],
    ['deleteAccount', 'held-unreadable', { schema: 1 }],
  ] as const)('rechecks an open %s question after a later %s result', async (action, result, raw) => {
    const a = await signedInAccount();
    const scope = () => copyScope({ account: a.api, storage: session.real });
    expect(scope()).toBe('complete');
    const confirm = a.api[action];
    const exchange = vi.spyOn(client.cloud, 'exchange');
    exchange.mockImplementationOnce(async (_slot, decide) => { decide(raw); });
    a.dev.syncNow();
    await vi.waitFor(() => expect(a.dev.info().last?.result).toBe(result));
    const held = a.view();
    const heldScope = scope();
    await confirm();
    expect(client.events).not.toContain('remove main');
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(held).toMatchObject({ sync: 'held', removalWait: 'sync' });
    expect(heldScope).toBe('visit');
    exchange.mockRejectedValueOnce(refused('unavailable'));
    a.dev.syncNow();
    await vi.waitFor(() => expect(a.view().sync).toBe('waiting'));
    expect(a.view().removalWait).toBe('sync');
    a.online();
    await vi.waitFor(() => expect(a.view().sync).toBe('synced'));
    expect(scope()).toBe('complete');
    await a.api[action]();
    expect(a.view().status).toBe('signed-out');
  });

  it('waits for a readable join if the two copies no longer fit together', async () => {
    const a = await signedInAccount();
    session.real.update((save) => ({ ...save, seen: ['local'] }));
    client.cloud.docs.set('main', { ...emptySave('device-b', 'build-1', 0), seen: Array.from({ length: MAX_SEEN }, (_, i) => String(i)) });
    a.dev.syncNow();
    await flushPromises();
    expect(a.dev.info().last?.code).toBe('join-outside-schema');
    await a.api.deleteCloudSave();
    expect(client.events).not.toContain('remove main');
    expect(a.view().removalWait).toBe('sync');
  });

  it.each([
    ['deleteAccount', 'during'],
    ['deleteCloudSave', 'after'],
  ] as const)('checks the current device history for %s %s a later exchange', async (action, when) => {
    const a = await signedInAccount();
    const reading = deferred<void>();
    client.cloud.docs.set('main', { ...feed(emptySave('device-b', 'build-1', 0)), seen: Array.from({ length: MAX_SEEN }, (_, i) => String(i)) });
    client.cloud.hold = reading.promise;
    a.dev.syncNow();
    expect(a.view().sync).toBe('syncing');
    const file = exportText({ ...session.real.current(), seen: ['on-device'] }, 1000);
    expect(await session.importText(file)).toBe(true);
    expect(await session.real.flushDurable()).toEqual({ ok: true });
    const removing = when === 'during' ? a.api[action]() : null;
    reading.resolve();
    await flushPromises();
    await (removing ?? a.api[action]());
    await flushPromises();
    expect(client.events).not.toContain('remove main');
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(client.cloud.docs.get('main')?.seen).toHaveLength(MAX_SEEN);
    expect(client.cloud.docs.get('main')?.dogs['dog-a']?.meals).toBe(1);
    expect(session.real.current().seen).toEqual(['on-device']);
    expect(a.dev.info().last?.code).toBe('join-outside-schema');
    expect(a.view().removalWait).toBe('sync');
    expect(copyScope({ account: a.api, storage: session.real })).toBe('visit');
  });

  it('keeps both copies complete when a file uses the last spot during an exchange', async () => {
    const a = await signedInAccount();
    const reading = deferred<void>();
    const seen = Array.from({ length: MAX_SEEN - 1 }, (_, i) => String(i));
    client.cloud.docs.set('main', { ...feed(emptySave('device-b', 'build-1', 0)), seen });
    client.cloud.hold = reading.promise;
    a.dev.syncNow();
    const file = exportText({ ...session.real.current(), seen: ['on-device'] }, 1000);
    expect(await session.importText(file)).toBe(true);
    reading.resolve();
    await vi.waitFor(() => expect(a.view().sync).toBe('synced'));
    expect(session.real.current().seen).toHaveLength(MAX_SEEN);
    expect(session.real.current().dogs['dog-a']?.meals).toBe(1);
    expect(copyScope({ account: a.api, storage: session.real })).toBe('complete');
  });

  it('checks a newer online copy that arrives while the removal tap is waiting for the exchange', async () => {
    const a = await signedInAccount();
    const reading = deferred<void>();
    vi.spyOn(client.cloud, 'exchange').mockImplementation(async (_slot, decide) => {
      await reading.promise;
      decide({ schema: 3 });
    });
    a.dev.syncNow();
    expect(a.view().sync).toBe('syncing');
    const removing = a.api.deleteAccount();
    reading.resolve();
    await removing;
    await flushPromises();
    expect(client.events).not.toContain('remove main');
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, sync: 'held', removalWait: 'sync' });
  });

  it('pulls on sign-in and redraws the home', async () => {
    client.cloud.docs.set('main', { ...feed(emptySave('device-b', 'build-1', 0)), rev: 3 });
    const a = await signedInAccount();
    expect(session.real.current().dogs['dog-a']?.meals).toBe(1);
    expect(a.onPulled).toHaveBeenCalledTimes(1);
  });

  it('syncs a change when the page is hidden, and pulls when it comes back after a minute', async () => {
    const a = await signedInAccount();
    session.real.update(feed);
    a.pageVisibility(true);
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(2);
    expect(client.cloud.docs.get('main')?.dogs['dog-a']?.meals).toBe(1);
    a.pageVisibility(false);
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(2);
    clock.advanceBy(60_000);
    a.pageVisibility(true);
    a.pageVisibility(false);
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(3);
  });

  it('retries at once when the connection comes back after a sync was not reached', async () => {
    const a = await signedInAccount();
    a.online();
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(1);
    client.cloud.hold = Promise.reject(refused('unavailable'));
    client.cloud.hold.catch(() => undefined);
    a.dev.syncNow();
    await flushPromises();
    expect(a.view().sync).toBe('waiting');
    expect(a.dev.info().last?.result).toBe('not-reached');
    client.cloud.hold = null;
    a.online();
    await flushPromises();
    expect(a.view().sync).toBe('synced');
  });

  it('shows only masked details to the dev panel', async () => {
    const a = await signedInAccount();
    const info = a.dev.info();
    expect(info).toMatchObject({ status: 'signed-in', label: 'S•••', uid: 'uid-01…', providers: ['google.com'], host: 'live', cloudSlot: 'main', emulators: false });
    expect(JSON.stringify(info)).not.toContain(PLAYER.uid);
    expect(JSON.stringify(info)).not.toContain(PLAYER.email);
    expect(JSON.stringify(info)).not.toContain('Sam');
    // The player's own Settings line still says who is signed in.
    expect(a.view().label).toBe('Sam Player');
  });

  it('shows a masked email to the dev panel when there is no name', async () => {
    const a = await preparedAccount();
    a.api.signIn();
    const nameless = { ...PLAYER, displayName: null };
    client.popup.resolve(nameless);
    client.emit(nameless);
    await flushPromises();
    expect(a.dev.info().label).toBe('s•••@example.com');
  });
});

describe('signing out', () => {
  it('leaves the save on this device exactly as it was and forgets the device', async () => {
    const a = await signedInAccount();
    session.real.update(feed);
    const own = session.real;
    const before = canonicalJson(own.current());
    await a.api.signOut();
    expect(canonicalJson(own.current())).toBe(before);
    expect(session.real).not.toBe(own);
    expect(session.real.current().dogs['dog-a']).toBeUndefined();
    expect(client.signOut).toHaveBeenCalledTimes(1);
    expect(a.view()).toMatchObject({ status: 'signed-out', label: null, sync: 'off', busy: false, notice: 'signed-out' });
    expect(marker()).toBeNull();
    // The last push went out first.
    expect(client.cloud.docs.get('main')?.dogs['dog-a']?.meals).toBe(1);
  });

  it('does not wait more than a few seconds for the last push', async () => {
    const a = await signedInAccount();
    session.real.update(feed);
    const held = deferred<void>();
    client.cloud.hold = held.promise;
    const out = a.api.signOut();
    await flushPromises();
    clock.advanceBy(5_000);
    await flushPromises();
    expect(a.view().status).toBe('signed-out');
    held.resolve();
    await out;
  });

  it('keeps the player signed in with sync available if sign-out is not confirmed', async () => {
    const a = await signedInAccount();
    client.signOut.mockRejectedValueOnce(refused('unavailable'));
    await a.api.signOut();
    await flushPromises();
    expect(client.signOut).toHaveBeenCalledExactlyOnceWith(PLAYER.uid);
    expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, sync: 'synced', notice: 'sign-out-unconfirmed' });
    expect(marker()?.signedIn).toBe(true);
    await a.api.signOut();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'signed-out' });
  });

  it('keeps a delayed first sync from starting once sign-out is in progress', async () => {
    const opening = deferred<SaveSession>();
    const a = await preparedAccount({ saves: opening.promise });
    client.emit(PLAYER);
    const response = deferred<void>();
    client.signOut.mockImplementationOnce(() => response.promise);
    const out = a.api.signOut();
    await flushPromises();
    opening.resolve(session);
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(0);
    client.emit(null);
    response.resolve();
    await out;
    client.emit(PLAYER);
    await flushPromises();
    expect(client.cloud.asked).toEqual(['main']);
    expect(a.view()).toMatchObject({ status: 'signed-in', sync: 'synced' });
  });
});

describe('deleting the online copy', () => {
  it('stops sync, waits for the one in flight, removes both slots, then signs out', async () => {
    const a = await signedInAccount();
    const held = deferred<void>();
    client.cloud.hold = held.promise;
    a.dev.syncNow();
    await flushPromises();
    const deleting = a.api.deleteCloudSave();
    await flushPromises();
    expect(client.events).not.toContain('remove main');
    held.resolve();
    await deleting;
    const order = client.events.slice(client.events.lastIndexOf('synced main'));
    expect(order).toEqual(['synced main', 'remove main', 'remove preview', 'sign out']);
    expect(client.cloud.docs.size).toBe(0);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'cloud-deleted', busy: false });
    expect(marker()).toBeNull();
    expect(session.real.current()).toBeTruthy();
  });

  it('keeps the save on this device', async () => {
    const a = await signedInAccount();
    session.real.update(feed);
    const own = session.real;
    const before = canonicalJson(own.current());
    await a.api.deleteCloudSave();
    expect(canonicalJson(own.current())).toBe(before);
    expect(session.real).not.toBe(own);
    expect(session.real.current().dogs['dog-a']).toBeUndefined();
  });

  it('deletes nothing and keeps syncing when the online copy is not reached', async () => {
    const a = await signedInAccount();
    client.cloud.failRemove = refused('unavailable');
    await a.api.deleteCloudSave();
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', notice: 'not-deleted', busy: false });
    expect(client.signOut).not.toHaveBeenCalled();
    expect(client.cloud.asked.length).toBeGreaterThan(1);
  });

  it('reports an acknowledged removal separately when sign-out still needs another try', async () => {
    const a = await signedInAccount();
    client.signOut.mockRejectedValueOnce(refused('unavailable'));
    await a.api.deleteCloudSave();
    expect(a.view()).toMatchObject({
      status: 'signed-in', busy: false, syncPaused: true, notice: 'partly-cloud-deleted',
    });
    a.api.clearNotice();
    a.pageVisibility(false);
    a.dev.syncNow();
    clock.advanceBy(60_000);
    await flushPromises();
    expect(a.view().syncPaused).toBe(true);
    expect(client.cloud.docs.size).toBe(0);
    await a.api.signOut();
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'signed-out', syncPaused: false });
    expect(client.cloud.docs.size).toBe(0);
  });
});

describe('deleting the account', () => {
  it.each(['finish', 'confirm-with-google'] as const)('waits for the device on a returning %s question without uploading', async (step) => {
    await prepareDeleteReturn();
    const opening = deferred<SaveSession>();
    if (step === 'finish') client.redirectAnswer = PLAYER;
    const a = account({ standalone: () => true, saves: opening.promise });
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    expect(a.view()).toMatchObject({ deleteStep: step, busy: false, syncPaused: true, removalWait: 'device' });
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    await flushPromises();
    expect(client.reauthWithRedirect).not.toHaveBeenCalled();
    expect(client.events).not.toContain('remove main');
    opening.resolve(session);
    await flushPromises();
    const question = a.view();
    expect(question.removalWait).toBeUndefined();
    session.real.update(feed);
    expect(a.view()).toBe(question);
    await session.real.flush();
    expect(a.view()).toBe(question);
    expect(client.cloud.asked).toHaveLength(0);
    if (step === 'finish') {
      await a.api.deleteAccount();
      expect(client.deleteUser).toHaveBeenCalledOnce();
    } else {
      a.api.confirmWithGoogle();
      await flushPromises();
      expect(client.reauthWithRedirect).toHaveBeenCalledOnce();
    }
  });

  it.each(['popup', 'redirect'] as const)('rechecks device availability during the Google %s', async (flow) => {
    const { saves, interrupt } = interruptibleStorage();
    const a = await signedInAccount({ saves: Promise.resolve(saves), standalone: () => flow === 'redirect' });
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    interrupt();
    client.reauth.resolve();
    await flushPromises();
    expect(a.view()).toMatchObject({ busy: false, syncPaused: true, deleteStep: 'confirm-with-google', removalWait: 'device' });
    expect(client.reauthWithRedirect).not.toHaveBeenCalled();
    expect(client.events.filter((event) => event === 'remove main')).toHaveLength(1);
    expect(client.deleteUser).toHaveBeenCalledOnce();
    a.api.keepAccount();
    await flushPromises();
    expect(a.view()).toMatchObject({ deleteStep: null, sync: 'synced', removalWait: 'device' });
    await a.api.signOut();
    expect(a.view().status).toBe('signed-out');
  });

  it('leaves both copies alone if storage closes while another tab holds the removal lock', async () => {
    const { saves, interrupt } = interruptibleStorage();
    const a = await signedInAccount({ saves: Promise.resolve(saves) });
    const started = deferred<void>();
    const release = deferred<void>();
    const lock = navigator.locks.request((await deriveKey('main', PLAYER.uid))!, async () => {
      started.resolve();
      await release.promise;
    });
    await started.promise;
    const removing = a.api.deleteAccount();
    await flushPromises();
    interrupt();
    release.resolve();
    await lock;
    await removing;
    await flushPromises();
    expect(client.events).not.toContain('remove main');
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ busy: false, syncPaused: false, sync: 'synced', removalWait: 'device' });
  });

  it('keeps Auth and the pause when storage closes after the online copy was removed', async () => {
    const { saves, interrupt } = interruptibleStorage();
    const a = await signedInAccount({ saves: Promise.resolve(saves) });
    const remove = client.cloud.removeSlots.bind(client.cloud);
    vi.spyOn(client.cloud, 'removeSlots').mockImplementationOnce(async (slots) => {
      await remove(slots);
      interrupt();
    });
    await a.api.deleteAccount();
    expect(client.cloud.docs.size).toBe(0);
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ busy: false, syncPaused: true, removalWait: 'device', notice: 'account-removal-unconfirmed' });
  });

  it('deletes the online copy, then the account', async () => {
    const a = await signedInAccount();
    await a.api.deleteAccount();
    expect(client.events.slice(-3)).toEqual(['remove main', 'remove preview', 'delete user']);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'account-deleted', deleteStep: null, busy: false });
    expect(marker()).toBeNull();
  });

  it('asks Google to confirm first when it needs a recent sign-in, then deletes through the popup', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    expect(a.view()).toMatchObject({ status: 'signed-in', deleteStep: 'confirm-with-google', busy: false });
    // Sync stays off, so the deleted copy is not uploaded again while the player decides.
    const asked = client.cloud.asked.length;
    a.pageVisibility(true);
    a.dev.syncNow();
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(asked);

    a.api.confirmWithGoogle();
    expect(client.reauthWithPopup).toHaveBeenCalledTimes(1);
    client.reauth.resolve();
    await flushPromises();
    await flushPromises();
    expect(client.deleteUser).toHaveBeenCalledTimes(2);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'account-deleted', deleteStep: null });
  });

  it('deletes the online copy again after the popup confirmation, in case another device synced it back', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    expect(client.cloud.docs.size).toBe(0);
    // Another signed-in device puts its progress back while the player reads Google's window.
    client.cloud.docs.set('main', { ...feed(emptySave('device-b', 'build-1', 0)), rev: 1 });
    a.api.confirmWithGoogle();
    client.reauth.resolve();
    await flushPromises();
    await flushPromises();
    expect(client.events.slice(-3)).toEqual(['remove main', 'remove preview', 'delete user']);
    expect(client.cloud.docs.size).toBe(0);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'account-deleted' });
  });

  it('keeps Keep account waiting while Google’s window is open, so a late confirmation does what was asked', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    expect(a.view().busy).toBe(true);
    a.api.keepAccount();
    await flushPromises();
    expect(a.view()).toMatchObject({ deleteStep: 'confirm-with-google', busy: true });
    const asked = client.cloud.asked.length;
    client.reauth.resolve();
    await flushPromises();
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(asked);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'account-deleted' });
  });

  it('says Google did not confirm, and that the online copy is already deleted, when the window is closed', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    client.reauth.reject(refused('auth/popup-closed-by-user'));
    await flushPromises();
    expect(a.view()).toMatchObject({ deleteStep: 'confirm-with-google', busy: false, notice: 'not-confirmed' });
    expect(client.deleteUser).toHaveBeenCalledTimes(1);
  });

  it('does not delete when the player signed out elsewhere while Google’s window was open', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    client.emit(null);
    client.reauth.resolve();
    await flushPromises();
    await flushPromises();
    expect(client.deleteUser).toHaveBeenCalledTimes(1);
    expect(a.view()).toMatchObject({ status: 'signed-out', deleteStep: null, busy: false });
  });

  it('keeps the account when the player chooses to, and syncs again', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    const asked = client.cloud.asked.length;
    a.api.keepAccount();
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', deleteStep: null });
    expect(client.cloud.asked.length).toBe(asked + 1);
  });

  it('keeps an earlier removal paused if the second batch during confirmation cannot be reached', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    await a.api.deleteAccount();
    expect(client.deleteUser).toHaveBeenCalledOnce();
    client.cloud.failRemove = refused('unavailable');
    a.api.confirmWithGoogle();
    client.reauth.resolve();
    await flushPromises();
    expect(a.view()).toMatchObject({
      status: 'signed-in', busy: false, deleteStep: 'confirm-with-google', syncPaused: true, notice: 'not-deleted',
    });
    expect(client.deleteUser).toHaveBeenCalledOnce();
    expect(client.cloud.docs.size).toBe(0);
    a.api.keepAccount();
    await flushPromises();
    expect(client.cloud.docs.has('main')).toBe(true);
  });

  it('keeps a confirmation here when the tab cannot remember the returning player', async () => {
    const a = await signedInAccount({ standalone: () => true, session: null });
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    await flushPromises();
    expect(client.reauthWithRedirect).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ deleteStep: 'confirm-with-google', busy: false, notice: 'not-confirmed' });
    a.api.keepAccount();
    await flushPromises();
    expect(a.view()).toMatchObject({ deleteStep: null, sync: 'synced' });
  });

  it('never deletes after a redirect confirmation without one more tap', async () => {
    const installed = { standalone: () => true };
    const a = await signedInAccount(installed);
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    await flushPromises();
    expect(client.reauthWithRedirect).toHaveBeenCalledTimes(1);
    expect(marker()).toEqual({ signedIn: true, redirect: null });
    expect(takeDeleteReturn(new MemoryStorage(), clock.now)).toBeNull();

    // Back from Google's page: a fresh page, a fresh controller.
    client = new FakeClient();
    load.mockImplementation(async () => client);
    client.redirectAnswer = PLAYER;
    const back = account(installed);
    back.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    expect(back.view()).toMatchObject({ status: 'signed-in', deleteStep: 'finish' });
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(client.cloud.asked).toHaveLength(0);

    await back.api.deleteAccount();
    expect(client.deleteUser).toHaveBeenCalledTimes(1);
    expect(back.view()).toMatchObject({ status: 'signed-out', notice: 'account-deleted' });
  });

  for (const first of ['auth', 'redirect'] as const) {
    it(`says Google did not confirm when the signed-in player came back without confirming (${first} first)`, async () => {
      await prepareDeleteReturn();
      const result = deferred<AuthUser | null>();
      client.redirectResult.mockImplementationOnce(() => result.promise);
      const a = account({ standalone: () => true });
      a.resume();
      await flushPromises();
      if (first === 'auth') client.emit(PLAYER);
      result.resolve(null);
      await flushPromises();
      if (first === 'redirect') {
        // Still waiting on Auth before exposing the confirmation button.
        expect(a.view()).toMatchObject({ deleteStep: 'confirm-with-google', busy: true });
        client.emit(PLAYER);
        await flushPromises();
      }
      expect(a.view()).toMatchObject({ status: 'signed-in', deleteStep: 'confirm-with-google', busy: false, notice: 'not-confirmed' });
      // Retry works because the signed-in player is known.
      a.api.confirmWithGoogle();
      await flushPromises();
      expect(client.reauthWithRedirect).toHaveBeenCalledExactlyOnceWith(PLAYER.uid);
    });
  }

  for (const first of ['auth', 'redirect'] as const) {
    it(`closes the question and clears the hold when no player returns (${first} first)`, async () => {
      await prepareDeleteReturn();
      const result = deferred<AuthUser | null>();
      client.redirectResult.mockImplementationOnce(() => result.promise);
      const a = account({ standalone: () => true });
      a.resume();
      await flushPromises();
      expect(client.redirectResult).toHaveBeenCalledOnce();
      if (first === 'auth') client.emit(null);
      result.resolve(null);
      await flushPromises();
      if (first === 'redirect') client.emit(null);
      await flushPromises();
      expect(a.view()).toMatchObject({ status: 'signed-out', busy: false, deleteStep: null, notice: 'delete-signed-out' });
      expect(marker()?.signedIn ?? false).toBe(false);
      expect(marker()?.redirect ?? null).toBeNull();
      expect(client.deleteUser).not.toHaveBeenCalled();
      expect(client.reauthWithRedirect).not.toHaveBeenCalled();
      // A sign-in chosen later starts with a fresh sync, with no earlier question to dismiss.
      const next = await preparedAccount();
      next.api.signIn();
      client.popup.resolve(PLAYER);
      await flushPromises();
      await flushPromises();
      expect(client.cloud.asked).toContain('main');
    });
  }

  it('explains offline return cleanly when no player returns after an offline redirect error', async () => {
    await prepareDeleteReturn();
    client.redirectResult.mockRejectedValueOnce(refused('auth/network-request-failed'));
    const a = account({ standalone: () => true });
    a.resume();
    await flushPromises();
    client.emit(null);
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', busy: false, deleteStep: null, notice: 'delete-offline' });
    expect(marker()).toBeNull();
  });

  it('back from Google’s page with no connection, the deletion card says the account stays and offers no button that cannot work', async () => {
    await prepareDeleteReturn();
    const loaded = deferred<FirebaseClient>();
    load.mockImplementation(() => loaded.promise);
    const a = account({ standalone: () => true });
    a.resume();
    // While it gets ready, the card is already up and waiting.
    expect(a.view()).toMatchObject({ deleteStep: 'confirm-with-google', busy: true });
    loaded.reject(refused('auth/network-request-failed'));
    await flushPromises();
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', deleteStep: null, busy: false, notice: 'delete-offline' });
    expect(marker()?.redirect).toBeNull();
  });

  it('keeps a returning question busy until Auth delivers the outcome after signing out', async () => {
    await prepareDeleteReturn();
    client.redirectAnswer = PLAYER;
    const a = account({ standalone: () => true });
    a.resume();
    await flushPromises();
    const response = deferred<void>();
    client.deleteUser.mockImplementationOnce(async () => {
      client.emit(null);
      await response.promise;
    });
    const deleting = a.api.deleteAccount();
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', label: null, deleteStep: 'finish', busy: true });
    a.api.signIn();
    expect(client.signInWithRedirect).not.toHaveBeenCalled();
    response.resolve();
    await deleting;
    expect(a.view()).toMatchObject({ status: 'signed-out', deleteStep: null, busy: false, notice: 'account-deleted' });
  });

  it('signs out here when the account itself could not be deleted', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/internal-error')];
    await a.api.deleteAccount();
    expect(client.signOut).toHaveBeenCalledTimes(1);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'partly-deleted', deleteStep: null });
  });
});

describe('removal across visits and tabs', () => {
  const preview = { hostname: PREVIEW, origin: `https://${PREVIEW}`, slot: 'preview' as const };

  async function reopen(extra: Partial<AccountDeps> = {}) {
    client.watchers.clear();
    const restored = account({ session: new MemoryStorage(), ...extra });
    restored.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    return restored;
  }

  async function twoTabs(installed = false) {
    const events = new EventTarget();
    const first = await signedInAccount({ storageEvents: events, standalone: () => installed });
    const peerEvents = new EventTarget();
    const peerClient = new FakeClient();
    peerClient.saves = () => client.cloud;
    const peer = account({ storageEvents: peerEvents, session: new MemoryStorage(), saves: Promise.resolve(tabSession()), load: async () => peerClient });
    peer.resume();
    await flushPromises();
    peerClient.emit(PLAYER);
    await flushPromises();
    const notifyFirst = () => events.dispatchEvent(new Event('storage'));
    const notifyPeer = () => peerEvents.dispatchEvent(new Event('storage'));
    return { first, notifyFirst, peer, notifyPeer, peerClient };
  }

  async function sharedQuestion(installed = false) {
    const tabs = await twoTabs(installed);
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await tabs.first.api.deleteAccount();
    tabs.notifyPeer();
    expect(tabs.peer.view()).toMatchObject({ deleteStep: 'confirm-with-google', busy: false });
    return tabs;
  }

  for (const outcome of ['confirmed', 'closed', 'redirect'] as const) {
    it(`honours Keep in a second tab when the first popup returns (${outcome})`, async () => {
      const { first, peer, notifyFirst } = await sharedQuestion();
      first.api.confirmWithGoogle();
      peer.api.keepAccount();
      await flushPromises();
      expect(peer.view()).toMatchObject({ deleteStep: null, sync: 'synced' });
      if (outcome === 'confirmed') notifyFirst();
      if (outcome === 'confirmed') client.reauth.resolve();
      else client.reauth.reject(refused(outcome === 'redirect' ? 'auth/popup-blocked' : 'auth/popup-closed-by-user'));
      await flushPromises();
      expect(client.events.filter((event) => event === 'remove main')).toHaveLength(1);
      expect(client.deleteUser).toHaveBeenCalledOnce();
      expect(client.reauthWithRedirect).not.toHaveBeenCalled();
      expect(first.view()).toMatchObject({ busy: false, deleteStep: null, sync: 'synced', notice: null });
      expect(client.cloud.docs.has('main')).toBe(true);
    });
  }

  it('distinguishes two consecutive questions for the same player before a storage event arrives', async () => {
    const { first, peer, peerClient } = await sharedQuestion();
    first.api.confirmWithGoogle();
    peer.api.keepAccount();
    await flushPromises();
    peerClient.deleteFailures = [refused('auth/requires-recent-login')];
    await peer.api.deleteAccount();
    client.reauth.resolve();
    await flushPromises();
    expect(client.deleteUser).toHaveBeenCalledOnce();
    expect(peerClient.deleteUser).toHaveBeenCalledOnce();
    expect(first.view()).toMatchObject({ busy: false, deleteStep: 'confirm-with-google', syncPaused: true });
    expect(client.events.filter((event) => event === 'remove main')).toHaveLength(2);
  });

  for (const when of ['saving', 'away', 'finish'] as const) {
    it(`respects Keep in a second tab during a redirect (${when}) before storage events arrive`, async () => {
      const { first, peer } = await sharedQuestion(true);
      const writing = deferred<void>();
      if (when === 'saving') flush.mockImplementationOnce(() => writing.promise.then(() => ({ ok: true })));
      first.api.confirmWithGoogle();
      await flushPromises();
      if (when !== 'finish') {
        peer.api.keepAccount();
        await flushPromises();
      }
      if (when === 'saving') {
        writing.resolve();
        await flushPromises();
        expect(client.reauthWithRedirect).not.toHaveBeenCalled();
        expect(first.view()).toMatchObject({ busy: false, deleteStep: null, sync: 'synced' });
      } else {
        expect(client.reauthWithRedirect).toHaveBeenCalledOnce();
        client.redirectAnswer = PLAYER;
        const returned = await reopen({ session: tab });
        if (when === 'finish') {
          expect(returned.view().deleteStep).toBe('finish');
          peer.api.keepAccount();
          await flushPromises();
          await returned.api.deleteAccount();
          await flushPromises();
        }
        expect(returned.view()).toMatchObject({ busy: false, deleteStep: null, sync: 'synced' });
      }
      expect(client.deleteUser).toHaveBeenCalledOnce();
      expect(client.cloud.docs.has('main')).toBe(true);
    });
  }

  for (const operation of ['deleteUser', 'signOut'] as const) {
    it(`keeps another tab from uploading until ${operation} settles`, async () => {
      const { first, peer, notifyPeer, peerClient } = await twoTabs();
      const response = deferred<void>();
      client[operation].mockImplementationOnce(async () => response.promise);
      const removing = operation === 'deleteUser' ? first.api.deleteAccount() : first.api.deleteCloudSave();
      await flushPromises();
      expect(client[operation]).toHaveBeenCalledOnce();
      notifyPeer();
      peer.api.keepAccount();
      await peer.api.signOut();
      await flushPromises();
      const waiting = peer.view();
      const copies = client.cloud.docs.size;
      response.resolve();
      await removing;
      notifyPeer();
      await flushPromises();
      expect(waiting).toMatchObject({ busy: true, deleteStep: null, sync: 'off', syncPaused: true });
      expect(peerClient.signOut).not.toHaveBeenCalled();
      expect(copies).toBe(0);
      expect(peer.view()).toMatchObject({ busy: false, syncPaused: true, notice: 'sync-paused' });
      expect(first.view().status).toBe('signed-out');
      expect(client.cloud.docs.size).toBe(0);
    });
  }

  for (const action of ['deleteCloudSave', 'deleteAccount'] as const) {
    it(`requires a fresh sign-in after ${action} even if the second tab has not heard from Auth`, async () => {
      const { first, peer, notifyPeer, peerClient } = await twoTabs();
      await first.api[action]();
      expect(first.view().status).toBe('signed-out');
      notifyPeer();
      await flushPromises();
      expect(peer.view()).toMatchObject({ status: 'signed-in', syncPaused: true, needsSignIn: true, busy: false, notice: 'sync-paused' });
      const exchanges = client.cloud.asked.length;
      peer.api.clearNotice();
      peer.api.keepAccount();
      peer.pageVisibility(false);
      peer.dev.syncNow();
      await flushPromises();
      expect(client.cloud.asked).toHaveLength(exchanges);
      expect(client.cloud.docs.size).toBe(0);
      expect(peer.view()).toMatchObject({ status: 'signed-in', syncPaused: true, needsSignIn: true, busy: false, notice: null });
      peerClient.emit(null);
      expect(peer.view()).toMatchObject({ status: 'signed-out', needsSignIn: false });
      if (action === 'deleteCloudSave') {
        peer.api.signIn();
        peerClient.popup.resolve(PLAYER);
        await flushPromises();
        expect(peer.view()).toMatchObject({ sync: 'synced', syncPaused: false, needsSignIn: false });
        expect(client.cloud.docs.has('main')).toBe(true);
      }
    });
  }

  it('checks a stale Keep button against an active removal even before a storage event', async () => {
    const { first, peer } = await sharedQuestion();
    const response = deferred<void>();
    client.deleteUser.mockImplementationOnce(async () => response.promise);
    first.api.confirmWithGoogle();
    client.reauth.resolve();
    await flushPromises();
    peer.api.keepAccount();
    await flushPromises();
    const waiting = peer.view();
    response.resolve();
    await flushPromises();
    expect(waiting).toMatchObject({ busy: true, syncPaused: true });
    expect(client.cloud.docs.size).toBe(0);
    expect(first.view().notice).toBe('account-deleted');
  });

  for (const options of [{ slot: 'main' as const }, preview]) {
    it(`keeps ${options.slot} removed across a reload until the player opts back in`, async () => {
      const a = await signedInAccount(options);
      session.real.update(feed);
      client.signOut.mockRejectedValueOnce(refused('unavailable'));
      await a.api.deleteCloudSave();
      const notice = options.slot === 'preview' ? 'preview-removal-unconfirmed' : 'partly-cloud-deleted';
      expect(a.view()).toMatchObject({ status: 'signed-in', syncPaused: true, notice });
      const reads = client.cloud.asked.length;
      const restored = await reopen(options);
      expect(restored.view()).toMatchObject({ status: 'signed-in', sync: 'off', syncPaused: true, notice });
      restored.dev.syncNow();
      restored.pageVisibility(false);
      clock.advanceBy(60_000);
      await flushPromises();
      expect(client.cloud.asked).toHaveLength(reads);
      expect(client.cloud.docs.has(options.slot)).toBe(false);
      for (const input of [PLAYER.uid, PLAYER.email!, PLAYER.displayName!]) {
        expect(JSON.stringify([...local.items])).not.toContain(input);
      }
      restored.api.keepAccount();
      await flushPromises();
      expect(client.cloud.docs.get(options.slot)?.dogs['dog-a']?.meals).toBe(1);
      expect(restored.view()).toMatchObject({ sync: 'synced', syncPaused: false, notice: null });
      const next = await reopen(options);
      expect(next.view()).toMatchObject({ sync: 'synced', syncPaused: false });
    });
  }

  it('restores the confirmation without publishing and lets a different player sync independently', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    const reads = client.cloud.asked.length;
    const restored = await reopen();
    expect(restored.view()).toMatchObject({ status: 'signed-in', deleteStep: 'confirm-with-google', syncPaused: true, busy: false });
    expect(client.cloud.asked).toHaveLength(reads);
    const second = new FakeCloud([]);
    client.saves = (uid) => uid === PLAYER.uid ? client.cloud : second;
    client.emit({ ...PLAYER, uid: 'player-b' });
    await flushPromises();
    expect(restored.view()).toMatchObject({ sync: 'synced', deleteStep: null, syncPaused: false });
    expect(second.asked).toEqual(['main']);
    client.emit(PLAYER);
    await flushPromises();
    expect(restored.view()).toMatchObject({ deleteStep: 'confirm-with-google', syncPaused: true });
    expect(client.cloud.docs.size).toBe(0);
    restored.api.keepAccount();
    await flushPromises();
    expect(client.cloud.asked).toHaveLength(reads + 1);
  });

  it('lets a fresh sign-in proceed after returning signed out from a real pending question', async () => {
    const installed = { standalone: () => true };
    const a = await signedInAccount(installed);
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    await flushPromises();
    client.watchers.clear();
    const back = account(installed);
    back.resume();
    await flushPromises();
    client.emit(null);
    await flushPromises();
    expect(back.view()).toMatchObject({ status: 'signed-out', deleteStep: null, notice: 'delete-signed-out' });
    expect(client.cloud.docs.size).toBe(0);
    back.api.signIn();
    await flushPromises();
    client.redirectAnswer = PLAYER;
    const returned = account(installed);
    returned.resume();
    await flushPromises();
    expect(returned.view()).toMatchObject({ status: 'signed-in', deleteStep: null, sync: 'synced' });
    expect(client.cloud.docs.has('main')).toBe(true);
  });

  it('reports both account removal and sign-out as unconfirmed if only the online copies were removed', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/internal-error')];
    client.signOut.mockRejectedValueOnce(refused('unavailable'));
    await a.api.deleteAccount();
    expect(a.view()).toMatchObject({ status: 'signed-in', syncPaused: true, notice: 'account-removal-unconfirmed' });
    const restored = await reopen();
    expect(restored.view()).toMatchObject({ status: 'signed-in', syncPaused: true, notice: 'account-removal-unconfirmed' });
    expect(client.cloud.docs.size).toBe(0);
    await restored.api.signOut();
    expect(restored.view().status).toBe('signed-out');
    expect(client.cloud.docs.size).toBe(0);
  });

  it('blocks removal before touching the online copy when the pause cannot be remembered', async () => {
    const a = await signedInAccount();
    vi.spyOn(local, 'setItem').mockImplementation(() => { throw new Error('storage unavailable'); });
    await a.api.deleteAccount();
    await flushPromises();
    expect(client.events).not.toContain('remove main');
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-in', sync: 'synced', busy: false, notice: 'removal-unavailable' });
  });

  for (const locks of ['missing', 'refused'] as const) {
    it(`leaves ordinary sign-in and sync available when tab coordination is ${locks}`, async () => {
      vi.stubGlobal('navigator', locks === 'missing' ? {} : {
        locks: { request: async () => { throw new Error('storage unavailable'); } },
      });
      const a = await signedInAccount();
      for (const action of ['deleteAccount', 'deleteCloudSave'] as const) {
        await a.api[action]();
        await flushPromises();
        expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, notice: 'removal-unavailable', sync: 'synced' });
        expect(client.events).not.toContain('remove main');
        expect(client.deleteUser).not.toHaveBeenCalled();
      }
      await a.api.signOut();
      expect(a.view().status).toBe('signed-out');
    });
  }

  it('leaves the question paused for a retry if the browser cannot record Keep', async () => {
    const { peer } = await sharedQuestion();
    vi.stubGlobal('navigator', {});
    peer.api.keepAccount();
    await flushPromises();
    expect(peer.view()).toMatchObject({ busy: false, deleteStep: 'confirm-with-google', notice: 'removal-unavailable', syncPaused: true });
    expect(client.cloud.docs.size).toBe(0);
    vi.unstubAllGlobals();
    peer.api.keepAccount();
    await flushPromises();
    expect(peer.view()).toMatchObject({ sync: 'synced', syncPaused: false, deleteStep: null });
  });

  it('waits for the other tab to close and asks before syncing an interrupted removal', async () => {
    const { peer, notifyPeer } = await twoTabs();
    const key = await deriveKey('main', PLAYER.uid);
    const started = deferred<void>();
    const closed = deferred<void>();
    const owner = navigator.locks.request(key!, async () => {
      markers.writePause(local, key, 'pending');
      client.cloud.docs.clear();
      started.resolve();
      await closed.promise;
    });
    await started.promise;
    notifyPeer();
    clock.advanceBy(15 * 60_000);
    peer.api.keepAccount();
    await flushPromises();
    const waiting = peer.view();
    closed.resolve();
    await owner;
    await flushPromises();
    expect(waiting).toMatchObject({ busy: true, syncPaused: true, sync: 'off' });
    expect(peer.view()).toMatchObject({ busy: false, syncPaused: true, sync: 'off', notice: 'not-deleted' });
    expect(client.cloud.docs.size).toBe(0);
    peer.api.keepAccount();
    await flushPromises();
    expect(peer.view()).toMatchObject({ sync: 'synced', syncPaused: false });
    expect(client.cloud.docs.has('main')).toBe(true);
  });

  for (const delayed of [false, true]) {
    it(`protects another open tab ${delayed ? 'during an exchange before a storage event' : 'on its storage event'}`, async () => {
      const a = await signedInAccount();
      const events = new EventTarget();
      const peerClient = new FakeClient();
      peerClient.saves = () => client.cloud;
      const peer = account({ storageEvents: events, session: new MemoryStorage(), saves: Promise.resolve(tabSession()), load: async () => peerClient });
      peer.resume();
      await flushPromises();
      peerClient.emit(PLAYER);
      await flushPromises();
      expect(peer.view().sync).toBe('synced');
      const reading = deferred<void>();
      session.real.update(feed);
      if (delayed) {
        client.cloud.hold = reading.promise;
        peer.dev.syncNow();
        await flushPromises();
      }
      const reads = client.cloud.asked.length;
      if (!delayed) client.signOut.mockRejectedValueOnce(refused('unavailable'));
      await a.api.deleteCloudSave();
      if (delayed) reading.resolve();
      else events.dispatchEvent(new Event('storage'));
      await flushPromises();
      expect(peer.view()).toMatchObject({ status: 'signed-in', syncPaused: true, sync: 'off' });
      peer.pageVisibility(true);
      peer.pageVisibility(false);
      peer.dev.syncNow();
      await flushPromises();
      expect(client.cloud.asked).toHaveLength(reads);
      expect(client.cloud.docs.size).toBe(0);
    });
  }
});

describe('privacy', () => {
  it('never logs a name, an email or a whole user id', async () => {
    const a = await signedInAccount();
    client.cloud.hold = Promise.reject(refused('unavailable'));
    client.cloud.hold.catch(() => undefined);
    a.dev.syncNow();
    await flushPromises();
    client.cloud.hold = null;
    client.deleteFailures = [refused('auth/internal-error')];
    await a.api.deleteAccount();
    const second = await preparedAccount();
    client.popup = deferred<AuthUser>();
    second.api.signIn();
    client.popup.reject(Object.assign(new Error(`could not sign in ${PLAYER.email}`), { code: 'auth/internal-error' }));
    await flushPromises();

    const logged = [console.warn, console.error, console.log]
      .flatMap((spy) => vi.mocked(spy).mock.calls)
      .map((args) => args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg) ?? String(arg))).join(' '));
    expect(logged.length).toBeGreaterThan(0);
    for (const line of logged) {
      expect(line).not.toContain(PLAYER.email);
      expect(line).not.toContain(PLAYER.displayName);
      expect(line).not.toContain(PLAYER.uid);
    }
  });
});

describe('small turns', () => {
  it('does not show signed out while a signed-in device restores its session', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: null }));
    const a = account();
    a.resume();
    await flushPromises();
    expect(a.view().status).toBe('preparing');
    client.emit(PLAYER);
    expect(a.view().status).toBe('signed-in');
  });

  it('syncs again after signing out from a waiting deletion and signing back in', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    expect(a.view().deleteStep).toBe('confirm-with-google');
    await a.api.signOut();
    expect(a.view()).toMatchObject({ status: 'signed-out', deleteStep: null });
    const asked = client.cloud.asked.length;
    client.popup = deferred<AuthUser>();
    a.api.signIn();
    client.popup.resolve(PLAYER);
    await flushPromises();
    await flushPromises();
    expect(client.cloud.asked.length).toBe(asked + 1);
  });

  it('moves sync to a new account that signed in elsewhere without a sign-out reaching this tab', async () => {
    const a = await signedInAccount();
    const other: AuthUser = { uid: 'uid-fedcba9876543210', displayName: 'Robin Player', email: 'robin@example.com', providers: ['google.com'] };
    const asked: string[] = [];
    client.saves = (uid: string) => {
      asked.push(uid);
      return client.cloud;
    };
    client.emit(other);
    await flushPromises();
    await flushPromises();
    expect(asked).toEqual([other.uid]);
    expect(a.view()).toMatchObject({ status: 'signed-in', label: 'Robin Player', sync: 'synced' });
  });

  it('finishes a confirmed deletion even before Auth reports the player again', async () => {
    await prepareDeleteReturn();
    client.redirectAnswer = PLAYER;
    const a = account({ standalone: () => true });
    a.resume();
    await flushPromises();
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', deleteStep: 'finish' });
    expect(client.cloud.asked).toHaveLength(0);
    await a.api.deleteAccount();
    expect(client.deleteUser).toHaveBeenCalledTimes(1);
    expect(a.view().notice).toBe('account-deleted');
  });
});

describe('player boundaries and preview scope', () => {
  const preview = { hostname: PREVIEW, origin: `https://${PREVIEW}`, slot: 'preview' as const };
  const other: AuthUser = { ...PLAYER, uid: 'second-player', displayName: 'Player B' };
  const sameLabel: AuthUser = { ...PLAYER, uid: 'second-player-same-label', displayName: PLAYER.displayName };

  for (const action of ['signOut', 'deleteUser'] as const) {
    it(`leaves a newly restored session alone when a delayed ${action} result arrives`, async () => {
      const a = await signedInAccount();
      const response = deferred<void>();
      client[action].mockImplementationOnce(async () => {
        client.emit(null);
        await response.promise;
      });
      const ending = action === 'signOut' ? a.api.signOut() : a.api.deleteAccount();
      await flushPromises();
      expect(a.view()).toMatchObject({ status: 'signed-out', busy: true });
      client.emit(sameLabel);
      await flushPromises();
      response.resolve();
      await ending;
      expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, sync: 'synced', deleteStep: null, notice: null });
      expect(marker()?.signedIn).toBe(true);
    });
  }

  for (const options of [{ hostname: PREVIEW }, { slot: 'preview' as const }]) {
    it(`limits sync and removal to preview with only a preview ${Object.keys(options)[0]}`, async () => {
      const a = await signedInAccount(options);
      expect(a.dev.info().cloudSlot).toBe('preview');
      expect(client.cloud.asked).toEqual(['preview']);
      await a.api.deleteAccount();
      expect(client.deleteUser).not.toHaveBeenCalled();
      await a.api.deleteCloudSave();
      expect(client.events).not.toContain('remove main');
      expect(client.events).toContain('remove preview');
    });
  }

  for (const route of ['popup', 'redirect'] as const) {
    it(`ignores a late ${route} success after Auth reports a different session`, async () => {
      const a = account();
      if (route === 'popup') {
        a.api.prepare();
        await flushPromises();
        client.emit(null);
        a.api.signIn();
      } else {
        local.setItem(MARKER_KEY, JSON.stringify({ signedIn: false, redirect: { at: clock.now, intent: 'sign-in' } }));
        client.redirectResult.mockImplementationOnce(() => client.popup.promise);
        a.resume();
        await flushPromises();
      }
      client.emit(other);
      client.popup.resolve(PLAYER);
      await flushPromises();
      expect(a.view()).toMatchObject({ status: 'signed-in', label: other.displayName, sync: 'synced' });
      expect(client.cloud.asked).toEqual(['main']);
    });
  }

  it('stays with the new player if Auth changes while the confirmation save is being written', async () => {
    const a = await signedInAccount({ standalone: () => true });
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    const writing = deferred<void>();
    flush.mockImplementationOnce(() => writing.promise.then(() => ({ ok: true })));
    a.api.confirmWithGoogle();
    await flushPromises();
    expect(flush).toHaveBeenCalledOnce();
    client.emit(sameLabel);
    writing.resolve();
    await flushPromises();
    expect(client.reauthWithRedirect).not.toHaveBeenCalled();
    expect(takeDeleteReturn(tab, clock.now)).toBeNull();
    expect(a.view()).toMatchObject({ status: 'signed-in', deleteStep: null, busy: false, sync: 'synced' });
  });

  for (const first of ['auth', 'redirect'] as const) {
    for (const returned of [null, sameLabel]) {
      it(`cannot hand a ${returned ? 'different' : 'missing'} confirmation to a new player (${first} first)`, async () => {
        await prepareDeleteReturn();
        const result = deferred<AuthUser | null>();
        client.redirectResult.mockImplementationOnce(() => result.promise);
        const a = account({ standalone: () => true });
        a.resume();
        await flushPromises();
        if (first === 'auth') client.emit(sameLabel);
        result.resolve(returned);
        await flushPromises();
        if (first === 'redirect') client.emit(sameLabel);
        await flushPromises();
        expect(a.view()).toMatchObject({
          status: 'signed-in', busy: false, deleteStep: null, sync: 'synced', syncPaused: false, notice: null,
        });
        a.api.confirmWithGoogle();
        expect(client.reauthWithRedirect).not.toHaveBeenCalled();
        expect(client.deleteUser).not.toHaveBeenCalled();
        expect(client.cloud.asked).toEqual(['main']);
      });
    }
  }

  it('clears an older shared confirmation without handing it to the player who is signed in now', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: { at: clock.now, intent: 'delete-account' } }));
    client.redirectAnswer = PLAYER;
    const a = account({ standalone: () => true });
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-in', busy: false, deleteStep: null, sync: 'synced' });
    expect(marker()?.redirect).toBeNull();
  });

  it('honours an explicit signed-out Auth answer over an earlier confirmation', async () => {
    await prepareDeleteReturn();
    const result = deferred<AuthUser | null>();
    client.redirectResult.mockImplementationOnce(() => result.promise);
    const a = account();
    a.resume();
    await flushPromises();
    client.emit(null);
    result.resolve(PLAYER);
    await flushPromises();
    expect(a.view()).toMatchObject({ status: 'signed-out', busy: false, deleteStep: null, notice: 'delete-signed-out' });
    expect(marker()).toBeNull();
    expect(client.cloud.asked).toHaveLength(0);
  });

  it('keeps the original player’s sync paused if a different Google result comes back', async () => {
    await prepareDeleteReturn();
    client.redirectAnswer = other;
    const a = account();
    a.resume();
    await flushPromises();
    client.emit(PLAYER);
    await flushPromises();
    expect(a.view()).toMatchObject({
      status: 'signed-in', label: PLAYER.displayName, deleteStep: 'confirm-with-google', busy: false, notice: 'not-confirmed',
    });
    expect(client.cloud.asked).toHaveLength(0);
    expect(client.deleteUser).not.toHaveBeenCalled();
  });

  for (const stillAsked of [false, true]) {
    it(`drops a late confirmation if the same player leaves and returns (${stillAsked ? 'still paused' : 'already kept'})`, async () => {
      await prepareDeleteReturn(stillAsked);
      const result = deferred<AuthUser | null>();
      client.redirectResult.mockImplementationOnce(() => result.promise);
      const a = account();
      a.resume();
      await flushPromises();
      client.emit(PLAYER);
      client.emit(null);
      client.emit(PLAYER);
      result.resolve(PLAYER);
      await flushPromises();
      expect(a.view()).toMatchObject({
        status: 'signed-in', busy: false,
        deleteStep: stillAsked ? 'confirm-with-google' : null, sync: stillAsked ? 'off' : 'synced',
      });
      expect(client.deleteUser).not.toHaveBeenCalled();
      expect(client.cloud.asked).toEqual(stillAsked ? [] : ['main']);
    });
  }

  it('keeps the main copy when a preview copy is cleared and reports preview scope truthfully', async () => {
    const main = feed(emptySave('device-b', 'build-1', 0));
    client.cloud.docs.set('main', main);
    const a = await signedInAccount(preview);
    expect(a.view().preview).toBe(true);
    await a.api.deleteCloudSave();
    expect(client.cloud.docs.get('main')).toEqual(main);
    expect(client.cloud.docs.has('preview')).toBe(false);
    expect(client.events).not.toContain('remove main');
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'preview-cloud-deleted', preview: true });
  });

  it('keeps account-wide actions out of previews, even through the controller or a stale redirect marker', async () => {
    const main = feed(emptySave('device-b', 'build-1', 0));
    client.cloud.docs.set('main', main);
    const a = await signedInAccount(preview);
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(client.reauthWithPopup).not.toHaveBeenCalled();
    expect(client.reauthWithRedirect).not.toHaveBeenCalled();
    expect(client.events).not.toContain('remove main');
    expect(client.events).not.toContain('remove preview');
    expect(client.cloud.docs.get('main')).toEqual(main);
    expect(a.view()).toMatchObject({ status: 'signed-in', deleteStep: null, busy: false, preview: true });

    // Both current and older redirect markers are ignored on a preview host.
    await prepareDeleteReturn();
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: { at: clock.now - 1_000, intent: 'delete-account' } }));
    const returned = account({ ...preview, standalone: () => true });
    returned.resume();
    await flushPromises();
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(marker()?.redirect ?? null).toBeNull();
    expect(returned.view().deleteStep).toBeNull();
    expect(client.redirectResult).not.toHaveBeenCalled();
    expect(takeDeleteReturn(tab, clock.now)).toBeNull();
  });

  for (const operation of ['deleteAccount', 'deleteCloudSave'] as const) {
    for (const replacement of [other, sameLabel, PLAYER]) {
      const change = replacement === PLAYER ? 'sign-out and return' : replacement === sameLabel ? 'same label' : 'different label';
      it(`keeps a later session separate during ${operation} (${change})`, async () => {
        const a = await signedInAccount();
        const initial = a.view().session;
        const pause = deferred<void>();
        const started = deferred<void>();
        vi.spyOn(client.cloud, 'removeSlots').mockImplementation(async () => {
          started.resolve();
          await pause.promise;
        });
        const pending = a.api[operation]();
        await started.promise;
        if (replacement === PLAYER) client.emit(null);
        client.emit(replacement);
        await flushPromises();
        pause.resolve();
        await pending;
        expect(client.deleteUser).not.toHaveBeenCalled();
        expect(client.signOut).not.toHaveBeenCalled();
        expect(a.view()).toMatchObject({
          status: 'signed-in', label: replacement.displayName, busy: false, deleteStep: null,
          ...(replacement === PLAYER ? { notice: 'not-deleted', sync: 'off', syncPaused: true } : { notice: null, sync: 'synced' }),
        });
        expect(a.view().session).not.toBe(initial);
      });
    }
  }

  it('does not sign out player B when player A’s sign-out final sync was mid-flight', async () => {
    const a = await signedInAccount();
    const held = deferred<void>();
    client.cloud.hold = held.promise;
    const out = a.api.signOut();
    await flushPromises();
    client.emit(other);
    await flushPromises();
    client.cloud.hold = null;
    held.resolve();
    await out;
    expect(client.signOut).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-in', label: other.displayName, busy: false });
  });

  it('aborts a pending reauth confirmation if another player signs in while Google’s window is open', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    expect(a.view().deleteStep).toBe('confirm-with-google');
    a.api.confirmWithGoogle();
    expect(client.reauthWithPopup).toHaveBeenCalledExactlyOnceWith(PLAYER.uid);
    client.emit(other);
    await flushPromises();
    client.reauth.resolve();
    await flushPromises();
    await flushPromises();
    expect(client.deleteUser).toHaveBeenCalledTimes(1);
    expect(client.deleteUser).toHaveBeenCalledWith(PLAYER.uid);
    expect(a.view()).toMatchObject({ status: 'signed-in', label: other.displayName, deleteStep: null, busy: false, notice: null });
  });

  it('never attaches an earlier delete redirect to a different player already reported by Auth', async () => {
    await prepareDeleteReturn();
    const result = deferred<AuthUser | null>();
    client.redirectResult.mockImplementationOnce(() => result.promise);
    const a = account({ standalone: () => true });
    a.resume();
    await flushPromises();
    client.emit(other);
    result.resolve(PLAYER);
    await flushPromises();
    await flushPromises();
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(a.view()).toMatchObject({ status: 'signed-in', label: other.displayName, deleteStep: null, busy: false });
  });

  it('keeps both copies together when a batch is refused and reports Auth only after a successful retry', async () => {
    const main = feed(emptySave('device-b', 'build-1', 0));
    const prev = feed(emptySave('device-c', 'build-1', 0));
    const batches: (readonly CloudSlot[])[] = [];
    let failBatch = true;
    client.cloud.removeSlots = async (slots) => {
      batches.push(slots);
      if (failBatch) throw refused('unavailable');
      for (const slot of slots) client.cloud.docs.delete(slot);
    };
    const a = await signedInAccount();
    client.cloud.docs.set('main', main);
    client.cloud.docs.set('preview', prev);
    await a.api.deleteAccount();
    expect(batches).toEqual([['main', 'preview']]);
    expect(client.deleteUser).not.toHaveBeenCalled();
    expect(client.cloud.docs.get('main')).toEqual(main);
    expect(client.cloud.docs.get('preview')).toEqual(prev);
    expect(a.view()).toMatchObject({ status: 'signed-in', notice: 'not-deleted' });

    failBatch = false;
    await a.api.deleteAccount();
    expect(batches).toEqual([['main', 'preview'], ['main', 'preview']]);
    expect(client.cloud.docs.size).toBe(0);
    expect(client.deleteUser).toHaveBeenCalledExactlyOnceWith(PLAYER.uid);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'account-deleted' });
  });

  it('passes only the preview slot to batched removal on a preview host', async () => {
    const batches: (readonly CloudSlot[])[] = [];
    client.cloud.removeSlots = async (slots) => {
      batches.push(slots);
      for (const slot of slots) client.cloud.docs.delete(slot);
    };
    const main = feed(emptySave('device-b', 'build-1', 0));
    client.cloud.docs.set('main', main);
    const a = await signedInAccount(preview);
    await a.api.deleteCloudSave();
    expect(batches).toEqual([['preview']]);
    expect(client.cloud.docs.get('main')).toEqual(main);
    expect(client.cloud.docs.has('preview')).toBe(false);
    expect(a.view().notice).toBe('preview-cloud-deleted');
  });
});
