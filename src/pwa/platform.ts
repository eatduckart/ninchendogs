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
