/**
 * The brain's private memory for each dog. The contract's DogState says what a dog shows;
 * a Mind says what it is doing and why. Minds ride along on each DogState record (SimDog),
 * stay JSON-safe, and are never saved: every session starts fresh and calm.
 */
import type { ActionId, DogId, MoodId } from '../dogs/types';
import type { ToyId, WantId } from '../game/ids';
import type { DogState, Vec2, World } from './types';

export type RestPosture = 'sit' | 'lie' | 'nap';

/** What a dog is busy with. Every routine has an overall deadline (`until`) so none can stall. */
export type Routine =
  | { readonly kind: 'idle'; readonly until: number }
  | { readonly kind: 'wander'; readonly goal: Vec2; readonly then: 'sniff' | 'look'; readonly until: number }
  | { readonly kind: 'sniff'; readonly until: number }
  | { readonly kind: 'look'; readonly at: Vec2 | 'player'; readonly until: number }
  | {
      readonly kind: 'rest';
      readonly posture: RestPosture;
      readonly goal: Vec2 | null;
      readonly facing: number | null;
      /** Seconds to stay once settled. */
      readonly hold: number;
      readonly settledAt: number | null;
      readonly until: number;
    }
  | { readonly kind: 'food'; readonly stage: 'go' | 'wait' | 'sniff' | 'eat' | 'hopeful'; readonly stageUntil: number; readonly until: number }
  | { readonly kind: 'water'; readonly stage: 'go' | 'wait' | 'drink'; readonly started: boolean; readonly stageUntil: number; readonly until: number }
  | {
      readonly kind: 'toy';
      readonly toy: ToyId;
      readonly stage: 'chase' | 'pickup' | 'carry' | 'play' | 'drop';
      /** Bring it back to the player (fetch) rather than play alone. */
      readonly toPlayer: boolean;
      /** A distractible dog may stop for a sniff on the way. */
      readonly detour: Vec2 | null;
      readonly stageUntil: number;
      readonly until: number;
    }
  | { readonly kind: 'player'; readonly stage: 'go' | 'stay'; readonly called: boolean; readonly stageUntil: number; readonly until: number }
  | { readonly kind: 'watch'; readonly target: DogId | null; readonly until: number }
  | { readonly kind: 'space'; readonly goal: Vec2; readonly until: number };

/** The posture machine's timing. One-shots and posture phases always run to their end. */
export interface BodyClock {
  /** Sim time the running phase or one-shot ends; 0 when nothing timed is running. */
  readonly until: number;
  /** The logical one-shot being shown (before pack resolution), so completions are known. */
  readonly gesture: ActionId | null;
  /** One-shots waiting their turn, oldest first. */
  readonly queue: readonly ActionId[];
}

export interface Mind {
  readonly routine: Routine;
  readonly body: BodyClock;
  /** Greets once per session; later calls get a sit and a look. */
  readonly greeted: boolean;
  /** Seconds another dog has stayed inside this dog's comfort radius. */
  readonly crowdedFor: number;
  /** Time spent short of one goal without getting closer (someone is in the way). */
  readonly stuck: { readonly goal: Vec2; readonly seconds: number } | null;
  /** Last pet input (start or move), so a lost pointer-up still ends petting. */
  readonly petInputAt: number;
  /** 0..1 how pleasant the current strokes are (slow strokes are best). */
  readonly strokeQuality: number;
  /** A short glance (a tap, a stimulus) that overrides the routine's gaze. */
  readonly glance: { readonly at: Vec2 | 'player'; readonly until: number } | null;
  /** A short-lived mood after a moment (greeting, a proud drop, a polite snub). */
  readonly moodHold: { readonly mood: MoodId; readonly until: number } | null;
  /** A small happy wiggle after a tap, while standing still. */
  readonly wagUntil: number;
  /** Per serving: already ate, already snubbed (reset whenever a bowl is filled). */
  readonly ateServing: boolean;
  readonly snubbedServing: boolean;
  /** Sim time this dog last started moving from still; other dogs may notice. */
  readonly startedMovingAt: number;
  /** The noticeable want last announced, so `want` events fire only on change. */
  readonly shownWant: WantId | null;
}

export interface SimDog extends DogState {
  readonly mind: Mind;
}

export interface SimWorld extends World {
  readonly dogs: Readonly<Record<DogId, SimDog>>;
}

export function freshMind(routine: Routine): Mind {
  return {
    routine,
    body: { until: 0, gesture: null, queue: [] },
    greeted: false,
    crowdedFor: 0,
    stuck: null,
    petInputAt: 0,
    strokeQuality: 0.5,
    glance: null,
    moodHold: null,
    wagUntil: 0,
    ateServing: false,
    snubbedServing: false,
    startedMovingAt: -1,
    shownWant: null,
  };
}

/** Worlds built elsewhere (a dev panel, a test) may lack minds; they start idle and calm. */
export function mindOf(dog: DogState, now: number): Mind {
  const mind = (dog as Partial<SimDog>).mind;
  return mind ?? freshMind({ kind: 'idle', until: now + 1 });
}
