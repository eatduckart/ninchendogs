/**
 * When the sign-in card (gate G6) appears, logic only, in the style of sequence.ts.
 *
 * The card waits for the first care session: two care moments this visit (a meal and a pet,
 * say), counted from the HudModel. It then waits for a calm moment: no first-run hint showing,
 * no dog card or Care drawer open, Settings closed, the page visible and the phone upright,
 * for SIGN_IN_CALM_MS in a row. It shows once per device: its id goes into the same per-device
 * store as the first-run hints when it shows, so neither Later nor a reload ever brings it back.
 * Settings always offers sign-in. It is offered only to a device that is signed out, or that is
 * in a messaging app's browser (where it says how to open the game in Safari or Chrome); never
 * to a local copy, a device restoring its session or a signed-in player.
 */
import type { AccountStatus, AccountUnavailable } from '../types';
import type { OnceStore } from '../storage';

/** The card's id in the per-device store of shown cards. */
export const SIGN_IN_CARD = 'sign-in';
/** The first care session: this many care moments in one visit, any dog. */
export const SIGN_IN_AFTER_CARE_MOMENTS = 2;
/** How long the home must stay calm before the card shows. */
export const SIGN_IN_CALM_MS = 3000;

export interface SignInOfferInput {
  readonly careMoments: number;
  readonly status: AccountStatus;
  readonly unavailable: AccountUnavailable | null;
  /** Nothing else is on screen or in the way (see above). */
  readonly calm: boolean;
}

export interface SignInOfferOptions {
  readonly store: OnceStore;
  readonly setTimeout: (run: () => void, ms: number) => number;
  readonly clearTimeout: (handle: number) => void;
  readonly onChange: (showing: boolean) => void;
}

export interface SignInOffer {
  /** The latest state of the home and the account; call on every change. */
  update(input: SignInOfferInput): void;
  /** Later (or Escape): the card goes and never comes back on this device. */
  dismiss(): void;
  dispose(): void;
}

/** Signed out, or in a messaging app's browser: the two cases the card has something to say to. */
export function offerable(input: Pick<SignInOfferInput, 'status' | 'unavailable'>): boolean {
  return input.status === 'signed-out' || (input.status === 'unavailable' && input.unavailable === 'in-app');
}

export function createSignInOffer(opts: SignInOfferOptions): SignInOffer {
  let timer: number | null = null;
  let showing = false;
  let disposed = false;

  const cancel = () => {
    if (timer === null) return;
    opts.clearTimeout(timer);
    timer = null;
  };
  const set = (next: boolean) => {
    if (showing === next) return;
    showing = next;
    opts.onChange(next);
  };

  return {
    update(input) {
      if (disposed) return;
      if (showing) {
        // Once up, it stays until Later, or until the player is signed in.
        if (input.status === 'signed-in') set(false);
        return;
      }
      const ready = input.calm
        && input.careMoments >= SIGN_IN_AFTER_CARE_MOMENTS
        && offerable(input)
        && !opts.store.has(SIGN_IN_CARD);
      if (!ready) {
        cancel();
        return;
      }
      if (timer !== null) return;
      timer = opts.setTimeout(() => {
        timer = null;
        if (disposed || opts.store.has(SIGN_IN_CARD)) return;
        opts.store.add(SIGN_IN_CARD);
        set(true);
      }, SIGN_IN_CALM_MS);
    },
    dismiss() {
      cancel();
      set(false);
    },
    dispose() {
      disposed = true;
      cancel();
    },
  };
}
