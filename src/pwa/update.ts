/**
 * Service worker registration and the "update ready" flow. A new version downloads in the
 * background and then waits; nothing reloads until the player chooses to update.
 */
import { signal } from '@preact/signals';
import type { Signal } from '@preact/signals';
import type { RegisterSWOptions } from 'virtual:pwa-register';

type RegisterSW = (options?: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>;

/** The page whose return to the screen prompts an update check (the document, in the app). */
type VisibilitySource = EventTarget & { readonly visibilityState: DocumentVisibilityState };

/**
 * Browsers look for a new version when a page is opened, but an installed app is mostly
 * resumed rather than reopened, so an open game also asks when it comes back into view,
 * at most this often.
 */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** True once a new version has downloaded and is waiting for the player. */
export const updateReady: Signal<boolean> = signal(false);

/** The longest the update waits for work that must finish first (writing the save). */
export const BEFORE_UPDATE_TIMEOUT_MS = 2000;

let started = false;
let activateWaiting: (() => Promise<void>) | null = null;
let beforeUpdate: (() => Promise<unknown>) | null = null;

/**
 * Work that must finish before the page reloads into a new version: the shell writes the save,
 * so a care moment from the second before the player chose Refresh is never lost.
 */
export function setBeforeUpdate(task: (() => Promise<unknown>) | null): void {
  beforeUpdate = task;
}

/** Waits for a task to settle, but never longer than `ms`, and never rejects. */
async function settleWithin(task: Promise<unknown> | undefined, ms: number): Promise<void> {
  if (!task) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    task.catch(() => undefined),
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms);
    }),
  ]);
  clearTimeout(timer);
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
 * Switches to the waiting version when the player chooses it, once the save is written (or
 * after a short wait at most); the page reloads once the new version takes over. Does nothing
 * until updateReady is true.
 */
export function applyUpdate(): void {
  if (!updateReady.value || !activateWaiting) return;
  const activate = activateWaiting;
  settleWithin(beforeUpdate?.(), BEFORE_UPDATE_TIMEOUT_MS)
    .then(() => activate())
    .catch((error: unknown) => console.warn('The update did not apply this time.', error));
}

/**
 * Connects vite-plugin-pwa's registration to updateReady and applyUpdate. Exported so tests
 * can pass a stand-in for registerSW; the app goes through registerServiceWorker().
 */
export function startUpdates(registerSW: RegisterSW, page: VisibilitySource | undefined = globalThis.document): void {
  const update = registerSW({
    onNeedRefresh: () => {
      updateReady.value = true;
    },
    onRegisteredSW: (_url, registration) => {
      if (registration && page) checkWhenVisible(registration, page);
    },
    onRegisterError: (error: unknown) => console.warn('Offline support did not start this time.', error),
  });
  activateWaiting = () => update();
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
