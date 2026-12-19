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
import { cloudSlotFor, removableCloudSlotsFor } from '../save/slot';
import { createCloudSync, type CloudSlot, type CloudSync, type SyncReport } from '../save/sync';
import type { SaveSession } from '../shell/saveSession';
import type { AccountApi, AccountNotice, AccountUnavailable, AccountView } from '../ui/types';
import { codeOf, isCancelled, isOffline, isPopupUnavailable, noticeFor, RECENT_LOGIN_CODE } from './errors';
import { accountLabel, maskName, maskEmail, shortUid } from './label';
import { readMarker, takeDeleteReturn, writeDeleteReturn, writeMarker, type AccountMarker, type RedirectIntent } from './marker';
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

const SIGNED_OUT: Omit<AccountView, 'status' | 'unavailable' | 'session' | 'preview'> = {
  returning: false,
  slow: false,
  label: null,
  sync: 'off',
  busy: false,
  deleteStep: null,
  notice: null,
};

interface PendingDeleteReturn {
  /** Older shared markers have no tab-bound player and cannot reopen a question. */
  readonly uid: string | null;
  redirectDone: boolean;
  returned: AuthUser | null;
  code: string | null;
}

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
  const slot = cloudSlotFor(deps.hostname, deps.slot);
  const isPreview = slot === 'preview';
  const canDeleteAccount = !isPreview && (host === 'live' || emulators);
  const removableSlots = removableCloudSlotsFor(slot);
  const unavailable: AccountUnavailable | null = isInAppBrowser(deps.userAgent, deps.standalone())
    ? 'in-app'
    : host === 'local' && !emulators ? 'local' : null;
  const view = signal<AccountView>({
    status: unavailable ? 'unavailable' : 'signed-out',
    unavailable,
    session: 0,
    preview: isPreview,
    ...SIGNED_OUT,
  });

  let client: FirebaseClient | null = null;
  let loading: Promise<FirebaseClient | null> | null = null;
  let user: AuthUser | null = null;
  /** Bumped on every identity or session change (sign-in, sign-out, switch). Every async op binds to (uid, sessionGen). */
  let sessionGen = 0;
  /** Auth can report signed-out before its sign-out or removal promise delivers the outcome. */
  let ending: number | null = null;
  /** True once Firebase Auth's watch() has reported its initial state (a player or null). */
  let authSettled = false;
  let sync: CloudSync | null = null;
  let stopMirror: (() => void) | null = null;
  /** The last sync report, kept after sign-out for the dev panel. */
  let lastReport: SyncReport | null = null;
  /** Bumped by every sign-in attempt, cancel, or account switch: a late answer to an older attempt changes nothing. */
  let attempt = 0;
  let slowTimer: number | null = null;
  /** The next signed-in player is announced (a sign-in the player asked for, not a restored session). */
  let announce = false;
  /** The player tapped Sign in while Firebase was still getting ready: show tap-again once ready. */
  let askTapAgain = false;
  /** Sync stays off while an account deletion waits on the player. */
  let holdSync = false;
  /** Tracks an in-progress return from Google's page for account deletion until both redirect and Auth settle. */
  let pendingDeleteReturn: PendingDeleteReturn | null = null;
  let resumed = false;
  let pageHidden = false;

  const patch = (next: Partial<AccountView>): void => {
    view.value = { ...view.peek(), ...next, syncPaused: holdSync };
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

  function setActiveUser(next: AuthUser | null): void {
    if (user?.uid !== next?.uid) sessionGen += 1;
    user = next;
  }

  function isSameSession(expectedUid: string, expectedGen: number): boolean {
    return user !== null && user.uid === expectedUid && sessionGen === expectedGen;
  }

  /**
   * True after c.signOut / c.deleteUser when either the player is still active (e.g. signOut threw
   * before emitting null) or our own call emitted the single null transition (`gen + 1`) and no
   * other player has signed in since.
   */
  function stillEndingSession(expectedUid: string, expectedGen: number): boolean {
    return isSameSession(expectedUid, expectedGen)
      || (user === null && sessionGen === expectedGen + 1 && view.peek().busy);
  }

  function clearSlow(): void {
    if (slowTimer === null) return;
    deps.clearTimeout(slowTimer);
    slowTimer = null;
  }

  function signedOut(notice: AccountNotice | null): void {
    clearSlow();
    setActiveUser(null);
    announce = false;
    holdSync = false;
    pendingDeleteReturn = null;
    askTapAgain = false;
    patch({ ...SIGNED_OUT, status: unavailable ? 'unavailable' : 'signed-out', session: sessionGen, preview: isPreview, notice });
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
        if (view.peek().status === 'preparing' && !marker().signedIn) {
          const tapAgain = askTapAgain;
          askTapAgain = false;
          patch({ status: 'signed-out', ...(tapAgain ? { notice: 'tap-again' } : {}) });
        }
        return loaded;
      },
      (error: unknown) => {
        loading = null;
        askTapAgain = false;
        log('sign-in could not get ready yet', error);
        return null;
      },
    );
    return loading;
  }

  // ---- the signed-in player ----

  function settleDeleteReturn(): void {
    const pending = pendingDeleteReturn;
    if (!pending?.redirectDone) return;
    // A confirmed redirect is itself an Auth result, checked by the adapter. An empty
    // result tells us nothing until Auth has also reported who came back, if anyone.
    const confirmed = pending.returned && pending.returned.uid === pending.uid;
    if (!authSettled && !confirmed) return;
    pendingDeleteReturn = null;
    if (!authSettled && confirmed) onUser(pending.returned);
    if (!user) {
      setMarker({ signedIn: false });
      signedOut(pending.code && isOffline(pending.code) ? 'delete-offline' : 'delete-signed-out');
      return;
    }
    if (user.uid !== pending.uid) {
      // A mismatched or older return never becomes a fresh question for the current player.
      holdSync = false;
      patch({ busy: false, deleteStep: null, notice: null });
      void startSync(user, sessionGen);
      return;
    }
    // A redirect never deletes by itself. Even a confirmed return waits for one more tap.
    patch({
      busy: false,
      deleteStep: confirmed ? 'finish' : 'confirm-with-google',
      notice: confirmed ? null : pending.code && isOffline(pending.code) ? 'offline' : 'not-confirmed',
    });
  }

  function onUser(next: AuthUser | null): void {
    authSettled = true;
    if (!next && ending !== null) {
      // The home card needs the question and its outcome in consecutive renders. Clear the
      // identity immediately, keeping the question busy until the operation itself settles.
      setActiveUser(null);
      setMarker({ signedIn: false });
      patch({ ...SIGNED_OUT, status: 'signed-out', session: sessionGen, busy: true, deleteStep: view.peek().deleteStep });
      return;
    }
    const changed = user?.uid !== next?.uid;
    const leaving = changed && (user !== null || ending !== null);
    const differentReturn = pendingDeleteReturn && next && pendingDeleteReturn.uid !== next.uid;
    if (leaving || differentReturn) {
      // A direct switch, including one between identical labels, ends all earlier questions.
      attempt += 1;
      ending = null;
      announce = false;
      holdSync = false;
      pendingDeleteReturn = null;
      takeDeleteReturn(deps.session, now());
      void stopSync(false);
    }
    setActiveUser(next);
    if (next) {
      askTapAgain = false;
      setMarker({ signedIn: true });
      clearSlow();
      const notice = announce ? 'signed-in' : changed ? null : view.peek().notice;
      announce = false;
      if (changed) lastReport = null;
      patch({
        ...(leaving || differentReturn ? { busy: false, deleteStep: null } : {}),
        status: 'signed-in',
        label: accountLabel(next.displayName, next.email),
        session: sessionGen,
        sync: changed ? 'off' : view.peek().sync,
        slow: false,
        returning: false,
        notice,
      });
      if (pendingDeleteReturn) settleDeleteReturn();
      if (changed && !holdSync) void startSync(next, sessionGen);
      return;
    }
    if (pendingDeleteReturn) {
      settleDeleteReturn();
      return;
    }
    if (!marker().redirect) setMarker({ signedIn: false });
    const v = view.peek();
    if (v.status === 'signing-in') return;
    if (v.status === 'preparing' || v.status === 'signed-in' || v.deleteStep !== null || v.busy) {
      signedOut(askTapAgain && v.status === 'preparing' ? 'tap-again' : null);
    }
  }

  async function startSync(forUser: AuthUser, forGen: number): Promise<void> {
    if (holdSync || sync || !isSameSession(forUser.uid, forGen)) return;
    const session = await deps.saves;
    if (!client || !isSameSession(forUser.uid, forGen) || holdSync || sync || view.peek().busy) return;
    const isCurrent = () => isSameSession(forUser.uid, forGen);
    const next = createCloudSync({
      slot,
      isCurrent,
      cloud: client.saves(forUser.uid, isCurrent),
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
  async function stopSync(last: boolean): Promise<void> {
    const current = sync;
    const gen = sessionGen;
    sync = null;
    stopMirror?.();
    stopMirror = null;
    if (!current) return;
    current.pauseChecks();
    if (last) {
      await Promise.race([current.run('sign-out'), sleep(signOutWait)]);
      // The last push has already used the whole wait allowance. A late result can no
      // longer reach the save once its session ends.
      void current.stop();
    } else {
      // A removal must wait for the last write, so it cannot recreate a deleted copy.
      await current.stop();
    }
    if (sync !== null || sessionGen !== gen) return;
    lastReport = current.last.peek() ?? lastReport;
    patch({ sync: 'off' });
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
      // Wait to ask for another tap until sign-in is actually ready, not while the button is waiting.
      askTapAgain = true;
      prepare();
      return;
    }
    if (flow() === 'redirect') {
      void redirectTo(client);
      return;
    }
    popup(client);
  }

  function popup(c: FirebaseClient): void {
    const token = ++attempt;
    const gen = sessionGen;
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
        // The window may still succeed after Cancel. A newer attempt or Auth session wins.
        if (gen !== sessionGen || (attempt !== token && attempt !== token + 1)) return;
        onUser(signedIn);
      },
      (error: unknown) => {
        if (token !== attempt || view.peek().status !== 'signing-in') return;
        clearSlow();
        announce = false;
        const code = codeOf(error);
        if (isPopupUnavailable(code) && ownAuthHost()) {
          void redirectTo(c);
          return;
        }
        if (!isCancelled(code)) log('sign-in was not finished', error);
        patch({ status: 'signed-out', slow: false, notice: isCancelled(code) ? 'not-finished' : noticeFor(code) });
      },
    );
  }

  /** The page leaves for Google's and comes back to resume(): the save is written first. */
  async function redirectTo(c: FirebaseClient, deletion?: { readonly uid: string; readonly gen: number }): Promise<void> {
    if (deletion && (!canDeleteAccount || !isSameSession(deletion.uid, deletion.gen))) return;
    const token = ++attempt;
    const waiting = () => token === attempt && (deletion
      ? isSameSession(deletion.uid, deletion.gen) && view.peek().deleteStep === 'confirm-with-google'
      : !user && view.peek().status === 'signing-in');
    if (deletion) patch({ busy: true, notice: null });
    else patch({ status: 'signing-in', slow: false, notice: null });
    try {
      await (await deps.saves).real.flush();
      if (!waiting()) return;
      if (deletion) {
        if (!writeDeleteReturn(deps.session, deletion.uid, now())) {
          patch({ busy: false, notice: 'not-confirmed' });
          return;
        }
        await c.reauthWithRedirect(deletion.uid);
      } else {
        setMarker({ redirect: { at: now(), intent: 'sign-in' } });
        await c.signInWithRedirect();
      }
    } catch (error) {
      if (!waiting()) return;
      log('Google’s page did not open', error);
      if (deletion) {
        takeDeleteReturn(deps.session, now());
        patch({ busy: false, notice: isOffline(codeOf(error)) ? 'offline' : 'not-confirmed' });
      } else {
        setMarker({ redirect: null });
        patch({ status: 'signed-out', notice: noticeFor(codeOf(error)) });
      }
    }
  }

  function cancelSignIn(): void {
    if (view.peek().status !== 'signing-in') return;
    attempt += 1;
    askTapAgain = false;
    announce = false;
    clearSlow();
    patch({ status: 'signed-out', slow: false, returning: false, notice: null });
  }

  /** Finishes a return from Google's page. */
  async function finishRedirect(intent: RedirectIntent, uid: string | null): Promise<void> {
    const token = ++attempt;
    const gen = sessionGen;
    if (intent === 'delete-account') {
      holdSync = true;
      pendingDeleteReturn = { uid, redirectDone: false, returned: null, code: null };
      // Show the waiting card so an outcome can be read even with no connection.
      patch({ busy: true, deleteStep: 'confirm-with-google' });
    } else {
      announce = true;
      patch({ status: 'signing-in', returning: true });
    }
    const c = await loadClient();
    if (token !== attempt) return;
    if (!c) {
      announce = false;
      pendingDeleteReturn = null;
      holdSync = false;
      signedOut(intent === 'sign-in' ? 'offline' : 'delete-offline');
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
    if (token !== attempt) return;
    if (pendingDeleteReturn) {
      pendingDeleteReturn.redirectDone = true;
      pendingDeleteReturn.returned = returned;
      pendingDeleteReturn.code = code;
      settleDeleteReturn();
      return;
    }
    if (intent !== 'sign-in' || gen !== sessionGen) return;
    if (returned) {
      onUser(returned);
    } else {
      setMarker({ signedIn: false });
      signedOut(code ? noticeFor(code) : 'not-finished');
    }
  }

  function resume(): void {
    if (resumed || unavailable) return;
    resumed = true;
    const m = marker();
    const uid = takeDeleteReturn(deps.session, now());
    // Consume a shared marker before any await. An older callback must never clear a new one.
    if (m.redirect) setMarker({ redirect: null });
    if (canDeleteAccount && (uid || m.redirect?.intent === 'delete-account')) {
      void finishRedirect('delete-account', uid);
      return;
    }
    if (m.redirect?.intent === 'sign-in') {
      void finishRedirect('sign-in', null);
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

  function endSession(uid: string, gen: number, notice: AccountNotice): void {
    if (!stillEndingSession(uid, gen)) return;
    setMarker({ signedIn: false });
    signedOut(notice);
  }

  async function finishSignOut(c: FirebaseClient, uid: string, gen: number, notice: AccountNotice): Promise<void> {
    if (!isSameSession(uid, gen)) return;
    ending = gen;
    try {
      await c.signOut(uid);
    } catch (error) {
      if (isSameSession(uid, gen)) {
        log('sign-out was not confirmed', error);
        // Keep an acknowledged removal paused. Restarting sync would immediately recreate it.
        patch({ busy: false, deleteStep: null, notice: holdSync ? 'partly-cloud-deleted' : 'sign-out-unconfirmed' });
        if (!holdSync && user) void startSync(user, gen);
        return;
      }
    } finally {
      if (ending === gen) ending = null;
    }
    endSession(uid, gen, notice);
  }

  async function signOut(): Promise<void> {
    const c = client;
    const current = user;
    if (!c || !current || view.peek().busy) return;
    const gen = sessionGen;
    patch({ busy: true, notice: null });
    await stopSync(true);
    await finishSignOut(c, current.uid, gen, 'signed-out');
  }

  /** Stop writing first, then remove this host's copies together. Auth is a separate step. */
  async function removeOnlineCopies(c: FirebaseClient, uid: string, gen: number): Promise<boolean> {
    const isCurrent = () => isSameSession(uid, gen);
    if (!isCurrent()) return false;
    const wasPaused = holdSync;
    holdSync = true;
    await stopSync(false);
    if (!isCurrent()) return false;
    try {
      await c.saves(uid, isCurrent).removeSlots(removableSlots);
      return isCurrent();
    } catch (error) {
      if (!isCurrent()) return false;
      log('online removal was not confirmed', error);
      // On a second pass after Google confirmation the first removal already succeeded.
      // Leave the question and its pause in place until the player chooses again.
      holdSync = wasPaused;
      patch({ busy: false, notice: 'not-deleted' });
      if (!holdSync && user) void startSync(user, gen);
      return false;
    }
  }

  async function deleteCloudSave(): Promise<void> {
    const c = client;
    const current = user;
    if (!c || !current || view.peek().busy || view.peek().deleteStep !== null) return;
    const gen = sessionGen;
    patch({ busy: true, notice: null });
    if (!await removeOnlineCopies(c, current.uid, gen)) return;
    await finishSignOut(c, current.uid, gen, isPreview ? 'preview-cloud-deleted' : 'cloud-deleted');
  }

  /**
   * Remove both copies again after a Google confirmation. Another signed-in device could
   * have synced while the player was away. Only then can the account itself be removed.
   */
  async function deleteOnlineThenAccount(c: FirebaseClient, uid: string, gen: number): Promise<void> {
    if (!canDeleteAccount || !await removeOnlineCopies(c, uid, gen) || !isSameSession(uid, gen)) return;
    ending = gen;
    try {
      await c.deleteUser(uid);
    } catch (error) {
      if (!stillEndingSession(uid, gen)) return;
      if (!user) {
        endSession(uid, gen, 'partly-deleted');
        return;
      }
      const code = codeOf(error);
      if (code === RECENT_LOGIN_CODE) {
        patch({ busy: false, deleteStep: 'confirm-with-google', notice: null });
        return;
      }
      if (code === 'auth/user-mismatch' || code === 'auth/no-current-user') {
        patch({ busy: false, deleteStep: null, notice: 'partly-cloud-deleted' });
        return;
      }
      log('the online copy was removed but account removal was not confirmed', error);
      await finishSignOut(c, uid, gen, 'partly-deleted');
      return;
    } finally {
      if (ending === gen) ending = null;
    }
    endSession(uid, gen, 'account-deleted');
  }

  async function deleteAccount(): Promise<void> {
    const c = client;
    const current = user;
    const v = view.peek();
    if (!canDeleteAccount || !c || !current || v.busy || v.deleteStep === 'confirm-with-google') return;
    const gen = sessionGen;
    patch({ busy: true, notice: null });
    await deleteOnlineThenAccount(c, current.uid, gen);
  }

  function confirmWithGoogle(): void {
    if (!canDeleteAccount) return;
    const c = client;
    const current = user;
    const v = view.peek();
    if (!c || !current || v.busy || v.deleteStep !== 'confirm-with-google') return;
    const uid = current.uid;
    const gen = sessionGen;
    if (flow() === 'redirect') {
      void redirectTo(c, { uid, gen });
      return;
    }
    // Opened first, inside the tap, as for sign-in.
    const pending = c.reauthWithPopup(uid);
    const token = ++attempt;
    patch({ busy: true, notice: null });
    // Still the same waiting deletion, for the same player and session.
    const stillWaiting = (): boolean =>
      token === attempt && isSameSession(uid, gen) && view.peek().deleteStep === 'confirm-with-google';
    pending.then(
      () => {
        if (!stillWaiting()) return;
        return deleteOnlineThenAccount(c, uid, gen);
      },
      (error: unknown) => {
        if (!stillWaiting()) return;
        const code = codeOf(error);
        if (isPopupUnavailable(code) && ownAuthHost()) {
          void redirectTo(c, { uid, gen });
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
    pendingDeleteReturn = null;
    patch({ deleteStep: null, busy: false, notice: null });
    if (user) void startSync(user, sessionGen);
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
        cloudSlot: slot,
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
