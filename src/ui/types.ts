/**
 * The contract between the game shell (src/main.ts) and the Preact UI (src/ui).
 * The UI renders a HudModel and calls GameActions; it never touches the sim or engine.
 */
import type { ReadonlySignal } from '@preact/signals';
import type { DogId, MoodId, OutfitChoice, OutfitDef } from '../dogs/types';
import type { FoodId, ToyId, WantId } from '../game/ids';

export type Phase = 'booting' | 'loading' | 'ready' | 'retry';

/**
 * A dog at home, as the UI sees it. The home screen itself shows none of this (gate G3): the
 * dogs show what they would like, and a tap on a dog opens its card, which reads it.
 */
export interface DogChip {
  readonly id: DogId;
  readonly name: string;
  /** The served URL of the dog's identity mark (its pack's mark), or null while it has none. */
  readonly mark: string | null;
  readonly mood: MoodId;
  /** The single most noticeable want right now, or null when content. */
  readonly want: WantId | null;
  /** 0..1 care boost ("ready to play"). */
  readonly attentive: number;
  readonly outfit: OutfitChoice;
  readonly outfits: readonly OutfitDef[];
  /**
   * The toy in this dog's mouth right now (carried, or in a game of its own), or null. The Toy
   * choice shows that toy as with this dog instead of offering to toss it. Absent reads as null.
   */
  readonly holding?: ToyId | null;
}

/** A dog the game knows, home today or not. */
export interface RosterDog {
  readonly id: DogId;
  readonly name: string;
  /** As DogChip.mark. */
  readonly mark: string | null;
}

export interface HudModel {
  readonly phase: Phase;
  /** 0..1 while loading. */
  readonly progress: number;
  readonly dogs: readonly DogChip[];
  /** Every dog the game knows, for the "who's home today" setting. */
  readonly roster: readonly RosterDog[];
  /** A short, gentle line for the live region and an unobtrusive caption; null when quiet. */
  readonly caption: string | null;
  /**
   * Care moments finished this visit, any dog (the sim's `care` events, one per moment).
   * Session-only and never saved. First-run cards read it: the sign-in card waits for the
   * first care session.
   */
  readonly careMoments: number;
}

export interface GameActions {
  serveFood(food?: FoodId): void;
  serveWater(): void;
  tossToy(toy?: ToyId): void;
  call(dog: DogId): void;
  /** One slow stroke along the dog's back: petting without touch (keyboard, switch access). */
  pet(dog: DogId): void;
  setOutfit(dog: DogId, choice: OutfitChoice): void;
  /** 'all' or a non-empty subset; applies on the next load without explanation. */
  setWhoIsHome(choice: 'all' | readonly DogId[]): void;
  /**
   * The player opened the Care drawer or its food picker; called each time either opens. The
   * shell sends the sim's 'care-open' intent, so a dog with the begging habit comes over hopefully.
   */
  careOpened(): void;
  /**
   * Calls `onTap` each time the player taps the scene: with the dog's id for a tap on a dog (the
   * 'tap-dog' intent), so the UI can open that dog's card, and with null for a tap anywhere else (the
   * floor or a prop, the 'tap-floor' intent, or the wall and window, which send no intent), so an
   * open card can step aside. Strokes are not taps. `onTap` returns true when the tap only put
   * something away (an open card): such a floor tap does not reach the dogs, as it was not the
   * player pointing somewhere. A tap on a dog always reaches the sim. Returns a function that stops
   * watching.
   */
  watchSceneTaps(onTap: (dog: DogId | null) => boolean | void): () => void;
  exportSave(): Promise<Blob>;
  importSave(file: File): Promise<void>;
  retryLoad(): void;
}

/** Where sign-in stands on this device. */
export type AccountStatus =
  /** Sign-in cannot start here; `AccountView.unavailable` says why. */
  | 'unavailable'
  | 'signed-out'
  /** Sign-in is loading (the lazy chunk and Auth's helper frame); Sign in waits a moment. */
  | 'preparing'
  /** Google's window or page is open, or a return from Google's page is being finished. */
  | 'signing-in'
  | 'signed-in';

/** Why sign-in cannot start: a messaging app's built-in browser, or a host with no sign-in (a local copy). */
export type AccountUnavailable = 'in-app' | 'local';

/** The sync line under a signed-in account. Never shown while signed out. */
export type SyncState =
  /** Signed in; the first sync has not run yet. */
  | 'off'
  | 'syncing'
  | 'synced'
  /** Offline or not reached; progress is on the device and the sync retries quietly. */
  | 'waiting'
  /** The online copy was written by a newer build, or this build cannot read it; it is left untouched. */
  | 'held';

/** A short line after an account action, saying what happened and what to do next. */
export type AccountNotice =
  /** The player closed Google's window, or cancelled. */
  | 'not-finished'
  /** The popup was blocked and there is no redirect to fall back to. */
  | 'tap-again'
  /** Sign-in needs a connection. */
  | 'offline'
  /** Announced once, after a sign-in completes. */
  | 'signed-in'
  | 'signed-out'
  | 'cloud-deleted'
  | 'account-deleted'
  /** Nothing was deleted (offline, or the online copy was not reached). */
  | 'not-deleted'
  /** A waiting account deletion: Google's confirmation was closed or not given; the online copy is already deleted. */
  | 'not-confirmed'
  /** Back from Google's confirmation page with no connection: the account stays (the online copy is already deleted). */
  | 'delete-offline'
  /** The online copy was deleted but the account was not; signed out here. */
  | 'partly-deleted';

export interface AccountView {
  readonly status: AccountStatus;
  /** Null unless status is 'unavailable'. */
  readonly unavailable: AccountUnavailable | null;
  /** True while finishing a sign-in that came back from Google's page (redirect). */
  readonly returning: boolean;
  /** About 60 s into signing in with no answer: the UI offers Try again (the installed-iPhone popup may never settle). */
  readonly slow: boolean;
  /** The display name, or a masked email (a•••@example.com) at most; null when signed out. */
  readonly label: string | null;
  readonly sync: SyncState;
  /** Sign out or a deletion is running; the account buttons are aria-disabled. */
  readonly busy: boolean;
  /**
   * Account deletion is waiting: 'confirm-with-google' (Google asks for a fresh sign-in first)
   * or 'finish' (back from that confirmation on Google's page; one more tap deletes).
   */
  readonly deleteStep: 'confirm-with-google' | 'finish' | null;
  readonly notice: AccountNotice | null;
}

/**
 * Google sign-in and cloud sync, as the UI uses them (src/account implements it). Nothing here
 * throws; outcomes arrive through `view`.
 */
export interface AccountApi {
  readonly view: ReadonlySignal<AccountView>;
  /**
   * Gets sign-in ready while it is being offered on screen (the sign-in card shows, or the
   * Settings section comes into view): loads the lazy chunk and starts Auth with its popup
   * and redirect helper, so the later tap can open Google's window at once. Idempotent.
   */
  prepare(): void;
  /** Call straight from the tap: a popup in a browser tab, a redirect in the installed app on our own host. */
  signIn(): void;
  /** The app stops waiting for Google's window (the SDK cannot close it); a late success still signs in. */
  cancelSignIn(): void;
  signOut(): Promise<void>;
  /** Deletes users/{uid}/saves/main and /preview, then signs out here. The device save stays. */
  deleteCloudSave(): Promise<void>;
  /** Deletes both saves, then the account (asking Google for a fresh sign-in when it needs one, and deleting both saves again after it). */
  deleteAccount(): Promise<void>;
  /** Call straight from the tap: Google's fresh sign-in, so deletion can finish. */
  confirmWithGoogle(): void;
  /** Leaves a waiting deletion and keeps the account (sync starts again). Does nothing while busy (Google's window open, or the deletion running). */
  keepAccount(): void;
  /** In a messaging app's browser: copies the game's address for Safari or Chrome. */
  copyLink(): Promise<boolean>;
  clearNotice(): void;
}
