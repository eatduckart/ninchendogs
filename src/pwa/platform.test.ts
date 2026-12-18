import { afterEach, describe, expect, it, vi } from 'vitest';
import { isInAppBrowser, isIos, isStandalone } from './platform';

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

describe('isInAppBrowser', () => {
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
  const ANDROID_WV = 'Mozilla/5.0 (Linux; Android 15; SM-F956B Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';

  it.each([
    ['Facebook on iPhone', `${IOS} [FBAN/FBIOS;FBAV/493.0.0.38.105;FBBV/1;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/18.2;FBSS/3;FBCR/;FBID/phone;FBLC/en_US;FBOP/80]`],
    ['Messenger on Android', `${ANDROID_WV} [FB_IAB/Orca-Android;FBAV/480.0.0.40.109;]`],
    ['Instagram on iPhone', `${IOS} Instagram 361.0.0.35.82 (iPhone16,2; iOS 18_2; en_US; en; scale=3.00; 1179x2556; 675800000)`],
    ['Instagram on Android', `${ANDROID_WV} Instagram 361.0.0.46.88 Android (35/15; 450dpi; 1080x2340; samsung; SM-F956B; q6q; qcom; en_US; 675800001)`],
    ['LINE', `${IOS} Safari Line/14.20.0`],
    ['WeChat', `${IOS} MicroMessenger/8.0.54(0x18003630) NetType/WIFI Language/en`],
    ['Snapchat', `${IOS} Snapchat/13.20.0.38 (like Safari/8618.1.15.10.15, panda)`],
    ['TikTok', `${IOS} musical_ly_37.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US`],
    ['TikTok on Android', `${ANDROID_WV} trill_370504 JsSdk/1.0 BytedanceWebview/d8a21c6`],
    ['an Android web view', ANDROID_WV],
    ['an iOS web view', IOS],
  ])('is true in %s', (_name, ua) => {
    expect(isInAppBrowser(ua, false)).toBe(true);
  });

  it.each([
    ['Safari on iPhone', UA.iphoneSafari],
    ['Chrome on iPhone', UA.iphoneChrome],
    ['Firefox on iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15'],
    ['Edge on iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.2903.68 Mobile/15E148 Safari/605.1.15'],
    ['Safari on iPad and Mac', UA.desktopSafari],
    ['Chrome on Android', UA.androidFold],
    ['Samsung Internet', 'Mozilla/5.0 (Linux; Android 15; SM-F956B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36'],
    ['Chrome on Windows', UA.windowsChrome],
  ])('is false in %s', (_name, ua) => {
    expect(isInAppBrowser(ua, false)).toBe(false);
  });

  it('is false in the installed iPhone app, which also has no Safari token', () => {
    expect(isInAppBrowser(IOS, true)).toBe(false);
  });
});
