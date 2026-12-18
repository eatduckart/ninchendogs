/**
 * Where the game is running. Both helpers read the browser at call time, are safe where
 * there is no browser, and never throw.
 */

/** iOS Safari marks a Home Screen web app with this; it is not in TypeScript's DOM library. */
interface HomeScreenNavigator extends Navigator {
  readonly standalone?: boolean;
}

/**
 * Display modes only an installed app runs in: "minimal-ui" is where a browser without
 * "standalone" falls back to. "fullscreen" is left out because a browser tab in full
 * screen reports it too.
 */
const INSTALLED_DISPLAY_MODES = ['standalone', 'minimal-ui'] as const;

/** True when the game runs as an installed app rather than in a browser tab. */
export function isStandalone(): boolean {
  const nav = globalThis.navigator as HomeScreenNavigator | undefined;
  if (nav?.standalone === true) return true;
  if (typeof globalThis.matchMedia !== 'function') return false;
  return INSTALLED_DISPLAY_MODES.some((mode) => globalThis.matchMedia(`(display-mode: ${mode})`).matches);
}

/**
 * True on iPhone, iPad and iPod, where installing is Share > Add to Home Screen and no
 * install prompt is ever offered. iPadOS reports a desktop Mac user agent, so a "Mac"
 * with a touch screen is an iPad.
 */
export function isIos(): boolean {
  const nav = globalThis.navigator as Navigator | undefined;
  if (!nav) return false;
  const ua = nav.userAgent ?? '';
  return /\b(iPhone|iPad|iPod)\b/.test(ua) || (/\bMacintosh\b/.test(ua) && (nav.maxTouchPoints ?? 0) > 1);
}

/** Messaging and social apps whose built-in browser Google refuses for sign-in. */
const IN_APP_MARKERS = [
  /\bFBAN\//, /\bFBAV\//, /\bFB_IAB\//, /\bFBIOS\b/, /\bInstagram\b/, /\bLine\//, /\bMicroMessenger\//,
  /\bSnapchat\b/, /\bmusical_ly\b/, /\bBytedanceWebview\b/, /\bTikTok\b/,
] as const;

/**
 * True in a messaging or social app's built-in browser, where Google refuses sign-in
 * (embedded web views): Facebook and Messenger (FBAN, FBAV, FB_IAB), Instagram, LINE (Line/),
 * WeChat (MicroMessenger), Snapchat, TikTok (musical_ly, BytedanceWebview), an Android WebView
 * ('; wv)'), and an iOS web view with no 'Safari/' token. Never in the installed app (iOS
 * standalone also has no 'Safari/' token), Safari, Chrome, CriOS, FxiOS, EdgiOS or Samsung Internet.
 * SFSafariViewController and Chrome Custom Tabs (WhatsApp, Telegram's default) are real
 * browsers and are allowed.
 */
export function isInAppBrowser(userAgent: string, standalone: boolean): boolean {
  if (standalone) return false;
  if (IN_APP_MARKERS.some((marker) => marker.test(userAgent))) return true;
  if (/; wv\)/.test(userAgent)) return true;
  return /\b(iPhone|iPad|iPod)\b/.test(userAgent) && /AppleWebKit\//.test(userAgent) && !/\bSafari\//.test(userAgent);
}
