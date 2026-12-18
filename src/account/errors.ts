/**
 * Firebase error codes, mapped to what the player is told. Codes are logged (gently); messages
 * never are, and codes are never shown to the player.
 */
import type { AccountNotice } from '../ui/types';

export { codeOf } from '../save/sync';

/** The player closed Google's window or backed out. */
export const CANCELLED_CODES = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'] as const;
/** The popup could not open here; on our own host a redirect can take over. */
export const POPUP_UNAVAILABLE_CODES = [
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
] as const;
export const OFFLINE_CODES = ['auth/network-request-failed', 'unavailable', 'deadline-exceeded'] as const;
/** Google asks for a fresh sign-in before the account can be deleted. */
export const RECENT_LOGIN_CODE = 'auth/requires-recent-login';

const isIn = (list: readonly string[], code: string): boolean => list.includes(code);

export const isCancelled = (code: string): boolean => isIn(CANCELLED_CODES, code);
export const isPopupUnavailable = (code: string): boolean => isIn(POPUP_UNAVAILABLE_CODES, code);
export const isOffline = (code: string): boolean => isIn(OFFLINE_CODES, code);

/** What a sign-in that did not finish tells the player. */
export function noticeFor(code: string): AccountNotice {
  if (isOffline(code)) return 'offline';
  if (isPopupUnavailable(code)) return 'tap-again';
  return 'not-finished';
}
