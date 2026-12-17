/**
 * The only module that imports Firebase. It is reached only through a dynamic import (see
 * src/main.ts), so Firebase stays out of the entry chunk, which must fit the service worker's
 * 2 MiB precache limit; ESLint and the post-build bundle guard (scripts/build) enforce both.
 *
 * - Auth starts with its popup and redirect helper up front (RESEARCH 5.1), so the helper frame
 *   is loading before the tap and redirect reauthentication works. authDomain is the serving host
 *   on our own hosts, so redirect sign-in stays same-origin.
 * - Google is the only provider, with no extra scopes.
 * - Firestore lite: no persistent cache (the game's own save is the cache), no listeners; every
 *   cloud write is one transaction that firestore.rules checks.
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
import { connectFirestoreEmulator, deleteDoc, doc, getFirestore, runTransaction, type Firestore } from 'firebase/firestore/lite';
import { authDomainFor, EMULATOR_HOSTS, EMULATOR_PROJECT_ID, FIREBASE_CONFIG } from '../config/firebase';
import type { CloudSaves, CloudSlot } from '../save/sync';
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

/**
 * A player's cloud saves in Firestore lite: one transaction per sync on users/{uid}/saves/{slot}
 * (the SDK runs `decide` again when another device wrote meanwhile), and a plain delete.
 * Exported for the rules tests, which run it against the emulator.
 */
export function firestoreSaves(db: Firestore, uid: string): CloudSaves {
  const ref = (slot: CloudSlot) => doc(db, 'users', uid, 'saves', slot);
  return {
    exchange: (slot, decide) =>
      runTransaction(db, async (tx) => {
        const snap = await tx.get(ref(slot));
        const next = decide(snap.exists() ? snap.data() : undefined);
        if (next) tx.set(ref(slot), next);
      }),
    remove: (slot) => deleteDoc(ref(slot)),
  };
}

function signedInUser(auth: Auth): User {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('no one is signed in'), { code: 'auth/no-current-user' });
  return user;
}

function build({ hostname, emulators }: FirebaseClientOptions): FirebaseClient {
  const authDomain = emulators ? '127.0.0.1' : authDomainFor(hostname);
  const app: FirebaseApp = emulators
    ? initializeApp({ apiKey: 'demo-api-key', authDomain, projectId: EMULATOR_PROJECT_ID, appId: 'demo-app' })
    : initializeApp({ ...FIREBASE_CONFIG, authDomain });
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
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
    signInWithPopup: () => signInWithPopup(auth, provider).then((result) => toUser(result.user)),
    signInWithRedirect: () => signInWithRedirect(auth, provider),
    redirectResult: () => getRedirectResult(auth).then((result) => (result ? toUser(result.user) : null)),
    reauthWithPopup: async () => {
      await reauthenticateWithPopup(signedInUser(auth), provider);
    },
    reauthWithRedirect: async () => {
      await reauthenticateWithRedirect(signedInUser(auth), provider);
    },
    signOut: () => signOut(auth),
    deleteUser: async () => {
      await deleteUser(signedInUser(auth));
    },
    saves: (uid) => firestoreSaves(firestore(), uid),
  };
}
