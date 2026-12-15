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
import type { Settings } from '../config/settings';
import type { DogId, DogPack } from '../dogs/types';
import type { GameView } from '../engine/types';
import type { DogState, World } from '../sim/types';

export interface DevHooks {
  /** The latest sim state. */
  world(): World;
  /** The packs loaded this session, in roster order. */
  packs(): readonly DogPack[];
  /** The 3D view, or null while it loads or while the calm retry shows. */
  view(): GameView | null;
  /** Changes session-only dog state; moves the session to the sandbox first. */
  patchDog(id: DogId, patch: Partial<Pick<DogState, 'wants' | 'attentive' | 'mood'>>): void;
  /** Sim speed multiplier (1 = normal); moves the session to the sandbox first. */
  setTimeScale(scale: number): void;
  /** Advances the sim as if this much active play had passed; moves the session to the sandbox first. */
  skipSeconds(seconds: number): void;
  /** Moves this session to the sandbox save slot. Must be idempotent. */
  enterSandbox(): void;
  inSandbox(): boolean;
  /** The save this session currently writes, as JSON. */
  saveJson(): string;
  /** Starts the sandbox save over; the real save is never touched. */
  resetSandbox(): void;
}

export interface DevToolsDeps {
  readonly hooks: DevHooks;
  readonly settings: Signal<Settings>;
  /** The version label shown in Settings. */
  readonly version: string;
}
