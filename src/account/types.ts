/**
 * The seam between the account controller (account.ts, unit-tested with a fake) and Firebase
 * (firebase.ts, the only module that imports it, reached only through a dynamic import).
 */
import type { CloudSaves } from '../save/sync';

/** The signed-in player, as the controller needs them. Never logged. */
export interface AuthUser {
  readonly uid: string;
  readonly displayName: string | null;
  readonly email: string | null;
  /** Sign-in providers, e.g. ['google.com']. */
  readonly providers: readonly string[];
}

export interface FirebaseClientOptions {
  readonly hostname: string;
  /** Talk to the Auth (9105) and Firestore (8085) emulators instead of the real project. */
  readonly emulators: boolean;
}

/** Everything the controller needs from Firebase. Promises reject with errors that carry `.code`. */
export interface FirebaseClient {
  /** The signed-in player now (after Auth restores its session) and on every change. Returns a stop function. */
  watch(onUser: (user: AuthUser | null) => void): () => void;
  /** Call synchronously from the tap. */
  signInWithPopup(): Promise<AuthUser>;
  signInWithRedirect(): Promise<void>;
  /** Only called when our own marker says a redirect is pending. */
  redirectResult(): Promise<AuthUser | null>;
  /** Bound to `expectedUid`: refuses if a different player is signed in at the adapter. */
  reauthWithPopup(expectedUid: string): Promise<void>;
  reauthWithRedirect(expectedUid: string): Promise<void>;
  /** Signs out only if that player is still the active Auth user. */
  signOut(expectedUid: string): Promise<void>;
  /** Bound to `expectedUid`: refuses if a different player is signed in at the adapter. */
  deleteUser(expectedUid: string): Promise<void>;
  /** The signed-in player's cloud saves. Retries stay bound to the session that started them. */
  saves(uid: string, isCurrent: () => boolean): CloudSaves;
  readonly authDomain: string;
}

export type LoadClient = (options: FirebaseClientOptions) => Promise<FirebaseClient>;
