/**
 * The per-device sign-in marker in localStorage. It holds no uid, name or email: only whether
 * this device was signed in (so a guest's visit never loads Firebase) and a pending sign-in.
 * A deletion return belongs only to the tab and player who asked, in sessionStorage.
 */

export const MARKER_KEY = 'ninchendogs.account.v1';
const DELETE_RETURN_KEY = 'ninchendogs.account.confirm.v1';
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

const fresh = (at: unknown, now: number): at is number =>
  typeof at === 'number' && now >= at && now - at < REDIRECT_TTL_MS;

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
  const redirect = fresh(at, now) && isIntent(intent) ? { at, intent } : null;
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

/** A new page can resume this question only for the player who opened it, in this tab. */
export function writeDeleteReturn(session: Store | null, uid: string, at: number): boolean {
  if (!session) return false;
  try {
    session.setItem(DELETE_RETURN_KEY, JSON.stringify({ uid, at }));
    return true;
  } catch {
    return false;
  }
}

/** Consume once, including when stale or unreadable. Never copied to the shared device marker. */
export function takeDeleteReturn(session: Store | null, now: number): string | null {
  try {
    const text = session?.getItem(DELETE_RETURN_KEY);
    if (!text) return null;
    session?.removeItem(DELETE_RETURN_KEY);
    const raw = JSON.parse(text) as { uid?: unknown; at?: unknown } | null;
    return fresh(raw?.at, now) && typeof raw.uid === 'string' && raw.uid.length > 0 ? raw.uid : null;
  } catch {
    return null;
  }
}
