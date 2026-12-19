import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../ui/test-fakes';
import {
  MARKER_KEY, readMarker, readPause, REDIRECT_TTL_MS, removalKey, takeDeleteReturn, takeSignInReturn,
  writeDeleteReturn, writeMarker, writePause, writeSignInReturn,
} from './marker';

describe('the sign-in marker', () => {
  const deletion = { uid: 'player-a', question: 'confirm:first' } as const;

  it('reads as signed out with nothing pending when absent or damaged', () => {
    const storage = new MemoryStorage();
    expect(readMarker(storage, 0)).toEqual({ signedIn: false, redirect: null });
    storage.setItem(MARKER_KEY, '{not json');
    expect(readMarker(storage, 0)).toEqual({ signedIn: false, redirect: null });
    expect(readMarker(null, 0)).toEqual({ signedIn: false, redirect: null });
  });

  it('round trips, and removes itself when it says nothing', () => {
    const storage = new MemoryStorage();
    writeMarker(storage, { signedIn: true, redirect: { at: 10, intent: 'delete-account' } });
    expect(readMarker(storage, 20)).toEqual({ signedIn: true, redirect: { at: 10, intent: 'delete-account' } });
    writeMarker(storage, { signedIn: false, redirect: null });
    expect(storage.getItem(MARKER_KEY)).toBeNull();
  });

  it('holds no name, email or id', () => {
    const storage = new MemoryStorage();
    writeMarker(storage, { signedIn: true, redirect: { at: 10, intent: 'sign-in' } });
    expect(Object.keys(JSON.parse(storage.getItem(MARKER_KEY) ?? '{}') as object).sort()).toEqual(['redirect', 'signedIn']);
  });

  it('forgets a redirect after ten minutes, or one from the future, or of an unknown kind', () => {
    const storage = new MemoryStorage();
    writeMarker(storage, { signedIn: false, redirect: { at: 1_000, intent: 'sign-in' } });
    expect(readMarker(storage, 1_000 + REDIRECT_TTL_MS - 1).redirect).not.toBeNull();
    expect(readMarker(storage, 1_000 + REDIRECT_TTL_MS).redirect).toBeNull();
    expect(readMarker(storage, 999).redirect).toBeNull();
    storage.setItem(MARKER_KEY, JSON.stringify({ signedIn: true, redirect: { at: 1_000, intent: 'something-else' } }));
    expect(readMarker(storage, 1_000)).toEqual({ signedIn: true, redirect: null });
  });

  it('reports when storage refused', () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('storage is switched off');
      },
      removeItem: () => undefined,
    };
    expect(writeMarker(refusing, { signedIn: true, redirect: null })).toBe(false);
    expect(writeMarker(null, { signedIn: true, redirect: null })).toBe(false);
    expect(writeDeleteReturn(refusing, deletion, 10)).toBe(false);
    expect(writeDeleteReturn(null, deletion, 10)).toBe(false);
  });

  it('returns an account question to its tab once within ten minutes', () => {
    const tab = new MemoryStorage();
    const other = new MemoryStorage();
    expect(writeDeleteReturn(tab, deletion, 10)).toBe(true);
    expect(tab.getItem(MARKER_KEY)).toBeNull();
    expect(takeDeleteReturn(other, 20)).toBeNull();
    expect(takeDeleteReturn(tab, 20)).toEqual(deletion);
    expect(takeDeleteReturn(tab, 20)).toBeNull();
    tab.setItem('ninchendogs.account.confirm.v1', JSON.stringify({ uid: deletion.uid, at: 10 }));
    expect(takeDeleteReturn(tab, 20)).toBeNull();
    for (const at of [10 + REDIRECT_TTL_MS, 9]) {
      writeDeleteReturn(tab, deletion, 10);
      expect(takeDeleteReturn(tab, at)).toBeNull();
      expect(takeDeleteReturn(tab, 10)).toBeNull();
    }
  });

  it('keeps sign-in returns in the initiating tab, once and for at most ten minutes', () => {
    const tab = new MemoryStorage();
    expect(writeSignInReturn(tab, 10)).toBe(true);
    expect(takeSignInReturn(new MemoryStorage(), 20)).toBeNull();
    expect(takeSignInReturn(tab, 20)).toEqual({ guest: null });
    expect(takeSignInReturn(tab, 20)).toBeNull();
    writeSignInReturn(tab, 10);
    expect(takeSignInReturn(tab, 10 + REDIRECT_TTL_MS)).toBeNull();
    writeSignInReturn(tab, 10, 'preview:guest:11a');
    expect(takeSignInReturn(tab, 20, 'main')).toEqual({ guest: null });
    writeSignInReturn(tab, 10, 'preview:guest:11a');
    expect(takeSignInReturn(tab, 20, 'preview')).toEqual({ guest: 'preview:guest:11a' });
    expect(writeSignInReturn(null, 10)).toBe(false);
  });

  it('scopes pauses to a player and site slot without sharing an identifier', async () => {
    const local = new MemoryStorage();
    const main = await removalKey('main', 'player-a');
    expect(writePause(local, main, deletion.question)).toBe(true);
    expect(local.getItem(MARKER_KEY)).toBeNull();
    expect(JSON.stringify([...local.items])).not.toContain('player-a');
    expect(readPause(local, await removalKey('main', 'player-a'))).toBe(deletion.question);
    expect(readPause(local, await removalKey('preview', 'player-a'))).toBeNull();
    expect(readPause(local, await removalKey('main', 'player-b'))).toBeNull();
    expect(writePause(local, main, null)).toBe(true);
    expect(local.items.size).toBe(0);
    expect(writePause(null, main, 'pending')).toBe(false);
  });
});
