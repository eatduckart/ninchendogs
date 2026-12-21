/**
 * Sign-in and sync (D10, D11, G6), in Settings between Your progress and About. Google is the
 * only way to sign in, and signing in is optional. Removing an online copy leaves current
 * play and any progress stored on this device alone.
 *
 * - Guest-only play (D33): a note about save copies. A restored account can still sign out.
 * - Where sign-in is offered: a short explanation and Sign in with Google. The lazy Firebase
 *   chunk and Google's helper frame load once the section is in view, so a tap can open
 *   Google's window at once. The button stays focusable with aria-disabled until then.
 * - Signing in: a calm waiting line and the app's own Cancel; after about a minute, Try again.
 * - Signed in: who is signed in (a name, or a masked email at most), a calm sync line, Sign out,
 *   Delete the online copy and Delete account. Each deletion asks first, in place of the three
 *   buttons, and the question explains returning to guest play. Escape or Keep closes the
 *   question and hands focus back to the button that asked it.
 * - In a messaging app's built-in browser, where Google does not allow sign-in: how to open the
 *   game in Safari or Chrome, and Copy the link. A local copy of the game says sign-in is not set
 *   up there.
 *
 * Outcomes are spoken by the app's one live region (AccountAnnouncer), so the lines here are
 * plain text. No dog mark, no cloud picture and no destructive colour: the delete buttons are
 * outline buttons with words.
 */
import { Download, LogIn, LogOut } from 'lucide-preact';
import type { VNode } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { accountNotice } from '../accountAnnounce';
import { useUi } from '../context';
import type { AccountApi, AccountView } from '../types';
import { AccountButton, onEscape, SignInWaiting, useKeepFocus } from './accountParts';
import { copyScope, exportSaveCopy } from './saveFile';

type Confirm = 'cloud' | 'account';

const OPENERS: Record<Confirm, string> = { cloud: 'account-delete-cloud', account: 'account-delete-account' };

/** A switch replaces all local questions, even when two players share the same display name. */
function questionKey(view: AccountView): string {
  return `${view.session ?? view.label ?? ''}:${view.preview === true}:${view.syncPaused === true}:${view.needsSignIn === true}:${view.deleteStep ?? ''}`;
}

/** An Auth callback can land just before a click or export completes and before the next render. */
function canAct(account: AccountApi, view: AccountView): boolean {
  const current = account.view.peek();
  // A peer can replace a question for the same player before the buttons render again.
  if ((view.syncPaused || view.deleteStep) && current !== view) return false;
  return current.status === 'signed-in' && !current.busy && questionKey(current) === questionKey(view);
}

export function AccountSection() {
  const { account } = useUi();
  const view = account.view.value;
  const section = useRef<HTMLElement>(null);
  const titleId = useId();
  const guestOnly = view.unavailable === 'guest-only';
  const title = guestOnly ? (view.status === 'signed-in' ? s.account.restoredTitle : s.account.guestTitle) : s.account.title;

  // A line from an earlier visit to Settings is old news next time.
  useEffect(() => () => account.clearNotice(), [account]);
  // 'preparing' counts too, so a load that does not finish (back to signed out) does not start
  // another one by itself: the next try comes from the player's tap.
  usePrepareInView(section, account, !guestOnly && (view.status === 'signed-out' || view.status === 'preparing'));
  useKeepFocus(section, `${view.status}:${view.slow}:${questionKey(view)}`);

  return (
    <section ref={section} class="nd-section" aria-labelledby={titleId} aria-busy={view.busy} data-testid="account-section" data-status={view.status}>
      <h3 id={titleId} class="nd-subtitle">{title}</h3>
      <AccountBody view={view} account={account} />
      <p class="nd-status" data-testid="account-notice">{accountNotice(view)}</p>
    </section>
  );
}

function unavailableNote(reason: AccountView['unavailable']): VNode | null {
  switch (reason) {
    case 'guest-only':
      return <p data-testid="account-guest" tabIndex={-1} data-focus-target="">{s.account.guest}</p>;
    case 'in-app':
      return <InAppNote prefix="account" />;
    case 'local':
      return <p data-testid="account-local">{s.account.local}</p>;
    case null:
      return null;
  }
}

function AccountBody({ view, account }: { readonly view: AccountView; readonly account: AccountApi }) {
  switch (view.status) {
    case 'unavailable':
      return unavailableNote(view.unavailable);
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
      return <SignedIn key={questionKey(view)} view={view} account={account} />;
  }
}

function SignedIn({ view, account }: { readonly view: AccountView; readonly account: AccountApi }) {
  const isPreview = view.preview === true;
  const guestOnly = view.unavailable === 'guest-only';
  const paused = view.deleteStep !== null || view.syncPaused === true || view.needsSignIn === true;
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const opener = useRef<Confirm | null>(null);
  const actions = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (confirm !== null || opener.current === null) return;
    actions.current?.querySelector<HTMLElement>(`[data-testid="${OPENERS[opener.current]}"]`)?.focus();
    opener.current = null;
  }, [confirm]);

  const openConfirm = (which: Confirm) => {
    opener.current = which;
    setConfirm(which);
  };

  const who = <p data-testid="account-who">{view.label ? s.account.signedInAs(view.label) : s.account.signedIn}</p>;
  const signOut = (
    <AccountButton testId="account-sign-out" variant="outline" waiting={view.busy} onPress={() => { if (canAct(account, view)) void account.signOut(); }}>
      <LogOut aria-hidden="true" />
      {s.account.signOut}
    </AccountButton>
  );
  if (guestOnly) {
    return (
      <>
        {who}
        <p class="nd-helper">{s.account.guestAccount}</p>
        <div class="nd-actions">{signOut}</div>
        <BusyLine busy={view.busy} prefix="account" />
      </>
    );
  }
  return (
    <>
      {who}
      <p class="nd-helper" data-testid="account-sync" data-sync={paused ? 'paused' : view.sync}>
        {view.deleteStep !== null ? s.account.syncPaused
          : !paused ? s.account.sync[view.sync]
          : view.needsSignIn ? s.account.syncNeedsSignIn
          : view.busy ? s.account.syncDuringRemoval : s.account.syncAfterRemoval}
      </p>
      {view.deleteStep === null && !paused && <RemovalWait view={view} />}
      {view.deleteStep !== null ? (
        <DeleteStep view={view} account={account} />
      ) : confirm !== null ? (
        <ConfirmDelete
          which={confirm}
          view={view}
          onConfirm={() => {
            // Focus goes back to the button that asked (waiting while the deletion runs), then
            // useKeepFocus moves it on when the section changes.
            setConfirm(null);
            void (confirm === 'cloud' ? account.deleteCloudSave() : account.deleteAccount());
          }}
          onKeep={() => setConfirm(null)}
        />
      ) : (
        <>
          <div ref={actions} class="nd-actions">
            {signOut}
            {view.needsSignIn ? null : paused ? (
              <AccountButton
                testId="account-resume-sync"
                variant="outline"
                waiting={view.busy}
                onPress={() => { if (canAct(account, view)) account.keepAccount(); }}
              >
                {s.account.resumeSync}
              </AccountButton>
            ) : (
              <AccountButton
                testId={OPENERS.cloud}
                variant="outline"
                waiting={view.busy || Boolean(view.removalWait)}
                onPress={() => { if (canAct(account, view) && !account.view.peek().removalWait) openConfirm('cloud'); }}
              >
                {s.account.deleteCloud}
              </AccountButton>
            )}
            {!isPreview && !paused && (
              <AccountButton
                testId={OPENERS.account}
                variant="outline"
                waiting={view.busy || Boolean(view.removalWait)}
                onPress={() => { if (canAct(account, view) && !account.view.peek().removalWait) openConfirm('account'); }}
              >
                {s.account.deleteAccount}
              </AccountButton>
            )}
          </div>
          {isPreview && <p class="nd-helper" data-testid="account-preview-note">{s.account.previewAccountNote}</p>}
        </>
      )}
      {view.deleteStep === null && <BusyLine busy={view.busy} prefix="account" />}
    </>
  );
}

function RemovalWait({ view }: { readonly view: AccountView }) {
  if (!view.removalWait) return null;
  return (
    <p class="nd-helper" data-testid="removal-wait">
      {view.removalWait === 'device' ? s.account.removalDevice : s.account.removalSync}
    </p>
  );
}

/** The same copy action stays available on return from a confirmation page. */
function useRemovalCopy(view: AccountView, prefix: string) {
  const ui = useUi();
  const { account, announce } = ui;
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const savingRef = useRef(false);
  const mounted = useRef(true);
  const scope = copyScope(ui);
  useLayoutEffect(() => () => { mounted.current = false; }, []);

  const current = () => mounted.current && canAct(account, view);

  const saveCopy = async () => {
    if (savingRef.current || !current()) return;
    savingRef.current = true;
    setSaving(true);
    setSaveStatus('');
    try {
      const result = await exportSaveCopy(ui, new Date(), current);
      if (!current()) return;
      if (result !== 'cancelled') {
        setSaveStatus(s.settings.progress[result]);
        announce(s.settings.progress[result]);
      }
    } catch {
      if (!current()) return;
      setSaveStatus(s.settings.progress.saveTrouble);
      announce(s.settings.progress.saveTrouble);
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  return {
    button: (
      <AccountButton
        testId={`${prefix}-save-copy`}
        variant="outline"
        waiting={view.busy || saving || scope === 'opening'}
        onPress={() => void saveCopy()}
      >
        <Download aria-hidden="true" />
        {scope === 'visit' ? s.settings.progress.saveHere : s.settings.progress.save}
      </AccountButton>
    ),
    status: <p class="nd-status" data-testid={`${prefix}-save-copy-status`}>{saveStatus}</p>,
    waiting: view.busy || saving || Boolean(view.removalWait),
    canConfirm: () => !savingRef.current && current() && !account.view.peek().removalWait,
  };
}

/** Asks before a deletion: a heading that takes focus, what happens, Save a copy, and the two choices. */
function ConfirmDelete({ which, view, onConfirm, onKeep }: {
  readonly which: Confirm;
  readonly view: AccountView;
  readonly onConfirm: () => void;
  readonly onKeep: () => void;
}) {
  const copy = useRemovalCopy(view, 'account');
  const text = which === 'account' ? s.account.confirmAccount : view.preview ? s.account.confirmPreviewCloud : s.account.confirmCloud;
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useLayoutEffect(() => { heading.current?.focus(); }, []);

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
        {copy.button}
        <AccountButton testId="account-confirm" variant="outline" waiting={copy.waiting} onPress={() => {
          if (copy.canConfirm()) onConfirm();
        }}>
          {text.confirm}
        </AccountButton>
        <AccountButton testId="account-keep" variant="outline" onPress={onKeep}>
          {text.keep}
        </AccountButton>
      </div>
      {copy.status}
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
  const copy = useRemovalCopy(view, prefix);
  const finish = view.deleteStep === 'finish';
  const keep = () => {
    if (canAct(account, view)) account.keepAccount();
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
      <RemovalWait view={view} />
      <div class="nd-actions">
        {copy.button}
        {finish ? (
          <AccountButton testId={`${prefix}-finish-delete`} variant="outline" waiting={copy.waiting} onPress={() => { if (copy.canConfirm()) void account.deleteAccount(); }}>
            {s.account.confirmAccount.confirm}
          </AccountButton>
        ) : (
          <AccountButton testId={`${prefix}-reauth`} variant="outline" waiting={copy.waiting} onPress={() => { if (copy.canConfirm()) account.confirmWithGoogle(); }}>
            {s.account.reauth.confirm}
          </AccountButton>
        )}
        <AccountButton testId={`${prefix}-keep-account`} variant="outline" waiting={view.busy} onPress={keep}>
          {s.account.confirmAccount.keep}
        </AccountButton>
      </div>
      {copy.status}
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
