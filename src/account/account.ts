/**
 * The account controller: Google sign-in and cloud sync, as the UI and the dev panel use them.
 *
 * - A guest never loads Firebase: nothing here touches it until sign-in is offered on screen
 *   (prepare), tapped (signIn), or this device was signed in before (resume, after the home is
 *   on screen, so boot never waits on Auth).
 * - Sign-in opens a popup in a browser tab and a redirect in the installed app on our own host;
 *   the popup is opened synchronously inside the tap, before any await, as Safari requires.
 * - While signed in, one CloudSync keeps the real save in step with the online copy. Sign-out,
 *   deleting the online copy and deleting the account never touch the save on this device.
 * - Logs carry Firebase error codes only: never a name, an email, a uid or the config.
 *
 * Firebase itself sits behind `deps.load` (src/account/firebase.ts, a lazy chunk), so this module
 * is unit-tested with a fake client.
 */
import { effect, signal } from '@preact/signals';
import { authDomainFor, emulatorsRequested, signInFlowFor, signInHostFor, type SignInFlow, type SignInHost } from '../config/firebase';
import { devSignInFlow, setDevSignInFlow } from '../dev/flags';
import type { AccountDevHooks } from '../dev/types';
import { isInAppBrowser } from '../pwa/platform';
import { CLOUD_SLOTS, createCloudSync, type CloudSlot, type CloudSync, type SyncReport } from '../save/sync';
import type { SaveSession } from '../shell/saveSession';
import type { AccountApi, AccountNotice, AccountUnavailable, AccountView } from '../ui/types';
import { codeOf, isCancelled, isOffline, isPopupUnavailable, noticeFor, RECENT_LOGIN_CODE } from './errors';
import { accountLabel, maskName, maskEmail, shortUid } from './label';
import { readMarker, writeMarker, type AccountMarker, type RedirectIntent } from './marker';
import type { AuthUser, FirebaseClient, LoadClient } from './types';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface AccountDeps {
  readonly hostname: string;
  readonly origin: string;
  readonly search: string;
  /** import.meta.env.DEV */
  readonly devBuild: boolean;
  /** The dev build's own emulator request (VITE_NINCHENDOGS_EMULATORS=1). */
  readonly emulatorEnv?: boolean;
  /** settings.peek().devMode */
  readonly devMode: () => boolean;
  readonly standalone: () => boolean;
  readonly userAgent: string;
  readonly local: Store | null;
  readonly session: Store | null;
  readonly saves: Promise<SaveSession>;
  readonly writer: { readonly device: string; readonly build: string; now(): number };
  readonly slot: CloudSlot;
  /** (o) => import('./firebase').then((m) => m.createFirebaseClient(o)) */
  readonly load: LoadClient;
  /** game.progressArrived */
  readonly onPulled: () => void;
  readonly setTimeout: (run: () => void, ms: number) => number;
  readonly clearTimeout: (handle: number) => void;
  readonly clipboard: (text: string) => Promise<boolean>;
  /** Test seams; the defaults suit the game. */
  readonly slowAfterMs?: number;
  readonly signOutWaitMs?: number;
  readonly visibleSyncEveryMs?: number;
}

export interface Account {
  readonly api: AccountApi;
  readonly dev: AccountDevHooks;
  /** The home is on screen: restore a session or finish a redirect, in the background. Idempotent. */
  resume(): void;
  /** Hidden: sync what changed (best effort). Visible: pull what other devices added (at most once a minute). */
  pageVisibility(hidden: boolean): void;
  online(): void;
}

/** About a minute into signing in with no answer, the UI offers Try again (the installed-iPhone popup may never settle). */
const SLOW_AFTER_MS = 60_000;
/** Sign-out waits this long at most for a last push. */
const SIGN_OUT_WAIT_MS = 5_000;
/** Coming back to the page pulls what other devices added, at most this often. */
const VISIBLE_SYNC_EVERY_MS = 60_000;

const SIGNED_OUT: Omit<AccountView, 'status' | 'unavailable'> = {
  returning: false,
  slow: false,
  label: null,
  sync: 'off',
  busy: false,
  deleteStep: null,
  notice: null,
};

export function createAccount(deps: AccountDeps): Account {
  const slowAfter = deps.slowAfterMs ?? SLOW_AFTER_MS;
  const signOutWait = deps.signOutWaitMs ?? SIGN_OUT_WAIT_MS;
  const visibleEvery = deps.visibleSyncEveryMs ?? VISIBLE_SYNC_EVERY_MS;
  const emulators = emulatorsRequested({
    hostname: deps.hostname,
    search: deps.search,
    devBuild: deps.devBuild,
    session: deps.session,
    envFlag: deps.emulatorEnv,
  });
  const host: SignInHost = signInHostFor(deps.hostname);
  const unavailable: AccountUnavailable | null = isInAppBrowser(deps.userAgent, deps.standalone())
    ? 'in-app'
    : host === 'local' && !emulators ? 'local' : null;
  const view = signal<AccountView>({ status: unavailable ? 'unavailable' : 'signed-out', unavailable, ...SIGNED_OUT });

  let client: FirebaseClient | null = null;
  let loading: Promise<FirebaseClient | null> | null = null;
  let user: AuthUser | null = null;
  let sync: CloudSync | null = null;
  let stopMirror: (() => void) | null = null;
  /** The last sync report, kept after sign-out for the dev panel. */
  let lastReport: SyncReport | null = null;
  /** Bumped by every sign-in attempt and by cancel: a late answer to an older attempt changes nothing. */
  let attempt = 0;
  let slowTimer: number | null = null;
  /** The next signed-in player is announced (a sign-in the player asked for, not a restored session). */
  let announce = false;
  /** Sync stays off while an account deletion waits on the player. */
  let holdSync = false;
  let resumed = false;
  let pageHidden = false;

  const patch = (next: Partial<AccountView>): void => {
    view.value = { ...view.peek(), ...next };
  };
  const now = (): number => deps.writer.now();
  const marker = (): AccountMarker => readMarker(deps.local, now());
  const setMarker = (next: Partial<AccountMarker>): void => {
    writeMarker(deps.local, { ...marker(), ...next });
  };
  const flow = (): SignInFlow =>
    signInFlowFor({ hostname: deps.hostname, standalone: deps.standalone(), forced: devSignInFlow(deps.devMode(), deps.local ?? undefined) });
  const ownAuthHost = (): boolean => authDomainFor(deps.hostname) === deps.hostname;
  const sleep = (ms: number): Promise<void> => new Promise((resolve) => deps.setTimeout(resolve, ms));
  const log = (what: string, error: unknown): void => console.warn(`account: ${what}`, codeOf(error));

  function clearSlow(): void {
    if (slowTimer === null) return;
    deps.clearTimeout(slowTimer);
    slowTimer = null;
  }

  function signedOut(notice: AccountNotice | null): void {
    clearSlow();
    user = null;
    holdSync = false;
    patch({ ...SIGNED_OUT, status: unavailable ? 'unavailable' : 'signed-out', notice });
  }

  // ---- loading Firebase (the lazy chunk) ----

  function loadClient(): Promise<FirebaseClient | null> {
    if (client) return Promise.resolve(client);
    loading ??= deps.load({ hostname: deps.hostname, emulators }).then(
      (loaded) => {
        client = loaded;
        loaded.watch(onUser);
        // Sign in can be tapped now. A device restoring its session waits for Auth's answer instead,
        // so the sign-in button does not flash up first.
        if (view.peek().status === 'preparing' && !marker().signedIn) patch({ status: 'signed-out' });
        return loaded;
      },
      (error: unknown) => {
        loading = null;
        log('sign-in could not get ready yet', error);
        return null;
      },
    );
    return loading;
  }

  // ---- the signed-in player ----

  function onUser(next: AuthUser | null): void {
    if (next) {
      const same = user?.uid === next.uid;
      const switched = user !== null && !same;
      user = next;
      if (switched) {
        // Another account signed in (in another tab) without a sign-out reaching this one first:
        // the old sync and any waiting deletion belonged to the previous account.
        holdSync = false;
        patch({ busy: false, deleteStep: null });
        void stopSync(false);
      }
      setMarker({ signedIn: true });
      clearSlow();
      const notice = announce ? 'signed-in' : view.peek().notice;
      announce = false;
      patch({ status: 'signed-in', label: accountLabel(next.displayName, next.email), slow: false, returning: false, notice });
      if (!same) void startSync(next);
      return;
    }
    const had = user !== null;
    user = null;
    if (had) void stopSync(false);
    if (!marker().redirect) setMarker({ signedIn: false });
    const status = view.peek().status;
    if (status === 'signing-in') return;
    if (status === 'preparing' || status === 'signed-in') {
      holdSync = false;
      patch({ ...SIGNED_OUT, status: 'signed-out', notice: view.peek().notice });
    }
  }

  async function startSync(forUser: AuthUser): Promise<void> {
    if (holdSync || sync) return;
    const session = await deps.saves;
    if (!client || user?.uid !== forUser.uid || holdSync || sync) return;
    const next = createCloudSync({
      slot: deps.slot,
      cloud: client.saves(forUser.uid),
      session,
      writer: deps.writer,
      onPulled: deps.onPulled,
      setTimeout: deps.setTimeout,
      clearTimeout: deps.clearTimeout,
    });
    sync = next;
    stopMirror = effect(() => {
      const state = next.state.value;
      lastReport = next.last.value ?? lastReport;
      if (sync === next && view.peek().sync !== state) patch({ sync: state });
    });
    void next.run('sign-in');
    if (!pageHidden) next.resumeChecks();
  }

  /** Stops syncing. `last` makes one final push first, waiting a few seconds at most. */
  async function stopSync(last: boolean, waitAtMost = Infinity): Promise<void> {
    const current = sync;
    sync = null;
    stopMirror?.();
    stopMirror = null;
    if (!current) return;
    if (last) await Promise.race([current.run('sign-out'), sleep(signOutWait)]);
    const stopping = current.stop();
    await (Number.isFinite(waitAtMost) ? Promise.race([stopping, sleep(waitAtMost)]) : stopping);
    lastReport = current.last.peek() ?? lastReport;
    // A sync for a newly signed-in account may have started meanwhile; its line stays.
    if (sync === null) patch({ sync: 'off' });
  }

  // ---- sign-in ----

  function prepare(): void {
    if (unavailable || client) return;
    if (view.peek().status === 'signed-out') patch({ status: 'preparing' });
    void loadClient().then((loaded) => {
      if (!loaded && view.peek().status === 'preparing') patch({ status: 'signed-out', notice: 'offline' });
    });
  }

  function signIn(): void {
    const v = view.peek();
    if (unavailable || v.busy || v.status === 'signed-in' || v.status === 'signing-in') return;
    if (!client) {
      prepare();
      patch({ notice: 'tap-again' });
      return;
    }
    if (flow() === 'redirect') {
      void redirectTo(client, 'sign-in');
      return;
    }
    popup(client);
  }

  function popup(c: FirebaseClient): void {
    const token = ++attempt;
    // Opened first, inside the tap: Safari allows a popup only before anything is awaited.
    const pending = c.signInWithPopup();
    announce = true;
    patch({ status: 'signing-in', slow: false, returning: false, notice: null });
    clearSlow();
    slowTimer = deps.setTimeout(() => {
      slowTimer = null;
      if (token === attempt && view.peek().status === 'signing-in') patch({ slow: true });
    }, slowAfter);
    pending.then(
      (signedIn) => {
        // Watch reports it too; a late answer after a cancel still signs in, as the player asked.
        onUser(signedIn);
      },
      (error: unknown) => {
        if (token !== attempt || view.peek().status !== 'signing-in') return;
        clearSlow();
        announce = false;
        const code = codeOf(error);
        if (isPopupUnavailable(code) && ownAuthHost()) {
          void redirectTo(c, 'sign-in');
          return;
        }
        if (!isCancelled(code)) log('sign-in was not finished', error);
        patch({ status: 'signed-out', slow: false, notice: isCancelled(code) ? 'not-finished' : noticeFor(code) });
      },
    );
  }

  /** The page leaves for Google's and comes back to resume(): the save is written first. */
  async function redirectTo(c: FirebaseClient, intent: RedirectIntent): Promise<void> {
    if (intent === 'sign-in') patch({ status: 'signing-in', slow: false, notice: null });
    else patch({ busy: true });
    try {
      await (await deps.saves).real.flush();
    } catch {
      // flush never rejects; the redirect goes on either way.
    }
    setMarker({ redirect: { at: now(), intent } });
    try {
      await (intent === 'sign-in' ? c.signInWithRedirect() : c.reauthWithRedirect());
    } catch (error) {
      setMarker({ redirect: null });
      log('Google’s page did not open', error);
      if (intent === 'sign-in') patch({ status: 'signed-out', notice: noticeFor(codeOf(error)) });
      else patch({ busy: false, notice: noticeFor(codeOf(error)) });
    }
  }

  function cancelSignIn(): void {
    attempt += 1;
    clearSlow();
    if (view.peek().status !== 'signing-in') return;
    patch({ status: 'signed-out', slow: false, returning: false, notice: null });
  }

  /** Finishes a return from Google's page. */
  async function finishRedirect(intent: RedirectIntent): Promise<void> {
    if (intent === 'delete-account') holdSync = true;
    // A deletion shows its card at once, waiting, so its outcome has somewhere to be said.
    patch(intent === 'sign-in' ? { status: 'signing-in', returning: true } : { busy: true, deleteStep: 'confirm-with-google' });
    const c = await loadClient();
    if (!c) {
      setMarker({ redirect: null });
      if (intent === 'sign-in') {
        patch({ status: 'signed-out', returning: false, notice: 'offline' });
        return;
      }
      // Nothing here can reach Google or the account now, so the card does not offer a button
      // that cannot work. The account stays; the next visit restores the session as usual.
      holdSync = false;
      patch({ busy: false, deleteStep: null, notice: 'delete-offline' });
      return;
    }
    let returned: AuthUser | null = null;
    let code: string | null = null;
    try {
      returned = await c.redirectResult();
    } catch (error) {
      code = codeOf(error);
      log('the return from Google’s page was not finished', error);
    }
    setMarker({ redirect: null });
    if (intent === 'delete-account') {
      // Nothing is deleted without one more tap (deleteAccount again from the finish card).
      if (returned) onUser(returned);
      patch(returned
        ? { busy: false, deleteStep: 'finish', notice: null }
        : { busy: false, deleteStep: 'confirm-with-google', notice: code && isOffline(code) ? 'offline' : 'not-confirmed' });
      return;
    }
    if (returned) {
      announce = true;
      onUser(returned);
      return;
    }
    patch({ returning: false });
    if (!user) patch({ status: 'signed-out', notice: code ? noticeFor(code) : 'not-finished' });
  }

  function resume(): void {
    if (resumed || unavailable) return;
    resumed = true;
    const m = marker();
    if (m.redirect) {
      void finishRedirect(m.redirect.intent);
      return;
    }
    if (m.signedIn) {
      patch({ status: 'preparing' });
      void loadClient().then((loaded) => {
        if (!loaded && view.peek().status === 'preparing') patch({ status: 'signed-out' });
      });
    }
  }

  // ---- signing out and deleting ----

  async function signOut(): Promise<void> {
    const c = client;
    if (!c || !user || view.peek().busy) return;
    patch({ busy: true });
    await stopSync(true, signOutWait);
    try {
      await c.signOut();
    } catch (error) {
      log('sign-out on Google’s side was not confirmed; this device is signed out', error);
    }
    setMarker({ signedIn: false, redirect: null });
    signedOut('signed-out');
  }

  /** Deletes both online slots after the sync in flight; false (and sync back on) when not reached. */
  async function removeOnlineCopies(c: FirebaseClient, uid: string): Promise<boolean> {
    holdSync = true;
    await stopSync(false);
    try {
      const cloud = c.saves(uid);
      await Promise.all(CLOUD_SLOTS.map((slot) => cloud.remove(slot)));
      return true;
    } catch (error) {
      log('the online copy was not reached, so nothing was deleted', error);
      holdSync = false;
      patch({ busy: false, deleteStep: null, notice: 'not-deleted' });
      if (user) void startSync(user);
      return false;
    }
  }

  async function signOutQuietly(c: FirebaseClient): Promise<void> {
    try {
      await c.signOut();
    } catch (error) {
      log('sign-out on Google’s side was not confirmed', error);
    }
  }

  async function deleteCloudSave(): Promise<void> {
    const c = client;
    const current = user;
    if (!c || !current || view.peek().busy) return;
    patch({ busy: true, notice: null });
    if (!(await removeOnlineCopies(c, current.uid))) return;
    // Signing out here keeps this device from uploading its progress again straight away.
    await signOutQuietly(c);
    holdSync = false;
    setMarker({ signedIn: false, redirect: null });
    signedOut('cloud-deleted');
  }

  async function finishDeleting(c: FirebaseClient): Promise<void> {
    try {
      await c.deleteUser();
    } catch (error) {
      const code = codeOf(error);
      if (code === RECENT_LOGIN_CODE) {
        patch({ busy: false, deleteStep: 'confirm-with-google', notice: null });
        return;
      }
      log('the account was not deleted; the online copy is', error);
      await signOutQuietly(c);
      holdSync = false;
      setMarker({ signedIn: false, redirect: null });
      signedOut('partly-deleted');
      return;
    }
    holdSync = false;
    setMarker({ signedIn: false, redirect: null });
    signedOut('account-deleted');
  }

  /**
   * Deletes both online slots, then the account. Run again after Google's confirmation (popup or
   * redirect): another signed-in device may have synced its progress back while the player was
   * confirming, and a copy left under a deleted account could never be reached again.
   */
  async function deleteOnlineThenAccount(c: FirebaseClient, uid: string): Promise<void> {
    if (!(await removeOnlineCopies(c, uid))) return;
    await finishDeleting(c);
  }

  async function deleteAccount(): Promise<void> {
    const c = client;
    const current = user;
    if (!c || !current || view.peek().busy) return;
    patch({ busy: true, notice: null });
    await deleteOnlineThenAccount(c, current.uid);
  }

  function confirmWithGoogle(): void {
    const c = client;
    const v = view.peek();
    if (!c || !user || v.busy || v.deleteStep !== 'confirm-with-google') return;
    if (flow() === 'redirect') {
      void redirectTo(c, 'delete-account');
      return;
    }
    // Opened first, inside the tap, as for sign-in.
    const pending = c.reauthWithPopup();
    const token = ++attempt;
    patch({ busy: true, notice: null });
    // Still the same waiting deletion, for the same player (nothing signed out meanwhile).
    const current = (): boolean => token === attempt && user !== null && view.peek().deleteStep === 'confirm-with-google';
    pending.then(
      () => {
        if (!current() || !user) {
          patch({ busy: false });
          return;
        }
        return deleteOnlineThenAccount(c, user.uid);
      },
      (error: unknown) => {
        if (!current()) {
          patch({ busy: false });
          return;
        }
        const code = codeOf(error);
        if (isPopupUnavailable(code) && ownAuthHost()) {
          void redirectTo(c, 'delete-account');
          return;
        }
        if (!isCancelled(code)) log('Google’s confirmation was not finished', error);
        patch({ busy: false, notice: isOffline(code) ? 'offline' : 'not-confirmed' });
      },
    );
  }

  function keepAccount(): void {
    // While Google's window is open or the deletion runs, Keep account waits, as its button does.
    const v = view.peek();
    if (v.deleteStep === null || v.busy) return;
    holdSync = false;
    patch({ deleteStep: null, busy: false, notice: null });
    if (user) void startSync(user);
  }

  // ---- the page ----

  function pageVisibility(hidden: boolean): void {
    pageHidden = hidden;
    const current = sync;
    if (!current) return;
    if (hidden) {
      current.pauseChecks();
      current.runIfChanged('hidden');
      return;
    }
    current.resumeChecks();
    const at = current.last.peek()?.at;
    if (at === undefined || now() - at >= visibleEvery) void current.run('visible');
  }

  function online(): void {
    if (sync?.last.peek()?.result === 'not-reached') void sync.run('online');
  }

  const api: AccountApi = {
    view,
    prepare,
    signIn,
    cancelSignIn,
    signOut,
    deleteCloudSave,
    deleteAccount,
    confirmWithGoogle,
    keepAccount,
    copyLink: () => deps.clipboard(deps.origin),
    clearNotice() {
      if (view.peek().notice !== null) patch({ notice: null });
    },
  };

  const dev: AccountDevHooks = {
    info() {
      const v = view.peek();
      return {
        status: v.status,
        label: user ? maskName(user.displayName) ?? maskEmail(user.email) : null,
        uid: shortUid(user?.uid ?? null),
        providers: user?.providers ?? [],
        host,
        authDomain: client?.authDomain ?? (emulators ? '127.0.0.1' : authDomainFor(deps.hostname)),
        flow: flow(),
        forcedFlow: devSignInFlow(deps.devMode(), deps.local ?? undefined),
        emulators,
        cloudSlot: deps.slot,
        sync: v.sync,
        last: sync?.last.peek() ?? lastReport,
      };
    },
    syncNow() {
      void sync?.run('dev');
    },
    setForcedFlow(next) {
      setDevSignInFlow(next, deps.local ?? undefined);
    },
  };

  return { api, dev, resume, pageVisibility, online };
}
