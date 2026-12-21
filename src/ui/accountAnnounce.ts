/**
 * What the app's one polite live region says about sign-in and sync, wherever the player is
 * (the sign-in card, Settings, or neither): each new notice once (signed in, signed out, not
 * finished, deleted, and so on), the "still waiting for Google" line once per attempt, and a
 * change in how sync stands while signed in. A first sync that simply succeeds is not read out
 * (the signed-in line already says progress syncs), nor the routine syncing in between, so a
 * player hears about sync only when it matters: waiting for a connection, synced again, or held
 * for an update. The lines on screen are plain text, so nothing is read twice.
 */
import { en as s } from '../strings/en';
import type { AccountView, SyncState } from './types';

type Settled = Extract<SyncState, 'synced' | 'waiting' | 'held'>;

const settled = (sync: SyncState): sync is Settled => sync === 'synced' || sync === 'waiting' || sync === 'held';

/** The line in Settings and the live region should agree after signing out. */
export function accountNotice(view: AccountView): string {
  if (view.notice === 'signed-out' && view.unavailable === 'guest-only') return s.account.guestSignedOut;
  return view.notice ? s.account.notices[view.notice] : '';
}

export function createAccountAnnouncer(announce: (text: string) => void): (view: AccountView) => void {
  let notice: AccountView['notice'] = null;
  let slow = false;
  let sync: Settled | null = null;
  return (view) => {
    if (view.notice !== notice) {
      notice = view.notice;
      if (notice) announce(accountNotice(view));
    }
    const nowSlow = view.status === 'signing-in' && view.slow;
    if (nowSlow && !slow) announce(s.account.slow);
    slow = nowSlow;
    if (view.status !== 'signed-in') {
      sync = null;
      return;
    }
    if (!settled(view.sync) || view.sync === sync) return;
    if (sync !== null || view.sync !== 'synced') announce(s.account.sync[view.sync]);
    sync = view.sync;
  };
}
