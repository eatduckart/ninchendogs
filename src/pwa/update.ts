/**
 * Service worker registration and the "update ready" flow. A new version downloads in the
 * background and then waits; nothing reloads until the player chooses to update and the latest
 * progress is confirmed saved, both before activation and before this page reloads.
 */
import { signal } from '@preact/signals';
import type { Signal } from '@preact/signals';
import type { RegisterSWOptions } from 'virtual:pwa-register';
import type { DurableSaveResult } from '../save/store';

type RegisterSW = (options?: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>;

/** The page whose return to the screen prompts an update check (the document, in the app). */
type VisibilitySource = EventTarget & { readonly visibilityState: DocumentVisibilityState };

type CheckSave = (timeoutMs: number) => Promise<DurableSaveResult>;

export type ApplyUpdateOutcome =
  | { readonly status: 'applied' }
  | { readonly status: 'idle' }
  | { readonly status: 'blocked'; readonly reason: Extract<DurableSaveResult, { ok: false }>['reason'] | 'update' };

/**
 * Browsers look for a new version when a page is opened, but an installed app is mostly
 * resumed rather than reopened, so an open game also asks when it comes back into view,
 * at most this often.
 */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** True once a new version has downloaded and is waiting for the player. */
export const updateReady: Signal<boolean> = signal(false);

/** The longest the update waits to confirm the save is written before pausing safely. */
export const BEFORE_UPDATE_TIMEOUT_MS = 2000;
/** A sleeping or unreachable worker must not strand the controls. */
export const ACTIVATION_TIMEOUT_MS = 10_000;

let started = false;
let applying = false;
let activateWaiting: (() => Promise<() => void>) | null = null;
let beforeUpdate: CheckSave | null = null;

/**
 * Work that must confirm progress is saved before the page reloads into a new version: the shell
 * flushes and confirms durable storage, so a care moment from the second before Refresh is never
 * discarded.
 */
export function setBeforeUpdate(task: CheckSave): void {
  beforeUpdate = task;
}

async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The save store may itself still be opening when the update offer appears. */
async function confirmBeforeUpdate(): Promise<DurableSaveResult> {
  if (!beforeUpdate) return { ok: false, reason: 'opening' };
  try {
    return await within(beforeUpdate(BEFORE_UPDATE_TIMEOUT_MS), BEFORE_UPDATE_TIMEOUT_MS)
      ?? { ok: false, reason: 'timeout' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Registers the service worker once, in production builds only. */
export function registerServiceWorker(): void {
  if (import.meta.env.DEV || started) return;
  started = true;
  import('virtual:pwa-register')
    .then(({ registerSW }) => startUpdates(registerSW))
    .catch((error: unknown) => console.warn('Offline support did not start this time.', error));
}

/**
 * Switches to the waiting version when the player chooses it, only after confirming the latest
 * save is durable on this device (within BEFORE_UPDATE_TIMEOUT_MS). If the save cannot be
 * confirmed, keeps the player on the current page and returns `{ status: 'blocked', reason }`.
 * Does nothing until updateReady is true.
 */
export async function applyUpdate(): Promise<ApplyUpdateOutcome> {
  if (!updateReady.value || !activateWaiting || applying) return { status: 'idle' };
  const activate = activateWaiting;
  applying = true;
  try {
    const confirmed = await confirmBeforeUpdate();
    if (!confirmed.ok) return { status: 'blocked', reason: confirmed.reason };
    const reload = await within(activate(), ACTIVATION_TIMEOUT_MS);
    if (!reload) return { status: 'blocked', reason: 'update' };
    // Play continued while the worker was switching. Check again immediately before leaving.
    const latest = await confirmBeforeUpdate();
    if (!latest.ok) return { status: 'blocked', reason: latest.reason };
    reload();
    updateReady.value = false;
    return { status: 'applied' };
  } catch (error) {
    console.warn('The update did not apply this time.', error);
    return { status: 'blocked', reason: 'update' };
  } finally {
    applying = false;
  }
}

/**
 * Connects vite-plugin-pwa's registration to updateReady and applyUpdate. Exported so tests
 * can pass a stand-in for registerSW; the app goes through registerServiceWorker().
 */
export function startUpdates(
  registerSW: RegisterSW,
  page: VisibilitySource | undefined = globalThis.document,
  reload: () => void = () => location.reload(),
): void {
  let switched = false;
  let registered: ServiceWorkerRegistration | undefined;
  let finish!: () => void;
  const controlled = new Promise<void>((resolve) => { finish = resolve; });
  const inPlace = () => {
    switched = true;
    finish();
  };
  const update = registerSW({
    onNeedRefresh: () => {
      updateReady.value = true;
    },
    // Override the plugin's automatic reload: even a different tab may have activated it.
    // Only an active Refresh in this tab may proceed, and a later retry can use it directly.
    onNeedReload: inPlace,
    onRegisteredSW: (_url, registration) => {
      registered = registration;
      if (registration && page) checkWhenVisible(registration, page);
    },
    onRegisterError: (error: unknown) => console.warn('Offline support did not start this time.', error),
  });
  activateWaiting = async () => {
    if (!switched) {
      // On a first visit no page uses the earlier worker, so the browser usually moves the new one into place
      // by itself and it is the active one by now. While it still waits, the earlier one is active beside it:
      // look for the waiting one first, and before the message, which ends its wait. A version still
      // installing at the tap is not waited for: it is offered by itself once the page is back.
      const next = registered?.waiting ?? registered?.active;
      if (next && !globalThis.navigator?.serviceWorker?.controller) whenActive(next, inPlace);
      // In place already, by the browser or another tab. Then there is nothing left to ask for.
      if (!switched) await update();
    }
    await controlled;
    return reload;
  };
}

/**
 * A page opened before there was any worker, as on a very first visit, has none that could change, so the
 * browser never announces a change to it. There the new worker itself says when it is in place.
 */
function whenActive(worker: ServiceWorker, then: () => void): void {
  const look = () => {
    if (worker.state !== 'activated') return;
    worker.removeEventListener('statechange', look);
    then();
  };
  worker.addEventListener('statechange', look);
  look();
}

/** Asks the server for a new version each time the page becomes visible, at most hourly. */
export function checkWhenVisible(
  registration: { update(): Promise<unknown> },
  page: VisibilitySource,
  now: () => number = Date.now,
): void {
  let lastCheck = now();
  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState !== 'visible' || now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
    lastCheck = now();
    registration.update().catch(() => {
      // Offline or unreachable: the next return to the game asks again.
    });
  });
}
