import { afterEach, describe, expect, it, vi } from 'vitest';
import { isIos, isStandalone } from './platform';

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  // iPadOS Safari and a Mac report the same desktop user agent.
  desktopSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  androidFold:
    'Mozilla/5.0 (Linux; Android 15; SM-F956B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

function stubNavigator(nav: { userAgent?: string; maxTouchPoints?: number; standalone?: boolean }): void {
  vi.stubGlobal('navigator', nav);
}

/** A matchMedia that matches exactly one display mode, or none. */
function stubDisplayMode(mode: string | null): void {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: mode !== null && query === `(display-mode: ${mode})` }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isIos', () => {
  it('recognises an iPhone in Safari and in other iOS browsers', () => {
    stubNavigator({ userAgent: UA.iphoneSafari, maxTouchPoints: 5 });
    expect(isIos()).toBe(true);
    stubNavigator({ userAgent: UA.iphoneChrome, maxTouchPoints: 5 });
    expect(isIos()).toBe(true);
  });

  it('recognises an iPad that reports itself as a Mac', () => {
    stubNavigator({ userAgent: UA.desktopSafari, maxTouchPoints: 5 });
    expect(isIos()).toBe(true);
  });

  it('leaves a Mac without a touch screen alone', () => {
    stubNavigator({ userAgent: UA.desktopSafari, maxTouchPoints: 0 });
    expect(isIos()).toBe(false);
  });

  it('is false on Android and Windows', () => {
    stubNavigator({ userAgent: UA.androidFold, maxTouchPoints: 5 });
    expect(isIos()).toBe(false);
    stubNavigator({ userAgent: UA.windowsChrome, maxTouchPoints: 0 });
    expect(isIos()).toBe(false);
  });

  it('is false where there is no browser', () => {
    vi.stubGlobal('navigator', undefined);
    expect(isIos()).toBe(false);
  });
});

describe('isStandalone', () => {
  it('is true for an iOS Home Screen app', () => {
    stubNavigator({ userAgent: UA.iphoneSafari, standalone: true });
    stubDisplayMode(null);
    expect(isStandalone()).toBe(true);
  });

  it('is true for an installed app in standalone or its minimal-ui fallback', () => {
    stubNavigator({ userAgent: UA.androidFold });
    stubDisplayMode('standalone');
    expect(isStandalone()).toBe(true);
    stubDisplayMode('minimal-ui');
    expect(isStandalone()).toBe(true);
  });

  it('is false in a browser tab, even one in full screen', () => {
    stubNavigator({ userAgent: UA.iphoneSafari, standalone: false });
    stubDisplayMode('browser');
    expect(isStandalone()).toBe(false);
    stubDisplayMode('fullscreen');
    expect(isStandalone()).toBe(false);
  });

  it('is false where there is no browser', () => {
    vi.stubGlobal('navigator', undefined);
    vi.stubGlobal('matchMedia', undefined);
    expect(isStandalone()).toBe(false);
  });
});
