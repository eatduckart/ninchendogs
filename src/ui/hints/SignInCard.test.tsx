// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import { en } from '../../strings/en';
import { HINTS_KEY } from '../storage';
import { MemoryStorage } from '../test-fakes';
import { byTestId, click, mountApp, settle } from '../test-harness';
import type { AccountView } from '../types';
import { HINT_FIRST_MS, HINT_GAP_MS, HINT_SHOWN_MS } from './sequence';
import { SIGN_IN_CALM_MS, SIGN_IN_CARD } from './signInOffer';

type Mounted = ReturnType<typeof mountApp>;
let app: Mounted | null = null;

afterEach(() => {
  app?.unmount();
  app = null;
});

/** A device that has seen the first-run hints, so only the sign-in card is in play. */
function hintsSeen(extra: readonly string[] = []): MemoryStorage {
  const storage = new MemoryStorage();
  storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'card', 'care', ...extra]));
  return storage;
}

function mount(options: Parameters<typeof mountApp>[0] = {}): Mounted {
  app = mountApp({ storage: hintsSeen(), ...options });
  return app;
}

function care(m: Mounted, moments: number) {
  act(() => {
    m.hud.value = { ...m.hud.value, careMoments: moments };
  });
}

function setView(m: Mounted, next: Partial<AccountView>) {
  act(() => {
    m.account.view.value = { ...m.account.view.value, ...next };
  });
}

const card = (m: Mounted) => m.host.querySelector<HTMLElement>('[data-testid="sign-in-card"]');
const hint = (m: Mounted) => m.host.querySelector('.nd-hint')?.textContent ?? null;
const liveRegion = (m: Mounted) => m.host.querySelector('.nd-sr-only[role="status"]')?.textContent ?? '';

/** Two care moments, then the calm wait: the card is up. */
async function showCard(m: Mounted) {
  care(m, 2);
  await settle(() => m.clock.advanceBy(SIGN_IN_CALM_MS));
  if (!card(m)) throw new Error('the sign-in card did not show');
}

describe('when the sign-in card shows', () => {
  test('after the first care session and a calm moment, once; its title is read and sign-in gets ready', async () => {
    const m = mount();
    care(m, 1);
    m.advance(60_000);
    expect(card(m)).toBeNull();
    care(m, 2);
    m.advance(SIGN_IN_CALM_MS - 1);
    expect(card(m)).toBeNull();
    await settle(() => m.clock.advanceBy(1));
    expect(card(m)?.textContent).toContain(en.account.offer.title);
    expect(card(m)?.textContent).toContain(en.account.offer.body);
    expect(liveRegion(m)).toBe(en.account.offer.title);
    expect(m.account.prepare).toHaveBeenCalledOnce();
    expect(JSON.parse(m.storage.getItem(HINTS_KEY) ?? '[]')).toContain(SIGN_IN_CARD);
    // It does not take focus.
    expect(card(m)?.contains(document.activeElement)).toBe(false);
  });

  test('waits for the Care drawer and Settings to close', () => {
    const m = mount();
    care(m, 2);
    click(byTestId(m.host, 'care-open'));
    m.advance(SIGN_IN_CALM_MS * 3);
    expect(card(m)).toBeNull();
    click(byTestId(m.host, 'care-open'));
    click(byTestId(m.host, 'open-settings'));
    m.advance(SIGN_IN_CALM_MS * 3);
    expect(card(m)).toBeNull();
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    m.advance(SIGN_IN_CALM_MS);
    expect(card(m)).not.toBeNull();
  });

  test('makes room for Care, then shows the same offer without another announcement or warm-up', async () => {
    const m = mount();
    await showCard(m);
    byTestId(m.host, 'sign-in-card-later').focus();
    const drawer = byTestId(m.host, 'care-open');
    click(drawer);
    expect(card(m)).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-food'));
    click(byTestId(m.host, 'care-food'));
    m.advance(SIGN_IN_CALM_MS * 2);
    expect(card(m)).toBeNull();
    const line = en.captions.petted.back('Nova');
    await settle(() => {
      m.hud.value = { ...m.hud.value, caption: line };
    });
    await settle(() => byTestId(m.host, 'food-salmon').click());
    expect(card(m)).not.toBeNull();
    expect(document.activeElement).toBe(drawer);
    expect(liveRegion(m)).toBe(line);
    expect(m.account.prepare).toHaveBeenCalledOnce();
    click(byTestId(m.host, 'sign-in-card-later'));
    click(drawer);
    click(drawer);
    m.advance(SIGN_IN_CALM_MS * 2);
    expect(card(m)).toBeNull();
    expect(m.account.signIn).not.toHaveBeenCalled();
  });

  test.each(['throws', 'close-ups'])('keeps the invitation clear of %s and restores it only once', async mode => {
    const m = mount();
    const cover = (active: boolean) => act(() => {
      const patch = mode === 'throws' ? { tossViewActive: active } : { closeUp: active ? 'a' : null };
      m.hud.value = { ...m.hud.value, ...patch };
    });
    care(m, 2);
    m.advance(SIGN_IN_CALM_MS - 1);
    cover(true);
    m.advance(SIGN_IN_CALM_MS);
    expect(card(m)).toBeNull();
    expect(m.account.prepare).not.toHaveBeenCalled();
    cover(false);
    await settle(() => m.clock.advanceBy(SIGN_IN_CALM_MS));
    expect(card(m)).not.toBeNull();
    cover(true);
    expect(card(m)).toBeNull();
    cover(false);
    expect(card(m)).not.toBeNull();
    expect(m.account.prepare).toHaveBeenCalledOnce();
    click(byTestId(m.host, 'sign-in-card-later'));
    expect(m.account.signIn).not.toHaveBeenCalled();
  });

  test('waits for a full calm moment after a notice closes before spending the invitation', async () => {
    const m = mount();
    care(m, 2);
    m.advance(SIGN_IN_CALM_MS - 1);
    await settle(() => { m.pwa.updateReady.value = true; });
    m.advance(SIGN_IN_CALM_MS * 2);
    expect(card(m)).toBeNull();
    expect(JSON.parse(m.storage.getItem(HINTS_KEY) ?? '[]')).not.toContain(SIGN_IN_CARD);
    expect(m.account.prepare).not.toHaveBeenCalled();
    expect(liveRegion(m)).toBe(en.update.ready);
    click(byTestId(m.host, 'update-dismiss'));
    expect(m.pwa.updateReady.value).toBe(true);
    m.advance(SIGN_IN_CALM_MS - 1);
    expect(card(m)).toBeNull();
    await settle(() => m.clock.advanceBy(1));
    expect(card(m)).not.toBeNull();
    expect(liveRegion(m)).toBe(en.account.offer.title);
    expect(m.account.prepare).toHaveBeenCalledOnce();
  });

  test('a focused invitation steps aside for a notice and returns quietly after Later', async () => {
    const m = mount();
    await showCard(m);
    byTestId(m.host, 'sign-in-card-later').focus();
    await settle(() => { m.pwa.updateReady.value = true; });
    expect(card(m)).toBeNull();
    const settings = byTestId(m.host, 'open-settings');
    expect(document.activeElement).toBe(settings);
    const later = byTestId(m.host, 'update-dismiss');
    later.focus();
    await settle(() => later.click());
    expect(document.activeElement).toBe(settings);
    expect(card(m)).not.toBeNull();
    expect(liveRegion(m)).toBe(en.update.ready);
    expect(m.account.prepare).toHaveBeenCalledOnce();
    expect(m.account.signIn).not.toHaveBeenCalled();
  });

  test('an update and storage share the space above Care until both notices close', async () => {
    const m = mount();
    await showCard(m);
    byTestId(m.host, 'sign-in-card-later').focus();
    await settle(() => {
      m.saveStorage.status.value = 'unavailable';
      m.saveStorage.unavailableReason.value = 'unavailable';
    });
    expect(card(m)).toBeNull();
    const settings = byTestId(m.host, 'open-settings');
    expect(document.activeElement).toBe(settings);
    await settle(() => { m.pwa.updateReady.value = true; });
    await settle(() => byTestId(m.host, 'update-dismiss').click());
    expect(card(m)).toBeNull();
    const close = byTestId(m.host, 'storage-dismiss');
    close.focus();
    await settle(() => close.click());
    expect(card(m)).not.toBeNull();
    expect(document.activeElement).toBe(settings);
    expect(m.account.prepare).toHaveBeenCalledOnce();
    expect(m.account.signIn).not.toHaveBeenCalled();
  });

  test('a sign-in completed while the offer is set aside keeps it closed', async () => {
    const m = mount();
    await showCard(m);
    const drawer = byTestId(m.host, 'care-open');
    click(drawer);
    click(byTestId(m.host, 'open-settings'));
    expect(card(m)).toBeNull();
    setView(m, { status: 'signed-in', notice: 'signed-in' });
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    click(drawer);
    expect(card(m)).toBeNull();
  });

  test('steps aside for Settings, then returns without taking focus', async () => {
    const m = mount();
    await showCard(m);
    const settings = byTestId(m.host, 'open-settings');
    click(settings);
    expect(card(m)).toBeNull();
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    expect(card(m)).not.toBeNull();
    expect(document.activeElement).toBe(settings);
  });

  test('waits while the phone is sideways', () => {
    const m = mount({ sideways: true });
    care(m, 2);
    m.advance(SIGN_IN_CALM_MS * 3);
    expect(card(m)).toBeNull();
    act(() => m.media.set(false));
    m.advance(SIGN_IN_CALM_MS);
    expect(card(m)).not.toBeNull();
  });

  test('waits for a first-run hint to step aside, and the hints wait while it is up', () => {
    const m = mount({ storage: new MemoryStorage() });
    care(m, 2);
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.pet);
    expect(card(m)).toBeNull();
    m.advance(HINT_SHOWN_MS);
    expect(hint(m)).toBeNull();
    m.advance(SIGN_IN_CALM_MS);
    expect(card(m)).not.toBeNull();
    m.advance(HINT_GAP_MS * 10);
    expect(hint(m)).toBeNull();
    click(byTestId(m.host, 'sign-in-card-later'));
    expect(card(m)).toBeNull();
    m.advance(HINT_GAP_MS - SIGN_IN_CALM_MS);
    expect(hint(m)).toBe(en.hints.care);
  });

  test('stays away during guest-only play, sign-in, session restoration and local play', () => {
    for (const account of [
      { status: 'signed-in', label: 'Avery' },
      { status: 'preparing' },
      { status: 'unavailable', unavailable: 'local' },
      { status: 'unavailable', unavailable: 'guest-only' },
      { status: 'signed-in', unavailable: 'guest-only', label: 'Avery' },
    ] as const) {
      const m = mount({ account });
      care(m, 4);
      m.advance(60_000);
      expect(card(m)).toBeNull();
      m.unmount();
      app = null;
    }
  });
});

describe('Later', () => {
  test('puts the card away for good, on this device, across reloads', async () => {
    const storage = hintsSeen();
    const m = mount({ storage });
    await showCard(m);
    click(byTestId(m.host, 'sign-in-card-later'));
    expect(card(m)).toBeNull();
    care(m, 8);
    m.advance(60_000);
    expect(card(m)).toBeNull();
    m.unmount();

    app = mountApp({ storage });
    care(app, 2);
    app.advance(60_000);
    expect(card(app)).toBeNull();
  });

  test('Escape inside the card is Later', async () => {
    const m = mount();
    await showCard(m);
    const later = byTestId(m.host, 'sign-in-card-later');
    later.focus();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      later.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(card(m)).toBeNull();
    expect(m.account.clearNotice).toHaveBeenCalled();
    // Focus returns to Settings, where this player can still sign in.
    expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
  });
});

describe('signing in from the card', () => {
  test('Sign in opens Google’s window straight from the tap, and waits while sign-in gets ready', async () => {
    const m = mount();
    await showCard(m);
    setView(m, { status: 'preparing' });
    const signIn = byTestId(m.host, 'sign-in-card-sign-in');
    expect(signIn.getAttribute('aria-disabled')).toBe('true');
    click(signIn);
    expect(m.account.signIn).not.toHaveBeenCalled();
    setView(m, { status: 'signed-out' });
    act(() => byTestId(m.host, 'sign-in-card-sign-in').click());
    expect(m.account.signIn).toHaveBeenCalledOnce();
  });

  test('while sign-in gets ready, the card says so in words', async () => {
    const m = mount();
    await showCard(m);
    setView(m, { status: 'preparing' });
    expect(byTestId(m.host, 'sign-in-card-preparing').textContent).toBe(en.account.preparing);
    setView(m, { status: 'signed-out' });
    expect(m.host.querySelector('[data-testid="sign-in-card-preparing"]')).toBeNull();
  });

  test('the notice that asks for another tap names the card’s own button', () => {
    expect(en.account.notices['tap-again']).toContain(en.account.offer.signIn);
  });

  test('while Google’s window is open: Cancel, and after a minute Try again', async () => {
    const m = mount();
    await showCard(m);
    const signIn = byTestId(m.host, 'sign-in-card-sign-in');
    signIn.focus();
    click(signIn);
    setView(m, { status: 'signing-in' });
    expect(byTestId(m.host, 'sign-in-card-waiting').textContent).toBe(en.account.waiting);
    expect(document.activeElement).toBe(byTestId(m.host, 'sign-in-card-cancel'));
    setView(m, { slow: true });
    expect(byTestId(m.host, 'sign-in-card-waiting').textContent).toBe(en.account.slow);
    click(byTestId(m.host, 'sign-in-card-try-again'));
    expect(m.account.cancelSignIn).toHaveBeenCalledOnce();
    expect(m.account.signIn).toHaveBeenCalledTimes(2);
    click(byTestId(m.host, 'sign-in-card-cancel'));
    expect(m.account.cancelSignIn).toHaveBeenCalledTimes(2);
  });

  test('a sign-in that did not finish says so and offers Sign in and Later again', async () => {
    const m = mount();
    await showCard(m);
    setView(m, { status: 'signing-in' });
    setView(m, { status: 'signed-out', notice: 'not-finished' });
    expect(byTestId(m.host, 'sign-in-card-notice').textContent).toBe(en.account.notices['not-finished']);
    expect(byTestId(m.host, 'sign-in-card-sign-in')).toBeTruthy();
    expect(byTestId(m.host, 'sign-in-card-later')).toBeTruthy();
  });

  test('once signed in the card closes and the live region says so', async () => {
    const m = mount();
    await showCard(m);
    byTestId(m.host, 'sign-in-card-sign-in').focus();
    await settle(() => {
      m.account.view.value = { ...m.account.view.value, status: 'signed-in', label: 'Avery', notice: 'signed-in' };
    });
    expect(card(m)).toBeNull();
    expect(liveRegion(m)).toBe(en.account.notices['signed-in']);
    expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
  });

  test('in a messaging app’s browser it says to open the game in Safari or Chrome, with Copy the link', async () => {
    const m = mount({ account: { status: 'unavailable', unavailable: 'in-app' } });
    await showCard(m);
    expect(byTestId(m.host, 'sign-in-card-in-app').textContent).toBe(en.account.offer.inApp);
    expect(m.host.querySelector('[data-testid="sign-in-card-sign-in"]')).toBeNull();
    expect(m.account.prepare).not.toHaveBeenCalled();
    await settle(() => byTestId(m.host, 'sign-in-card-copy-link').click());
    expect(m.account.copyLink).toHaveBeenCalledOnce();
    expect(byTestId(m.host, 'sign-in-card-copy-result').textContent).toBe(en.account.linkCopied);
    click(byTestId(m.host, 'sign-in-card-later'));
    expect(card(m)).toBeNull();
  });

  test('every button on the card is a 44 px button with words', async () => {
    const m = mount();
    await showCard(m);
    for (const button of card(m)?.querySelectorAll('button') ?? []) {
      expect(button.classList.contains('nd-button')).toBe(true);
      expect(button.textContent?.trim()).not.toBe('');
    }
  });
});

describe('finishing an account deletion from the home', () => {
  test('keeps a returning question separate from Care and storage notices', async () => {
    const m = mount({ account: { status: 'signed-in', deleteStep: 'finish' } });
    const step = () => m.host.querySelector('[data-testid="account-step-card"]');
    expect(step()).not.toBeNull();
    click(byTestId(m.host, 'care-open'));
    expect(step()).toBeNull();
    click(byTestId(m.host, 'care-food'));
    expect(step()).toBeNull();
    click(byTestId(m.host, 'care-open'));
    expect(step()).not.toBeNull();
    await settle(() => {
      m.saveStorage.status.value = 'unavailable';
      m.saveStorage.unavailableReason.value = 'unavailable';
    });
    expect(step()).toBeNull();
    await settle(() => byTestId(m.host, 'storage-dismiss').click());
    expect(step()?.textContent).toContain(en.account.finishDelete.title);
    expect(m.account.deleteAccount).not.toHaveBeenCalled();
    expect(m.account.keepAccount).not.toHaveBeenCalled();
  });

  test('back from Google’s page, the card offers Delete account and Keep account, whatever this device has seen', async () => {
    const m = mount({ storage: hintsSeen([SIGN_IN_CARD]), account: { status: 'signed-in', label: 'Avery', deleteStep: 'finish' } });
    await settle(() => {});
    const step = byTestId(m.host, 'account-step-card');
    expect(step.textContent).toContain(en.account.finishDelete.title);
    expect(step.textContent).toContain('progress on this device stays');
    expect(liveRegion(m)).toBe(en.account.finishDelete.title);
    click(byTestId(m.host, 'account-card-finish-delete'));
    expect(m.account.deleteAccount).toHaveBeenCalledOnce();
    click(byTestId(m.host, 'account-card-keep-account'));
    expect(m.account.keepAccount).toHaveBeenCalledOnce();
    setView(m, { deleteStep: null });
    expect(m.host.querySelector('[data-testid="account-step-card"]')).toBeNull();
  });

  test('when Google still wants a fresh sign-in, the card offers Confirm with Google', () => {
    const m = mount({ account: { status: 'signed-in', deleteStep: 'confirm-with-google' } });
    expect(byTestId(m.host, 'account-step-card').textContent).toContain(en.account.reauth.body);
    act(() => byTestId(m.host, 'account-card-reauth').click());
    expect(m.account.confirmWithGoogle).toHaveBeenCalledOnce();
  });

  test('steps aside while Settings is open, where the same choice shows', () => {
    const m = mount({ account: { status: 'signed-in', deleteStep: 'finish' } });
    click(byTestId(m.host, 'open-settings'));
    expect(m.host.querySelector('[data-testid="account-step-card"]')).toBeNull();
    expect(byTestId(m.host, 'account-delete-step')).toBeTruthy();
  });

  test('a notice while it waits shows on the card', () => {
    const m = mount({ account: { status: 'signed-in', deleteStep: 'confirm-with-google' } });
    setView(m, { notice: 'not-confirmed' });
    expect(byTestId(m.host, 'account-card-notice').textContent).toBe(en.account.notices['not-confirmed']);
  });

  test('while Google’s window is open, the card says so and Escape does not keep the account', () => {
    const m = mount({ account: { status: 'signed-in', deleteStep: 'confirm-with-google', busy: true } });
    expect(byTestId(m.host, 'account-card-busy').textContent).toBe(en.account.busy);
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      byTestId(m.host, 'account-card-reauth').dispatchEvent(event);
    });
    expect(m.account.keepAccount).not.toHaveBeenCalled();
  });

  for (const notice of ['account-deleted', 'not-deleted', 'partly-deleted', 'delete-offline'] as const) {
    test(`when the deletion ends (${notice}), the card stays to say how, until Done`, async () => {
      const m = mount({ account: { status: 'signed-in', deleteStep: 'finish' } });
      m.account.clearNotice.mockImplementation(() => setView(m, { notice: null }));
      byTestId(m.host, 'account-card-finish-delete').focus();
      await settle(() => setView(m, { status: notice === 'not-deleted' ? 'signed-in' : 'signed-out', deleteStep: null, notice }));
      const outcome = byTestId(m.host, 'account-card-outcome');
      expect(outcome.textContent).toBe(en.account.notices[notice]);
      expect(liveRegion(m)).toBe(en.account.notices[notice]);
      // Focus stays on the card, on Done.
      expect(document.activeElement).toBe(byTestId(m.host, 'account-card-done'));
      click(byTestId(m.host, 'account-card-done'));
      expect(m.host.querySelector('[data-testid="account-step-card"]')).toBeNull();
      expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
    });
  }

  test('Keep account puts the card away with nothing more to say', () => {
    const m = mount({ account: { status: 'signed-in', deleteStep: 'confirm-with-google' } });
    setView(m, { deleteStep: null, notice: null });
    expect(m.host.querySelector('[data-testid="account-step-card"]')).toBeNull();
  });

  test('an outcome from Settings is said there, not again on the home', () => {
    const m = mount({ account: { status: 'signed-in', deleteStep: 'finish' } });
    click(byTestId(m.host, 'open-settings'));
    setView(m, { status: 'signed-out', deleteStep: null, notice: 'account-deleted' });
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    expect(m.host.querySelector('[data-testid="account-step-card"]')).toBeNull();
  });

  test('the first-run hints wait while it is up', () => {
    const m = mount({ storage: new MemoryStorage(), account: { status: 'signed-in', deleteStep: 'finish' } });
    m.advance(HINT_FIRST_MS * 4);
    expect(hint(m)).toBeNull();
  });
});
