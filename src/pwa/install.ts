/**
 * The browser's install offer (Chrome, Edge, Samsung Internet), held until the player asks
 * for it instead of the browser's own banner. iOS never makes the offer; the UI shows its
 * Add to Home Screen help there instead (see isIos).
 */
import { signal } from '@preact/signals';
import type { Signal } from '@preact/signals';

/** Chrome's install event; it is not in TypeScript's DOM library. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface InstallPrompt {
  /** True while an install offer is waiting for the player. */
  readonly available: Signal<boolean>;
  /** Shows the browser's install dialog. Call it straight from a tap or click handler. */
  prompt(): Promise<InstallOutcome>;
}

/** Holds install offers sent to `target` (the window, in the app; a plain EventTarget in tests). */
export function createInstallPrompt(target: EventTarget): InstallPrompt {
  const available = signal(false);
  let offer: BeforeInstallPromptEvent | null = null;

  target.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    offer = event as BeforeInstallPromptEvent;
    available.value = true;
  });
  target.addEventListener('appinstalled', () => {
    offer = null;
    available.value = false;
  });

  async function prompt(): Promise<InstallOutcome> {
    const current = offer;
    if (!current) return 'unavailable';
    // An offer works once; the browser sends a fresh one later if installing is still possible.
    offer = null;
    available.value = false;
    try {
      // prompt() runs before anything is awaited, so it still counts as part of the tap.
      await current.prompt();
      const choice = await current.userChoice;
      return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch {
      return 'unavailable';
    }
  }

  return { available, prompt };
}

/** Listening starts as soon as this module loads, because the offer can arrive early in boot. */
const browserPrompt = typeof window === 'undefined' ? null : createInstallPrompt(window);

/** True while the browser offers to install the game. */
export const installAvailable: Signal<boolean> = browserPrompt?.available ?? signal(false);

/**
 * Shows the browser's install dialog; call it straight from a tap or click handler.
 * 'unavailable' when nothing is on offer (always so on iOS, and once installed).
 */
export function promptInstall(): Promise<InstallOutcome> {
  return browserPrompt ? browserPrompt.prompt() : Promise.resolve('unavailable');
}
