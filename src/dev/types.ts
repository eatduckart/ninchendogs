/**
 * What the dev panel may reach. The shell (src/main.ts) implements DevHooks and passes it
 * to openDevTools() when dev mode is on; the panel never imports the sim, engine or save
 * modules directly, so it cannot reach past these hooks.
 *
 * Sandbox rule: any change to wants or time first moves the session to the sandbox save
 * slot, so cheats never reach the real save. The shell's hooks enforce it, and the panel
 * also enters the sandbox itself before every cheat (see cheats.ts), so the rule holds
 * even if one side forgets.
 */
import type { Signal } from '@preact/signals';
import type { SignInFlow, SignInHost } from '../config/firebase';
import type { Settings } from '../config/settings';
import type { DogId, DogPack } from '../dogs/types';
import type { GameView } from '../engine/types';
import type { CloudSlot, SyncReport } from '../save/sync';
import type { MindReadout } from '../sim/readout';
import type { DogState, World } from '../sim/types';
import type { AccountStatus, SyncState } from '../ui/types';

export type { SyncReason, SyncReport } from '../save/sync';

/** Lab previews use only the debug and outfit controls. The shell owns the camera subject. */
export type DogLabView = Pick<GameView, 'debug' | 'setOutfit'>;

export interface DevHooks {
  /** The latest sim state. */
  world(): World;
  /** The packs loaded this session, in roster order. */
  packs(): readonly DogPack[];
  /** The 3D view, or null while it loads or while the calm retry shows. */
  view(): GameView | null;
  /** What a dog is busy with and why (its routine, any mood hold, a glance), read only; null when not home. */
  mind(id: DogId): MindReadout | null;
  /** Changes session-only dog state; moves the session to the sandbox first. */
  patchDog(id: DogId, patch: Partial<Pick<DogState, 'wants' | 'attentive' | 'mood'>>): void;
  /** Sim speed multiplier (1 = normal); moves the session to the sandbox first. */
  setTimeScale(scale: number): void;
  /** Advances the sim as if this much active play had passed; moves the session to the sandbox first. */
  skipSeconds(seconds: number): void;
  /** Moves this session to the sandbox save slot. Must be idempotent. */
  enterSandbox(): void;
  inSandbox(): boolean;
  /** Waits a moment for the latest change to be on this device. False when it is not there yet. Never rejects. */
  saveKept(): Promise<boolean>;
  /**
   * A change that is not on this device, for anyone who has played in this visit: 'write' while it is on its
   * way, 'visit' while this visit is not being saved here at all, null when there is none. Followed as it changes.
   */
  saveWaits(): 'write' | 'visit' | null;
  /** Whether the home on screen was loaded with every choice this device has now. */
  playsChoices(): boolean;
  /** The save this session currently writes, as JSON. */
  saveJson(): string;
  /** G14. The sample and its totals are available only inside the sandbox with the wallet on. */
  sandboxWallet(): { readonly earned: number; readonly available: number } | null;
  /** False if the sample is no longer available or the total is already full. */
  tryWalletMeal(): boolean;
  /** G15. In the sandbox of a home that loaded with arranging on. A change in Gates waits for the next load. */
  canTryPieces(): boolean;
  /** Adds one of each piece to that sandbox, for trying the room. False when it could not. */
  tryPieces(): boolean;
  /** Starts the sandbox save over; the real save is never touched. */
  resetSandbox(): void;
}

/** Sign-in and sync as the dev Save tab shows them. Nothing here is a full id, a name or an email. */
export interface AccountDevInfo {
  readonly status: AccountStatus;
  /** Masked: the first character of the display name (S•••), or a•••@example.com. */
  readonly label: string | null;
  /** The first 6 characters + '…', never the whole id. */
  readonly uid: string | null;
  /** e.g. ['google.com'] */
  readonly providers: readonly string[];
  readonly host: SignInHost;
  readonly authDomain: string;
  readonly flow: SignInFlow;
  readonly forcedFlow: SignInFlow | null;
  readonly emulators: boolean;
  readonly cloudSlot: CloudSlot;
  readonly sync: SyncState;
  readonly last: SyncReport | null;
}

export interface AccountDevHooks {
  info(): AccountDevInfo;
  /** Runs a sync now (when signed in). */
  syncNow(): void;
  /** Per device, honoured only in dev mode (src/dev/flags.ts). Null is automatic. */
  setForcedFlow(flow: SignInFlow | null): void;
}

export interface DevToolsDeps {
  readonly hooks: DevHooks;
  readonly settings: Signal<Settings>;
  /** The version label shown in Settings. */
  readonly version: string;
  readonly account: AccountDevHooks;
}
