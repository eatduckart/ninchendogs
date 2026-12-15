import { describe, expect, it, vi } from 'vitest';
import { createInstallPrompt, installAvailable, promptInstall } from './install';

/** A stand-in for Chrome's beforeinstallprompt event. */
function installOffer(outcome: 'accepted' | 'dismissed', prompt = vi.fn(async (): Promise<void> => {})) {
  return Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  });
}

describe('createInstallPrompt', () => {
  it('has nothing to offer until the browser sends an offer', async () => {
    const install = createInstallPrompt(new EventTarget());
    expect(install.available.value).toBe(false);
    await expect(install.prompt()).resolves.toBe('unavailable');
  });

  it('holds the offer instead of the browser banner and shows it when asked', async () => {
    const page = new EventTarget();
    const install = createInstallPrompt(page);
    const offer = installOffer('accepted');
    page.dispatchEvent(offer);
    expect(offer.defaultPrevented).toBe(true);
    expect(install.available.value).toBe(true);

    await expect(install.prompt()).resolves.toBe('accepted');
    expect(offer.prompt).toHaveBeenCalledOnce();
    expect(install.available.value).toBe(false);
  });

  it('shows the dialog straight away, while the tap still counts', () => {
    const page = new EventTarget();
    const install = createInstallPrompt(page);
    const offer = installOffer('accepted');
    page.dispatchEvent(offer);
    void install.prompt();
    expect(offer.prompt).toHaveBeenCalledOnce();
  });

  it('uses each offer once and takes a fresh one later', async () => {
    const page = new EventTarget();
    const install = createInstallPrompt(page);
    page.dispatchEvent(installOffer('dismissed'));
    await expect(install.prompt()).resolves.toBe('dismissed');
    await expect(install.prompt()).resolves.toBe('unavailable');

    page.dispatchEvent(installOffer('accepted'));
    expect(install.available.value).toBe(true);
    await expect(install.prompt()).resolves.toBe('accepted');
  });

  it('reports unavailable when the browser declines to show the dialog', async () => {
    const page = new EventTarget();
    const install = createInstallPrompt(page);
    const refused = vi.fn(async (): Promise<void> => {
      throw new DOMException('The prompt needs a tap.', 'NotAllowedError');
    });
    page.dispatchEvent(installOffer('accepted', refused));
    await expect(install.prompt()).resolves.toBe('unavailable');
    expect(install.available.value).toBe(false);
  });

  it('forgets the offer once the game is installed', async () => {
    const page = new EventTarget();
    const install = createInstallPrompt(page);
    page.dispatchEvent(installOffer('accepted'));
    page.dispatchEvent(new Event('appinstalled'));
    expect(install.available.value).toBe(false);
    await expect(install.prompt()).resolves.toBe('unavailable');
  });
});

describe('the shared install offer', () => {
  it('is unavailable where there is no browser window', async () => {
    expect(installAvailable.value).toBe(false);
    await expect(promptInstall()).resolves.toBe('unavailable');
  });
});
