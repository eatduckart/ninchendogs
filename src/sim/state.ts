/**
 * The brain's private memory for each dog. The contract's DogState says what a dog shows;
 * a Mind says what it is doing and why. Minds ride along on each DogState record (SimDog),
 * stay JSON-safe, and are never saved: every session starts fresh and calm.
 */
import type { ActionId, DogId, MoodId } from '../dogs/types';
import type { ToyId, WantId } from '../game/ids';
import type { DogState, LookTarget, Vec2, World } from './types';

export type RestPosture = 'sit' | 'lie' | 'nap';

/** What a dog is busy with. Every routine has an overall deadline (`until`) so none can stall. */
export type Routine =
  | { readonly kind: 'idle'; readonly until: number }
  /** Close-up: a quiet moment here, facing the player. */
  | { readonly kind: 'attend'; readonly until: number }
  | {
      readonly kind: 'wander';
      readonly goal: Vec2;
      readonly then: 'sniff' | 'look';
      readonly until: number;
      /** Turning side-on before looking around beside a close visit. */
      readonly turningForLook?: true;
    }
  | { readonly kind: 'sniff'; readonly until: number }
  /** `then` 'player': turned to watch a toss land; it turns back to the player afterwards. `wake`: gently wake from a nap on tap. */
  | { readonly kind: 'look'; readonly at: Vec2 | 'player'; readonly until: number; readonly then?: 'player'; readonly wake?: true }
  | {
      readonly kind: 'rest';
      readonly posture: RestPosture;
      readonly goal: Vec2 | null;
      readonly facing: number | null;
      /** Seconds to stay once settled. */
      readonly hold: number;
      readonly settledAt: number | null;
      /** touching-nap: this nap is pressed up against the player (narrated once, as it settles). */
      readonly touching?: boolean;
      readonly until: number;
    }
  | {
      readonly kind: 'food';
      readonly stage: 'go' | 'wait' | 'sniff' | 'eat';
      readonly stageUntil: number;
      readonly until: number;
    }
  | {
      readonly kind: 'water';
      readonly stage: 'go' | 'wait' | 'drink';
      readonly started: boolean;
      /** The pour that drew this dog over, until the first sip by any dog responding to it. */
      readonly pouredAt?: number;
      readonly stageUntil: number;
      readonly until: number;
    }
  | {
      readonly kind: 'toy';
      readonly toy: ToyId;
      /** A visit began during the reach. Turn to the player at contact. */
      readonly attend?: true;
      /** Whether this game answers a throw, independent of where the dog takes the toy. */
      readonly tossed?: boolean;
      /** slip: trotting off a little way to play alone; tease: keep-away, toy in mouth. */
      readonly stage: 'chase' | 'pickup' | 'carry' | 'play' | 'drop' | 'slip' | 'tease';
      /** Bring it back to the player (fetch) rather than play alone. */
      readonly toPlayer: boolean;
      /** A distractible dog may stop for a sniff on the way. */
      readonly detour: Vec2 | null;
      /** Waypoints for slip and tease, and the one being walked to. */
      readonly points: readonly Vec2[];
      readonly leg: number;
      /** Keep-away happens at most once per toy game. */
      readonly teased: boolean;
      /**
       * Chasing: sides of the toy (headings from the toy to where the dog would stand) it was held up on
       * its way to; it comes to the toy from another side instead (fetch.ts pickupStand). Absent reads as none.
       */
      readonly blocked?: readonly number[];
      /** Chasing: the side of the toy it is coming to (a heading from the toy), kept while it stays clear. Absent reads as none. */
      readonly side?: number;
      /** Chasing: it reaches for the toy from where it stands (fetch.ts withinStretch), so it turns to it and does not set off again. Absent reads as no. */
      readonly reaching?: boolean;
      readonly stageUntil: number;
      readonly until: number;
    }
  | {
      readonly kind: 'player';
      readonly stage: 'go' | 'stay';
      readonly called: boolean;
      /** lap-rest: already lying up against the player during this stay (narrated once). */
      readonly lapped?: boolean;
      readonly stageUntil: number;
      readonly until: number;
    }
  | {
      readonly kind: 'watch';
      readonly target: DogId | null;
      readonly until: number;
      /** Finishing a look around by turning toward the viewer on the way to a close visitor. */
      readonly viaViewer?: true;
    }
  | { readonly kind: 'space'; readonly goal: Vec2; readonly until: number; readonly facing?: number }
  /** attention-bark: turn to the player, one soft bark and a gesture, then a hopeful wait. */
  | { readonly kind: 'ask'; readonly stage: 'face' | 'wait'; readonly stageUntil: number; readonly until: number }
  /** begging: sit by the player looking up brightly, until fed or the moment passes. */
  | { readonly kind: 'beg'; readonly until: number }
  /** A playful dog bounces at another to invite a game. */
  | { readonly kind: 'invite'; readonly target: DogId; readonly stage: 'go' | 'bounce'; readonly stageUntil: number; readonly until: number }
  /** play-flee: a light run off and a circle back, then a playful look at the inviter. */
  | { readonly kind: 'dodge'; readonly from: DogId; readonly points: readonly Vec2[]; readonly leg: number; readonly stageUntil: number; readonly until: number }
  /** A short bounce back at a dog that invited play. */
  | { readonly kind: 'romp'; readonly with: DogId; readonly until: number }
  /** A shy look at something new: watch from here, come a little closer slowly, pause, sniff. */
  | {
      readonly kind: 'approach';
      readonly at: Vec2;
      readonly goal: Vec2;
      readonly stage: 'watch' | 'near' | 'pause' | 'sniff';
      readonly stageUntil: number;
      readonly until: number;
    };

/** The posture machine's timing. One-shots and posture phases always run to their end. */
export interface BodyClock {
  /** Sim time the running phase or one-shot ends; 0 when nothing timed is running. */
  readonly until: number;
  /** Sim time the running one-shot makes contact (a pickup closing on a toy, a drop letting go); 0 when none is pending. */
  readonly contactAt: number;
  /** The logical one-shot being shown (before pack resolution), so completions are known. */
  readonly gesture: ActionId | null;
  /** One-shots waiting their turn, oldest first. */
  readonly queue: readonly ActionId[];
  /**
   * Seconds the next head-down one-shot (a toy set down, a pickup) has waited for room for its head, with
   * another dog's head or body just ahead (body.ts ROOM_WAIT_S). Absent reads as none.
   */
  readonly roomWait?: number;
  /** The head-down one-shot that roomWait counts for: a wait never carries over to another one-shot. */
  readonly roomWaitFor?: ActionId;
  /** Metres stepped toward the player while turning with a toy. A pickup or drop starts a fresh clock. */
  readonly carryTurnM?: number;
  /**
   * On its way somewhere, how long it has been all but still without a break (body.ts CREEP_MPS), and the
   * step that was last counted: whatever its goal, it shows its idle past a moment, never a gait on the spot.
   */
  readonly slow?: { readonly at: number; readonly seconds: number };
  /**
   * On its way somewhere, where it has been over the last moment (body.ts TREAD_S), sampled every
   * TRAIL_STEP_S (oldest first), with its heading then, and when the last was taken: whatever its goal, a
   * dog that has got no further than a few centimetres in that time, nor turned well round, shows its idle,
   * never a gait treading on the spot.
   */
  readonly trail?: { readonly at: number; readonly points: readonly { readonly pos: Vec2; readonly heading: number }[] };
  /**
   * On its way somewhere, its velocity smoothed over a moment (m/s, x and z), and the step last counted: a
   * dog really getting somewhere (body.ts DRIFT_MOVING_MPS) always shows its gait, never its idle sliding
   * along; one rocking to and fro nets next to nothing.
   */
  readonly drift?: { readonly at: number; readonly vx: number; readonly vz: number };
}

export interface Mind {
  readonly routine: Routine;
  readonly body: BodyClock;
  /** Greets once per session; later calls get a sit and a look. */
  readonly greeted: boolean;
  /** Seconds another dog has stayed inside this dog's comfort radius. */
  readonly crowdedFor: number;
  /**
   * Time spent short of one goal without getting anywhere (someone is in the way): standing still,
   * stepping to and fro within a few centimetres of `from`, where this hold began, or moving about
   * without coming any nearer the goal than `best`, the nearest it has been since. A dog still inside a
   * bowl's circle is short of any goal, however near (navigation cameTo).
   */
  readonly stuck: { readonly goal: Vec2; readonly seconds: number; readonly from: Vec2; readonly best?: number } | null;
  /** Seconds a turn on the spot has been held without a break, because it would swing into another dog's body. */
  readonly turnHeldFor: number;
  /** Seconds it has stood in one place with its back to the viewer, whatever it shows meanwhile, but for a visit to a bowl. Absent reads as none. */
  readonly backTurnedFor?: number;
  /**
   * A turn a lying toy held, now being made where there is room for it (brain.ts TURN_STEP_S): a small step
   * `to` there first, without turning (null once it is there), then round to `face`, the way `round` goes
   * (navigation turnSpot; null once that is the short way). `stay` is the place it was settling short of, if any.
   * Over by `until` (with `over`, not before it is clear of the toys or walks on). Absent reads as none. With `over` there was no room for it, and it turns past the toys where it
   * stands (brain.ts TURN_OVER_S), then steps `to` where none is under it, if one was (found before it set off: `then`); with no way off yet it looks `again` later. `late`: begun only then.
   */
  readonly turnStep?: { readonly to: Vec2 | null; readonly face: Vec2 | 'player' | number; readonly round: number | null; readonly stay: Vec2 | null; readonly until: number; readonly over?: boolean; readonly then?: Vec2 | null; readonly again?: number; readonly late?: boolean } | null;
  /** The place its routine had reached when it began a turn past the toys (turnStep over): stepped off them since, it counts as there still (plan.ts steppedOffAt). */
  readonly offFrom?: { readonly goal: Vec2; readonly during: Routine['kind'] } | null;
  /** A turn past the toys (turnStep over) left it with one under it, and it is not clear of it yet: it does not settle there (brain.ts). */
  readonly overToy?: boolean;
  /** Last pet input (start or move), so a lost pointer-up still ends petting. */
  readonly petInputAt: number;
  /** Set by a close-up entry. Later strokes renew the stay even after the dog has set off. */
  readonly closeUntil?: number;
  /**
   * The game with a toy that a close visit has met, on the way to the toy or with it in its mouth, and whether a throw of
   * the player's began it. Once the toy is in its mouth the mark goes with it to the set-down, where the game counts,
   * whatever the dog does meanwhile (a stay, a step for room, a meal, a call). It ends with the errand if the toy is not
   * taken up. Absent in play no visit has met.
   */
  readonly metGame?: { readonly toy: ToyId; readonly tossed: boolean } | undefined;
  /** During a visit the hand can still be resting by a tucked paw, without another pet. */
  readonly tuckedTouch?: boolean;
  /** The current stroke has counted toward the offer, even if the dog tucks a paw. */
  readonly strokeCounted: boolean;
  /** 0..1 how pleasant the current strokes are (slow strokes are best). */
  readonly strokeQuality: number;
  /** A short glance (a tap, a stimulus) that overrides the routine's gaze. */
  readonly glance: { readonly at: LookTarget; readonly until: number; readonly water?: true } | null;
  /** A short-lived mood after a moment (greeting, a proud drop, a favourite meal). */
  readonly moodHold: { readonly mood: MoodId; readonly until: number } | null;
  /** A small happy wiggle after a tap or favourite meal, while standing still. */
  readonly wagUntil: number;
  /** Per serving: already ate (reset whenever a bowl is filled). */
  readonly ateServing: boolean;
  /** A serving arrived while this dog was engaged (greeting, petted, carrying, dodging); revisit once free. */
  readonly pendingServing: boolean;
  /** Sim time this dog last started moving from still; other dogs may notice. */
  readonly startedMovingAt: number;
  /** The noticeable want last announced, so `want` events fire only on change. */
  readonly shownWant: WantId | null;
  /** Sim time the player last reached out to this dog (a call, tap or stroke, a toss for it, food it came for). */
  readonly attendedAt: number;
  /** attention-bark: when the last one was (-1 for never) and how many went unanswered since. */
  readonly askedAt: number;
  readonly asks: number;
  /** When this dog last invited another to play (-1 for never). */
  readonly invitedAt: number;
  /** The play invitation this dog last answered, so it answers each one once. */
  readonly answered: string | null;
  /** paw-grumble: when the last grumble was (-1 for never); the paw stays tucked a moment after it. */
  readonly pawGrumbledAt: number;
  /** Toys this dog has seen this session (from the start, the ones lying out); one it has not is something new. */
  readonly seenToys: readonly ToyId[];
  /** Floor spots the player has pointed this dog to this session; a tap near none of them is something new. */
  readonly seenSpots: readonly Vec2[];
  /** Shy moments this session (gate G1's proposed reading); a dog is shy only the first few times. */
  readonly shyMoments: number;
  /**
   * Watching a toss it is not fetching (intents noticeStimuli): until `until` (a little after the toy
   * lands and it has turned back to the player) it stays where it is, facing the room, its head on the
   * toy while it can see it with a turn of its head and on the player otherwise (brain watchToss).
   * With `after`, it was busy with something of its own at the toss (its own toy, a meal, a drink, a
   * call): that goes on as it was, and only if it ends before `until` does it watch from there rather
   * than set off on something new. Absent reads as none.
   */
  readonly tossWatch?: { readonly toy: ToyId; readonly until: number; readonly after?: boolean } | null;
  /**
   * Nosing a toy aside that lies in its way (world.ts starts it, brain.ts carries it out): it steps up
   * to the toy lying at `at` until its grip is just short of it ('approach'), then lowers its nose to it
   * with its pickup reach-down ('push'), and the toy moves on from its nose at the clip's contact
   * (toyBodies nudgeFlight). `way` is the way it was trying to go; `kind` and `routineUntil` the routine
   * it began in (a new routine lets the approach be); `until` when an approach held up gives way. After
   * that ('done'), it leaves that toy be until `until`. Absent reads as none.
   */
  readonly nudge?: {
    readonly toy: ToyId;
    readonly stage: 'approach' | 'push' | 'done';
    readonly at: Vec2;
    readonly way: number;
    readonly kind: Routine['kind'];
    readonly routineUntil: number;
    readonly until: number;
  } | null;
  /**
   * This way to a bowl (plan.ts goingToBowl; `trip` tells one from another by its routine's end): the seconds
   * since it last really walked on, from `at`, and the seconds it has walked round toys in all (world.ts
   * tripOn). Nothing from before the trip counts. Absent reads as none.
   */
  readonly bowlTrip?: { readonly trip: number; readonly at: Vec2; readonly seconds: number; readonly round: number };
  /**
   * Going to a bowl, the toys lying in its way that it is stepping past, held up by them on this
   * trip however it tried: they no longer hold it until it is clear of them, so it goes on in one walk rather than stopping again every few centimetres (world.ts stepsPast). Absent reads as none.
   */
  readonly past?: readonly ToyId[];
  /**
   * The toys it has lowered its nose to in this routine (told by its `kind` and `until`), and where each lay:
   * one still lying there did not move, and is let be until the routine ends. Absent reads as none.
   */
  readonly nosed?: { readonly kind: Routine['kind']; readonly routineUntil: number; readonly toys: readonly { readonly toy: ToyId; readonly at: Vec2 }[] } | null;
  /**
   * A toy it has just set down: it never noses that toy aside until it has stepped about a body length
   * from `at` or `until` has passed (world.ts), so it never pushes away what it has just let go of
   * (the toy is still a body it walks round). Absent reads as none.
   */
  readonly setDown?: { readonly toy: ToyId; readonly at: Vec2; readonly until: number } | null;
  /**
   * A toy the player tossed while this dog was busy with its own toy or starting a meal, and
   * no other dog went for it: it goes after this one next, as soon as it is free,
   * if the toy is still lying out and no other dog is after it (brain.ts). Absent reads as none.
   */
  readonly nextToy?: ToyId | null;
  /**
   * On its way somewhere and still within a few centimetres of `at` for `seconds` (stepping to and fro,
   * or turning one way and back, on the spot): the body stands still past a moment (body.ts TREAD_S),
   * never treading on the spot. Absent reads as none.
   */
  readonly onSpot?: { readonly at: Vec2; readonly seconds: number } | null;
  /**
   * The way round to a firm goal it was held up short of, or round toys to a bowl (navigation wayRound): where to head first
   * (`at`) on the way to `goal`, worked out afresh once `until` has passed. Absent reads as none.
   */
  readonly via?: { readonly goal: Vec2; readonly at: Vec2; readonly until: number } | null;
  /**
   * Seconds it has been held up (short of its goal, or in a turn on the spot) right up against another
   * dog, heads included (brain.ts PRESS_M). Absent reads as none.
   */
  readonly pressedFor?: number;
  /**
   * Giving way to another dog it was pressed up against (brain.ts): a short, calm step to `to`, made
   * without turning, from `since` until `until`. Until `keep`, the goal it was pressing toward (`goal`)
   * counts as reached where it is (plan reached), and a turn it was waiting to make (`turn`) is let be
   * (`from`: where its last step for that began; `rest`: with no further step to take, it waits quietly until then).
   * Absent reads as none.
   */
  readonly giveWay?: { readonly goal: Vec2 | null; readonly to: Vec2; readonly since: number; readonly until: number; readonly keep: number; readonly turn: boolean; readonly from?: Vec2; readonly rest?: number } | null;
}

export interface SimDog extends DogState {
  readonly mind: Mind;
}

export interface SimWorld extends World {
  readonly dogs: Readonly<Record<DogId, SimDog>>;
}

export function freshMind(routine: Routine, seenToys: readonly ToyId[] = []): Mind {
  return {
    routine,
    body: { until: 0, contactAt: 0, gesture: null, queue: [] },
    greeted: false,
    crowdedFor: 0,
    stuck: null,
    turnHeldFor: 0,
    petInputAt: 0,
    strokeCounted: false,
    strokeQuality: 0.5,
    glance: null,
    moodHold: null,
    wagUntil: 0,
    ateServing: false,
    pendingServing: false,
    startedMovingAt: -1,
    shownWant: null,
    attendedAt: 0,
    askedAt: -1,
    asks: 0,
    invitedAt: -1,
    answered: null,
    pawGrumbledAt: -1,
    seenToys,
    seenSpots: [],
    shyMoments: 0,
    tossWatch: null,
    setDown: null,
    nudge: null,
  };
}

/** Worlds built elsewhere (a dev panel, a test) may lack minds; they start idle and calm. */
export function mindOf(dog: DogState, now: number): Mind {
  const mind = (dog as Partial<SimDog>).mind;
  return mind ?? freshMind({ kind: 'idle', until: now + 1 }, dog.holding ? [dog.holding] : []);
}
