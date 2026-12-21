import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFirebaseClient, firestoreSaves } from './firebase';

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  auth: { currentUser: { uid: 'player-a' } as { uid: string } | null },
  remove: vi.fn(),
  signOut: vi.fn(),
  reauthPopup: vi.fn(),
  reauthRedirect: vi.fn(),
  transaction: vi.fn(),
  batch: vi.fn(),
}));

// No Firebase initialization or requests. Exercise the real adapter at the SDK boundary.
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => ({
  initializeAuth: (_app: unknown, options: unknown) => {
    sdk.init(options);
    return sdk.auth;
  },
  indexedDBLocalPersistence: {},
  browserLocalPersistence: {},
  browserPopupRedirectResolver: {},
  GoogleAuthProvider: class {
    setCustomParameters() {}
  },
  deleteUser: sdk.remove,
  signOut: sdk.signOut,
  reauthenticateWithPopup: sdk.reauthPopup,
  reauthenticateWithRedirect: sdk.reauthRedirect,
}));
vi.mock('firebase/firestore/lite', () => ({
  getFirestore: () => ({}),
  doc: (_db: unknown, ...parts: string[]) => parts.join('/'),
  runTransaction: sdk.transaction,
  writeBatch: sdk.batch,
}));

const active = () => true;
const mismatch = { code: 'auth/user-mismatch' };
const outOfScope = { code: 'auth/operation-not-allowed' };

beforeEach(() => {
  vi.resetAllMocks();
  sdk.auth.currentUser = { uid: 'player-a' };
});

describe('the Firebase adapter', () => {
  it('restores existing hosted sessions without a popup or redirect helper', async () => {
    vi.resetModules();
    const adapter = await import('./firebase');
    await adapter.createFirebaseClient({ hostname: 'ninchendogs.com', emulators: false });
    expect(sdk.init).toHaveBeenCalledOnce();
    expect(sdk.init.mock.calls[0][0].popupRedirectResolver).toBeUndefined();
  });

  it('keeps removals and sign-out bound to the expected player even before Auth notifies the controller', async () => {
    const client = await createFirebaseClient({ hostname: 'ninchendogs.com', emulators: false });
    const saves = client.saves('player-a', active);
    sdk.auth.currentUser = { uid: 'player-b' };
    await expect(client.deleteUser('player-a')).rejects.toMatchObject(mismatch);
    await expect(client.signOut('player-a')).rejects.toMatchObject(mismatch);
    await expect(client.reauthWithPopup('player-a')).rejects.toMatchObject(mismatch);
    await expect(client.reauthWithRedirect('player-a')).rejects.toMatchObject(mismatch);
    await expect(saves.exchange('main', () => null)).rejects.toMatchObject(mismatch);
    await expect(saves.removeSlots(['main', 'preview'])).rejects.toMatchObject(mismatch);
    sdk.auth.currentUser = null;
    await expect(client.deleteUser('player-a')).rejects.toMatchObject({ code: 'auth/no-current-user' });
    for (const action of [sdk.remove, sdk.signOut, sdk.reauthPopup, sdk.reauthRedirect, sdk.transaction, sdk.batch]) {
      expect(action).not.toHaveBeenCalled();
    }
  });

  it('checks the session again after a transaction read and a Google confirmation', async () => {
    const client = await createFirebaseClient({ hostname: 'ninchendogs.com', emulators: false });
    let current = true;
    const saves = client.saves('player-a', () => current);
    const decide = vi.fn();
    const get = async () => {
      current = false;
      return { exists: () => false };
    };
    sdk.transaction.mockImplementationOnce((_db, run) => run({ get }));
    await expect(saves.exchange('main', decide)).rejects.toMatchObject(mismatch);
    expect(decide).not.toHaveBeenCalled();
    await expect(saves.removeSlots(['main'])).rejects.toMatchObject(mismatch);
    expect(sdk.batch).not.toHaveBeenCalled();

    sdk.reauthPopup.mockImplementationOnce(async () => {
      sdk.auth.currentUser = { uid: 'player-b' };
      return { user: { uid: 'player-a' } };
    });
    await expect(client.reauthWithPopup('player-a')).rejects.toMatchObject(mismatch);
  });

  it('commits both removals in one batch and issues no request for an empty batch', async () => {
    const saves = firestoreSaves({} as Parameters<typeof firestoreSaves>[0], 'player-a');
    const batch = { delete: vi.fn(), commit: vi.fn() };
    sdk.batch.mockReturnValue(batch);
    await saves.removeSlots([]);
    expect(sdk.batch).not.toHaveBeenCalled();
    await saves.removeSlots(['main', 'preview']);
    expect(sdk.batch).toHaveBeenCalledOnce();
    expect(batch.delete.mock.calls).toEqual([['users/player-a/saves/main'], ['users/player-a/saves/preview']]);
    expect(batch.commit).toHaveBeenCalledOnce();
  });

  it('refuses live-only operations on a preview even when the adapter is called directly', async () => {
    vi.resetModules();
    const adapter = await import('./firebase');
    const client = await adapter.createFirebaseClient({ hostname: 'ninchendogs--pr12-branch-abc123.web.app', emulators: false });
    const saves = client.saves('player-a', active);
    await expect(client.deleteUser('player-a')).rejects.toMatchObject(outOfScope);
    await expect(client.reauthWithPopup('player-a')).rejects.toMatchObject(outOfScope);
    await expect(client.reauthWithRedirect('player-a')).rejects.toMatchObject(outOfScope);
    await expect(saves.exchange('main', () => null)).rejects.toMatchObject(outOfScope);
    await expect(saves.removeSlots(['preview', 'main'])).rejects.toMatchObject(outOfScope);
    for (const action of [sdk.remove, sdk.reauthPopup, sdk.reauthRedirect, sdk.transaction, sdk.batch]) {
      expect(action).not.toHaveBeenCalled();
    }
    const batch = { delete: vi.fn(), commit: vi.fn() };
    sdk.batch.mockReturnValue(batch);
    await saves.removeSlots(['preview']);
    expect(batch.delete).toHaveBeenCalledExactlyOnceWith('users/player-a/saves/preview');
    expect(batch.commit).toHaveBeenCalledOnce();
  });
});
