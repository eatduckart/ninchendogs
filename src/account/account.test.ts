import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEvents } from '../save/apply';
import { canonicalJson, emptySave } from '../save/schema';
import { openMemoryStore } from '../save/store';
import type { CloudSaves, CloudSlot } from '../save/sync';
import type { SaveV1 } from '../save/types';
import { createSaveSession, type SaveSession } from '../shell/saveSession';
import { FakeClock, MemoryStorage } from '../ui/test-fakes';
import { createAccount, type AccountDeps } from './account';
import { MARKER_KEY } from './marker';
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
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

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

  async remove(slot: CloudSlot): Promise<void> {
    if (this.failRemove) throw this.failRemove;
    this.events.push(`remove ${slot}`);
    this.docs.delete(slot);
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
  readonly reauthWithPopup = vi.fn(() => {
    this.events.push('reauth popup');
    return this.reauth.promise;
  });
  readonly reauthWithRedirect = vi.fn(async () => {
    this.events.push('reauth redirect');
  });
  readonly signOut = vi.fn(async () => {
    this.events.push('sign out');
    this.emit(null);
  });
  readonly deleteUser = vi.fn(async () => {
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
let client: FakeClient;
let session: SaveSession;
let load: ReturnType<typeof vi.fn<AccountDeps['load']>>;
let flush: ReturnType<typeof vi.fn>;

function account(extra: Partial<AccountDeps> = {}) {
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
    session: new MemoryStorage(),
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

/** Signed in with a popup, the first sync done. */
async function signedInAccount(extra: Partial<AccountDeps> = {}) {
  const a = await preparedAccount(extra);
  a.api.signIn();
  client.popup.resolve(PLAYER);
  client.emit(PLAYER);
  await flushPromises();
  await flushPromises();
  return a;
}

const marker = () => JSON.parse(local.getItem(MARKER_KEY) ?? 'null') as { signedIn: boolean; redirect: { intent: string } | null } | null;

beforeEach(() => {
  clock = new FakeClock();
  clock.now = 1_000_000;
  local = new MemoryStorage();
  client = new FakeClient();
  const writer = { device: 'device-a', build: 'build-1', now: () => clock.now };
  session = createSaveSession(openMemoryStore(emptySave('device-a', 'build-1', 0), writer), writer);
  flush = vi.fn(async () => undefined);
  session.real.flush = flush as unknown as typeof session.real.flush;
  load = vi.fn<AccountDeps['load']>(async () => client);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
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

  it('asks for another tap when Firebase was not ready yet, and gets ready meanwhile', async () => {
    const a = account();
    a.api.signIn();
    expect(client.signInWithPopup).not.toHaveBeenCalled();
    expect(a.view().notice).toBe('tap-again');
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(1);
    expect(a.view().status).toBe('signed-out');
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
    expect(marker()?.redirect?.intent).toBe('sign-in');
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
    expect(marker()?.redirect?.intent).toBe('sign-in');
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
    const before = canonicalJson(session.real.current());
    await a.api.signOut();
    expect(canonicalJson(session.real.current())).toBe(before);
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
    clock.advanceBy(5_000);
    await out;
    expect(a.view().status).toBe('signed-out');
    held.resolve();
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
    const before = canonicalJson(session.real.current());
    await a.api.deleteCloudSave();
    expect(canonicalJson(session.real.current())).toBe(before);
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
});

describe('deleting the account', () => {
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

  it('never deletes after a redirect confirmation without one more tap', async () => {
    const installed = { standalone: () => true };
    const a = await signedInAccount(installed);
    client.deleteFailures = [refused('auth/requires-recent-login')];
    await a.api.deleteAccount();
    a.api.confirmWithGoogle();
    await flushPromises();
    expect(client.reauthWithRedirect).toHaveBeenCalledTimes(1);
    expect(marker()?.redirect?.intent).toBe('delete-account');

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

  it('says Google did not confirm when the player came back from Google’s page without confirming', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: { at: clock.now - 1_000, intent: 'delete-account' } }));
    client.redirectAnswer = null;
    const a = account({ standalone: () => true });
    a.resume();
    await flushPromises();
    await flushPromises();
    expect(a.view()).toMatchObject({ deleteStep: 'confirm-with-google', busy: false, notice: 'not-confirmed' });
  });

  it('back from Google’s page with no connection, the deletion card says the account stays and offers no button that cannot work', async () => {
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: { at: clock.now - 1_000, intent: 'delete-account' } }));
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

  it('signs out here when the account itself could not be deleted', async () => {
    const a = await signedInAccount();
    client.deleteFailures = [refused('auth/internal-error')];
    await a.api.deleteAccount();
    expect(client.signOut).toHaveBeenCalledTimes(1);
    expect(a.view()).toMatchObject({ status: 'signed-out', notice: 'partly-deleted', deleteStep: null });
  });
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
    local.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: { at: clock.now - 1_000, intent: 'delete-account' } }));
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
