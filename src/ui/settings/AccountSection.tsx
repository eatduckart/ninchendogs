/**
 * Sign-in and sync (D10, D11, G6), in Settings between Your progress and About. Google is the
 * only way to sign in, and signing in is optional: progress is always saved on this device, and
 * nothing here ever touches that save.
 *
 * - Signed out: a line about what signing in does, and Sign in with Google. Sign-in gets ready
 *   (the lazy Firebase chunk and Google's helper frame) once the section is in view, so the tap
 *   can open Google's window at once; it stays focusable with aria-disabled until then.
 * - Signing in: a calm waiting line and the app's own Cancel; after about a minute, Try again.
 * - Signed in: who is signed in (a name, or a masked email at most), a calm sync line, Sign out,
 *   Delete the online copy and Delete account. Each deletion asks first, in place of the three
 *   buttons, and the question says the progress on this device stays. Escape or Keep closes the
 *   question and hands focus back to the button that asked it.
 * - In a messaging app's built-in browser, where Google does not allow sign-in: how to open the
 *   game in Safari or Chrome, and Copy the link. A local copy of the game says sign-in is not set
 *   up there.
 *
 * Outcomes are spoken by the app's one live region (AccountAnnouncer), so the lines here are
 * plain text. No dog mark, no cloud picture and no destructive colour: the delete buttons are
 * outline buttons with words.
 */
import { LogIn, LogOut } from 'lucide-preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import type { AccountApi, AccountView } from '../types';
import { AccountButton, onEscape, SignInWaiting, useKeepFocus } from './accountParts';

type Confirm = 'cloud' | 'account';

const OPENERS: Record<Confirm, string> = { cloud: 'account-delete-cloud', account: 'account-delete-account' };

export function AccountSection() {
  const { account } = useUi();
  const view = account.view.value;
  const section = useRef<HTMLElement>(null);
  const titleId = useId();

  // A line from an earlier visit to Settings is old news next time.
  useEffect(() => () => account.clearNotice(), [account]);
  // 'preparing' counts too, so a load that does not finish (back to signed out) does not start
  // another one by itself: the next try comes from the player's tap.
  usePrepareInView(section, account, view.status === 'signed-out' || view.status === 'preparing');
  useKeepFocus(section, `${view.status}:${view.slow}:${view.deleteStep ?? ''}`);

  return (
    <section ref={section} class="nd-section" aria-labelledby={titleId} aria-busy={view.busy} data-testid="account-section" data-status={view.status}>
      <h3 id={titleId} class="nd-subtitle">{s.account.title}</h3>
      <AccountBody view={view} account={account} />
      <p class="nd-status" data-testid="account-notice">{view.notice ? s.account.notices[view.notice] : ''}</p>
    </section>
  );
}

function AccountBody({ view, account }: { readonly view: AccountView; readonly account: AccountApi }) {
  switch (view.status) {
    case 'unavailable':
      return view.unavailable === 'in-app' ? <InAppNote prefix="account" /> : <p data-testid="account-local">{s.account.local}</p>;
    case 'signed-out':
    case 'preparing':
      return (
        <>
          <p>{s.account.intro}</p>
          <div class="nd-actions">
            <AccountButton testId="account-sign-in" waiting={view.status === 'preparing' || view.busy} onPress={() => account.signIn()}>
              <LogIn aria-hidden="true" />
              {s.account.signIn}
            </AccountButton>
          </div>
          {view.status === 'preparing' && <p class="nd-helper" data-testid="account-preparing">{s.account.preparing}</p>}
        </>
      );
    case 'signing-in':
      return <SignInWaiting view={view} account={account} prefix="account" />;
    case 'signed-in':
      return <SignedIn view={view} account={account} />;
  }
}

function SignedIn({ view, account }: { readonly view: AccountView; readonly account: AccountApi }) {
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const opener = useRef<Confirm | null>(null);
  const actions = useRef<HTMLDivElement>(null);

  // Closing the question hands focus back to the button that asked it.
  useLayoutEffect(() => {
    if (confirm !== null || opener.current === null) return;
    actions.current?.querySelector<HTMLElement>(`[data-testid="${OPENERS[opener.current]}"]`)?.focus();
    opener.current = null;
  }, [confirm]);

  const keep = () => setConfirm(null);

  return (
    <>
      <p data-testid="account-who">{view.label ? s.account.signedInAs(view.label) : s.account.signedIn}</p>
      <p class="nd-helper" data-testid="account-sync" data-sync={view.deleteStep !== null ? 'paused' : view.sync}>
        {view.deleteStep !== null ? s.account.syncPaused : s.account.sync[view.sync]}
      </p>
      {view.deleteStep !== null ? (
        <DeleteStep view={view} account={account} />
      ) : confirm !== null ? (
        <ConfirmDelete
          which={confirm}
          busy={view.busy}
          onConfirm={() => {
            // Focus goes back to the button that asked (waiting while the deletion runs), then
            // useKeepFocus moves it on when the section changes.
            setConfirm(null);
            void (confirm === 'cloud' ? account.deleteCloudSave() : account.deleteAccount());
          }}
          onKeep={keep}
        />
      ) : (
        <div ref={actions} class="nd-actions">
          <AccountButton testId="account-sign-out" variant="outline" waiting={view.busy} onPress={() => void account.signOut()}>
            <LogOut aria-hidden="true" />
            {s.account.signOut}
          </AccountButton>
          <AccountButton
            testId={OPENERS.cloud}
            variant="outline"
            waiting={view.busy}
            onPress={() => {
              opener.current = 'cloud';
              setConfirm('cloud');
            }}
          >
            {s.account.deleteCloud}
          </AccountButton>
          <AccountButton
            testId={OPENERS.account}
            variant="outline"
            waiting={view.busy}
            onPress={() => {
              opener.current = 'account';
              setConfirm('account');
            }}
          >
            {s.account.deleteAccount}
          </AccountButton>
        </div>
      )}
      {view.deleteStep === null && <BusyLine busy={view.busy} prefix="account" />}
    </>
  );
}

/** Asks before a deletion: a heading that takes focus, what happens, and the two choices. */
function ConfirmDelete({ which, busy, onConfirm, onKeep }: {
  readonly which: Confirm;
  readonly busy: boolean;
  readonly onConfirm: () => void;
  readonly onKeep: () => void;
}) {
  const text = which === 'cloud' ? s.account.confirmCloud : s.account.confirmAccount;
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useLayoutEffect(() => heading.current?.focus(), []);
  return (
    <div
      class="nd-account-confirm"
      role="group"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-testid="account-confirm-panel"
      data-confirm={which}
      onKeyDown={onEscape(onKeep)}
    >
      <h4 ref={heading} id={titleId} class="nd-minor" tabIndex={-1} data-focus-target="">{text.title}</h4>
      <p id={bodyId}>{text.body}</p>
      <div class="nd-actions">
        <AccountButton testId="account-confirm" variant="outline" waiting={busy} onPress={onConfirm}>
          {text.confirm}
        </AccountButton>
        <AccountButton testId="account-keep" variant="outline" onPress={onKeep}>
          {text.keep}
        </AccountButton>
      </div>
    </div>
  );
}

/**
 * An account deletion waiting on the player: Google wants a fresh sign-in first, or that
 * confirmation came back from Google's page and one more tap deletes. Keep account (or Escape)
 * leaves it and sync starts again. While Google's window is open or the deletion runs, every
 * button here waits, Escape included, and a line says so.
 */
export function DeleteStep({ view, account, prefix = 'account' }: {
  readonly view: AccountView;
  readonly account: AccountApi;
  /** Test ids are `<prefix>-reauth`, `<prefix>-finish-delete` and `<prefix>-keep-account`. */
  readonly prefix?: string;
}) {
  const titleId = useId();
  const bodyId = useId();
  const finish = view.deleteStep === 'finish';
  const keep = () => {
    if (!view.busy) account.keepAccount();
  };
  return (
    <div
      class="nd-account-confirm"
      role="group"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-testid={`${prefix}-delete-step`}
      data-step={view.deleteStep ?? undefined}
      onKeyDown={onEscape(keep)}
    >
      <h4 id={titleId} class="nd-minor" tabIndex={-1} data-focus-target="">
        {finish ? s.account.finishDelete.title : s.account.confirmAccount.title}
      </h4>
      <p id={bodyId}>{finish ? s.account.finishDelete.body : s.account.reauth.body}</p>
      <div class="nd-actions">
        {finish ? (
          <AccountButton testId={`${prefix}-finish-delete`} variant="outline" waiting={view.busy} onPress={() => void account.deleteAccount()}>
            {s.account.confirmAccount.confirm}
          </AccountButton>
        ) : (
          <AccountButton testId={`${prefix}-reauth`} variant="outline" waiting={view.busy} onPress={() => account.confirmWithGoogle()}>
            {s.account.reauth.confirm}
          </AccountButton>
        )}
        <AccountButton testId={`${prefix}-keep-account`} variant="outline" waiting={view.busy} onPress={keep}>
          {s.account.confirmAccount.keep}
        </AccountButton>
      </div>
      <BusyLine busy={view.busy} prefix={prefix} />
    </div>
  );
}

/** While signing out or a deletion runs, every account button waits; this line says so in words. */
function BusyLine({ busy, prefix }: { readonly busy: boolean; readonly prefix: string }) {
  return busy ? <p class="nd-helper" data-testid={`${prefix}-busy`}>{s.account.busy}</p> : null;
}

/**
 * In a messaging app's built-in browser: how to sign in (open the game in Safari or Chrome) and
 * Copy the link. If copying is not allowed, the address is shown instead.
 */
export function InAppNote({ prefix, short = false }: {
  readonly prefix: string;
  /** The sign-in card's shorter line. */
  readonly short?: boolean;
}) {
  const { account, announce } = useUi();
  const [copied, setCopied] = useState<boolean | null>(null);
  const result = copied === null ? '' : copied ? s.account.linkCopied : s.account.linkNotCopied(pageAddress());
  return (
    <>
      <p data-testid={`${prefix}-in-app`}>{short ? s.account.offer.inApp : s.account.inApp}</p>
      <div class="nd-actions">
        <AccountButton
          testId={`${prefix}-copy-link`}
          variant="outline"
          onPress={() => {
            void account.copyLink().then((ok) => {
              setCopied(ok);
              announce(ok ? s.account.linkCopied : s.account.linkNotCopied(pageAddress()));
            });
          }}
        >
          {s.account.copyLink}
        </AccountButton>
      </div>
      <p class="nd-status" data-testid={`${prefix}-copy-result`}>{result}</p>
    </>
  );
}

function pageAddress(): string {
  return globalThis.location?.origin ?? '';
}

/**
 * Gets sign-in ready once the section is at least half in view (or at once where there is no
 * IntersectionObserver), while `wanted`: only a signed-out device, never a local copy or a
 * messaging app's browser, so a guest who never scrolls here makes no request to Google.
 */
function usePrepareInView(section: { readonly current: HTMLElement | null }, account: AccountApi, wanted: boolean): void {
  useEffect(() => {
    const el = section.current;
    if (!wanted || !el) return;
    const Observer = globalThis.IntersectionObserver;
    if (typeof Observer !== 'function') {
      account.prepare();
      return;
    }
    const observer = new Observer((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      account.prepare();
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [section, account, wanted]);
}
