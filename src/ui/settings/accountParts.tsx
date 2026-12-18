/**
 * Pieces shared by the Settings section "Sign-in and sync" and the sign-in card on the home:
 * a button that stays focusable while it waits, the "waiting for Google" line with Try again and
 * Cancel, and a hook that keeps keyboard focus in a panel whose buttons change under it.
 */
import type { ComponentChildren, RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { en as s } from '../../strings/en';
import type { AccountApi, AccountView } from '../types';

/**
 * A button that is busy or waiting stays focusable and says so with aria-disabled (DESIGN 11);
 * a tap on it then does nothing. `onPress` runs straight from the tap, which sign-in needs:
 * Google's window may only open inside the tap.
 */
export function AccountButton({ testId, variant, waiting = false, onPress, children }: {
  readonly testId: string;
  readonly variant?: 'outline' | 'quiet';
  readonly waiting?: boolean;
  readonly onPress: () => void;
  readonly children: ComponentChildren;
}) {
  return (
    <button
      type="button"
      class="nd-button"
      data-variant={variant}
      data-testid={testId}
      aria-disabled={waiting ? 'true' : undefined}
      onClick={() => {
        if (!waiting) onPress();
      }}
    >
      {children}
    </button>
  );
}

/**
 * While Google's window or page is open: a calm line, the app's own Cancel, and after about a
 * minute with no answer, Try again (the installed iPhone app's window may never report back).
 * Try again stops waiting for the old window and opens a new one in the same tap.
 */
export function SignInWaiting({ view, account, prefix }: {
  readonly view: AccountView;
  readonly account: AccountApi;
  /** Test ids are `<prefix>-try-again` and `<prefix>-cancel`. */
  readonly prefix: string;
}) {
  const line = view.slow ? s.account.slow : view.returning ? s.account.returning : s.account.waiting;
  return (
    <>
      <p class="nd-helper" data-testid={`${prefix}-waiting`}>{line}</p>
      <div class="nd-actions">
        {view.slow && (
          <AccountButton
            testId={`${prefix}-try-again`}
            onPress={() => {
              account.cancelSignIn();
              account.signIn();
            }}
          >
            {s.account.tryAgain}
          </AccountButton>
        )}
        <AccountButton testId={`${prefix}-cancel`} variant="outline" onPress={() => account.cancelSignIn()}>
          {s.account.cancel}
        </AccountButton>
      </div>
    </>
  );
}

/**
 * Keeps keyboard focus inside `panel` when what it shows changes under the focused button (Sign
 * in becomes Cancel, Cancel becomes Sign in again, a deletion finishes): focus then moves to the
 * panel's first button, or to the element marked data-focus-target. A panel that did not have
 * focus never takes it.
 */
export function useKeepFocus(panel: RefObject<HTMLElement>, key: string): void {
  // Read while rendering, before the old buttons leave the page.
  const had = useRef(false);
  had.current = panel.current?.contains(panel.current.ownerDocument.activeElement) ?? false;
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || !had.current) return;
    if (el.contains(el.ownerDocument.activeElement)) return;
    const target = el.querySelector<HTMLElement>('[data-focus-target]') ?? el.querySelector<HTMLElement>('button');
    target?.focus();
  }, [panel, key]);
}

/** Escape inside a small confirmation: it closes that confirmation only, never the sheet around it. */
export function onEscape(run: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    // A cancelled Escape also cancels the dialog's close request, so the Settings sheet stays.
    event.preventDefault();
    event.stopPropagation();
    run();
  };
}
