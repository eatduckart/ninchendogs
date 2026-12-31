/**
 * The contract between the game shell (src/main.ts) and the Preact UI (src/ui).
 * The UI renders a HudModel and calls GameActions; it never touches the sim or engine.
 */
import type { ReadonlySignal } from '@preact/signals';
import type { GameFeatures } from '../config/gates';
import type { DogId, MoodId, OutfitChoice, OutfitDef } from '../dogs/types';
import type { HudInsets } from '../game/hudInsets';
import type { FoodId, ItemId, ToyId, WantId } from '../game/ids';
import type { Placement } from '../game/items';

export type Phase = 'booting' | 'loading' | 'ready' | 'retry';

/**
 * A dog at home, as the UI sees it. The home screen shows nothing about the dogs (gate G3): they
 * show how they are and what they would like in the world. The UI uses this for the focus-only
 * Pet and Call controls (whose screen-reader description reads the mood and want), the Toy choice
 * and the Wardrobe section in Settings.
 */
export interface DogChip {
  readonly id: DogId;
  readonly name: string;
  /** The served URL of the dog's identity mark (its pack's mark), or null while it has none. */
  readonly mark: string | null;
  /** Read only by screen readers, in the Pet button's description; never shown on screen. */
  readonly mood: MoodId;
  /** The single most noticeable want right now, or null when content (screen readers only, like mood). */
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

/** For the shop sheet only. */
export interface ShopView {
  /** Page-local counter, independent of save and account identifiers. */
  readonly visit: number;
  /** A null balance means the figure is not ready and a purchase cannot be accepted. */
  readonly balance: number | null;
  readonly owned: Readonly<Record<ItemId, number>>;
}

/** One piece, the visit it belongs to, and the price and count shown at confirmation. */
export interface ShopOffer {
  readonly visit: number;
  readonly id: ItemId;
  readonly price: number;
  readonly owned: number;
}

/** G15. One piece in the room or in storage, by its permanent item or spot id. */
export type PieceCopy = Pick<Placement, 'piece' | 'copy'>;

/** While the player arranges the room. */
export interface ArrangingView {
  /** Owned pieces that are not in the room, in the order of the shop. */
  readonly stored: readonly { readonly item: ItemId; readonly count: number }[];
  /** Pieces in the room to choose without a pointer. */
  readonly room: readonly PieceCopy[];
  /** The piece in hand, or null while one is being chosen. */
  readonly held: (PieceCopy & {
    /** It stands in the room and moves from there. Otherwise it comes from storage. */
    readonly inRoom: boolean;
    /** Only a bought piece in the room. */
    readonly canPutAway: boolean;
    /** The marked place among those offered, from 1. Null when there is none right now. */
    readonly place: { readonly number: number; readonly of: number } | null;
  }) | null;
  /** A calm answer to the last step. */
  readonly note: 'limit' | 'inUse' | 'noSpace' | 'elsewhere' | 'placed' | 'turned' | 'stored' | 'notReady' | null;
}

/** Every step has a button. A tap on a piece or on the floor is read by the shell. */
export type ArrangeStep =
  /** `bring` opens with that piece in hand, straight after a purchase or from storage. */
  | { readonly kind: 'open'; readonly bring?: ItemId }
  | { readonly kind: 'bring-out'; readonly item: ItemId }
  | ({ readonly kind: 'pick' } & PieceCopy)
  /** Marks the next or previous place offered. */
  | { readonly kind: 'mark'; readonly by: 1 | -1 }
  /** Sets the piece in hand at the marked place. */
  | { readonly kind: 'place' }
  | { readonly kind: 'turn' }
  | { readonly kind: 'put-away' }
  /** Back to choosing a piece. The one in hand stays where it was. */
  | { readonly kind: 'let-be' }
  | { readonly kind: 'done' };

export interface HudModel {
  readonly phase: Phase;
  readonly features?: GameFeatures;
  /** Omit to keep the current reading on a patch, pass null to clear it. */
  readonly shop?: ShopView | null;
  /** G15. True when the player owns a piece, or has one in the room, and the room can be arranged. */
  readonly canArrange?: boolean;
  /** Null or absent outside arranging. Omit to keep the current reading on a patch. */
  readonly arranging?: ArrangingView | null;
  /** The camera subject, or null for the room. */
  readonly closeUp: DogId | null;
  /** G23. Water button description on focus only. Null keeps the ordinary button. */
  readonly waterLevel: 'full' | 'partway' | 'low' | null;
  /** 0..1 while loading. */
  readonly progress: number;
  readonly dogs: readonly DogChip[];
  /** Toy choices still waiting to go, once per toy. A toy in a dog's mouth is shown by DogChip.holding. */
  readonly pendingToys?: readonly ToyId[];
  /** Keep the space for Care while a chosen toss waits or the view holds for its flight. */
  readonly tossViewActive?: boolean;
  /** Every dog the game knows, for the "who's home today" setting. */
  readonly roster: readonly RosterDog[];
  /** A short, gentle line for the live region and an unobtrusive caption; null when quiet. */
  readonly caption: string | null;
  /**
   * Care started by the player and completed this visit, once per action.
   * The offer reads this count. Progress for every dog goes to the save separately.
   */
  readonly careMoments: number;
}

export interface GameActions {
  serveFood(food?: FoodId): void;
  serveWater(): void;
  tossToy(toy?: ToyId): void;
  call(dog: DogId): void;
  /** Also available to the focus-only Pet key and other controls without a pointer. */
  enterCloseUp(dog: DogId): void;
  leaveCloseUp(): void;
  /** One slow stroke along the dog's back: petting without touch (keyboard, switch access). */
  pet(dog: DogId): void;
  setOutfit(dog: DogId, choice: OutfitChoice): void;
  /** True means accepted for this visit. The device write can still be pending. */
  buyPiece(offer: ShopOffer): boolean;
  /** G15. Does nothing while arranging is switched off. */
  arrange(step: ArrangeStep): void;
  /** 'all' or a non-empty subset; applies on the next load without explanation. */
  setWhoIsHome(choice: 'all' | readonly DogId[]): void;
  /**
   * The player opened the Care drawer or its food picker; called each time either opens. The
   * shell sends the sim's 'care-open' intent, so a dog with the begging habit comes over hopefully.
   */
  careOpened(): void;
  /**
   * The player opened (true) or put away (false) the toy picker. With gate G2 'home.tossView' at
   * 'widen' the camera eases out to the whole floor meanwhile, so the toss has open floor in view.
   */
  choosingToy(choosing: boolean): void;
  /** The measured space to keep clear of the top bar, caption and Care controls. */
  setHudInsets?(insets: HudInsets): void;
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

/** Sign-in can be unavailable in a built-in browser, on a local copy or during guest-only play. */
export type AccountUnavailable = 'in-app' | 'local' | 'guest-only';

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
  /** No sign-out confirmation yet. The player can retry from Settings. */
  | 'sign-out-unconfirmed'
  | 'cloud-deleted'
  /** On a preview link: only the preview online copy was deleted; the main online copy stays. */
  | 'preview-cloud-deleted'
  | 'account-deleted'
  /** The online removal could not be confirmed. */
  | 'not-deleted'
  /** Cloud removal succeeded but sign-out was not confirmed. Sync stays paused. */
  | 'partly-cloud-deleted'
  | 'preview-removal-unconfirmed'
  | 'account-removal-unconfirmed'
  /** An earlier guest record has no known owner. Only a chosen file can add it. */
  | 'guest-kept'
  /** Stay on this page until the device can keep progress through sign-in. */
  | 'save-not-stored'
  /** An earlier visit on this page still needs local storage before navigation. */
  | 'other-save-not-stored'
  /** Device storage could not record a safe change to the sync pause. */
  | 'removal-unavailable'
  /** A restored or still-open tab needs a fresh choice before it can sync again. */
  | 'sync-paused'
  /** A waiting account deletion: Google's confirmation was closed or not given; the online copy is already deleted. */
  | 'not-confirmed'
  /** Back from Google's confirmation page with nobody signed in: the account stays; sign in from Settings to finish. */
  | 'delete-signed-out'
  /** Back from Google's confirmation page with no connection: the account stays (the online copy is already deleted). */
  | 'delete-offline'
  /** The online copy was deleted but the account was not; signed out here. */
  | 'partly-deleted';

export interface AccountView {
  readonly status: AccountStatus;
  /** Set for 'unavailable'. A restored 'signed-in' session can also carry 'guest-only' while new sign-ins are on hold. */
  readonly unavailable: AccountUnavailable | null;
  /** True while finishing a sign-in that came back from Google's page (redirect). */
  readonly returning: boolean;
  /** About 60 s into signing in with no answer: the UI offers Try again (the installed-iPhone popup may never settle). */
  readonly slow: boolean;
  /** The display name, or a masked email (a•••@example.com) at most; null when signed out. */
  readonly label: string | null;
  /** Opaque counter bumped whenever the signed-in identity or session changes; never a uid. */
  readonly session?: number;
  /** True on a preview link: clearing removes only the preview online copy, and account deletion stays live-only. */
  readonly preview?: boolean;
  /** Keeps a removed online copy from syncing back while we wait for confirmation or sign-out. */
  readonly syncPaused?: boolean;
  /** A different tab finished signing out. Only a new sign-in can resume this session. */
  readonly needsSignIn?: boolean;
  readonly sync: SyncState;
  /** The first complete copy of this profile is still opening on this device or online. */
  readonly removalWait?: 'device' | 'sync';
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
  /**
   * Deletes the online copy for this host's scope (on the live site, users/{uid}/saves/main and
   * /preview; on a preview link, /preview only), then signs out here. The device save stays.
   */
  deleteCloudSave(): Promise<void>;
  /**
   * Live-only (no-op on a preview link): deletes both online saves, then the account (asking
   * Google for a fresh sign-in when it needs one, and deleting both saves again after it).
   */
  deleteAccount(): Promise<void>;
  /** Call straight from the tap: Google's fresh sign-in, so deletion can finish. */
  confirmWithGoogle(): void;
  /** Keeps the account or explicitly restarts paused sync. Does nothing while busy. */
  keepAccount(): void;
  /** In a messaging app's browser: copies the game's address for Safari or Chrome. */
  copyLink(): Promise<boolean>;
  clearNotice(): void;
}
