/**
 * The only module that imports Firebase. It is reached only through a dynamic import (see
 * src/main.ts), so Firebase stays out of the entry chunk, which must fit the service worker's
 * 2 MiB precache limit; ESLint and the post-build bundle guard (scripts/build) enforce both.
 *
 * - Where sign-in is offered, Auth starts with its popup and redirect helper up front (RESEARCH 5.1), so the helper frame
 *   is loading before the tap and redirect reauthentication works. authDomain is the serving host
 *   on our own hosts, so redirect sign-in stays same-origin.
 * - Google is the only provider, with no extra scopes.
 * - Firestore lite: no persistent cache (the game's own save is the cache), no listeners; every
 *   sync is one transaction and removal is one batch, both checked by firestore.rules.
 * - In emulator mode (never on a live or preview host) it talks to the Auth (9105) and
 *   Firestore (8085) emulators of the demo project.
 * - It never logs the config, a user or a token.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  deleteUser,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, runTransaction, writeBatch, type Firestore } from 'firebase/firestore/lite';
import { authDomainFor, EMULATOR_HOSTS, EMULATOR_PROJECT_ID, FIREBASE_CONFIG, signInHostFor } from '../config/firebase';
import type { CloudSaves, CloudSlot } from '../save/sync';
import { guestOnlyFor } from './guestPlay';
import type { AuthUser, FirebaseClient, FirebaseClientOptions } from './types';

/** One client per page: Firebase apps and Auth can be initialised only once. */
let created: FirebaseClient | null = null;

export async function createFirebaseClient(options: FirebaseClientOptions): Promise<FirebaseClient> {
  created ??= build(options);
  return created;
}

function toUser(user: User): AuthUser {
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    providers: user.providerData.map((p) => p.providerId),
  };
}

function mismatchError(): Error & { code: string } {
  return Object.assign(new Error('signed-in player changed'), { code: 'auth/user-mismatch' });
}

function assertCurrent(isCurrent?: () => boolean): void {
  if (isCurrent && !isCurrent()) throw mismatchError();
}

function requireMainScope(previewOnly: boolean): void {
  if (previewOnly) throw Object.assign(new Error('available on the live site'), { code: 'auth/operation-not-allowed' });
}

/**
 * A player's cloud saves in Firestore lite: one transaction per sync on users/{uid}/saves/{slot}
 * (the SDK runs `decide` again when another device wrote meanwhile), and batched deletion across
 * slots so a multi-slot removal either completes together or leaves every doc intact.
 * Exported for the rules tests, which run it against the emulator.
 */
export function firestoreSaves(db: Firestore, uid: string, isCurrent?: () => boolean, previewOnly = false): CloudSaves {
  const ref = (slot: CloudSlot) => doc(db, 'users', uid, 'saves', slot);
  return {
    exchange: async (slot, decide) => {
      if (slot !== 'preview') requireMainScope(previewOnly);
      assertCurrent(isCurrent);
      await runTransaction(db, async (tx) => {
        assertCurrent(isCurrent);
        const snap = await tx.get(ref(slot));
        assertCurrent(isCurrent);
        const next = decide(snap.exists() ? snap.data() : undefined);
        if (next) tx.set(ref(slot), next);
      });
    },
    removeSlots: async (slots) => {
      if (slots.some((slot) => slot !== 'preview')) requireMainScope(previewOnly);
      assertCurrent(isCurrent);
      if (slots.length === 0) return;
      const batch = writeBatch(db);
      for (const slot of slots) batch.delete(ref(slot));
      await batch.commit();
    },
  };
}

/** Returns the active Auth user only when it still matches `expectedUid`. Exported for unit checks. */
export function signedInUser(auth: Pick<Auth, 'currentUser'>, expectedUid: string): User {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('no one is signed in'), { code: 'auth/no-current-user' });
  if (user.uid !== expectedUid) throw mismatchError();
  return user;
}

function build({ hostname, emulators }: FirebaseClientOptions): FirebaseClient {
  const authDomain = emulators ? '127.0.0.1' : authDomainFor(hostname);
  const host = signInHostFor(hostname);
  const previewOnly = host === 'preview' || (host === 'local' && !emulators);
  const app: FirebaseApp = emulators
    ? initializeApp({ apiKey: 'demo-api-key', authDomain, projectId: EMULATOR_PROJECT_ID, appId: 'demo-app' })
    : initializeApp({ ...FIREBASE_CONFIG, authDomain });
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: guestOnlyFor(host) ? undefined : browserPopupRedirectResolver,
  });
  if (emulators) connectAuthEmulator(auth, EMULATOR_HOSTS.auth, { disableWarnings: true });
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  let db: Firestore | null = null;
  const firestore = (): Firestore => {
    if (db) return db;
    db = getFirestore(app);
    if (emulators) connectFirestoreEmulator(db, EMULATOR_HOSTS.firestore.host, EMULATOR_HOSTS.firestore.port);
    return db;
  };

  return {
    authDomain,
    watch: (onUser) => onAuthStateChanged(auth, (user) => onUser(user ? toUser(user) : null)),
    signInWithPopup: () => signInWithPopup(auth, provider).then((result) => toUser(signedInUser(auth, result.user.uid))),
    signInWithRedirect: () => signInWithRedirect(auth, provider),
    redirectResult: () => getRedirectResult(auth).then((result) => (result ? toUser(signedInUser(auth, result.user.uid)) : null)),
    reauthWithPopup: async (expectedUid) => {
      requireMainScope(previewOnly);
      const target = signedInUser(auth, expectedUid);
      const result = await reauthenticateWithPopup(target, provider);
      if (result.user.uid !== expectedUid || auth.currentUser?.uid !== expectedUid) throw mismatchError();
    },
    reauthWithRedirect: async (expectedUid) => {
      requireMainScope(previewOnly);
      await reauthenticateWithRedirect(signedInUser(auth, expectedUid), provider);
    },
    signOut: async (expectedUid) => {
      signedInUser(auth, expectedUid);
      await signOut(auth);
    },
    deleteUser: async (expectedUid) => {
      requireMainScope(previewOnly);
      await deleteUser(signedInUser(auth, expectedUid));
    },
    saves: (uid, isCurrent) => firestoreSaves(firestore(), uid, () => auth.currentUser?.uid === uid && isCurrent(), previewOnly),
  };
}
