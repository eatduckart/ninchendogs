/**
 * The sign-in card on the home (gate G6), and the card that finishes an account deletion.
 *
 * The sign-in card shows once per device, after the first care session and a calm moment
 * (signInOffer.ts has the rules), in the first-run hint slot; the first-run hints wait while it
 * is up. It does not take focus: the live region reads its title. Sign in opens Google's window
 * straight from the tap; Later (or Escape inside the card) puts it away for good, and Settings
 * always offers sign-in. It closes by itself once the player is signed in. In a messaging app's
 * browser it says how to open the game in Safari or Chrome instead, with Copy the link.
 *
 * The deletion card shows whenever an account deletion waits on the player and Settings is
 * closed, chiefly after coming back from Google's page in the installed app: Delete account (or
 * Confirm with Google) and Keep account. Nothing is deleted without that tap. It ignores the
 * once-per-device store: it answers the player's own request. Its notices show on the card, and
 * when the deletion ends with one (deleted, not reached, no connection), the card stays to say
 * it in words, with Done, rather than going away with nothing on screen.
 */
import type { RefObject } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { AccountButton, onEscape, SignInWaiting, useKeepFocus } from '../settings/accountParts';
import { DeleteStep, InAppNote } from '../settings/AccountSection';
import { createOnceStore } from '../storage';
import type { AccountNotice, AccountView } from '../types';
import { createSignInOffer } from './signInOffer';

/** Notices about a sign-in that did not finish: the card says them and offers Sign in again. */
const RETRY_NOTICES: readonly AccountNotice[] = ['not-finished', 'tap-again', 'offline'];

export interface SignInOfferState {
  readonly showing: boolean;
  readonly dismiss: () => void;
}

/** Whether the sign-in card is up. `calm`: nothing else is on screen or in the way. */
export function useSignInOffer(calm: boolean): SignInOfferState {
  const { hud, account, env, announce } = useUi();
  const [showing, setShowing] = useState(false);
  const [offer] = useState(() =>
    createSignInOffer({
      store: createOnceStore(env.storage),
      setTimeout: env.setTimeout,
      clearTimeout: env.clearTimeout,
      onChange: setShowing,
    }),
  );
  useEffect(() => () => offer.dispose(), [offer]);

  const careMoments = hud.value.careMoments;
  const { status, unavailable } = account.view.value;
  useEffect(() => offer.update({ careMoments, status, unavailable, calm }), [offer, careMoments, status, unavailable, calm]);

  // Showing: the title is read once, and sign-in gets ready so the tap can open Google's window at once.
  useEffect(() => {
    if (!showing) return;
    announce(s.account.offer.title);
    if (account.view.peek().status === 'signed-out') account.prepare();
  }, [showing, account, announce]);

  return { showing, dismiss: offer.dismiss };
}

/** Where focus goes when a card that held it goes away. */
function useReturnFocus(card: RefObject<HTMLElement>, to: RefObject<HTMLElement> | undefined): void {
  useLayoutEffect(() => {
    const el = card.current;
    return () => {
      if (el?.contains(el.ownerDocument.activeElement)) to?.current?.focus();
    };
  }, [card, to]);
}

export function SignInCard({ onLater, returnFocus }: {
  readonly onLater: () => void;
  readonly returnFocus?: RefObject<HTMLElement>;
}) {
  const { account } = useUi();
  const view = account.view.value;
  const card = useRef<HTMLElement>(null);
  const titleId = useId();
  useKeepFocus(card, `${view.status}:${view.slow}`);
  useReturnFocus(card, returnFocus);

  const later = () => {
    account.clearNotice();
    onLater();
  };
  const inApp = view.status === 'unavailable' && view.unavailable === 'in-app';
  const notice = view.notice && RETRY_NOTICES.includes(view.notice) ? s.account.notices[view.notice] : '';

  return (
    <section
      ref={card}
      class="nd-card"
      aria-labelledby={titleId}
      data-testid="sign-in-card"
      data-status={view.status}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        if (view.status === 'signing-in') account.cancelSignIn();
        else later();
      }}
    >
      <h2 id={titleId} class="nd-subtitle">{s.account.offer.title}</h2>
      {view.status === 'signing-in' ? (
        <SignInWaiting view={view} account={account} prefix="sign-in-card" />
      ) : inApp ? (
        <>
          <InAppNote prefix="sign-in-card" short />
          <div class="nd-actions">
            <AccountButton testId="sign-in-card-later" variant="quiet" onPress={later}>{s.account.offer.later}</AccountButton>
          </div>
        </>
      ) : (
        <>
          <p class="nd-helper">{s.account.offer.body}</p>
          {view.status === 'preparing' && <p class="nd-helper" data-testid="sign-in-card-preparing">{s.account.preparing}</p>}
          <p class="nd-status" data-testid="sign-in-card-notice">{notice}</p>
          <div class="nd-actions">
            <AccountButton
              testId="sign-in-card-sign-in"
              waiting={view.status !== 'signed-out' || view.busy}
              onPress={() => account.signIn()}
            >
              {s.account.offer.signIn}
            </AccountButton>
            <AccountButton testId="sign-in-card-later" variant="quiet" onPress={later}>{s.account.offer.later}</AccountButton>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Whether the home shows the deletion card: while a deletion waits on the player, then on to say
 * how it ended (the notice it left), until Done clears that notice. Settings, where the same
 * lines show, puts it aside. Worked out while rendering, so the card never leaves the page for a
 * frame between the question and its outcome.
 */
export function useDeleteCard(view: AccountView, settingsOpen: boolean): boolean {
  const stepUp = useRef(false);
  const outcome = useRef<AccountNotice | null>(null);
  if (settingsOpen) {
    stepUp.current = false;
    outcome.current = null;
  } else if (view.deleteStep !== null) {
    stepUp.current = true;
    outcome.current = null;
  } else {
    if (stepUp.current) outcome.current = view.notice;
    stepUp.current = false;
    if (outcome.current !== view.notice) outcome.current = null;
  }
  return stepUp.current || outcome.current !== null;
}

/** The card for an account deletion that waits on the player, then its outcome (see the top of this file). */
export function DeleteStepCard({ returnFocus }: { readonly returnFocus?: RefObject<HTMLElement> }) {
  const { account, announce } = useUi();
  const view = account.view.value;
  const card = useRef<HTMLElement>(null);
  const titleId = useId();
  const step = view.deleteStep;
  useKeepFocus(card, step ?? 'outcome');
  useReturnFocus(card, returnFocus);
  // The question's title is read when it shows; an outcome is read by the account's live region.
  useEffect(() => {
    if (step !== null) announce(step === 'finish' ? s.account.finishDelete.title : s.account.confirmAccount.title);
  }, [step, announce]);
  const notice = view.notice ? s.account.notices[view.notice] : '';
  const done = () => account.clearNotice();
  return (
    <section ref={card} class="nd-card" aria-label={s.account.title} data-testid="account-step-card" data-step={step ?? 'outcome'}>
      {step !== null ? (
        <>
          <DeleteStep view={view} account={account} prefix="account-card" />
          <p class="nd-status" data-testid="account-card-notice">{notice}</p>
        </>
      ) : (
        <div role="group" aria-labelledby={titleId} onKeyDown={onEscape(done)}>
          <h2 id={titleId} class="nd-subtitle">{s.account.title}</h2>
          <p class="nd-status" data-testid="account-card-outcome">{notice}</p>
          <div class="nd-actions">
            <AccountButton testId="account-card-done" variant="outline" onPress={done}>{s.account.done}</AccountButton>
          </div>
        </div>
      )}
    </section>
  );
}
