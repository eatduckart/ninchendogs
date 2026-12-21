/**
 * The account controller: Google sign-in and cloud sync, as the UI and the dev panel use them.
 *
 * - A guest never loads Firebase: nothing here touches it until sign-in is offered on screen
 *   (prepare), tapped (signIn), or this device was signed in before (resume, after the home is
 *   on screen, so boot never waits on Auth).
 * - Sign-in opens a popup in a browser tab and a redirect in the installed app on our own host;
 *   the popup is opened synchronously inside the tap, before any await, as Safari requires.
 * - During guest-only play, a previously signed-in device can restore its private record
 *   and sign out. New sign-ins, sync and online changes stay on hold.
 * - Otherwise one CloudSync keeps the real save in step with the online copy. Sign-out,
 *   deleting the online copy and deleting the account return to a separate guest save.
 * - Logs carry Firebase error codes only: never a name, an email, a uid or the config.
 *
 * Firebase itself sits behind `deps.load` (src/account/firebase.ts, a lazy chunk), so this module
 * is unit-tested with a fake client.
 */
import { computed, effect, signal } from '@preact/signals';
import { authDomainFor, emulatorsRequested, signInFlowFor, signInHostFor, type SignInFlow, type SignInHost } from '../config/firebase';
import { devSignInFlow, setDevSignInFlow } from '../dev/flags';
import type { AccountDevHooks } from '../dev/types';
import { isInAppBrowser } from '../pwa/platform';
import { cloudSlotFor, removableCloudSlotsFor } from '../save/slot';
import type { SaveStore } from '../save/store';
import { createCloudSync, type CloudSlot, type CloudSync, type SyncReport } from '../save/sync';
import type { SaveSession } from '../shell/saveSession';
import type { AccountApi, AccountNotice, AccountUnavailable, AccountView } from '../ui/types';
import { codeOf, isCancelled, isOffline, isPopupUnavailable, noticeFor, RECENT_LOGIN_CODE } from './errors';
import { guestOnlyFor } from './guestPlay';
import { accountLabel, maskName, maskEmail, shortUid } from './label';
import {
  isConfirmation, readMarker, readPause, removalKey, takeDeleteReturn, takeSignInReturn, writeDeleteReturn, writeMarker, writePause, writeSignInReturn,
  type AccountMarker, type DeleteReturn, type RedirectIntent, type RemovalPause, type SignInReturn,
} from './marker';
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
  /** Shared-storage changes from other tabs. Defaults to the window. */
  readonly storageEvents?: EventTarget;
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
  readonly deletion: DeleteReturn | null;
  key: string | null;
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
  const guestOnly = guestOnlyFor(host);
  const canDeleteAccount = !guestOnly && !isPreview && (host === 'live' || emulators);
  const removableSlots = removableCloudSlotsFor(slot);
  const unavailable: AccountUnavailable | null = guestOnly ? 'guest-only'
    : isInAppBrowser(deps.userAgent, deps.standalone()) ? 'in-app'
    : host === 'local' && !emulators ? 'local' : null;
  const guestStatus = unavailable ? 'unavailable' : 'signed-out';
  const view = signal<AccountView>({
    status: guestStatus,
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
  let saves: SaveSession | null = null;
  void deps.saves.then((session) => { saves = session; });
  let openingProfile = Promise.resolve();
  const localProfile = signal<SaveStore | null>(null);
  const syncedSession = signal<number | null>(null);
  // A bounded open can finish while IndexedDB is still reading. A previous successful
  // exchange counts only within this Auth session. An existing removal question must
  // wait for this device again, but never upload the removed copy to answer it.
  const removalWait = computed<AccountView['removalWait']>(() => {
    const current = view.value;
    if (current.status !== 'signed-in') return;
    const status = localProfile.value?.status.value;
    if (!status || status === 'opening' || status === 'unavailable') return 'device';
    if (!guestOnly && !current.syncPaused && syncedSession.value !== current.session) return 'sync';
  });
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
  let openingKey: Promise<string | null> = Promise.resolve(null);
  let pauseKey: string | null = null;
  let pausedFor: RemovalPause | null = null;
  /** Tracks an in-progress return from Google's page for account deletion until both redirect and Auth settle. */
  let pendingDeleteReturn: PendingDeleteReturn | null = null;
  let resumed = false;
  /** Guest-only play can follow an existing Auth session until the first sign-out. */
  let existingSession = false;
  let pageHidden = false;

  const patch = (next: Partial<AccountView>): void => {
    view.value = { ...view.peek(), ...next, syncPaused: holdSync, needsSignIn: pausedFor === 'signed-out' };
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
    if (user?.uid !== next?.uid) {
      sessionGen += 1;
      const gen = sessionGen;
      const select = (session: SaveSession) => {
        if (gen !== sessionGen) return Promise.resolve();
        const opening = session.selectPlayer(slot, next?.uid ?? null);
        localProfile.value = next ? session.real : null;
        return opening;
      };
      // Detach immediately when play is already open. Never let an earlier queued change
      // select a record after Auth has moved on.
      openingProfile = saves ? select(saves) : deps.saves.then(select);
      if (next && !guestOnly) {
        pausedFor = null;
        pauseKey = null;
        openingKey = removalKey(slot, next.uid);
      }
    }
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
    existingSession = false;
    setActiveUser(null);
    pauseKey = null;
    pausedFor = null;
    announce = false;
    holdSync = false;
    pendingDeleteReturn = null;
    askTapAgain = false;
    patch({ ...SIGNED_OUT, status: guestStatus, session: sessionGen, preview: isPreview, notice });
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
    const deletion = pending.deletion;
    const confirmed = pending.returned && pending.returned.uid === deletion?.uid;
    if (!authSettled && !confirmed) return;
    pendingDeleteReturn = null;
    if (!authSettled && confirmed) onUser(pending.returned);
    const stillAsked = deletion && readPause(deps.local, pending.key) === deletion.question;
    if (!user) {
      // Both callbacks have settled signed out. A later intentional sign-in can start fresh,
      // while other tabs still see a pause until they learn about the sign-out.
      if (stillAsked) writePause(deps.local, pending.key, 'signed-out');
      setMarker({ signedIn: false });
      signedOut(!stillAsked ? null : pending.code && isOffline(pending.code) ? 'delete-offline' : 'delete-signed-out');
      return;
    }
    if (!stillAsked || user.uid !== deletion.uid) {
      // A mismatched or older return never becomes a fresh question for the current player.
      holdSync = false;
      patch({ busy: false, deleteStep: null, notice: null });
      void startSync(user, sessionGen);
      return;
    }
    // A redirect never deletes by itself. Even a confirmed return waits for one more tap.
    pauseKey = pending.key;
    pausedFor = deletion.question;
    patch({
      busy: false,
      deleteStep: confirmed ? 'finish' : 'confirm-with-google',
      notice: confirmed ? null : pending.code && isOffline(pending.code) ? 'offline' : 'not-confirmed',
    });
  }

  function onUser(next: AuthUser | null, choice?: SignInReturn | null): void {
    if (guestOnly && !existingSession) return;
    if (!next) existingSession = false;
    authSettled = true;
    if (!next && ending !== null) {
      // The home card needs the question and its outcome in consecutive renders. Clear the
      // identity immediately, keeping the question busy until the operation itself settles.
      setActiveUser(null);
      setMarker({ signedIn: false });
      patch({ ...SIGNED_OUT, status: guestStatus, session: sessionGen, busy: true, deleteStep: view.peek().deleteStep });
      return;
    }
    const changed = user?.uid !== next?.uid;
    const leaving = changed && (user !== null || ending !== null);
    const differentReturn = pendingDeleteReturn && next && pendingDeleteReturn.deletion?.uid !== next.uid;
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
      if (changed) clearSlow();
      const chosen = announce;
      const notice = chosen ? 'signed-in' : changed ? null : view.peek().notice;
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
      // A watch callback can precede the popup/redirect result. It selects a private record,
      // but only that tab's matching Google result can bring the guest progress along.
      if (changed && !holdSync) {
        if (!chosen || choice !== undefined) void startSync(next, sessionGen, choice ?? undefined);
        else {
          // A popup or redirect result may never arrive. Retire its claim before using
          // the watched player's private record, including any existing sync pause.
          const gen = sessionGen;
          const token = attempt;
          slowTimer = deps.setTimeout(() => {
            slowTimer = null;
            if (token !== attempt || !isSameSession(next.uid, gen) || view.peek().busy) return;
            attempt += 1;
            void startSync(next, gen);
          }, slowAfter);
        }
      }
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

  function rememberPause(reason: RemovalPause | null): boolean {
    if (!writePause(deps.local, pauseKey, reason)) return false;
    pausedFor = reason;
    return true;
  }

  function pauseNotice(reason: RemovalPause | null): AccountNotice | null {
    if (reason === 'interrupted') return 'not-deleted';
    if (reason === 'signed-out') return 'sync-paused';
    if (!reason || reason === 'pending' || isConfirmation(reason)) return null;
    if (reason === 'account') return 'account-removal-unconfirmed';
    return isPreview ? 'preview-removal-unconfirmed' : 'partly-cloud-deleted';
  }

  function unavailableRemoval(): void {
    holdSync = pausedFor !== null;
    patch({ busy: false, notice: 'removal-unavailable' });
    if (!holdSync && user) void startSync(user, sessionGen);
  }

  /** Serialize changes to the pause with the batch and its Auth call. The browser releases
   * the lock if the tab closes. Never wait for a Google popup or redirect under this lock. */
  async function withRemovalLock(run: () => Promise<void> | void): Promise<void> {
    const gen = sessionGen;
    const token = attempt;
    if (!pauseKey) return unavailableRemoval();
    try {
      await navigator.locks.request(pauseKey, async () => {
        if (gen !== sessionGen || token !== attempt || restorePause()) return;
        await run();
      });
    } catch {
      if (gen === sessionGen && token === attempt) unavailableRemoval();
    }
  }

  /** Storage events update an open tab. Each exchange also checks synchronously in case the
   * event has not reached a background tab yet. True invalidates the previous choice. */
  function restorePause(): boolean {
    if (!user || !pauseKey || pendingDeleteReturn || ending !== null) return false;
    const reason = readPause(deps.local, pauseKey);
    if (reason === pausedFor) return false;
    attempt += 1;
    if (isConfirmation(pausedFor)) takeDeleteReturn(deps.session, now());
    holdSync = reason !== null;
    pausedFor = reason;
    void stopSync(false);
    patch({
      sync: 'off',
      busy: reason === 'pending',
      deleteStep: isConfirmation(reason) && canDeleteAccount ? 'confirm-with-google' : null,
      notice: pauseNotice(reason),
    });
    if (!reason) void startSync(user, sessionGen);
    if (reason === 'pending') {
      // When the lock becomes free, restorePause reads the outcome. A still-pending marker
      // means the tab closed before recording it. Never resume uploads without a choice.
      void withRemovalLock(() => {
        if (!rememberPause('interrupted')) return unavailableRemoval();
        patch({ busy: false, notice: 'not-deleted' });
      });
    }
    return true;
  }

  (deps.storageEvents ?? globalThis.window)?.addEventListener('storage', (event) => {
    if (!('key' in event) || event.key === pauseKey) restorePause();
  });

  async function startSync(forUser: AuthUser, forGen: number, choice?: SignInReturn): Promise<void> {
    if (guestOnly || holdSync || sync || !isSameSession(forUser.uid, forGen)) return;
    const key = await openingKey;
    if (!isSameSession(forUser.uid, forGen) || holdSync || sync || view.peek().busy) return;
    pauseKey = key;
    // After a completed sign-out only an intentional new sign-in may restart uploads. An
    // automatic Auth restoration or a delayed callback in another tab cannot do it.
    if (choice && readPause(deps.local, key) === 'signed-out') rememberPause(null);
    restorePause();
    if (holdSync) return;
    await openingProfile;
    const session = await deps.saves;
    if (!client || !isSameSession(forUser.uid, forGen) || holdSync || sync || view.peek().busy) return;
    const revision = session.revision;
    const isCurrent = () => {
      if (!isSameSession(forUser.uid, forGen) || revision !== session.revision || holdSync) return false;
      if (!readPause(deps.local, key)) return true;
      queueMicrotask(restorePause);
      return false;
    };
    if (choice) {
      const current = () => isCurrent() && !view.peek().busy;
      const claimed = await session.claimGuest(slot, forUser.uid, choice.guest, current);
      if (!current() || sync) return;
      if (claimed === 'claimed') deps.onPulled();
      if (claimed === 'kept') patch({ notice: 'guest-kept' });
    }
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
      if (sync !== next) return;
      if (state === 'synced') syncedSession.value = forGen;
      else if (needsFreshRead(next)) syncedSession.value = null;
      if (view.peek().sync !== state) patch({ sync: state });
    });
    void next.run('sign-in');
    if (!pageHidden) next.resumeChecks();
  }

  // A network wait does not supersede a successful read. Discovering an online
  // copy that could not be read or joined does, even for a question already open.
  function needsFreshRead(current: CloudSync): boolean {
    return current.state.peek() === 'held' || current.last.peek()?.code === 'join-outside-schema';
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
    if (needsFreshRead(current)) syncedSession.value = null;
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
    const choice = { guest: saves?.guestRecord(slot) ?? null };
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
        if (attempt === token) finishSignIn(gen, signedIn, choice);
        else if (attempt === token + 1 && gen === sessionGen) onUser(signedIn);
      },
      (error: unknown) => {
        if (token !== attempt) return;
        if (user) return finishSignIn(gen, null, null);
        if (view.peek().status !== 'signing-in') return;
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

  function finishSignIn(gen: number, result: AuthUser | null, choice: SignInReturn | null): void {
    if (sessionGen === gen && result) {
      onUser(result, choice);
    } else if (sessionGen === gen + 1 && user) {
      clearSlow();
      void startSync(user, sessionGen, result?.uid === user.uid ? choice ?? undefined : undefined);
    }
  }

  /** The page leaves for Google's and comes back to resume(): the save is written first. */
  async function redirectTo(c: FirebaseClient, deletion?: DeleteReturn & { readonly gen: number }): Promise<void> {
    if (deletion && (!canDeleteAccount || !isSameSession(deletion.uid, deletion.gen))) return;
    const token = ++attempt;
    const waiting = () => token === attempt && (deletion
      ? isSameSession(deletion.uid, deletion.gen) && pausedFor === deletion.question && !restorePause()
      : !user && view.peek().status === 'signing-in');
    if (deletion) patch({ busy: true, notice: null });
    else patch({ status: 'signing-in', slow: false, notice: null });
    try {
      const session = await deps.saves;
      const durable = await session.flushDurable();
      if (!waiting()) return;
      if (!durable.ok) {
        const notice = durable.reason === 'other-profile' ? 'other-save-not-stored' : 'save-not-stored';
        if (deletion) patch({ busy: false, notice });
        else patch({ status: 'signed-out', notice });
        return;
      }
      if (deletion) {
        if (removalWait.peek()) return patch({ busy: false });
        if (!writeDeleteReturn(deps.session, deletion, now())) {
          patch({ busy: false, notice: 'not-confirmed' });
          return;
        }
        await c.reauthWithRedirect(deletion.uid);
      } else {
        if (!writeSignInReturn(deps.session, now(), session.guestRecord(slot))) {
          patch({ status: 'signed-out', notice: 'not-finished' });
          return;
        }
        await c.signInWithRedirect();
      }
    } catch (error) {
      if (!waiting()) return;
      log('Google’s page did not open', error);
      if (deletion) {
        takeDeleteReturn(deps.session, now());
        patch({ busy: false, notice: isOffline(codeOf(error)) ? 'offline' : 'not-confirmed' });
      } else {
        takeSignInReturn(deps.session, now());
        patch({ status: 'signed-out', notice: noticeFor(codeOf(error)) });
      }
    }
  }

  function cancelSignIn(): void {
    if (view.peek().status !== 'signing-in') return;
    attempt += 1;
    takeSignInReturn(deps.session, now());
    askTapAgain = false;
    announce = false;
    clearSlow();
    patch({ status: 'signed-out', slow: false, returning: false, notice: null });
  }

  /** Finishes a return from Google's page. */
  async function finishRedirect(intent: RedirectIntent, deletion: DeleteReturn | null, choice: SignInReturn | null = null): Promise<void> {
    const token = ++attempt;
    const gen = sessionGen;
    const key = deletion ? removalKey(slot, deletion.uid) : null;
    if (intent === 'delete-account') {
      holdSync = true;
      pendingDeleteReturn = { deletion, key: null, redirectDone: false, returned: null, code: null };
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
    const pendingKey = await key;
    if (token !== attempt) return;
    if (pendingDeleteReturn) {
      pendingDeleteReturn.key = pendingKey;
      pendingDeleteReturn.redirectDone = true;
      pendingDeleteReturn.returned = returned;
      pendingDeleteReturn.code = code;
      settleDeleteReturn();
      return;
    }
    if (intent !== 'sign-in') return;
    if (returned || user) {
      finishSignIn(gen, returned, choice);
    } else {
      setMarker({ signedIn: false });
      signedOut(code ? noticeFor(code) : 'not-finished');
    }
  }

  function resume(): void {
    if (resumed || (unavailable && !guestOnly)) return;
    resumed = true;
    const m = marker();
    const deletion = takeDeleteReturn(deps.session, now());
    const returning = takeSignInReturn(deps.session, now(), slot);
    // Consume a shared marker before any await. An older callback must never clear a new one.
    if (m.redirect) setMarker({ redirect: null });
    if (guestOnly) {
      // A return cannot start a sign-in, claim guest progress or finish a deletion.
      // Only the Auth watcher can identify an existing player's device record.
      existingSession = m.signedIn;
      if (existingSession) void loadClient();
      return;
    }
    if (canDeleteAccount && (deletion || m.redirect?.intent === 'delete-account')) {
      void finishRedirect('delete-account', deletion);
      return;
    }
    if (returning || m.redirect?.intent === 'sign-in') {
      void finishRedirect('sign-in', null, returning);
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
    if (holdSync && readPause(deps.local, pauseKey) === pausedFor) rememberPause('signed-out');
    setMarker({ signedIn: false });
    signedOut(notice);
  }

  async function finishSignOut(c: FirebaseClient, uid: string, gen: number, notice: AccountNotice, removed?: 'cloud' | 'account'): Promise<void> {
    if (!isSameSession(uid, gen)) return;
    ending = gen;
    try {
      await c.signOut(uid);
    } catch (error) {
      if (isSameSession(uid, gen)) {
        log('sign-out was not confirmed', error);
        // Keep an acknowledged removal paused. Restarting sync would immediately recreate it.
        if (removed) rememberPause(removed);
        const outcome = pauseNotice(removed ?? pausedFor);
        patch({ busy: false, deleteStep: null, notice: outcome ?? 'sign-out-unconfirmed' });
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
    if (!c || !current || view.peek().busy || restorePause()) return;
    if (pausedFor === 'pending') return unavailableRemoval();
    const gen = sessionGen;
    const token = attempt;
    patch({ busy: true, notice: null });
    if (guestOnly) {
      // This device is the only place with new progress. Keep an unsaved visit
      // available for export or a storage retry before leaving the private record.
      const session = await deps.saves;
      const saved = await session.real.flushDurable();
      if (!isSameSession(current.uid, gen) || token !== attempt) return;
      if (!saved.ok) {
        patch({ busy: false, notice: 'save-not-stored' });
        return;
      }
      return finishSignOut(c, current.uid, gen, 'signed-out');
    }
    await stopSync(true);
    const key = await openingKey;
    if (!isSameSession(current.uid, gen) || token !== attempt) return;
    pauseKey = key;
    if (restorePause()) return;
    await finishSignOut(c, current.uid, gen, 'signed-out');
  }

  /** Remove the copies again after confirmation in case another device synced meanwhile.
   * The pause stays pending until both the batch and Auth have delivered their outcomes. */
  async function removeOnlineCopies(c: FirebaseClient, uid: string, gen: number, scope: 'cloud' | 'account'): Promise<void> {
    if (removalWait.peek()) {
      if (view.peek().busy) patch({ busy: false }); // Back from a popup.
      return;
    }
    const token = attempt;
    const isCurrent = () => isSameSession(uid, gen) && token === attempt;
    // Let an exchange already in flight finish its read before deciding whether the
    // current copy is complete. Busy and stopSync prevent any new exchange here.
    patch({ busy: true, notice: null });
    await stopSync(false);
    const key = await openingKey;
    if (!isCurrent()) return;
    pauseKey = key;
    await withRemovalLock(async () => {
      const previous = pausedFor;
      // Either copy can change during a later sync, the Google popup or the lock wait.
      if (removalWait.peek()) {
        patch({ busy: false });
        if (!holdSync && user) void startSync(user, gen);
        return;
      }
      if (!rememberPause('pending')) return unavailableRemoval();
      holdSync = true;
      patch({ sync: 'off' });
      try {
        await c.saves(uid, isCurrent).removeSlots(removableSlots);
      } catch (error) {
        if (!isCurrent()) return;
        log('online removal was not confirmed', error);
        if (!rememberPause(previous)) return unavailableRemoval();
        holdSync = previous !== null;
        patch({ busy: false, notice: 'not-deleted' });
        if (!holdSync && user) void startSync(user, gen);
        return;
      }
      if (!isCurrent()) return;
      if (scope === 'cloud') {
        await finishSignOut(c, uid, gen, isPreview ? 'preview-cloud-deleted' : 'cloud-deleted', scope);
      } else if (removalWait.peek()) {
        // The batch succeeded, but the local copy no longer looks ready. Leave Auth alone.
        if (!rememberPause('account')) return unavailableRemoval();
        patch({ busy: false, deleteStep: null, notice: 'account-removal-unconfirmed' });
      } else {
        await removeSignIn(c, uid, gen);
      }
    });
  }

  async function deleteCloudSave(): Promise<void> {
    if (guestOnly || !client || !user || view.peek().busy || holdSync || restorePause()) return;
    await removeOnlineCopies(client, user.uid, sessionGen, 'cloud');
  }

  async function removeSignIn(c: FirebaseClient, uid: string, gen: number): Promise<void> {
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
        if (!rememberPause(`confirm:${crypto.randomUUID()}`)) return unavailableRemoval();
        patch({ busy: false, deleteStep: 'confirm-with-google', notice: null });
        return;
      }
      if (code === 'auth/user-mismatch' || code === 'auth/no-current-user') {
        rememberPause('account');
        patch({ busy: false, deleteStep: null, notice: 'account-removal-unconfirmed' });
        return;
      }
      log('the online copy was removed but account removal was not confirmed', error);
      await finishSignOut(c, uid, gen, 'partly-deleted', 'account');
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
    if (!canDeleteAccount || !c || !current || v.busy || restorePause()) return;
    if (holdSync && (v.deleteStep !== 'finish' || !isConfirmation(pausedFor))) return;
    await removeOnlineCopies(c, current.uid, sessionGen, 'account');
  }

  function confirmWithGoogle(): void {
    if (!canDeleteAccount) return;
    const c = client;
    const current = user;
    const v = view.peek();
    if (!c || !current || v.busy || v.deleteStep !== 'confirm-with-google' || restorePause() || !isConfirmation(pausedFor) || removalWait.peek()) return;
    const question = pausedFor;
    const uid = current.uid;
    const gen = sessionGen;
    if (flow() === 'redirect') {
      void redirectTo(c, { uid, gen, question });
      return;
    }
    // Opened first, inside the tap, as for sign-in.
    const pending = c.reauthWithPopup(uid);
    const token = ++attempt;
    patch({ busy: true, notice: null });
    // Still the same waiting deletion, for the same player and session.
    const stillWaiting = (): boolean =>
      token === attempt && isSameSession(uid, gen) && pausedFor === question && !restorePause();
    pending.then(
      () => {
        if (!stillWaiting()) return;
        return removeOnlineCopies(c, uid, gen, 'account');
      },
      (error: unknown) => {
        if (!stillWaiting()) return;
        if (removalWait.peek()) return patch({ busy: false });
        const code = codeOf(error);
        if (isPopupUnavailable(code) && ownAuthHost()) {
          void redirectTo(c, { uid, gen, question });
          return;
        }
        if (!isCancelled(code)) log('Google’s confirmation was not finished', error);
        patch({ busy: false, notice: isOffline(code) ? 'offline' : 'not-confirmed' });
      },
    );
  }

  function keepAccount(): void {
    // Auth in this tab can lag behind another tab's completed sign-out.
    if (!user || !holdSync || view.peek().busy || restorePause() || pausedFor === 'signed-out') return;
    patch({ busy: true });
    void withRemovalLock(() => {
      if (!rememberPause(null)) return unavailableRemoval();
      holdSync = false;
      patch({ deleteStep: null, busy: false, notice: null });
      if (user) void startSync(user, sessionGen);
    });
  }

  // ---- the page ----

  function pageVisibility(hidden: boolean): void {
    pageHidden = hidden;
    restorePause();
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
    // The lazy Auth chunk may have been unavailable on an offline reopen.
    if (existingSession && !client && marker().signedIn) void loadClient();
    if (sync?.last.peek()?.result === 'not-reached') void sync.run('online');
  }

  const api: AccountApi = {
    view: computed(() => {
      const wait = removalWait.value;
      return wait ? { ...view.value, removalWait: wait } : view.value;
    }),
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
