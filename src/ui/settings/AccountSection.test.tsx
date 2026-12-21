// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { en } from '../../strings/en';
import { byTestId, click, mountApp, settle } from '../test-harness';
import type { AccountView, SyncState } from '../types';
import { saveFile } from './saveFile';

type Mounted = ReturnType<typeof mountApp>;
let app: Mounted | null = null;

/** An IntersectionObserver the test moves: `show()` brings every observed element into view. */
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly observed: Element[] = [];
  disconnected = false;
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeObserver.all.push(this);
  }
  observe(el: Element) {
    this.observed.push(el);
  }
  disconnect() {
    this.disconnected = true;
  }
  static show() {
    for (const o of FakeObserver.all) {
      if (o.disconnected) continue;
      act(() => o.callback(o.observed.map((target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry), o as unknown as IntersectionObserver));
    }
  }
}

beforeEach(() => {
  FakeObserver.all = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});

afterEach(() => {
  app?.unmount();
  app = null;
  vi.unstubAllGlobals();
});

function openSettings(account: Partial<AccountView> = {}): Mounted {
  app = mountApp({ account });
  click(byTestId(app.host, 'open-settings'));
  return app;
}

function section(m: Mounted): HTMLElement {
  return byTestId(m.host, 'account-section');
}

function setView(m: Mounted, next: Partial<AccountView>) {
  act(() => {
    m.account.view.value = { ...m.account.view.value, ...next };
  });
}

function query(m: Mounted, id: string): HTMLElement | null {
  return m.host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

function press(el: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => {
    el.dispatchEvent(event);
  });
  return event;
}

function liveRegion(m: Mounted): string {
  return byTestId(m.host, 'sheet-live').textContent ?? '';
}

const signedIn: Partial<AccountView> = { status: 'signed-in', label: 'Avery', sync: 'synced' };

test('Settings reads the account notice once, then hands announcements back to the home', async () => {
  const m = openSettings();
  const sheet = byTestId(m.host, 'sheet-live');
  const home = m.host.querySelector<HTMLElement>('.nd-sr-only[role="status"]:not([data-testid="sheet-live"])')!;
  expect(sheet.closest('dialog')?.open).toBe(true);
  await settle(() => setView(m, { notice: 'save-not-stored' }));
  expect(liveRegion(m)).toBe(en.account.notices['save-not-stored']);
  expect(home.textContent).toBe('');
  click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
  expect(query(m, 'sheet-live')).toBeNull();
  await settle(() => setView(m, { ...signedIn, notice: 'signed-in' }));
  expect(home.textContent).toBe(en.account.notices['signed-in']);
});

test('a player change during a progress export keeps the new session separate', async () => {
  const m = openSettings({ ...signedIn, session: 1 });
  let prepare!: (blob: Blob) => void;
  m.actions.exportSave.mockImplementationOnce(() => new Promise<Blob>((resolve) => { prepare = resolve; }));
  click(byTestId(m.host, 'save-copy'));
  setView(m, { session: 2 });
  await settle(() => prepare(new Blob(['{}'])));
  expect(m.saveFile).not.toHaveBeenCalled();
  expect(m.host.querySelector('.nd-progress-section [role="status"]')?.textContent).toBe('');
});

test('a closing share sheet cannot start a fallback download for the next player', async () => {
  let current = true;
  const share = vi.fn(async () => {
    current = false;
    throw new Error('sharing unavailable');
  });
  vi.stubGlobal('navigator', { canShare: () => true, share });
  const start = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  try {
    const result = await saveFile(new Blob(['{}']), 'copy.json', { share: true }, () => current);
    expect(share).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    expect(result).toBe('cancelled');
  } finally {
    start.mockRestore();
  }
});

test('a file picker opened before an account switch cannot load into the new account', async () => {
  const m = openSettings({ ...signedIn, session: 1 });
  const input = byTestId(m.host, 'load-copy-file') as HTMLInputElement;
  const file = new File(['{}'], 'copy.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  click(byTestId(m.host, 'load-copy'));
  setView(m, { session: 2 });
  await settle(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(m.actions.importSave).not.toHaveBeenCalled();
  click(byTestId(m.host, 'load-copy'));
  await settle(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(m.actions.importSave).toHaveBeenCalledExactlyOnceWith(file);
});

describe('signed out', () => {
  test('offers Google sign-in with a line about what it does, and signs in straight from the tap', () => {
    const m = openSettings();
    expect(section(m).textContent).toContain(en.account.title);
    expect(section(m).textContent).toContain(en.account.intro);
    const signIn = byTestId(m.host, 'account-sign-in');
    expect(signIn.textContent).toBe(en.account.signIn);
    expect(signIn.getAttribute('aria-disabled')).toBeNull();
    act(() => signIn.click());
    // Called inside the click itself, before anything is awaited: Google's window may only open there.
    expect(m.account.signIn).toHaveBeenCalledOnce();
  });

  test('gets sign-in ready once the section comes into view, not before', () => {
    const m = openSettings();
    expect(m.account.prepare).not.toHaveBeenCalled();
    expect(FakeObserver.all).toHaveLength(1);
    expect(FakeObserver.all[0]?.observed).toEqual([section(m)]);
    FakeObserver.show();
    expect(m.account.prepare).toHaveBeenCalledOnce();
    expect(FakeObserver.all[0]?.disconnected).toBe(true);
  });

  test('when sign-in could not get ready, it does not try again by itself while Settings stays open', () => {
    const m = openSettings();
    FakeObserver.show();
    expect(m.account.prepare).toHaveBeenCalledOnce();
    // The fake account moves as the real one does: preparing, then back to signed out with a notice.
    setView(m, { status: 'preparing' });
    setView(m, { status: 'signed-out', notice: 'offline' });
    FakeObserver.show();
    expect(m.account.prepare).toHaveBeenCalledOnce();
    expect(byTestId(m.host, 'account-notice').textContent).toBe(en.account.notices.offline);
  });

  test('without an IntersectionObserver it gets ready when the section opens', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const m = openSettings();
    expect(m.account.prepare).toHaveBeenCalledOnce();
  });

  test('never gets ready on a local copy, in a messaging app, or when already signed in', () => {
    for (const view of [
      { status: 'unavailable', unavailable: 'local' },
      { status: 'unavailable', unavailable: 'in-app' },
      signedIn,
    ] as const) {
      vi.stubGlobal('IntersectionObserver', undefined);
      const m = openSettings(view);
      FakeObserver.show();
      expect(m.account.prepare).not.toHaveBeenCalled();
      m.unmount();
      app = null;
    }
  });

  test('while getting ready, Sign in stays focusable but waits, and says why', () => {
    const m = openSettings({ status: 'preparing' });
    const signIn = byTestId(m.host, 'account-sign-in');
    expect(signIn.getAttribute('aria-disabled')).toBe('true');
    expect((signIn as HTMLButtonElement).disabled).toBe(false);
    signIn.focus();
    expect(document.activeElement).toBe(signIn);
    click(signIn);
    expect(m.account.signIn).not.toHaveBeenCalled();
    expect(byTestId(m.host, 'account-preparing').textContent).toBe(en.account.preparing);
  });

  test('a sign-in that did not finish says so, and closing Settings clears the line', () => {
    const m = openSettings({ notice: 'not-finished' });
    expect(byTestId(m.host, 'account-notice').textContent).toBe(en.account.notices['not-finished']);
    expect(byTestId(m.host, 'account-sign-in')).toBeTruthy();
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    expect(m.account.clearNotice).toHaveBeenCalled();
  });
});

describe('signing in', () => {
  test('a calm waiting line and the app’s own Cancel; focus moves from Sign in to Cancel', () => {
    const m = openSettings();
    const signIn = byTestId(m.host, 'account-sign-in');
    signIn.focus();
    click(signIn);
    setView(m, { status: 'signing-in' });
    expect(byTestId(m.host, 'account-waiting').textContent).toBe(en.account.waiting);
    expect(query(m, 'account-try-again')).toBeNull();
    const cancel = byTestId(m.host, 'account-cancel');
    expect(document.activeElement).toBe(cancel);
    click(cancel);
    expect(m.account.cancelSignIn).toHaveBeenCalledOnce();
    setView(m, { status: 'signed-out', notice: null });
    expect(document.activeElement).toBe(byTestId(m.host, 'account-sign-in'));
  });

  test('after about a minute it says it is still waiting and offers Try again, which opens a new window in the same tap', () => {
    const m = openSettings({ status: 'signing-in', slow: true });
    expect(byTestId(m.host, 'account-waiting').textContent).toBe(en.account.slow);
    click(byTestId(m.host, 'account-try-again'));
    expect(m.account.cancelSignIn).toHaveBeenCalledOnce();
    expect(m.account.signIn).toHaveBeenCalledOnce();
    expect(m.account.cancelSignIn.mock.invocationCallOrder[0]).toBeLessThan(m.account.signIn.mock.invocationCallOrder[0] ?? 0);
    expect(byTestId(m.host, 'account-cancel')).toBeTruthy();
  });

  test('coming back from Google’s page says it is finishing', () => {
    const m = openSettings({ status: 'signing-in', returning: true });
    expect(byTestId(m.host, 'account-waiting').textContent).toBe(en.account.returning);
  });

  test('the still-waiting line is read out once, and the result of the sign-in too', async () => {
    const m = openSettings({ status: 'signing-in' });
    await settle(() => setView(m, { slow: true }));
    expect(liveRegion(m)).toBe(en.account.slow);
    await settle(() => setView(m, { ...signedIn, slow: false, notice: 'signed-in' }));
    expect(liveRegion(m)).toBe(en.account.notices['signed-in']);
  });
});

describe('signed in', () => {
  test('shows who is signed in, a calm sync line, and Sign out', () => {
    const m = openSettings(signedIn);
    expect(byTestId(m.host, 'account-who').textContent).toBe(en.account.signedInAs('Avery'));
    const sync = byTestId(m.host, 'account-sync');
    expect(sync.dataset.sync).toBe('synced');
    expect(sync.textContent).toBe(en.account.sync.synced);
    click(byTestId(m.host, 'account-sign-out'));
    expect(m.account.signOut).toHaveBeenCalledOnce();
  });

  test('without a name or email it simply says signed in', () => {
    const m = openSettings({ ...signedIn, label: null });
    expect(byTestId(m.host, 'account-who').textContent).toBe(en.account.signedIn);
  });

  test('every sync state is said in words, never by colour alone', () => {
    const m = openSettings(signedIn);
    for (const state of ['off', 'syncing', 'synced', 'waiting', 'held'] as const satisfies readonly SyncState[]) {
      setView(m, { sync: state });
      expect(byTestId(m.host, 'account-sync').textContent).toBe(en.account.sync[state]);
    }
  });

  test('a change in how sync stands is read out; routine syncing and the first success are not', async () => {
    const m = openSettings({ ...signedIn, sync: 'off' });
    await settle(() => setView(m, { sync: 'syncing' }));
    await settle(() => setView(m, { sync: 'synced' }));
    expect(liveRegion(m)).toBe('');
    await settle(() => setView(m, { sync: 'syncing' }));
    await settle(() => setView(m, { sync: 'synced' }));
    expect(liveRegion(m)).toBe('');
    await settle(() => setView(m, { sync: 'waiting' }));
    expect(liveRegion(m)).toBe(en.account.sync.waiting);
    await settle(() => setView(m, { sync: 'synced' }));
    expect(liveRegion(m)).toBe(en.account.sync.synced);
  });

  test('while busy the section says so and every button waits, still focusable', () => {
    const m = openSettings({ ...signedIn, busy: true });
    expect(section(m).getAttribute('aria-busy')).toBe('true');
    expect(byTestId(m.host, 'account-busy').textContent).toBe(en.account.busy);
    for (const id of ['account-sign-out', 'account-delete-cloud', 'account-delete-account']) {
      const button = byTestId(m.host, id) as HTMLButtonElement;
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.disabled).toBe(false);
      click(button);
    }
    expect(m.account.signOut).not.toHaveBeenCalled();
    expect(query(m, 'account-confirm-panel')).toBeNull();
  });

  test('every account button is a 44 px button with a visible label', () => {
    const m = openSettings(signedIn);
    for (const button of section(m).querySelectorAll('button')) {
      expect(button.classList.contains('nd-button')).toBe(true);
      expect(button.textContent?.trim()).not.toBe('');
    }
  });

  test('the section shows no dog mark and never says cloud', () => {
    const m = openSettings(signedIn);
    expect(section(m).querySelector('.nd-mark')).toBeNull();
    expect(section(m).textContent).not.toMatch(/cloud/i);
  });
});

describe('deleting', () => {
  test('Delete the online copy asks first, saying the progress on this device stays; Keep hands focus back', () => {
    const m = openSettings(signedIn);
    click(byTestId(m.host, 'account-delete-cloud'));
    const panel = byTestId(m.host, 'account-confirm-panel');
    expect(panel.dataset.confirm).toBe('cloud');
    expect(panel.textContent).toContain(en.account.confirmCloud.title);
    expect(panel.textContent).toContain('progress on this device stays');
    expect(document.activeElement?.textContent).toBe(en.account.confirmCloud.title);
    expect(query(m, 'account-sign-out')).toBeNull();
    click(byTestId(m.host, 'account-keep'));
    expect(query(m, 'account-confirm-panel')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'account-delete-cloud'));
    expect(m.account.deleteCloudSave).not.toHaveBeenCalled();
  });

  test('confirming deletes the online copy; focus stays in the section as it signs out', () => {
    const m = openSettings(signedIn);
    click(byTestId(m.host, 'account-delete-cloud'));
    click(byTestId(m.host, 'account-confirm'));
    expect(m.account.deleteCloudSave).toHaveBeenCalledOnce();
    expect(query(m, 'account-confirm-panel')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'account-delete-cloud'));
    setView(m, { busy: true });
    setView(m, { status: 'signed-out', label: null, sync: 'off', busy: false, notice: 'cloud-deleted' });
    expect(document.activeElement).toBe(byTestId(m.host, 'account-sign-in'));
    expect(byTestId(m.host, 'account-notice').textContent).toBe(en.account.notices['cloud-deleted']);
  });

  test('Escape closes the question only, never the Settings sheet', () => {
    const m = openSettings(signedIn);
    click(byTestId(m.host, 'account-delete-account'));
    const event = press(byTestId(m.host, 'account-confirm'), 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(query(m, 'account-confirm-panel')).toBeNull();
    expect(m.host.querySelector('dialog.nd-sheet')).not.toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'account-delete-account'));
    expect(m.account.deleteAccount).not.toHaveBeenCalled();
  });

  test('Delete account asks first in its own words, then deletes', () => {
    const m = openSettings(signedIn);
    click(byTestId(m.host, 'account-delete-account'));
    const panel = byTestId(m.host, 'account-confirm-panel');
    expect(panel.textContent).toContain(en.account.confirmAccount.title);
    expect(panel.textContent).toContain(en.account.confirmAccount.body);
    click(byTestId(m.host, 'account-confirm'));
    expect(m.account.deleteAccount).toHaveBeenCalledOnce();
    expect(m.account.deleteCloudSave).not.toHaveBeenCalled();
  });

  test('when Google asks for a fresh sign-in: Confirm with Google, or Keep account (Escape too)', () => {
    const m = openSettings(signedIn);
    click(byTestId(m.host, 'account-delete-account'));
    click(byTestId(m.host, 'account-confirm'));
    setView(m, { deleteStep: 'confirm-with-google' });
    const step = byTestId(m.host, 'account-delete-step');
    expect(step.textContent).toContain(en.account.reauth.body);
    expect(document.activeElement?.textContent).toBe(en.account.confirmAccount.title);
    act(() => byTestId(m.host, 'account-reauth').click());
    expect(m.account.confirmWithGoogle).toHaveBeenCalledOnce();
    click(byTestId(m.host, 'account-keep-account'));
    expect(m.account.keepAccount).toHaveBeenCalledTimes(1);
    press(byTestId(m.host, 'account-reauth'), 'Escape');
    expect(m.account.keepAccount).toHaveBeenCalledTimes(2);
    expect(m.host.querySelector('dialog.nd-sheet')).not.toBeNull();
  });

  test('while a deletion waits, the sync line says syncing is paused', () => {
    const m = openSettings({ ...signedIn, sync: 'off', deleteStep: 'confirm-with-google' });
    const sync = byTestId(m.host, 'account-sync');
    expect(sync.textContent).toBe(en.account.syncPaused);
    expect(sync.dataset.sync).toBe('paused');
  });

  test('while Google’s window is open, Keep account and Escape both wait, and a line says why', () => {
    const m = openSettings({ ...signedIn, deleteStep: 'confirm-with-google', busy: true });
    expect(byTestId(m.host, 'account-busy').textContent).toBe(en.account.busy);
    const keep = byTestId(m.host, 'account-keep-account');
    expect(keep.getAttribute('aria-disabled')).toBe('true');
    click(keep);
    const event = press(byTestId(m.host, 'account-reauth'), 'Escape');
    expect(m.account.keepAccount).not.toHaveBeenCalled();
    // Escape is still kept from the Settings sheet.
    expect(event.defaultPrevented).toBe(true);
    expect(m.host.querySelector('dialog.nd-sheet')).not.toBeNull();
  });

  test('the question about deleting the account mentions other signed-in devices', () => {
    const m = openSettings(signedIn);
    click(byTestId(m.host, 'account-delete-account'));
    expect(byTestId(m.host, 'account-confirm-panel').textContent).toContain('other devices');
  });

  test('back from Google’s confirmation, one more tap deletes the account', () => {
    const m = openSettings({ ...signedIn, deleteStep: 'finish' });
    const step = byTestId(m.host, 'account-delete-step');
    expect(step.textContent).toContain(en.account.finishDelete.title);
    expect(step.textContent).toContain(en.account.finishDelete.body);
    click(byTestId(m.host, 'account-finish-delete'));
    expect(m.account.deleteAccount).toHaveBeenCalledOnce();
  });

  test('the outcome is shown and read out', async () => {
    const m = openSettings(signedIn);
    await settle(() => setView(m, { status: 'signed-out', label: null, sync: 'off', notice: 'account-deleted' }));
    expect(byTestId(m.host, 'account-notice').textContent).toBe(en.account.notices['account-deleted']);
    expect(liveRegion(m)).toBe(en.account.notices['account-deleted']);
  });
});

describe('where sign-in cannot start', () => {
  test('guest play never prepares a sign-in when Settings comes into view', () => {
    const m = openSettings({ status: 'unavailable', unavailable: 'guest-only' });
    FakeObserver.show();
    expect(m.account.prepare).not.toHaveBeenCalled();
    expect(query(m, 'account-sign-in')).toBeNull();
    expect(query(m, 'account-copy-link')).toBeNull();
    expect(section(m).textContent).toContain(en.account.guest);
    expect(section(m).querySelectorAll('button')).toHaveLength(0);
    expect(m.host.textContent).not.toMatch(/sign[ -]in|Google/i);
    expect(m.host.textContent).toContain(en.settings.progress.save);
    expect(m.host.textContent).toContain(en.settings.progress.load);
    for (const line of en.settings.about.guestPrivacy) expect(m.host.textContent).toContain(line);
  });

  test('a restored session during guest play offers only sign-out and keeps focus on the outcome', async () => {
    const m = openSettings({ ...signedIn, sync: 'off', unavailable: 'guest-only' });
    FakeObserver.show();
    expect(m.account.prepare).not.toHaveBeenCalled();
    expect(section(m).textContent).toContain(en.account.signedInAs('Avery'));
    expect(section(m).textContent).toContain(en.account.guestAccount);
    expect(section(m).textContent).not.toContain(en.account.sync.off);
    expect(section(m).querySelectorAll('button')).toHaveLength(1);
    const signOut = byTestId(m.host, 'account-sign-out');
    signOut.focus();
    click(signOut);
    expect(m.account.signOut).toHaveBeenCalledOnce();
    await settle(() => setView(m, { status: 'unavailable', label: null, notice: 'signed-out' }));
    expect(section(m).contains(document.activeElement)).toBe(true);
    expect(section(m).textContent).not.toContain('Avery');
    expect(m.host.textContent).not.toMatch(/sign[ -]in|Google/i);
    expect(liveRegion(m)).toBe(en.account.guestSignedOut);
    expect(byTestId(m.host, 'account-notice').textContent).toBe(en.account.guestSignedOut);
  });

  test('in a messaging app it suggests Safari or Chrome and copies the link', async () => {
    const m = openSettings({ status: 'unavailable', unavailable: 'in-app' });
    expect(byTestId(m.host, 'account-in-app').textContent).toBe(en.account.inApp);
    expect(query(m, 'account-sign-in')).toBeNull();
    await settle(() => byTestId(m.host, 'account-copy-link').click());
    expect(m.account.copyLink).toHaveBeenCalledOnce();
    expect(byTestId(m.host, 'account-copy-result').textContent).toBe(en.account.linkCopied);
    expect(liveRegion(m)).toBe(en.account.linkCopied);
  });

  test('when copying is not allowed, the address is shown instead', async () => {
    const m = openSettings({ status: 'unavailable', unavailable: 'in-app' });
    m.account.copyLink.mockResolvedValueOnce(false);
    await settle(() => byTestId(m.host, 'account-copy-link').click());
    expect(byTestId(m.host, 'account-copy-result').textContent).toBe(en.account.linkNotCopied(location.origin));
  });

  test('a local copy of the game says sign-in is not set up, with no button', () => {
    const m = openSettings({ status: 'unavailable', unavailable: 'local' });
    expect(byTestId(m.host, 'account-local').textContent).toBe(en.account.local);
    expect(section(m).querySelectorAll('button')).toHaveLength(0);
  });
});

describe('player boundaries, preview scope and export before removal', () => {
  test('waits for device and online progress while keeping sign-out and visit export available', async () => {
    const m = openSettings({ ...signedIn, session: 1, removalWait: 'device', sync: 'off' });
    const progress = byTestId(m.host, 'save-copy');
    const cloud = byTestId(m.host, 'account-delete-cloud');
    const account = byTestId(m.host, 'account-delete-account');
    const signOut = byTestId(m.host, 'account-sign-out');
    expect(progress.getAttribute('aria-disabled')).toBe('true');
    expect(byTestId(m.host, 'removal-wait').textContent).toBe(en.account.removalDevice);
    for (const reason of ['device', 'sync'] as const) {
      setView(m, { removalWait: reason });
      for (const action of [cloud, account]) {
        expect(action.getAttribute('aria-disabled')).toBe('true');
        click(action);
        expect(query(m, 'account-confirm-panel')).toBeNull();
      }
      expect(signOut.getAttribute('aria-disabled')).toBeNull();
    }
    expect(byTestId(m.host, 'removal-wait').textContent).toBe(en.account.removalSync);
    expect(progress.textContent).toContain(en.settings.progress.saveHere);
    await settle(() => progress.click());
    expect(m.saveFile).toHaveBeenCalledOnce();
    expect(m.host.textContent).toContain(en.settings.progress.savedHere);
    setView(m, { removalWait: undefined, sync: 'synced' });
    expect(query(m, 'removal-wait')).toBeNull();
    expect(account.getAttribute('aria-disabled')).toBeNull();
    click(account);
    setView(m, { removalWait: 'device' });
    const confirm = byTestId(m.host, 'account-confirm');
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    click(confirm);
    expect(m.account.deleteAccount).not.toHaveBeenCalled();
    click(byTestId(m.host, 'account-keep'));
    expect(query(m, 'account-confirm-panel')).toBeNull();
  });

  test.each(['confirm-with-google', 'finish'] as const)('offers a fresh copy on returning to %s', async (deleteStep) => {
    const m = openSettings({ ...signedIn, session: 2, syncPaused: true, sync: 'off', deleteStep, removalWait: 'device' });
    const confirm = byTestId(m.host, deleteStep === 'finish' ? 'account-finish-delete' : 'account-reauth');
    const save = byTestId(m.host, 'account-save-copy');
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(byTestId(m.host, 'account-keep-account').getAttribute('aria-disabled')).toBeNull();
    setView(m, { removalWait: undefined });
    await settle(() => save.click());
    expect(m.saveFile).toHaveBeenCalledOnce();
    expect(liveRegion(m)).toBe(en.settings.progress.saved);
    expect(confirm.getAttribute('aria-disabled')).toBeNull();
    expect(m.account.deleteAccount).not.toHaveBeenCalled();
  });

  test('an open delete question closes on a direct player switch (label change)', () => {
    const m = openSettings({ ...signedIn, session: 1 });
    click(byTestId(m.host, 'account-delete-account'));
    expect(query(m, 'account-confirm-panel')).not.toBeNull();
    setView(m, { ...signedIn, label: 'Player B', session: 2 });
    expect(query(m, 'account-confirm-panel')).toBeNull();
    expect(m.account.deleteAccount).not.toHaveBeenCalled();
  });

  test('an open delete question closes on a same-label player switch via session generation', () => {
    for (const opener of ['account-delete-cloud', 'account-delete-account'] as const) {
      const m = openSettings({ ...signedIn, session: 1 });
      click(byTestId(m.host, opener));
      expect(query(m, 'account-confirm-panel')).not.toBeNull();
      setView(m, { ...signedIn, session: 2 });
      expect(query(m, 'account-confirm-panel')).toBeNull();
      expect(m.account.deleteCloudSave).not.toHaveBeenCalled();
      expect(m.account.deleteAccount).not.toHaveBeenCalled();
      m.unmount();
      app = null;
    }
  });

  test('an open delete question closes on sign-out and stays closed if signed back in', () => {
    const m = openSettings({ ...signedIn, session: 1 });
    click(byTestId(m.host, 'account-delete-account'));
    expect(query(m, 'account-confirm-panel')).not.toBeNull();
    setView(m, { status: 'signed-out', label: null, sync: 'off', session: 2 });
    expect(query(m, 'account-confirm-panel')).toBeNull();
    setView(m, { ...signedIn, session: 3 });
    expect(query(m, 'account-confirm-panel')).toBeNull();
  });

  test('an open delete question gives way immediately when reauth starts', () => {
    const m = openSettings({ ...signedIn, session: 1 });
    click(byTestId(m.host, 'account-delete-cloud'));
    expect(query(m, 'account-confirm-panel')).not.toBeNull();
    setView(m, { deleteStep: 'confirm-with-google' });
    expect(query(m, 'account-confirm-panel')).toBeNull();
    expect(query(m, 'account-delete-step')).not.toBeNull();
    setView(m, { deleteStep: null });
    expect(query(m, 'account-confirm-panel')).toBeNull();
  });

  test('a click between an Auth change and the next render cannot confirm the earlier question', () => {
    const m = openSettings({ ...signedIn, session: 1 });
    click(byTestId(m.host, 'account-delete-account'));
    const confirm = byTestId(m.host, 'account-confirm');
    act(() => {
      m.account.view.value = { ...m.account.view.peek(), session: 2 };
      confirm.click();
    });
    expect(m.account.deleteAccount).not.toHaveBeenCalled();
    expect(query(m, 'account-confirm-panel')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'account-sign-out'));
  });

  test('keeps the sign-out retry visible while sync is paused after an online removal', () => {
    const m = openSettings({ ...signedIn, sync: 'off', syncPaused: true });
    expect(byTestId(m.host, 'account-sync').textContent).toBe(en.account.syncAfterRemoval);
    expect(query(m, 'account-delete-account')).toBeNull();
    expect(query(m, 'account-delete-cloud')).toBeNull();
    const resume = byTestId(m.host, 'account-resume-sync');
    expect(resume.textContent).toBe(en.account.resumeSync);
    expect(m.account.keepAccount).not.toHaveBeenCalled();
    click(resume);
    expect(m.account.keepAccount).toHaveBeenCalledOnce();
    click(byTestId(m.host, 'account-sign-out'));
    expect(m.account.signOut).toHaveBeenCalledOnce();
  });

  test('keeps controls waiting while another tab finishes a removal', () => {
    const m = openSettings({ ...signedIn, busy: true, sync: 'off', syncPaused: true });
    expect(byTestId(m.host, 'account-sync').textContent).toBe(en.account.syncDuringRemoval);
    for (const name of ['account-sign-out', 'account-resume-sync']) {
      const button = byTestId(m.host, name);
      expect(button.getAttribute('aria-disabled')).toBe('true');
      click(button);
    }
    expect(m.account.keepAccount).not.toHaveBeenCalled();
    expect(m.account.signOut).not.toHaveBeenCalled();
  });

  test('offers only sign-out when another tab has finished removing the online copy', () => {
    const m = openSettings({ ...signedIn, sync: 'off', syncPaused: true });
    byTestId(m.host, 'account-resume-sync').focus();
    setView(m, { needsSignIn: true, notice: 'sync-paused' });
    expect(document.activeElement).toBe(byTestId(m.host, 'account-sign-out'));
    setView(m, { notice: null });
    expect(byTestId(m.host, 'account-sync').textContent).toBe(en.account.syncNeedsSignIn);
    expect(query(m, 'account-resume-sync')).toBeNull();
    expect(query(m, 'account-delete-cloud')).toBeNull();
    expect(query(m, 'account-delete-account')).toBeNull();
    click(byTestId(m.host, 'account-sign-out'));
    expect(m.account.signOut).toHaveBeenCalledOnce();
  });

  test('a click before the next render cannot accept an earlier question for the same player', () => {
    const m = openSettings({ ...signedIn, deleteStep: 'confirm-with-google', syncPaused: true });
    const earlier = byTestId(m.host, 'account-reauth');
    act(() => {
      m.account.view.value = { ...m.account.view.peek() };
      earlier.click();
    });
    expect(m.account.confirmWithGoogle).not.toHaveBeenCalled();
  });

  test('preview links hide Delete account and explain preview-only clearing', () => {
    const m = openSettings({ ...signedIn, preview: true });
    expect(query(m, 'account-delete-account')).toBeNull();
    expect(byTestId(m.host, 'account-preview-note').textContent).toBe(en.account.previewAccountNote);
    click(byTestId(m.host, 'account-delete-cloud'));
    const panel = byTestId(m.host, 'account-confirm-panel');
    expect(panel.textContent).toContain(en.account.confirmPreviewCloud.title);
    expect(panel.textContent).toContain(en.account.confirmPreviewCloud.body);
    expect(panel.textContent).toContain('progress on this device stays');
    expect(byTestId(m.host, 'account-confirm').textContent).toBe(en.account.confirmPreviewCloud.confirm);
  });

  for (const reason of ['switch', 'keep'] as const) {
    test(`sets aside a prepared file if the question closes during export (${reason})`, async () => {
      const m = openSettings({ ...signedIn, session: 1 });
      let prepared!: (blob: Blob) => void;
      m.actions.exportSave.mockImplementationOnce(() => new Promise<Blob>((resolve) => { prepared = resolve; }));
      click(byTestId(m.host, 'account-delete-account'));
      click(byTestId(m.host, 'account-save-copy'));
      if (reason === 'switch') setView(m, { session: 2 });
      else click(byTestId(m.host, 'account-keep'));
      await settle(() => prepared(new Blob(['{}'])));
      expect(m.saveFile).not.toHaveBeenCalled();
      expect(m.account.deleteAccount).not.toHaveBeenCalled();
      expect(query(m, 'account-confirm-panel')).toBeNull();
    });
  }

  for (const opener of ['account-delete-cloud', 'account-delete-account'] as const) {
    test(`offers Save a copy inside ${opener} confirmation, staying focusable while exporting`, async () => {
      const m = openSettings({ ...signedIn, session: 1 });
      let resolveExport!: (blob: Blob) => void;
      m.actions.exportSave.mockImplementationOnce(() => new Promise<Blob>((resolve) => {
        resolveExport = resolve;
      }));
      click(byTestId(m.host, opener));
      const saveBtn = byTestId(m.host, 'account-save-copy') as HTMLButtonElement;
      const confirmBtn = byTestId(m.host, 'account-confirm') as HTMLButtonElement;
      expect(saveBtn.textContent).toContain(en.settings.progress.save);
      saveBtn.focus();
      click(saveBtn);
      expect(saveBtn.disabled).toBe(false);
      expect(saveBtn.getAttribute('aria-disabled')).toBe('true');
      expect(confirmBtn.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(saveBtn);
      // Repeat tap while exporting is guarded.
      click(saveBtn);
      click(confirmBtn);
      expect(m.actions.exportSave).toHaveBeenCalledOnce();
      expect(m.account.deleteCloudSave).not.toHaveBeenCalled();
      expect(m.account.deleteAccount).not.toHaveBeenCalled();
      await settle(() => resolveExport(new Blob(['{}'], { type: 'application/json' })));
      expect(saveBtn.getAttribute('aria-disabled')).toBeNull();
      expect(confirmBtn.getAttribute('aria-disabled')).toBeNull();
      expect(m.saveFile).toHaveBeenCalledOnce();
      expect(byTestId(m.host, 'account-save-copy-status').textContent).toBe(en.settings.progress.saved);
      expect(liveRegion(m)).toBe(en.settings.progress.saved);
    });
  }

  test('Save a copy inside confirmation reports export trouble calmly', async () => {
    const m = openSettings({ ...signedIn, session: 1 });
    m.actions.exportSave.mockRejectedValueOnce(new Error('storage closed'));
    click(byTestId(m.host, 'account-delete-account'));
    await settle(() => byTestId(m.host, 'account-save-copy').click());
    expect(byTestId(m.host, 'account-save-copy-status').textContent).toBe(en.settings.progress.saveTrouble);
    expect(liveRegion(m)).toBe(en.settings.progress.saveTrouble);
  });
});
