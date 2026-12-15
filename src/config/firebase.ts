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
