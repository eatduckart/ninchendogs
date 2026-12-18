/**
 * The per-device sign-in marker in localStorage. It holds no uid, name or email: only whether
 * this device was signed in (so a guest's visit never loads Firebase) and a pending redirect
 * (so the return from Google's page is finished, and only then).
 */

export const MARKER_KEY = 'ninchendogs.account.v1';
/** A redirect older than this is treated as abandoned. */
export const REDIRECT_TTL_MS = 10 * 60 * 1000;

export type RedirectIntent = 'sign-in' | 'delete-account';

export interface AccountMarker {
  readonly signedIn: boolean;
  readonly redirect: { readonly at: number; readonly intent: RedirectIntent } | null;
}

const isIntent = (v: unknown): v is RedirectIntent => v === 'sign-in' || v === 'delete-account';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const EMPTY: AccountMarker = { signedIn: false, redirect: null };

export function readMarker(storage: Store | null, now: number): AccountMarker {
  let parsed: unknown;
  try {
    const text = storage?.getItem(MARKER_KEY);
    if (!text) return EMPTY;
    parsed = JSON.parse(text);
  } catch {
    return EMPTY;
  }
  const raw = parsed as { signedIn?: unknown; redirect?: { at?: unknown; intent?: unknown } | null } | null;
  const signedIn = raw?.signedIn === true;
  const at = raw?.redirect?.at;
  const intent = raw?.redirect?.intent;
  const fresh = typeof at === 'number' && now - at >= 0 && now - at < REDIRECT_TTL_MS;
  const redirect = fresh && isIntent(intent) ? { at, intent } : null;
  return { signedIn, redirect };
}

/** Writes the marker (removing it when it says nothing). False when storage refused. */
export function writeMarker(storage: Store | null, marker: AccountMarker): boolean {
  if (!storage) return false;
  try {
    if (!marker.signedIn && !marker.redirect) storage.removeItem(MARKER_KEY);
    else storage.setItem(MARKER_KEY, JSON.stringify(marker));
    return true;
  } catch {
    return false;
  }
}
