/**
 * The per-device sign-in marker in localStorage. It holds no uid, name or email: only whether
 * this device was signed in (so a guest's visit never loads Firebase) and any older redirect.
 * New redirects belong to the tab that started them. Removal pauses survive across tabs.
 */
import type { CloudSlot } from '../save/slot';

export const MARKER_KEY = 'ninchendogs.account.v1';
const DELETE_RETURN_KEY = 'ninchendogs.account.confirm.v1';
const SIGN_IN_RETURN_KEY = 'ninchendogs.account.return.v1';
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

/** Only this tab should ask the SDK to finish its sign-in. */
export function writeSignInReturn(session: Store | null, now: number): boolean {
  if (!session) return false;
  try {
    session.setItem(SIGN_IN_RETURN_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

export function takeSignInReturn(session: Store | null, now: number): boolean {
  try {
    const text = session?.getItem(SIGN_IN_RETURN_KEY);
    if (!text) return false;
    session?.removeItem(SIGN_IN_RETURN_KEY);
    return fresh(Number(text), now);
  } catch {
    return false;
  }
}

/** A pending batch, its acknowledged scope, a waiting confirmation, or a completed sign-out. */
export type RemovalPause = 'pending' | 'cloud' | 'account' | 'confirm' | 'signed-out';

/** Separate names for each player and slot, with no raw identifier in shared storage. */
export async function removalKey(slot: CloudSlot, uid: string): Promise<string | null> {
  try {
    const bytes = new TextEncoder().encode(`ninchendogs.account.pause.v1:${slot}:${uid}`);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return 'ninchendogs.account.pause.v1.' + Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

export function readPause(storage: Store | null, key: string | null): RemovalPause | null {
  if (!storage || !key) return null;
  try {
    const value = storage.getItem(key);
    if (value === null || value === 'cloud' || value === 'account' || value === 'confirm' || value === 'signed-out') return value;
  } catch {
    // A currently unreadable pause cannot be taken as permission to publish.
  }
  return 'pending';
}

export function writePause(storage: Store | null, key: string | null, value: RemovalPause | null): boolean {
  if (!storage || !key) return false;
  try {
    if (value) storage.setItem(key, value);
    else storage.removeItem(key);
    return storage.getItem(key) === value;
  } catch {
    return false;
  }
}
