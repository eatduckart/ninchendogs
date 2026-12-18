/**
 * Firebase web configuration. This is public by design (Firebase API keys identify the
 * project; access is enforced by Auth and Firestore rules), so it is committed here.
 * Analytics is deliberately not used (D13).
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDafmbxqJm5Jy1mn2Qq7ObGW8W3WYj_ApA',
  authDomain: 'ninchendogs.firebaseapp.com',
  projectId: 'ninchendogs',
  storageBucket: 'ninchendogs.firebasestorage.app',
  messagingSenderId: '710191033332',
  appId: '1:710191033332:web:d43955ab36d75914f927a1',
} as const;

/** Hosts whose own /__/auth handler is registered, so redirect sign-in can stay same-origin. */
const SAME_ORIGIN_AUTH_HOSTS = ['ninchendogs.com', 'ninchendogs.web.app'] as const;

export function authDomainFor(hostname: string): string {
  return (SAME_ORIGIN_AUTH_HOSTS as readonly string[]).includes(hostname) ? hostname : FIREBASE_CONFIG.authDomain;
}

/**
 * Pull-request preview channels look like ninchendogs--pr12-branch-abc123.web.app; Hosting
 * serves each channel on the matching firebaseapp.com name too.
 */
export function isPreviewHost(hostname: string): boolean {
  return /^ninchendogs--[a-z0-9-]+\.(web\.app|firebaseapp\.com)$/i.test(hostname);
}

export function isLiveHost(hostname: string): boolean {
  return hostname === 'ninchendogs.com' || hostname === 'www.ninchendogs.com' || hostname === 'ninchendogs.web.app' || hostname === 'ninchendogs.firebaseapp.com';
}

/** How sign-in opens Google's page: a popup window, or a full-page redirect and return. */
export type SignInFlow = 'popup' | 'redirect';
/** Where this page runs, for sign-in: our live hosts, a PR preview, or anything else (a local or LAN copy). */
export type SignInHost = 'live' | 'preview' | 'local';

/** The emulator project (matches `npm run test:rules` and the emulator sync smoke). */
export const EMULATOR_PROJECT_ID = 'demo-ninchendogs';
/** The Auth (9105) and Firestore (8085) emulators, as firebase.json runs them. */
export const EMULATOR_HOSTS = {
  auth: 'http://127.0.0.1:9105',
  firestore: { host: '127.0.0.1', port: 8085 },
} as const;
/** Remembers `?emulators=1` for the tab, so a reload keeps talking to the emulators. */
export const EMULATOR_SESSION_KEY = 'ninchendogs.emulators.v1';

/** This machine: localhost, 127.0.0.1, [::1] or a *.localhost name. */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1' || host.endsWith('.localhost');
}

/** A private network address (the dev server reached from a phone on the same Wi-Fi). */
function isLanHost(hostname: string): boolean {
  const parts = hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function signInHostFor(hostname: string): SignInHost {
  if (isLiveHost(hostname)) return 'live';
  if (isPreviewHost(hostname)) return 'preview';
  return 'local';
}

type SessionStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * True when this page should talk to the Auth (9105) and Firestore (8085) emulators: asked for
 * with `?emulators=1` (kept for the tab in sessionStorage; `?emulators=0` clears it) or by the
 * dev build's env flag, on this machine (or, for the dev server only, a LAN address). Never on
 * a live or preview host, so a deployed bundle can never be pointed at them from outside.
 */
export function emulatorsRequested(o: {
  readonly hostname: string;
  readonly search: string;
  readonly devBuild: boolean;
  readonly session: SessionStore | null;
  /** The dev build's own request (VITE_NINCHENDOGS_EMULATORS=1). */
  readonly envFlag?: boolean;
}): boolean {
  if (signInHostFor(o.hostname) !== 'local') return false;
  if (!isLocalHost(o.hostname) && !(o.devBuild && isLanHost(o.hostname))) return false;
  const flag = new URLSearchParams(o.search).get('emulators');
  try {
    if (flag === '1') o.session?.setItem(EMULATOR_SESSION_KEY, '1');
    if (flag === '0') o.session?.removeItem(EMULATOR_SESSION_KEY);
  } catch {
    // Storage is switched off: the flag still applies to this load.
  }
  if (flag === '0') return false;
  if (flag === '1' || (o.devBuild && o.envFlag === true)) return true;
  try {
    return o.session?.getItem(EMULATOR_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Redirect only in the installed app on a host whose own /__/auth handler serves it
 * (authDomainFor(hostname) === hostname); a popup everywhere else. Dev mode can force either.
 */
export function signInFlowFor(o: { readonly hostname: string; readonly standalone: boolean; readonly forced: SignInFlow | null }): SignInFlow {
  if (o.forced) return o.forced;
  return o.standalone && authDomainFor(o.hostname) === o.hostname ? 'redirect' : 'popup';
}
