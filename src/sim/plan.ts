/**
 * Shared pieces for routine planners. A planner reads the dog as it was at the start of the
 * step, writes its decisions into a Draft (this dog's next memory) and the step's Scratch
 * (bowls, toys, events), and returns the Desire the posture machine should work toward.
 * Drafts and Scratch are local to one step; stepWorld still returns fresh immutable records.
 */
import type { ActionId, DogId, DogPack } from '../dogs/types';
import type { SpotId, ToyId } from '../game/ids';
import type { HomeLayout } from '../scenes/home/layout';
import type { BodyClock, Mind, Routine, SimDog } from './state';
import type { Desire, Gait } from './body';
import { clearance, FOOTPRINT_GAP_M, type Footprint } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { ALIGN_M, ALIGN_RAD, arrived, mealPoint, reachablePoint, settlePoint, standOff, type Neighbour, STEP_OFF_ON_M } from './navigation';
import type { BowlState, DogState, Posture, SimEvent, ToyState, Vec2 } from './types';
import type { Wants } from './wants';

export interface Draft {
  routine: Routine;
  wants: Wants;
  attentive: number;
  rng: number;
  body: BodyClock;
  greeted: boolean;
  moodHold: Mind['moodHold'];
  wagUntil: number;
  ateServing: boolean;
  holding: ToyId | null;
  /** Mind.heldGame, as it will be. */
  heldGame?: boolean | undefined;
}

/** World-level state shared by every dog during one step. */
export interface Scratch {
  bowls: BowlState;
  toys: Partial<Record<ToyId, ToyState>>;
  readonly events: SimEvent[];
  playerCare?: number;
  readonly playerCareKinds?: Extract<SimEvent, { kind: 'care' }>[];
  /** A single pour can bring several dogs to the bowl in turn. */
  completedPour?: number;
  /** Only one dog eats (or drinks) at a time; the others wait nearby. */
  eater: DogId | null;
  drinker: DogId | null;
}

export interface PlanEnv {
  /** This dog at the start of the step. */
  readonly dog: SimDog;
  readonly pack: DogPack;
  readonly layout: HomeLayout;
  /** Sim time at the end of this step. */
  readonly now: number;
  /** Roster position and size, for side-by-side places in front of the player. */
  readonly index: number;
  readonly count: number;
  readonly others: readonly SimDog[];
  /** Another dog's navigation radius, from its pack. */
  readonly radiusOf: (id: DogId) => number;
  /** The other dogs' bodies as this dog keeps clear of them (with their heads as drawn, footprint.ts headSpace); none when absent. */
  readonly bodies?: readonly Neighbour[];
  readonly scratch: Scratch;
}

export const still = (posture: Posture, loop: ActionId = 'idle', face: Desire['face'] = null, lookAt: Desire['lookAt'] = null): Desire =>
  ({ posture, goal: null, gait: 'walk', face, loop, lookAt });

/** With `align`, the goal is a final pose reached exactly (see Desire.align). */
export const travel = (
  goal: Vec2,
  gait: Gait,
  face: Desire['face'],
  posture: Posture = 'stand',
  lookAt: Desire['lookAt'] = null,
  loop: ActionId = 'idle',
  align = false,
): Desire => (align ? { posture, goal, gait, face, loop, lookAt, align } : { posture, goal, gait, face, loop, lookAt });

/** Past this, a dog blocked short of a loose goal (a place to sit, a spot to walk to) settles where it is. */
const STUCK_S = 1.5;
/** Past this, a dog blocked from a bowl or a toy gives up politely and does something else. */
export const GIVE_UP_S = 4;

/** Seconds this dog has been held up short of this particular goal. */
export const stuckTime = (dog: SimDog, goal: Vec2): number => {
  const s = dog.mind.stuck;
  return s && distance(s.goal, goal) < 0.05 ? s.seconds : 0;
};

/** Arrived, or close and blocked by another dog long enough that here will do, or it gave way to another dog on its way (gaveWayAt), or stepped off a toy there (steppedOffAt). */
export const reached = (dog: SimDog, goal: Vec2): boolean =>
  arrived(dog.pos, goal) || (stuckTime(dog, goal) > STUCK_S && distance(dog.pos, goal) < 0.6) || gaveWayAt(dog, goal) || steppedOffAt(dog, goal);

/** Giving way counts as having got there (gaveWayAt) only this close to the goal: further off, it goes on once the step back is over. */
export const GAVE_WAY_NEAR_M = 0.6;

/** It gave way to another dog it was pressed up against close to `goal` on its way there (Mind.giveWay): here will do. */
export const gaveWayAt = (dog: SimDog, goal: Vec2): boolean => {
  const g = dog.mind.giveWay?.goal;
  return !!g && distance(g, goal) < 0.05 && distance(dog.pos, goal) < GAVE_WAY_NEAR_M;
};

/** It was at `goal` already when it turned past a toy there and stepped off it (Mind.offFrom): here will do, rather than back over the toy. (A call ends that: it comes, intents.ts.) */
export const steppedOffAt = (dog: SimDog, goal: Vec2): boolean => {
  const from = dog.mind.offFrom;
  return !!from && from.during === dog.mind.routine.kind && distance(from.goal, goal) < 0.05 && distance(dog.pos, goal) < GAVE_WAY_NEAR_M + STEP_OFF_ON_M;
};

export const near = (a: Vec2, b: Vec2, metres: number): boolean => distance(a, b) < metres;

/** A dog is right by another with its head space (footprint.ts headSpace: heads as drawn) this close to the other's. */
export const PRESS_M = FOOTPRINT_GAP_M + 0.03;
/** How far a dog steps to give way to another (Mind.giveWay). */
export const GIVE_STEP_M = 0.1;

/** Whether it let a turn be here (Mind.giveWay) for another dog, one of `bodies`, that is still right by it. */
export const turnLetBe = (dog: SimDog, giveWay: Mind['giveWay'], self: Footprint, bodies: readonly Neighbour[]): boolean =>
  giveWay?.turn === true && distance(dog.pos, giveWay.to) < 2 * GIVE_STEP_M &&
  bodies.some((n) => clearance({ pos: dog.pos, heading: dog.heading, footprint: self }, n) < PRESS_M);

/** Ends the routine; the brain draws the next one on the following step. */
export const finish = (d: Draft, now: number): void => {
  d.routine = { kind: 'idle', until: now };
};

/** The posture a dog is settling into: a dog already rising counts as standing. */
export const stablePosture = (dog: DogState): Posture => (dog.posturePhase === 'exit' ? 'stand' : dog.posture);

export const emit = (env: PlanEnv, event: SimEvent): void => {
  env.scratch.events.push(event);
};

/** Every care event earns progress. Only a completed player action advances the optional offer. */
export function recordCare(scratch: Scratch, dog: DogId, what: Extract<SimEvent, { kind: 'care' }>['what'], playerStarted: boolean): void {
  const event = { kind: 'care', dog, what } as const;
  scratch.events.push(event);
  if (!playerStarted) return;
  scratch.playerCare = (scratch.playerCare ?? 0) + 1;
  scratch.playerCareKinds?.push(event);
}

/** A point `metres` from `from` toward `to`. */
export function toward(from: Vec2, to: Vec2, metres: number): Vec2 {
  const d = distance(from, to);
  if (d < 1e-6) return from;
  return { x: from.x + ((to.x - from.x) / d) * metres, z: from.z + ((to.z - from.z) / d) * metres };
}

/**
 * Side-by-side places just in front of the player, one per dog in roster order, where a dog can
 * walk. The layout keeps the bowls' and the basket's places clear of them (places.test.ts).
 */
export function playerSlot(env: PlanEnv): Vec2 {
  return inFrontOfPlayer(env.layout, env.pack.radius, env.index, env.count);
}

export function inFrontOfPlayer(layout: HomeLayout, radius: number, index: number, count: number): Vec2 {
  let byKey = SLOTS.get(layout);
  if (!byKey) SLOTS.set(layout, (byKey = new Map()));
  const key = `${radius}|${index}|${count}`;
  const known = byKey.get(key);
  if (known) return known;
  const spread = (index - (count - 1) / 2) * 0.5;
  const slot = reachablePoint({ x: layout.player.x + spread, z: layout.player.z - 0.34 }, radius, layout);
  byKey.set(key, slot);
  return slot;
}

/** Each layout's places at the player's feet, worked out once (they depend only on the layout, the radius and the roster place). */
const SLOTS = new WeakMap<HomeLayout, Map<string, Vec2>>();

/**
 * How far beyond the player's place the viewer (the camera) stands, near enough: every framing of the
 * home camera stands toward +z, square to the back wall, about 3 m (close) to 7 m (wide) beyond it
 * (scenes/home/camera.ts; facing.test.ts holds it there).
 */
export const VIEWER_BEYOND_M = 3;

/**
 * Out toward the viewer, beyond the player's place. A dog that sits in a playerSlot to look up at the
 * player faces this point, out of the screen, rather than across it at the player's place just ahead:
 * the audits found a begging dog there turned about 40 degrees from the camera, its head held at the
 * edge of its sideways turn and at the top of its reach to look at the viewer.
 */
export const viewerPoint = (layout: HomeLayout): Vec2 => ({ x: layout.player.x, z: layout.player.z + VIEWER_BEYOND_M });

/**
 * Right up against the player, one place per dog in roster order, where a dog can walk, and far
 * enough apart that two dogs there never crowd each other: for a paws-up lean, a lap, or a nap
 * pressed against them. The layout keeps the bowls' and the basket's places clear of them
 * (places.test.ts).
 */
export function besidePlayer(layout: HomeLayout, pack: Pick<DogPack, 'radius'>, index: number, count: number): Vec2 {
  const spread = (index - (count - 1) / 2) * 0.7;
  return reachablePoint({ x: layout.player.x + spread, z: layout.player.z - pack.radius * 1.05 }, pack.radius, layout);
}

/** On its way to a bowl. */
export const goingToBowl = (r: Routine): boolean => (r.kind === 'food' || r.kind === 'water') && r.stage === 'go';

/** The bowl a food or water routine is about. */
export const bowlOf = (r: Routine, layout: HomeLayout): HomeLayout['spots']['food-bowl'] | null =>
  (r.kind === 'food' ? layout.spots['food-bowl'] : r.kind === 'water' ? layout.spots['water-bowl'] : null) ?? null;

/** Waiting its turn at a bowl. */
export const waitsAtBowl = (r: Routine): boolean => (r.kind === 'food' || r.kind === 'water') && r.stage === 'wait';

/** Nearer the bowl than this, a dog waiting its turn is in the way of the one whose turn it is. */
const IN_WAY_M = 0.85;

/** Waiting its turn at a bowl, still in the way there. Toys near its way never have it settle here (brain.ts settlesShort): it goes on to its own place. */
export const waitsInWay = (r: Routine, pos: Vec2, layout: HomeLayout): boolean => {
  const bowl = waitsAtBowl(r) ? bowlOf(r, layout) : null;
  return bowl !== null && distance(pos, bowl) < IN_WAY_M;
};

/** Long enough to cross the room twice; past this a routine gives up quietly. */
export const TRAVEL_S = 20;

export const startFood = (now: number): Routine => ({ kind: 'food', stage: 'go', stageUntil: 0, until: now + TRAVEL_S + 30 });
export const startWater = (now: number, source: 'pour' | 'self' = 'self'): Routine =>
  ({ kind: 'water', pouredAt: source === 'pour' ? now : undefined, stage: 'go', started: false, stageUntil: 0, until: now + TRAVEL_S + 10 });
export const startPlayer = (now: number, called: boolean): Routine =>
  ({ kind: 'player', stage: 'go', called, stageUntil: 0, until: now + TRAVEL_S + 12 });
export const startToy = (now: number, toy: ToyId, toPlayer: boolean, detour: Vec2 | null, source: 'toss' | 'self' = 'self'): Routine =>
  ({ kind: 'toy', toy, tossed: source === 'toss', stage: 'chase', toPlayer, detour, points: [], leg: 0, teased: false, stageUntil: 0, until: now + TRAVEL_S + 25 });
/** A look at `at` for `seconds`; with `then` 'player', it turns back to look at the player afterwards (TURN_BACK_S). */
export const startLook = (now: number, at: Vec2 | 'player', seconds: number, then?: 'player'): Routine =>
  ({ kind: 'look', at, until: now + seconds, ...(then ? { then } : {}) });
/** How long a dog that turned to watch a toss looks back at the player afterwards. */
export const TURN_BACK_S = 2;

/**
 * A dog watches something with a turn of its head only while it lies within this of the way its
 * body faces: well inside the look-at's own 60 degrees (engine/look.ts), so watching never holds the
 * head at the edge of its turn, half away from what it watches. Beyond it a dog turns its body first,
 * or does not watch.
 */
export const WATCH_YAW_RAD = (50 * Math.PI) / 180;

/** Whether `at` lies where this dog can watch it with a turn of its head (WATCH_YAW_RAD). */
export const withinWatch = (dog: Pick<DogState, 'pos' | 'heading'>, at: Vec2): boolean =>
  distance(dog.pos, at) < 0.05 || Math.abs(angleDelta(dog.heading, headingTo(dog.pos, at))) <= WATCH_YAW_RAD;

export interface BowlPlaces {
  readonly spot: Vec2;
  /** Where the dog stands to reach the bowl: its meal pose when the pack has one, else `approach`. */
  readonly at: Vec2;
  /** Just outside the bowl's circle, where a dog walks to before gliding in to a meal pose. */
  readonly approach: Vec2;
  /** `at` is a meal pose, reached exactly and squarely (the pack has a meal fit). */
  readonly align: boolean;
  /** Where a dog waits its turn, a body length back toward the room. */
  readonly wait: Vec2;
  readonly face: number;
}

/**
 * How far behind the bowl's stand point a dog waits its turn: a clear gap plus the reach of both
 * bodies (nose or tail sits about one and a half radii from a dog's centre), so the waiting dog's
 * head never reaches the dog at the bowl.
 */
const WAIT_GAP_M = 0.15;
const BODY_REACH = 1.5;

/** Where a dog coming from `from` stands to eat or drink at a bowl. */
const bowlStand = (layout: HomeLayout, pack: DogPack, id: Extract<SpotId, 'food-bowl' | 'water-bowl'>, from: Vec2): Vec2 =>
  pack.meal ? mealPoint(layout, layout.spots[id], pack.meal.reachM, from) : standOff(layout, layout.spots[id], pack.radius, from);

/** Whether another dog sits or lies where `dog` would stand to drink, not there for the water itself. */
export const settledAtWater = (dog: SimDog, pack: DogPack, layout: HomeLayout, others: readonly SimDog[], radiusOf: (id: DogId) => number): boolean => {
  const at = bowlStand(layout, pack, 'water-bowl', dog.pos);
  return others.some((o) => o.mind.routine.kind !== 'water' && stablePosture(o) !== 'stand' && distance(o.pos, at) < pack.radius + radiusOf(o.id));
};

export function bowlPlaces(env: PlanEnv, id: Extract<SpotId, 'food-bowl' | 'water-bowl'>): BowlPlaces {
  const { layout, pack, dog } = env;
  const spot = layout.spots[id];
  const approach = standOff(layout, spot, pack.radius, dog.pos);
  const at = bowlStand(layout, pack, id, dog.pos);
  const centre = { x: (layout.floor.minX + layout.floor.maxX) / 2, z: (layout.floor.minZ + layout.floor.maxZ) / 2 };
  const widest = Math.max(pack.radius, ...env.others.map((other) => env.radiusOf(other.id)));
  const clearance = WAIT_GAP_M + BODY_REACH * (pack.radius + widest);
  const wait = settlePoint(toward(at, centre, clearance), pack.radius, layout);
  return { spot, at, approach, align: pack.meal !== undefined, wait, face: headingTo(at, spot) };
}

/** At the bowl's stand point: exactly there and square to the bowl for a meal pose, else arrived. */
export const atBowl = (dog: Vec2Heading, place: BowlPlaces): boolean =>
  place.align
    ? distance(dog.pos, place.at) <= ALIGN_M && Math.abs(angleDelta(dog.heading, place.face)) <= ALIGN_RAD
    : arrived(dog.pos, place.at);

interface Vec2Heading { readonly pos: Vec2; readonly heading: number }

/** On the bowl's stand point, whichever way the dog faces: exactly there for a meal pose, else arrived. */
export const onBowlPlace = (pos: Vec2, place: BowlPlaces): boolean => (place.align ? distance(pos, place.at) <= ALIGN_M : arrived(pos, place.at));

/**
 * Standing at the bowl showing `loop`: for a meal pose the stand point stays the goal, so the body
 * keeps the pose exact; otherwise the dog simply stands where it is, as it always has.
 */
export const atBowlStill = (place: BowlPlaces, loop: ActionId, lookAt: Desire['lookAt']): Desire =>
  place.align ? travel(place.at, 'walk', place.face, 'stand', lookAt, loop, true) : still('stand', loop, place.face, lookAt);
