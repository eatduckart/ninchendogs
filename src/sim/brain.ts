/**
 * DogBrain: one brain for every dog pack. Each step it lets wants rise, keeps petting and
 * crowding honest, answers play invitations, picks or continues a routine, hands the routine's
 * Desire to the posture machine, and derives mood and gaze. Behaviour differs between dogs only
 * through the pack's personality, preferences, habits, want rates and clip timings: no dog id is
 * ever consulted.
 */
import { resolveAction, type DogPack } from '../dogs/types';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { faceHeading, gestureSeconds, queueGesture, stepBody, type Desire } from './body';
import { mouthPoint, REACH_FACE_TOLERANCE, toyContact } from './fetch';
import { answerInvite, askReady, startAsk } from './habits';
import { clearance, closestPair, footprint, gripReach, HEAD_DOWN, headReach, headSpace, passingSpace, pawsOf, withHead } from './footprint';
import { ahead, angleDelta, distance, forwardOf, headingTo } from './math';
import { deriveMood } from './mood';
import {
  ALIGN_M, ALIGN_RAD, arrived, cameTo, clearLine, footprintsAllow, hopEnd, isFree, propExit, rims, ROUND_RAD, settlePoint, steer, stepOff, stepStraight, sweepClear, turnClear, turnSpot, wayRound, type Neighbour,
} from './navigation';
import { bowlPlaces, finish, GIVE_STEP_M, GIVE_UP_S, goingToBowl, onBowlPlace, PRESS_M, reached, steppedOffAt, stablePosture, startLook, startToy, still, toward, travel, TURN_BACK_S, turnLetBe, viewerPoint, waitsAtBowl, waitsInWay, withinWatch, type Draft, type PlanEnv, type Scratch } from './plan';
import { planRoutine } from './plans';
import { fetchOdds } from './practice';
import { chooseRoutine, restPlace, sitsDuringVisit, spaceGoal, wanderPoint } from './routines';
import type { Mind, Routine, SimDog } from './state';
import { floorMotion, lyingToys, TOY_SIZE_M } from './tossPath';
import { noseMeets, nudgeFlight, nudgeNoseGap, restingToyBodies } from './toyBodies';
import { nextRandom } from './rng';
import { SIM_DT, type LookTarget, type SimContext, type Vec2 } from './types';
import type { ToyId } from '../game/ids';
import { easeWant, noticeableWant, riseWants } from './wants';

export interface BrainContext {
  readonly pack: DogPack;
  readonly layout: HomeLayout;
  /** Sim time at the end of this step. */
  readonly now: number;
  readonly index: number;
  readonly count: number;
  /** The other dogs at their latest state this step. */
  readonly others: readonly SimDog[];
  readonly neighbours: readonly Neighbour[];
  readonly scratch: Scratch;
  /** Gate G1's shy and mischievous moments (SimContext.newMoods). */
  readonly newMoods: boolean;
  readonly features?: SimContext['features'];
}

/** A dog leaves a toy it has just set down where it is (never noses it aside) at most this long (Mind.setDown). */
const SET_DOWN_S = 2;
/** Petting ends by itself this long after the last stroke, in case a pointer-up is lost. */
const PET_TIMEOUT_S = 2.5;
const PET_BOOST_PER_S = 0.08;
const PET_ATTENTION_EASE = 0.1;
/** The care boost eases back toward zero with this time constant (never below zero). */
const ATTENTIVE_EASE_S = 75;
/** Another dog this long inside the comfort radius means it is time to step away calmly. */
const CROWD_S = 2;
const GIVE_SPACE_S = 10;
/** Idle gaze duty cycle: a few seconds of looking, then a long quiet break. */
const GAZE_CYCLE_S = 18;
const GAZE_ON_S = 5;
/** Faster than this counts as moving, for "the other dog started moving". */
const MOVING_MPS = 0.02;
/**
 * Short of its goal and never further than this from where it was held up, a dog is still held up
 * however it steps (to and fro, or round in a small loop), so the routine's give-up still comes.
 */
const HOLD_M = 0.05;
/** Past this, any hold short of a goal ends the routine: a little after a routine's own give-up (GIVE_UP_S), which comes first. */
const HELD_S = GIVE_UP_S + 1;
/** The same goal, for counting a hold (as in stuckTime). */
const SAME_GOAL_M = 0.05;

/** Held up this long on its way to a firm goal (Desire.firm), a dog takes the way round what holds it (navigation wayRound)... */
const ROUND_AFTER_HELD_S = 0.25;
/** ...worked out afresh this often while it lasts. */
const ROUND_EVERY_S = 0.25;
/** A toy lying this near a dog's straight way to a bowl is one it would steer aside for. */
const NEAR_WAY_M = 0.5;
/** This near the bowl it goes straight on as ever: a way worked out over so short a step would only rock it to and fro. */
const LAST_STEP_M = 0.2;
/** Walking round toys is no hold, however far round, for this long in all (Mind.bowlTrip). */
const ROUND_MOST_S = 15;

/**
 * Held up (short of its goal, on one spot on its way, or in a turn on the spot) with its head space right by
 * another dog's (plan.ts PRESS_M), a dog is pressed up against it. After this long so, on its way
 * somewhere, it takes the way round the other dog (navigation wayRound)...
 */
const PRESS_ROUND_S = 0.25;
/**
 * ...and after this long still pressed up against it, it gives way (Mind.giveWay): a short, calm step
 * back (or on, with the other dog behind it), made without turning, and it lets be where it was going
 * (here will do, plan reached) or the turn it was waiting to make. Never held there long, its nose to the other dog.
 */
const PRESS_S = 0.5;
/** Another dog pressed up against this one this long while this one stands about (nowhere to be): it steps aside for it. */
const MAKE_ROOM_S = 0.25;
/** The longest its step to give way takes (plan.ts GIVE_STEP_M). */
const GIVE_STEP_S = 1;
/** How long, after giving way, the goal or turn it let be stays let be. */
const GIVE_KEEP_S = 3;

/**
 * Where a dog pressed up against another (brain PRESS_M) steps to give way: GIVE_STEP_M straight back
 * when the other dog is ahead of it, straight on when the other is behind, whichever leaves the more
 * room when it is alongside; null when neither step leaves any more room (it stays where it is).
 */
function giveWayStep(dog: SimDog, self: Neighbour['footprint'], c: BrainContext): Vec2 | null {
  const f = forwardOf(dog.heading);
  let best: Vec2 | null = null, room = -Infinity;
  const roomAt = (p: Vec2): number => Math.min(...c.neighbours.filter((n) => n.dog).map((n) => clearance({ pos: p, heading: dog.heading, footprint: self }, n)));
  const now = roomAt(dog.pos);
  for (const sign of [-1, 1]) {
    const to = settlePoint({ x: dog.pos.x + sign * f.x * GIVE_STEP_M, z: dog.pos.z + sign * f.z * GIVE_STEP_M }, c.pack.radius, c.layout);
    if (distance(to, dog.pos) < GIVE_STEP_M * 0.5) continue;
    const r = roomAt(to);
    if (r > room) { room = r; best = to; }
  }
  return best && room >= now + 0.01 ? best : null;
}

/**
 * A turn on the spot a lying toy has held this long, for a dog that is stroked, is with the player or has its back
 * to the viewer: it makes the turn where there is room for it (navigation turnSpot, Mind.turnStep). That comes
 * before nosing the toy aside (toyBodies TOY_NUDGE_S), and is looked for again this often while the turn is held.
 */
const TURN_STEP_S = 0.5;
/** During a close visit, with either dog, it looks sooner: both are seen from near. */
const VISIT_STEP_S = 0.25;
/** The longest that step and turn take. */
const TURN_STEP_MAX_S = 5;
/**
 * Its back to the viewer and its turn held this long by a lying toy, with no room to be found for it, a dog turns past the toy (the owner, 2026-12-25).
 * After the toy could have been nosed aside (toyBodies TOY_NUDGE_S), so that still comes first; and looked for again every TURN_STEP_S.
 */
const TURN_OVER_S = 0.8;
/** In a close visit, held this long: a dog never spends the visit with its back to the player for a toy beside it. */
const VISIT_OVER_S = 1.8;
/** A turn shorter than this is not begun for it: well over TURNED_RAD, where it would be over at once. */
const TURN_OVER_MIN_RAD = 0.35;
/** Held part-way through it, or round with no way off yet, the dog looks this often for a step off the toy from there (offToys). */
const TURN_OVER_HELD_S = 0.25;
/** It is over once the dog faces this near the way it turns to (as near as body.ts counts as facing it). */
const TURNED_RAD = 0.2;

/** Whether a close visit is on, with this dog or with another (a step for room, a sip or a mouthful is part of it). */
const visitOn = (dog: SimDog, c: BrainContext): boolean =>
  (dog.mind.closeUntil ?? 0) > c.now || c.others.some((o) => (o.mind.closeUntil ?? 0) > c.now);

/** Where a dog whose turn to `face` a lying toy holds can make it, and which way round (navigation turnSpot); null when it cannot. */
function turnRoom(dog: SimDog, face: NonNullable<Desire['face']>, c: BrainContext): { readonly to: Vec2 | null; readonly round: number } | null {
  const { pack, layout } = c, holding = dog.holding !== null, toys = restingToyBodies(c.scratch.toys, null);
  if (toys.length === 0) return null;
  const self = withHead(pack, holding, HEAD_DOWN.has(dog.action)), drawn = passingSpace(pack, holding, false);
  // (Still inside a bowl's circle after its meal, it backs straight out first.)
  const out = pack.meal ? propExit(dog.pos, pack.radius, layout) : null;
  return turnSpot(dog.pos, dog.heading, (at) => faceHeading(face, at, layout.player) ?? dog.heading,
    self, { front: pawsOf(self).front, rear: drawn.rear, halfWidth: drawn.halfWidth }, toys, c.neighbours.filter((n) => !n.toy), pack, layout, out, dog.mind.routine.kind === 'attend');
}

/** The toys lying about, or about to where they come down, as bodies of their own size (restingToyBodies has them all as large as the longest). */
const ownSize = (c: BrainContext, except: ToyId | null = null): Neighbour[] =>
  lyingToys(c.scratch.toys, except).map((t) => ({ pos: t.pos, radius: 0, heading: 0, footprint: { front: 0, rear: 0, halfWidth: t.reach }, toy: true }));

/** A dog's paws, body and hind end as drawn, tail and all; its raised head passes over low things. */
function drawnBody(pack: DogPack, holding: boolean, self: Neighbour['footprint']): Neighbour['footprint'] {
  const drawn = passingSpace(pack, holding, false);
  return { front: pawsOf(self).front, rear: drawn.rear, halfWidth: drawn.halfWidth };
}

/** The toy a dog is after in its game. */
const fetching = (dog: SimDog): ToyId | null => (dog.mind.routine.kind === 'toy' ? dog.mind.routine.toy : null);

/**
 * Where a dog facing `heading` steps to so that no toy is under its paws or body: 'clear' when none is, null when it cannot (navigation stepOff).
 * The toy it is `after` does not count, as it means to stand right by that one; it does not walk over it either.
 */
function offToys(pos: Vec2, heading: number, holding: boolean, low: boolean, after: ToyId | null, c: BrainContext): Vec2 | 'clear' | null {
  const toys = ownSize(c, after), under = pawsOf(footprint(c.pack, holding)), self = withHead(c.pack, holding, low);
  if (toys.every((n) => clearance({ pos, heading, footprint: under }, n) >= 0)) return 'clear';
  return stepOff(pos, heading, self, under, drawnBody(c.pack, holding, self), toys, ownSize(c), c.neighbours.filter((n) => !n.toy), c.pack, c.layout);
}

/** Whether a toy lies under its paws or body. */
const overAToy = (dog: SimDog, holding: boolean, c: BrainContext): boolean => {
  const at = { pos: dog.pos, heading: dog.heading, footprint: pawsOf(footprint(c.pack, holding)) };
  return ownSize(c).some((n) => clearance(at, n) < 0);
};

/** Headings it may come round to instead, off facing the viewer, when it would end over a toy facing the way it wants to. */
const PAST_TOYS_RAD = [0, 25, -25, 50, -50, 75, -75].map((deg) => (deg * Math.PI) / 180);

/** Whether nothing holds its first step toward `to`, the heading kept: so it does not tread on the spot against another dog. */
const canSetOff = (dog: SimDog, to: Vec2, holding: boolean, c: BrainContext): boolean =>
  stepStraight(dog.pos, dog.heading, to, c.pack.walkSpeed, c.pack.radius, c.neighbours.filter((n) => !n.toy), c.layout, SIM_DT, withHead(c.pack, holding, HEAD_DOWN.has(dog.action))).speed > 0;

/** The nearest heading, up to side-on to the viewer, that a dog can turn to and then has a way off the toy under it; null with none. */
function headingOff(dog: SimDog, holding: boolean, c: BrainContext): number | null {
  const others = c.neighbours.filter((n) => !n.toy), self = withHead(c.pack, holding, HEAD_DOWN.has(dog.action)), toViewer = headingTo(dog.pos, viewerPoint(c.layout));
  const far = (h: number): number => Math.abs(angleDelta(dog.heading, h));
  return PAST_TOYS_RAD.map((rad) => angleDelta(0, toViewer + rad)).sort((a, b) => far(a) - far(b)).find((h) => far(h) > TURNED_RAD &&
    sweepClear(dog.pos, dog.heading, h, Math.sign(angleDelta(dog.heading, h)), self, others) && offToys(dog.pos, h, holding, false, fetching(dog), c) !== null) ?? null;
}

/**
 * The turn a dog with its back to the viewer makes past the toys lying close by, when they hold the one to `face`: the heading it
 * comes round to, and which way (+1 or -1, null the short way). It is one after which no toy is under it, at once or a small
 * step on (offToys): `face` itself, or the nearest to that of PAST_TOYS_RAD. The other dogs, and all else it keeps clear of, keep
 * their room all the way round. Null when no toy holds it, or there is no such turn.
 */
function turnPastToys(dog: SimDog, face: NonNullable<Desire['face']>, holding: boolean, c: BrainContext): { readonly face: number; readonly round: number | null; readonly then: Vec2 | null } | null {
  const wanted = faceHeading(face, dog.pos, c.layout.player) ?? dog.heading, low = HEAD_DOWN.has(dog.action), self = withHead(c.pack, holding, low);
  if (turnClear(dog.pos, dog.heading, wanted, self, c.neighbours.filter((n) => n.toy))) return null;
  const others = c.neighbours.filter((n) => !n.toy), body = drawnBody(c.pack, holding, self), edges = rims(c.layout), after = fetching(dog);
  const toViewer = headingTo(dog.pos, viewerPoint(c.layout)), off = (h: number): number => Math.abs(angleDelta(wanted, h));
  const turns = [...(after === null && Math.abs(angleDelta(toViewer, wanted)) > BACK_TO_VIEWER_RAD ? [] : [wanted]), ...PAST_TOYS_RAD.map((rad) => angleDelta(0, toViewer + rad)).sort((a, b) => off(a) - off(b))].flatMap((heading) => {
    const left = angleDelta(dog.heading, heading), short = Math.sign(left) || 1;
    // (All but there already: not worth setting off for.)
    if (Math.abs(left) < TURN_OVER_MIN_RAD) return [];
    const ways = (Math.abs(left) >= ROUND_RAD ? [short, -short] : [short]).filter((dir) => sweepClear(dog.pos, dog.heading, heading, dir, self, others));
    // The way that keeps its body off the bowls, the basket and the beds' rims as well, where there is one.
    const round = ways.find((dir) => sweepClear(dog.pos, dog.heading, heading, dir, body, edges)) ?? ways[0];
    return round === undefined ? [] : [{ face: heading, round: round === short ? null : round }];
  });
  for (const turn of turns) {
    const end = offToys(dog.pos, turn.face, holding, false, after, c);
    if (end) return { ...turn, then: end === 'clear' ? null : end };
  }
  return null;
}

/** Whether the toys lying about leave a dog room to turn to the player from where it is: at once, or as turnRoom has it. */
const canFacePlayer = (dog: SimDog, c: BrainContext): boolean =>
  turnClear(dog.pos, dog.heading, faceHeading('player', dog.pos, c.layout.player) ?? dog.heading, withHead(c.pack, dog.holding !== null), c.neighbours.filter((n) => n.toy)) || turnRoom(dog, 'player', c) !== null;

/** A walk is looked over ahead in steps this long, this far at the most; held within HOLD_M for HELD_AHEAD_S, it ends there. */
const LOOK_OVER_S = 4 * SIM_DT;
const LOOK_OVER_MAX_S = 15;
const HELD_AHEAD_S = 1.5;
/** Places a companion draws during a close visit before it stays where it is. */
const VISIT_PLACES = 6;

/**
 * Whether a walk to `goal` ends where the dog can turn to the player: there, or where something on the floor
 * holds it up on its way (it settles there, plan.ts reached), with the heading it comes with.
 */
function endsWithRoom(dog: SimDog, goal: Vec2, c: BrainContext): boolean {
  const { pack, layout } = c, self = withHead(pack, false);
  let { pos, heading } = dog, from = pos, held = 0;
  for (let t = 0; t < LOOK_OVER_MAX_S && !arrived(pos, goal) && held < HELD_AHEAD_S; t += LOOK_OVER_S) {
    ({ pos, heading } = steer(pos, heading, goal, pack.walkSpeed, pack.radius, c.neighbours, layout, LOOK_OVER_S, self));
    if (distance(pos, from) > HOLD_M) { from = pos; held = 0; } else held += LOOK_OVER_S;
  }
  const off = angleDelta(headingTo(pos, viewerPoint(layout)), heading);
  return Math.abs(off) <= BACK_TO_VIEWER_RAD || canFacePlayer({ ...dog, pos, heading }, c);
}

/** A short, straight step for room during a visit. Face the player's side.
 * Check the footprints at each end of the turn and start the step by opening the gap. */
function spaceDuringVisit(dog: SimDog, other: SimDog, c: BrainContext, until: number): Routine | null {
  const { layout, pack, neighbours } = c;
  if (perchHeightAt(layout, dog.pos) || hopEnd(dog.pos, pack.radius, layout)) return null;
  const self = withHead(pack, dog.holding !== null, HEAD_DOWN.has(dog.action));
  const viewer = headingTo(dog.pos, viewerPoint(layout));
  const away = headingTo(other.pos, dog.pos);
  let best: Routine | null = null, gap = distance(dog.pos, other.pos);
  for (const offset of [0, 1, -1, 2, -2, 3, -3]) {
    const facing = viewer + offset * Math.PI / 12;
    const sign = Math.cos(away - facing) >= 0 ? 1 : -1;
    const goal = ahead(dog.pos, facing, sign * 0.25);
    const room = distance(goal, other.pos);
    if (room <= gap || !isFree(goal, pack.radius, layout) || !clearLine(dog.pos, goal, pack.radius, layout)) continue;
    const start = { pos: dog.pos, heading: facing };
    if (!footprintsAllow(dog, start, self, neighbours) ||
        !footprintsAllow(start, { pos: goal, heading: facing }, self, neighbours)) continue;
    best = { kind: 'space', facing, goal, until };
    gap = room;
  }
  return best;
}

/** It moves on from there this soon. */
const BETWEEN_S = 1.5;
/** This near the line from a visited dog to the player, another dog stands between them. */
const IN_THE_WAY_M = 0.35;
/** A place this far from that line is well out of the way. */
const OUT_OF_THE_WAY_M = 0.55;

/** How far `at` is from the line between a visited dog and the player, or Infinity when it is not between the two. */
function fromSightline(at: Vec2, visited: Vec2, layout: HomeLayout): number {
  const viewer = viewerPoint(layout), dx = viewer.x - visited.x, dz = viewer.z - visited.z, long = Math.hypot(dx, dz);
  const ax = at.x - visited.x, az = at.z - visited.z, along = (ax * dx + az * dz) / Math.max(1e-6, long);
  return along <= 0 || along >= long ? Infinity : Math.abs(ax * dz - az * dx) / long;
}

/** The dog a close visit is with, when `at` is between it and the player. */
const betweenThem = (at: Vec2, c: BrainContext): SimDog | null =>
  c.others.find((o) => (o.mind.closeUntil ?? 0) > c.now && visiting(o, c.now) && fromSightline(at, o.pos, c.layout) < IN_THE_WAY_M) ?? null;

/** Somewhere that leaves the player and the dog they are with to each other. */
const asideOf = (dog: SimDog, visited: SimDog, c: BrainContext): Vec2 | null =>
  spaceGoal(dog.pos, visited.pos, c.pack.radius, c.layout, (at) => fromSightline(at, visited.pos, c.layout) > OUT_OF_THE_WAY_M);

/** Moving about, a dog has got somewhere once it is HOLD_M from where it was held up and this much nearer its goal than it was then. */
const PROGRESS_M = 0.05;

/**
 * This step's hold short of `goal`: standing still, stepping about within HOLD_M of where the hold
 * began, or moving about without coming PROGRESS_M nearer the goal than it was when the hold began
 * (round and round beside another dog whose head is in the way) adds the step to it; getting nearer
 * starts it again from here.
 */
function holdShortOf(prev: Mind['stuck'], goal: Vec2, pos: Vec2, speed: number): NonNullable<Mind['stuck']> {
  const same = prev && distance(prev.goal, goal) < SAME_GOAL_M ? prev : null;
  const d = distance(pos, goal);
  const best = same?.best ?? d;
  const near = same !== null && distance(pos, same.from) < HOLD_M;
  const gaining = same === null || (!near && d < best - PROGRESS_M);
  if (speed >= MOVING_MPS && gaining) return { goal, from: pos, seconds: 0, best: d };
  return { goal, from: same?.from ?? pos, seconds: (same?.seconds ?? 0) + SIM_DT, best };
}

/** Closer than this, another dog feels crowding: 0.3 m for the most tolerant, 0.75 m for the least. */
export const comfortRadius = (pack: DogPack): number => 0.3 + (1 - pack.personality.crowdTolerance) * 0.45;

/** Within 90 degrees of facing straight at the back wall (heading pi is toward -z): its back is to the room. */
export function facesBackWall(heading: number): boolean {
  return Math.abs(angleDelta(Math.PI, heading)) < Math.PI / 2;
}

/**
 * How far from facing the back wall a dog that sits or lies down always turns: 105 degrees, so even
 * at the edge of turning (the body settles within about 11 degrees of its target) it is side-on or
 * partly toward the room, never with its back to it.
 */
const ROOMWARD_RAD = (105 * Math.PI) / 180;

/**
 * The heading a dog settles at when it would like `heading`: unchanged when that already faces the
 * room enough, else turned just far enough toward the room on the side it was already turning
 * (toward the room's middle when it faces the wall square on). Its gaze may still follow what it
 * watches: only the body turns.
 */
export function roomward(heading: number, pos: Vec2): number {
  const off = angleDelta(Math.PI, heading);
  if (Math.abs(off) >= ROOMWARD_RAD) return heading;
  const side = Math.abs(off) > 1e-3 ? Math.sign(off) : pos.x > 0 ? 1 : -1;
  return angleDelta(0, Math.PI + side * ROOMWARD_RAD);
}

/**
 * How far from facing the viewer (the camera, out beyond the player's place) a sitting dog's body ever
 * turns. A dog sits up to be seen: in profile or further round, from the high camera its face shows side-on
 * under the brow and its back to the viewer, and a long sit like that facing the window reads as waiting
 * at it (the portrayal checklist, 8.2 to 8.4). Within this, a turn of the head (plan WATCH_YAW_RAD) still
 * lets it watch something well off to one side. With the body's own turning slack (about 11 degrees) a
 * seated dog is always within about 56 degrees of the camera.
 */
export const SEATED_VIEW_RAD = (45 * Math.PI) / 180;

/** The heading a dog sits at when it would like `heading`: turned no further than SEATED_VIEW_RAD from facing the viewer. */
export function seatedHeading(heading: number, pos: Vec2, layout: HomeLayout): number {
  const toViewer = headingTo(pos, viewerPoint(layout));
  const off = angleDelta(toViewer, heading);
  if (Math.abs(off) <= SEATED_VIEW_RAD) return heading;
  return angleDelta(0, toViewer + Math.sign(off) * SEATED_VIEW_RAD);
}

/**
 * Standing about this long with its back to the viewer (further round than BACK_TO_VIEWER_RAD), whatever
 * it has shown meanwhile (Mind.backTurnedFor), a dog in one of these loops turns to be side-on (SIDE_ON_RAD).
 */
const BACK_TURN_S = 1.5;
const BACK_TURN_LOOPS: ReadonlySet<Desire['loop']> = new Set<Desire['loop']>(['idle', 'wag', 'play_bounce', 'sniff']);
/** The routines whose goal it lets be when it is held up on its way with its back to the viewer, to look at the player this long. */
const LOOSE_ROUTINES: ReadonlySet<Routine['kind']> = new Set<Routine['kind']>(['player', 'wander', 'space', 'rest']);
const LET_BE_LOOK_S = 4;
const BACK_TO_VIEWER_RAD = (110 * Math.PI) / 180;
const SIDE_ON_RAD = (80 * Math.PI) / 180;

/**
 * Staying by the player after a close visit began, also while the rest of its stay runs out after the view has gone
 * back: the others still leave it its place. Only `betweenThem` asks whether the visit itself goes on.
 */
function visiting(dog: SimDog, now: number): boolean {
  const r = dog.mind.routine;
  return (r.kind === 'attend' && r.until > now) || sitsDuringVisit(dog, now);
}

/** Arriving in idle, the companion has already been standing a while. Turn
 * side-on before the full look around, which keeps its heading throughout. */
function beforeLookAround(dog: SimDog, { pack, layout, others, now, neighbours }: BrainContext, d: Draft): Desire | null {
  const r = d.routine;
  if (r.kind !== 'wander' || r.then !== 'look' || !reached(dog, r.goal)) return null;
  const toViewer = headingTo(dog.pos, viewerPoint(layout));
  const off = angleDelta(toViewer, dog.heading);
  const side = angleDelta(0, toViewer + Math.sign(off) * SIDE_ON_RAD);
  if (!others.some((o) => visiting(o, now))) {
    // A step for room is part of the same visit. Finish a clear turn already under way.
    if (!r.turningForLook || !others.some((o) => o.mind.routine.kind === 'space' && (o.mind.closeUntil ?? 0) > now) ||
      !sweepClear(dog.pos, dog.heading, side, -Math.sign(off), withHead(pack, false, HEAD_DOWN.has(dog.action)), neighbours)) return null;
  }
  if (r.turningForLook) {
    if (Math.abs(off) <= SIDE_ON_RAD + ALIGN_RAD) return null;
  } else {
    if (dog.action !== resolveAction(pack, 'idle') || Math.abs(off) <= BACK_TO_VIEWER_RAD) return null;
    // A walk can finish short of its goal. Keep this spot while turning.
    d.routine = { ...r, goal: dog.pos, turningForLook: true };
  }
  return still('stand', 'idle', side);
}

/** Whether `other` (at `at` among the others) comes before this dog in the roster (the others keep roster order, this dog left out). */
const rosterBefore = (_other: SimDog, at: number, c: BrainContext): boolean => at < c.index;

function nearestOther(dog: SimDog, others: readonly SimDog[]): SimDog | null {
  let best: SimDog | null = null;
  for (const o of others) if (!best || distance(o.pos, dog.pos) < distance(best.pos, dog.pos)) best = o;
  return best;
}

/** Routines that already involve being close to someone, or moving off, are never cut short by crowding. */
function crowdExempt(d: Draft, petting: boolean): boolean {
  const r = d.routine;
  return petting || r.kind === 'space' || r.kind === 'player' || r.kind === 'toy' || r.kind === 'water' ||
    r.kind === 'ask' || r.kind === 'beg' || r.kind === 'invite' || r.kind === 'dodge' || r.kind === 'romp' ||
    r.kind === 'food';
}

function idleGaze(dog: SimDog, c: BrainContext): Vec2 | 'player' | null {
  if (stablePosture(dog) === 'nap') return null;
  // Sitting up with nothing in particular to look at, it looks at the player (a sitting dog faces out toward
  // the viewer, seatedHeading): left to its clip's head between glances, a long sit at rest read as downcast,
  // head low and turned aside, eyes cast down (the calm audit, 2026-12-18; the portrayal checklist, 8.2).
  if (dog.posture === 'sit' && dog.posturePhase === 'hold') return 'player';
  if ((c.now + c.index * 7.3) % GAZE_CYCLE_S > GAZE_ON_S) return null;
  if (c.pack.personality.sociability >= 0.5) return 'player';
  const other = nearestOther(dog, c.others);
  return other && distance(other.pos, dog.pos) < 2.2 ? other.pos : 'player';
}

/**
 * What a glance looks at this step: the player or a point as it is, and a toy wherever it is (in the
 * air, the engine follows it along its arc) only while it lies where the dog can watch it with a turn
 * of its head (plan WATCH_YAW_RAD). Off to one side or behind, the glance waits (a standing dog at
 * ease is already turning to face it, intents.ts noticeStimuli), so the head is never held at the
 * edge of its turn, half away from what it watches.
 */
function watched(at: LookTarget, dog: SimDog, scratch: Scratch, routine: Routine): LookTarget | null {
  if (at === 'player' || !('toy' in at)) return at;
  // The dog fetching it follows it wherever it is: its body is already turning toward it.
  if (routine.kind === 'toy' && routine.toy === at.toy) return at;
  const toy = scratch.toys[at.toy];
  return toy && withinWatch(dog, toy.pos) ? at : null;
}

/**
 * Routines a dog watching a toss (Mind.tossWatch) holds where it is (its walks wait), and that give way
 * to a look at the player when they end before the watch is over: nothing it is busy with on purpose.
 */
const HELD_FOR_TOSS: ReadonlySet<Routine['kind']> = new Set(['idle', 'attend', 'wander', 'sniff', 'look', 'watch', 'space', 'invite', 'romp', 'approach', 'rest', 'ask', 'player', 'beg']);

/** Whether a routine waits where it is while its dog watches a toss: one of HELD_FOR_TOSS, never on its way to the player who called it (a call gets its answer; held up facing away, a look from where it is: stepDog). */
const heldInToss = (r: Routine): boolean => HELD_FOR_TOSS.has(r.kind) && !(r.kind === 'player' && r.called && r.stage === 'go');

/** Where a dog watching a toss looks: the toy while it can see it with a turn of its head (plan WATCH_YAW_RAD), else the player. */
function tossLook(watch: NonNullable<Mind['tossWatch']>, dog: SimDog, scratch: Scratch): LookTarget {
  const toy = scratch.toys[watch.toy];
  return toy && withinWatch(dog, toy.pos) ? { toy: watch.toy } : 'player';
}

/**
 * A routine held while its dog watches a toss: the dog stays where it is in the posture it is in
 * (walks wait), keeps its head up (no sniffing), never turns its body to watch the other dog set off,
 * and never turns more than a right angle from the player.
 */
function heldForToss(desire: Desire, dog: SimDog, routine: Routine, c: BrainContext): Desire {
  const wanted = faceHeading(desire.face, dog.pos, c.layout.player);
  const toViewer = headingTo(dog.pos, viewerPoint(c.layout));
  const away = wanted !== null && Math.abs(angleDelta(toViewer, wanted)) > Math.PI / 2;
  return {
    ...desire,
    goal: null,
    posture: stablePosture(dog),
    face: routine.kind === 'watch' || away ? null : desire.face,
    loop: desire.loop === 'sniff' ? 'idle' : desire.loop,
  };
}

/** Whether `toy` is still one this dog can go after next: lying out or on its way down, and no other dog holding it or after it. */
function tossedFor(toy: ToyId, dog: SimDog, c: BrainContext): boolean {
  const t = c.scratch.toys[toy];
  if (!t || (t.heldBy !== null && t.heldBy !== dog.id)) return false;
  return !c.others.some((o) => o.mind.routine.kind === 'toy' && o.mind.routine.toy === toy);
}

/**
 * Whether a dog held up short of the goal it would like (`desire`) settles where it is instead: close and
 * blocked long enough (plan reached) on free floor, for a loose goal only. A final pose (a meal at the
 * bowl, Desire.align) is never loose, and nor is a firm one (where a dog stands to pick up a toy,
 * Desire.firm): it presses on and goes round (round 3 found a chase that settled short and gave up).
 */
export function settlesShort(desire: Desire, dog: SimDog, pack: DogPack, layout: HomeLayout): boolean {
  const goal = desire.goal;
  return goal !== null && !desire.align && !desire.firm && reached(dog, goal) && (arrived(dog.pos, goal) || isFree(dog.pos, pack.radius, layout));
}

/** Heads closer than this (middle to middle): a dog never turns its head across the other's face. */
const NEAR_HEAD_M = 0.5;
/** A gaze passing this close to another dog's head (its middle) counts as across it. */
const HEAD_CLEAR_M = 0.14;

/**
 * Whether looking at `at` would turn this dog's head (at `pos`, facing `heading`) across another dog's
 * head close by: the line from its head to what it looks at passes within HEAD_CLEAR_M of the other
 * head's middle. The head as drawn swings its muzzle round with the look; this way it never swings it
 * into another dog's face (the toss audit saw a head turned toward a toy lying past the other dog's head).
 */
function acrossAHead(at: LookTarget, pos: Vec2, heading: number, pack: DogPack, c: BrainContext): boolean {
  const target = at === 'player' ? viewerPoint(c.layout) : 'toy' in at ? c.scratch.toys[at.toy]?.pos ?? null : at;
  if (!target) return false;
  const head = ahead(pos, heading, gripReach(pack) * 0.7);
  for (const n of c.neighbours) {
    if (!n.dog) continue;
    // Its head's middle: its head space's front end (footprint.ts headSpace), a head's half width behind its furthest reach.
    const other = ahead(n.pos, n.heading, n.footprint.front);
    if (distance(head, other) >= NEAR_HEAD_M) continue;
    if (closestPair(head, target, other, other).distance < HEAD_CLEAR_M) return true;
  }
  return false;
}

/** A dog getting up to go somewhere with nowhere better to look looks this far straight ahead (near level, engine gazeTarget). */
const LOOK_AHEAD_M = 1.5;
/** ...and at where it is going only when that is at least this far off (the gaze is then nearer level). */
const LOOK_GOAL_MIN_M = 0.6;
/** After nosing a toy aside (or setting out to and being held up), it leaves that toy be this long. */
const NUDGE_AGAIN_S = 3;
/** A reach down to nose a toy aside makes contact within its clip; this long past the clip, it lets it be. */
const NUDGE_PUSH_SLACK_S = 0.5;
/** It watches the toy it nosed aside this long after it comes to rest. */
const NUDGE_WATCH_S = 0.4;
/**
 * It steps up this much nearer the toy than where its grip is nudgeNoseGap short of it: a walk ends
 * within navigation's arrival of its goal, so it stops between a little nearer and a little further than
 * that, never too far for its nose to meet the toy (toyBodies NUDGE_MEET_M).
 */
const NUDGE_STEP_IN_M = 0.02;

/**
 * A nudge still under way this step: the toy it set out to nose aside still lying where it lay, and,
 * while it is stepping up to it, the routine it began in still running, its mouth empty and no other
 * one-shot coming. Otherwise (or held up too long on its way) it lets that toy be for NUDGE_AGAIN_S.
 */
function nudgeUnderWay(was: Mind['nudge'], d: Draft, scratch: Scratch, now: number): NonNullable<Mind['nudge']> | null {
  if (!was) return null;
  if (was.stage === 'done') return was.until > now ? was : null;
  const toy = scratch.toys[was.toy];
  const lying = toy !== undefined && toy.heldBy === null && !toy.inFlight && toy.pos.x === was.at.x && toy.pos.z === was.at.z;
  const ready = was.stage === 'push' || (d.routine.kind === was.kind && d.routine.until === was.routineUntil && d.holding === null &&
    d.body.gesture === null && d.body.queue.length === 0);
  return lying && ready && now < was.until ? was : { ...was, stage: 'done', until: now + NUDGE_AGAIN_S };
}

/** The toys its nose has come down to in this routine (Mind.nosed), with the one of `nudge`, which did not move. */
function withNosed(was: Mind['nosed'], { toy, at, kind, routineUntil }: NonNullable<Mind['nudge']>): NonNullable<Mind['nosed']> {
  const before = was && was.kind === kind && was.routineUntil === routineUntil ? was.toys : [];
  return { kind, routineUntil, toys: [...before.filter((n) => n.toy !== toy), { toy, at }] };
}

/**
 * What a dog nosing a toy aside would like this step (Mind.nudge): a short walk up to it, facing it,
 * until its grip is nudgeNoseGap short of it (toyBodies; the toy is not a body it walks round meanwhile,
 * world.ts); then, square to it, its pickup reach-down, its body easing the last of the way (body.ts
 * easeToward) so its nose meets the toy at the clip's contact, where brain stepDog pushes it on.
 */
function planNudge(nudge: NonNullable<Mind['nudge']>, d: Draft, dog: SimDog, pack: DogPack, now: number): { readonly desire: Desire; readonly nudge: NonNullable<Mind['nudge']> } {
  const gap = nudgeNoseGap(nudge.toy);
  const reach = toward(nudge.at, dog.pos, gap);
  if (nudge.stage === 'push') return { desire: { ...still('stand', 'idle', nudge.at, nudge.at), reach }, nudge };
  const stand = gripReach(pack) + gap - NUDGE_STEP_IN_M;
  const standAt = toward(nudge.at, dog.pos, stand);
  // (Already that near, it never steps back: the reach eases the last of the way.)
  const short = distance(dog.pos, nudge.at) > stand && !arrived(dog.pos, standAt);
  if (short || stablePosture(dog) !== 'stand') return { desire: travel(standAt, 'walk', nudge.at, 'stand', nudge.at), nudge };
  // Square to it before it reaches down (as for a pickup that eases the last of the way, whether or not this one does).
  if (Math.abs(angleDelta(dog.heading, headingTo(dog.pos, nudge.at))) > REACH_FACE_TOLERANCE) return { desire: still('stand', 'idle', nudge.at, nudge.at), nudge };
  d.body = queueGesture(d.body, 'pickup');
  const until = now + gestureSeconds(pack, 'pickup') + NUDGE_PUSH_SLACK_S;
  return { desire: { ...still('stand', 'idle', nudge.at, nudge.at), reach }, nudge: { ...nudge, stage: 'push', until } };
}

/**
 * The push of a dog's nose at its reach's contact: if its nose meets the toy (toyBodies noseMeets), the
 * toy rolls (or slides) on from it along the floor to clear floor off the dog's way (nudgeFlight), from
 * this moment; it then watches it come to rest (the glance returned). Nothing moves when its nose falls
 * short of the toy or no floor is clear (it simply lowered its nose).
 */
function pushToy(nudge: NonNullable<Mind['nudge']>, pos: Vec2, heading: number, env: PlanEnv, c: BrainContext): Mind['glance'] | null {
  const { scratch, now, pack } = env;
  const toy = scratch.toys[nudge.toy];
  if (!toy || toy.heldBy !== null || toy.inFlight || !noseMeets(mouthPoint(pos, heading, pack), heading, nudge.toy, toy.pos)) return null;
  const others = c.neighbours.filter((n) => n.dog === true);
  const widest = Math.max(0.05, pack.radius, ...others.map((n) => n.radius));
  const self = { pos, heading, footprint: footprint(pack, false) };
  const flight = nudgeFlight(toy.pos, self, nudge.way, others, widest, c.layout, now, floorMotion(nudge.toy), lyingToys(scratch.toys, nudge.toy), TOY_SIZE_M[nudge.toy]);
  if (!flight) return null;
  // Nosed aside, it is no longer a toss the player is watching land: dogs need not keep out of their view of it.
  scratch.toys[nudge.toy] = { ...toy, inFlight: flight, sight: null };
  return { at: { toy: nudge.toy }, until: now + flight.duration + NUDGE_WATCH_S };
}

export function stepDog(dog: SimDog, c: BrainContext): SimDog {
  const { pack, now, scratch } = c;
  const m = dog.mind;
  // Watching a toss it is not fetching (intents noticeStimuli): it stays where it is, facing the room.
  const tossWatch = m.tossWatch && m.tossWatch.until > now ? m.tossWatch : null;
  const env: PlanEnv = {
    dog, pack, layout: c.layout, now, index: c.index, count: c.count, others: c.others, scratch,
    radiusOf: (id) => c.neighbours[c.others.findIndex((other) => other.id === id)]?.radius ?? pack.radius,
    bodies: c.neighbours.filter((n) => n.dog === true),
  };
  const d: Draft = {
    routine: m.routine,
    wants: riseWants(dog.wants, pack.wantRates, SIM_DT),
    attentive: Math.max(0, dog.attentive * Math.exp(-SIM_DT / ATTENTIVE_EASE_S)),
    rng: dog.rng,
    body: m.body,
    greeted: m.greeted,
    moodHold: m.moodHold,
    wagUntil: m.wagUntil,
    ateServing: m.ateServing,
    holding: dog.holding,
    metGame: m.metGame,
  };

  const petting = dog.petting && now - m.petInputAt <= PET_TIMEOUT_S ? dog.petting : null;
  if (petting) {
    d.wants = easeWant(d.wants, 'attention', PET_ATTENTION_EASE * SIM_DT);
    d.attentive = Math.min(1, d.attentive + PET_BOOST_PER_S * m.strokeQuality * SIM_DT);
  }

  // A play invitation aimed at this dog gets one answer (a game of chase, a bounce back, or a look).
  const answered = answerInvite(env, d, m.answered) ?? m.answered;

  const other = nearestOther(dog, c.others);
  // If there's already room when a shorter watch ends, turn toward the player
  // here. Continue the walk only when the other dog is still close.
  if (c.features?.['play.tossFeel'] === 'steady' && m.tossWatch && !tossWatch &&
    d.routine.kind === 'space' && now < d.routine.until && (!other || distance(other.pos, dog.pos) >= comfortRadius(pack))) {
    d.routine = startLook(now, 'player', TURN_BACK_S);
  }
  const close = m.closeUntil !== undefined && m.closeUntil > now;
  const exempt = crowdExempt(d, petting !== null && !close);
  const crowded = !exempt && other !== null && distance(other.pos, dog.pos) < comfortRadius(pack);
  // The player is with the other dog: this one does not settle between them.
  const between = close || exempt || petting || dog.speed >= MOVING_MPS ? null : betweenThem(dog.pos, c);
  let crowdedFor = crowded || between ? m.crowdedFor + SIM_DT : 0;
  // Stepping away for room waits while it watches a toss.
  if (crowdedFor >= (between ? BETWEEN_S : CROWD_S) && other && !tossWatch) {
    if (m.closeUntil !== undefined && now < m.closeUntil) {
      const until = Math.min(m.closeUntil, now + CROWD_S + GIVE_STEP_S);
      d.routine = spaceDuringVisit(dog, other, c, until) ?? d.routine;
    } else {
      const goal = (between && asideOf(dog, between, c)) ?? spaceGoal(dog.pos, other.pos, pack.radius, c.layout);
      if (goal) d.routine = { kind: 'space', goal, until: now + GIVE_SPACE_S };
    }
    crowdedFor = 0;
  }

  // A turn on the spot held for a while by another dog's body (it stands waiting for room), or a
  // hold short of a goal that the routine's own give-up has not ended (and that is not close enough
  // to settle for): the routine ends quietly and the next one is chosen, so nobody waits for ever.
  let turnHeldFor = m.turnHeldFor, heldShort = m.stuck;
  const longHold = heldShort !== null && heldShort.seconds > HELD_S && !reached(dog, heldShort.goal);
  if (turnHeldFor > GIVE_UP_S || longHold) {
    if (d.routine.kind !== 'idle') finish(d, now);
    turnHeldFor = 0;
    heldShort = null;
  }
  // Held up on its way to a place that is no matter (not a bowl, nor a toy) with its back to the viewer: it lets
  // that be, turns round and looks at the player from where it is, rather than stand there facing away.
  // (Close enough to that place, here will do (plan reached): the routine goes on from here, its greeting too.)
  if (heldShort !== null && LOOSE_ROUTINES.has(d.routine.kind) && !petting && !tossWatch && dog.posture === 'stand' &&
    Math.round((Math.min(heldShort.seconds, m.backTurnedFor ?? 0) - BACK_TURN_S) / SIM_DT) % Math.round(TURN_STEP_S / SIM_DT) === 1 &&
    !reached(dog, heldShort.goal) && canFacePlayer(dog, c)) {
    finish(d, now);
    d.routine = startLook(now, 'player', LET_BE_LOOK_S);
    heldShort = null;
  }

  let glance = m.glance && m.glance.until > now ? m.glance : null;
  let { askedAt, asks, invitedAt } = m;
  // A toy the player tossed while it was busy (Mind.nextToy): still lying out (or on its way
  // down) and no other dog after it, it goes after that one as soon as it is free.
  let nextToy = m.nextToy ?? null;
  if (nextToy !== null && !tossedFor(nextToy, dog, c)) nextToy = null;
  if (now >= d.routine.until) {
    if (m.closeUntil !== undefined && now < m.closeUntil) {
      // A sip, greeting or step for room just finished. Only the time still owed belongs to the stay.
      d.routine = { kind: 'attend', until: m.closeUntil };
    } else if (nextToy !== null && d.holding === null && !petting) {
      const [v, rng] = nextRandom(d.rng);
      d.rng = rng;
      d.routine = startToy(now, nextToy, v < fetchOdds(dog, pack, c.features).bring, null, 'toss');
      glance = { at: { toy: nextToy }, until: now + 1 };
      nextToy = null;
    } else if (d.routine.kind === 'look' && d.routine.then === 'player') {
      // Having turned to watch a toss land, it turns back to the player before anything else: a toss
      // never ends with its back to the player.
      d.routine = startLook(now, 'player', TURN_BACK_S);
    } else if (tossWatch && HELD_FOR_TOSS.has(d.routine.kind)) {
      // Watching a toss: no new routine until it is over; it faces the player meanwhile.
      d.routine = startLook(now, 'player', tossWatch.until - now);
    } else if (askReady(dog, pack, d.wants, now)) {
      // attention-bark: one soft bark and a hopeful wait, never more than once a minute.
      d.routine = startAsk(now);
      askedAt = now;
      asks = m.asks + 1;
    } else {
      const next = chooseRoutine({ ...dog, wants: d.wants, rng: d.rng }, {
        pack, layout: c.layout, now, bowls: scratch.bowls, toys: scratch.toys, others: c.others, index: c.index, count: c.count, radiusOf: env.radiusOf,
      });
      d.routine = next.routine;
      // A close visit can occupy a favourite resting place. Keep the companion's
      // chosen rest and duration here instead of walking back into the same space.
      if (d.routine.kind === 'rest' && d.routine.goal) {
        const spot = d.routine.goal;
        if (c.others.some((o) => visiting(o, now) && distance(o.pos, spot) < comfortRadius(pack))) {
          d.routine = { ...d.routine, goal: null, facing: headingTo(dog.pos, viewerPoint(c.layout)), touching: false };
        }
      }
      d.rng = next.rng;
      // During another dog's close visit it goes only where it can turn to the player once there; else it
      // draws another place, or stays here and looks at the player.
      if (d.routine.kind === 'wander' && visitOn(dog, c)) {
        let { goal } = d.routine, places = 1;
        while (!endsWithRoom(dog, goal, c) && places++ < VISIT_PLACES) [goal, d.rng] = wanderPoint(d.rng, pack.radius, c.layout);
        d.routine = places > VISIT_PLACES ? startLook(now, 'player', LET_BE_LOOK_S) : { ...d.routine, goal };
      }
      if (next.routine.kind === 'invite') invitedAt = now;
    }
  }
  // A toy is only ever carried during play with that toy; anything else, another toy included, sets it down first.
  // On entry let the toy come round with the turn before setting it down.
  // If there is no room to turn with it, put it down first as usual.
  if (d.holding !== null && (d.routine.kind !== 'toy' || d.routine.toy !== d.holding)) {
    const turning = d.routine.kind === 'attend' && turnHeldFor < GIVE_STEP_S &&
      Math.abs(angleDelta(dog.heading, headingTo(dog.pos, viewerPoint(c.layout)))) > REACH_FACE_TOLERANCE;
    if (!turning) d.body = queueGesture(d.body, 'drop');
  }

  const beforeVisit = scratch.bowls;
  const turn = !petting && !tossWatch && !close && d.holding === null ? beforeLookAround(dog, c, d) : null;
  let desire: Desire = turn ?? planRoutine(env, d);
  // A dog can already be taking food or water while its last little turn waits
  // for room. Count only this dog's progress, leaving real obstructions timed.
  const takingMouthful = scratch.bowls.foodLeft < beforeVisit.foodLeft || scratch.bowls.water < beforeVisit.water;
  const finishingPickup = d.routine.kind === 'toy' && d.routine.attend;
  if (petting && !finishingPickup && !(close && d.routine.kind === 'space')) {
    const posture = d.routine.kind === 'attend' ? desire.posture : stablePosture(dog);
    desire = { posture, goal: null, gait: 'walk', face: posture === 'stand' ? 'player' : null, loop: 'petted', lookAt: 'player' };
  } else if (d.wagUntil > now && desire.goal === null && desire.posture === 'stand' && desire.loop === 'idle') {
    desire = { ...desire, loop: 'wag' };
  }
  // Watching a toss. One busy with something of its own at the toss (tossWatch.after) carries on with
  // that as it was (its meal, its drink, its own toy), and watches only once that is over.
  // A visitor who watched an earlier toss may now be fetching a different toy.
  // Let it follow its own toy while chasing, keeping the original wait for other routines.
  const chasing = d.routine.kind === 'toy' && d.routine.stage === 'chase';
  const watching = tossWatch !== null && !petting && !chasing && (tossWatch.after !== true || heldInToss(d.routine)) ? tossWatch : null;
  if (watching && heldInToss(d.routine)) desire = heldForToss(desire, dog, d.routine, c);
  // Nosing a toy aside (Mind.nudge): it steps up to it, then reaches its nose down to it.
  let nudge = nudgeUnderWay(m.nudge ?? null, d, scratch, now);
  if (nudge && nudge.stage !== 'done' && !petting) {
    const planned = planNudge(nudge, d, dog, pack, now);
    desire = planned.desire;
    nudge = planned.nudge;
  }
  // The full-bowl glance lasts only while the dog is free and can see the
  // bowl with a comfortable turn of the head. It never changes the dog's routine.
  if (glance?.water) {
    const r = d.routine;
    const free = r.kind === 'idle' || r.kind === 'look' || r.kind === 'watch' || r.kind === 'wander' ||
      r.kind === 'beg' || (r.kind === 'player' && r.stage === 'stay') || (r.kind === 'rest' && r.posture !== 'nap');
    if (!free || petting || d.holding || dog.posture === 'nap' || dog.posturePhase === 'enter' || dog.posturePhase === 'exit' ||
        d.body.gesture || d.body.queue.length || m.pendingServing || tossWatch || (nudge && nudge.stage !== 'done') ||
        now + 1e-9 >= glance.until || !withinWatch(dog, c.layout.spots['water-bowl'])) glance = null;
  }
  const glancing = glance ? watched(glance.at, dog, scratch, d.routine) : null;
  if (glancing) desire = { ...desire, lookAt: glancing };
  // Watching a toss: its head on the toy while it can see it, else on the player (a glance at anything else still wins).
  if (watching && (glancing === null || (typeof glancing === 'object' && 'toy' in glancing))) desire = { ...desire, lookAt: tossLook(watching, dog, scratch) };
  else if (desire.lookAt === null && desire.goal === null) desire = { ...desire, lookAt: idleGaze(dog, c) };

  // Pressed up against another dog (held up with its head space right against the other's): it goes round
  // (below), and if that does not free it, gives way within a moment: a calm step back, and it lets its goal
  // or its turn be (Mind.giveWay). Being stroked, it only lets its turn be (it stays with the hand). Never
  // while it sits or lies, mid one-shot or on a seat or a hop onto one.
  const selfSpace = headSpace(pack, d.holding !== null, HEAD_DOWN.has(dog.action));
  const dogs = c.neighbours.filter((n) => n.dog === true);
  const holdingUp = (heldShort?.seconds ?? 0) > 0 || turnHeldFor > 0 || (m.onSpot?.seconds ?? 0) >= PRESS_ROUND_S;
  const onFloor = perchHeightAt(c.layout, dog.pos) === 0 && hopEnd(dog.pos, pack.radius, c.layout) === null;
  const free = dog.posture === 'stand' && d.body.gesture === null && desire.firm !== 'waiting' && onFloor;
  const pressed = free && holdingUp && dogs.some((n) => clearance({ pos: dog.pos, heading: dog.heading, footprint: selfSpace }, n) < PRESS_M);
  let pressedFor = pressed ? (m.pressedFor ?? 0) + SIM_DT : 0;
  let giveWay = m.giveWay && m.giveWay.keep > now ? m.giveWay : null;
  // (A step that gets nowhere, with something behind it too, ends at once: it lets its goal or turn be where it is.)
  if (giveWay && giveWay.until > now && now - giveWay.since >= PRESS_ROUND_S && dog.speed < MOVING_MPS) giveWay = { ...giveWay, until: now };
  // Pressed up against the other dog again soon after giving way, on its way somewhere new: it gives way
  // again at once (and a turn it let be stays let be meanwhile, below).
  const sameGoal = giveWay !== null && giveWay.goal !== null && desire.goal !== null && distance(giveWay.goal, desire.goal) < SAME_GOAL_M;
  const newGoal = giveWay !== null && desire.goal !== null && !desire.firm && !sameGoal;
  // Standing about (nowhere to be, nothing to turn to) with another dog pressed up against it a moment, or
  // waiting for room to put its head down to a toy (body.ts waitForRoom; its head counts as down): it
  // steps calmly aside for it (straight back or on, whichever leaves more room), so the other is never held there.
  const makeRoom = !pressed && free && !petting && desire.goal === null && (!giveWay || giveWay.until <= now) &&
    c.others.some((o) => ((o.mind.pressedFor ?? 0) >= MAKE_ROOM_S || (o.mind.body.roomWait ?? 0) >= MAKE_ROOM_S) && dogs.some((n) => distance(n.pos, o.pos) < 1e-9 && clearance({ pos: dog.pos, heading: dog.heading, footprint: selfSpace }, n) < PRESS_M));
  if (makeRoom) {
    const to = giveWayStep(dog, selfSpace, c);
    if (to) giveWay = { goal: null, to, since: now, until: now + GIVE_STEP_S, keep: now + GIVE_STEP_S, turn: false };
  }
  // Still pressing on toward the goal it gave way on (a routine that keeps going there, not here-will-do), or,
  // two dogs each after a toy pressed up against each other, the later of them in the roster: it lets that
  // routine be for now and does something else (a meal stays in the bowl for later; the toy lies where it is).
  // (The other fetcher counts only when it is the one pressed up against this dog, and comes before it in the roster.)
  const bothFetching = desire.firm === true && c.others.some((o, i) => o.mind.routine.kind === 'toy' && (o.mind.pressedFor ?? 0) > 0 &&
    rosterBefore(o, i, c) && dogs.some((n) => distance(n.pos, o.pos) < 1e-9 && clearance({ pos: dog.pos, heading: dog.heading, footprint: selfSpace }, n) < PRESS_M));
  // A meal or a drink is never let be for this: it stands where it is, patient, until the other dog moves on
  // (the other makes room for it, below), and tries again once the step back is over. Turning from the bowl
  // reads as refusing food (the portrayal checklist 8.2) and two dogs giving up a meal at once as tension over it (8.12).
  const atCare = d.routine.kind === 'food' || d.routine.kind === 'water';
  // (A held turn has first looked for a spot with room, below, each TURN_STEP_S: it gives way a step after that at the soonest.)
  const pressedLong = Math.round(pressedFor / SIM_DT) > Math.round((turnHeldFor > 0 ? Math.max(PRESS_S, TURN_STEP_S) : PRESS_S) / SIM_DT);
  if (pressed && giveWay && giveWay.until <= now && giveWay.since < now && atCare && sameGoal) {
    desire = { ...desire, goal: null, posture: stablePosture(dog) };
  } else if (pressed && giveWay && giveWay.until <= now && giveWay.since < now && (sameGoal || bothFetching)) {
    finish(d, now);
    // (No longer after a toy, it watches one only where a turn of its head shows it: watched.)
    const look = desire.lookAt;
    desire = { ...desire, goal: null, face: null, posture: stablePosture(dog), lookAt: look !== null && look !== 'player' && 'toy' in look ? watched(look, dog, scratch, d.routine) : look };
    pressedFor = 0;
  } else if ((pressedLong || (pressed && newGoal)) && (!giveWay || giveWay.until <= now)) {
    // (A turn already let be, but still wanted, is made as soon as there is room. Until then it steps on only
    // further the way it went, never back and forth; with no such step it rests a moment between its tries, not leaning on the other dog.)
    const again = giveWay?.turn === true && desire.goal === null, from = giveWay?.from ?? dog.pos;
    const step = petting ? null : giveWayStep(dog, selfSpace, c);
    const to = step && (!again || distance(step, from) >= distance(dog.pos, from)) ? step : null;
    if (to || !again) {
      giveWay = {
        goal: petting ? null : desire.goal, to: to ?? dog.pos, since: now, until: to ? now + GIVE_STEP_S : now, keep: now + GIVE_KEEP_S,
        turn: turnHeldFor > 0 || giveWay?.turn === true, from: dog.pos,
      };
    } else if (giveWay) giveWay = { ...giveWay, rest: now + PRESS_S };
    pressedFor = 0;
  }
  if (giveWay) {
    if (!petting && giveWay.until > now && !arrived(dog.pos, giveWay.to)) {
      desire = { posture: 'stand', goal: giveWay.to, gait: 'walk', face: null, loop: 'idle', lookAt: desire.lookAt, back: true };
    } else if ((giveWay.turn || turnHeldFor > 0) && desire.goal === null) {
      // (Its goal now counts as reached where it is, plan reached: the routine moves on from it.) A turn it
      // was waiting to make is let be: standing, it stays standing as it is; about to sit or lie down (which
      // it never does without turning to face the room), it lets that be too and does something else.
      if (desire.posture !== 'stand' && stablePosture(dog) === 'stand') finish(d, now);
      desire = { ...desire, face: null, posture: stablePosture(dog) };
    }
  }
  // Blocked short of a loose goal for a while: settle here rather than press on (never part-way up onto a seat).
  // A final pose (a meal at the bowl) is never loose: the body keeps it exact; nor is a firm one (where a
  // dog stands to pick up a toy): it presses on and goes round.
  const goal = desire.goal;
  const aligned = desire.align === true;
  const firm = desire.firm;
  // Reaching a nearby spot is fine for resting. A bowl still needs its actual stand point.
  const toBowl = goingToBowl(d.routine);
  const toysNear = (to: Vec2): boolean => c.neighbours.some((n) => n.toy && closestPair(n.pos, n.pos, dog.pos, to).distance < NEAR_WAY_M);
  // (Nor does a dog waiting its turn settle right by the bowl because of toys: it would hold up the one whose turn it is.)
  // (Nor over a toy it is stepping past, wherever that is: it goes on until it is clear of it.)
  const outOfWay = goal !== null && waitsAtBowl(d.routine) && (m.past !== undefined || (waitsInWay(d.routine, dog.pos, c.layout) && toysNear(goal)));
  if (!toBowl && !outOfWay && settlesShort(desire, dog, pack, c.layout)) desire = { ...desire, goal: null };
  // Whether it is about to walk on from here: not when it is there already, or settles here instead. (On its way to its food or water, or at it, always; waiting its turn there is like any other place. A step to give way never counts.)
  const steppingAside = giveWay !== null && giveWay.until > now;
  const atMeal = atCare && !waitsAtBowl(d.routine);
  const walksOn = !steppingAside && (atMeal ? goal !== null : desire.goal !== null && !arrived(dog.pos, desire.goal));
  // Held up a moment on its way to a firm goal: it heads round what holds it (navigation wayRound), the
  // way worked out afresh every ROUND_EVERY_S while it lasts. Going to a bowl with toys lying near its way, it
  // takes the way round them from the start, as far as the point just outside the bowl's circle.
  const walkTo = goal && toBowl && aligned ? propExit(goal, pack.radius, c.layout) ?? goal : goal;
  const roundToys = (toBowl || outOfWay) && walkTo !== null && distance(dog.pos, walkTo) > LAST_STEP_M && toysNear(walkTo);
  let via: Mind['via'] = null;
  if (goal && walkTo && desire.goal && !desire.back && (roundToys || (firm ? Math.max(heldShort?.seconds ?? 0, m.onSpot?.seconds ?? 0) >= ROUND_AFTER_HELD_S : pressedFor >= PRESS_ROUND_S))) {
    const was = m.via && m.via.until > now && distance(m.via.goal, goal) < SAME_GOAL_M ? m.via : null;
    via = was ?? { goal, at: wayRound(dog.pos, walkTo, pack.radius, footprint(pack, d.holding !== null).halfWidth, c.layout, c.neighbours, Math.max(footprint(pack, d.holding !== null).halfWidth, headReach(pack).halfWidthM)), until: now + ROUND_EVERY_S };
    // (To a final pose only round toys; and straight on where that point is right here.)
    if (roundToys ? !arrived(dog.pos, via.at) : !aligned) desire = { ...desire, via: via.at };
  }
  // Stopped part-way through a hop onto or off a seat (a stroke, a look at something): finish the hop
  // first, at whichever end is nearer, keeping the routine's posture and any petting for when it lands.
  if (desire.goal === null) {
    const end = hopEnd(dog.pos, pack.radius, c.layout);
    if (end && !arrived(dog.pos, end)) desire = { ...desire, goal: end };
  }
  // Still inside a bowl's circle after a meal pose, with nowhere to go: step straight back out first,
  // so it never sits or lies down with its front in the bowl. Being stroked there is fine where it stands.
  if (pack.meal && !petting && desire.goal === null && !desire.align) {
    const out = propExit(dog.pos, pack.radius, c.layout);
    if (out) desire = { ...desire, goal: out };
  }
  // Never sit or lie down across a bed's rim: step just clear of it first.
  if (!petting && desire.goal === null && desire.posture !== 'stand' && stablePosture(dog) === 'stand') {
    const place = restPlace(dog.pos, desire.posture, pack.radius, c.layout);
    if (place) desire = { ...desire, goal: place };
  }
  // Standing about a while with nothing in particular to face (its idle, a wag, a game on the spot, a sniff): never
  // left with its back to the viewer, which reads as turning away or waiting at the window (the portrayal
  // checklist 8.2 and 8.4). It turns calmly until it is no more than side-on.
  if (!petting && desire.goal === null && desire.posture === 'stand' && desire.face === null && stablePosture(dog) === 'stand' &&
    BACK_TURN_LOOPS.has(desire.loop) && (m.backTurnedFor ?? 0) >= BACK_TURN_S) {
    const toViewer = headingTo(dog.pos, viewerPoint(c.layout));
    const off = angleDelta(toViewer, dog.heading);
    const side = angleDelta(0, toViewer + Math.sign(off) * SIDE_ON_RAD);
    const rests = (giveWay?.rest ?? 0) > now && turnLetBe(dog, giveWay, selfSpace, dogs) &&
      !turnClear(dog.pos, dog.heading, side, withHead(pack, d.holding !== null, HEAD_DOWN.has(dog.action)), c.neighbours);
    if (Math.abs(off) > BACK_TO_VIEWER_RAD && !rests) desire = { ...desire, face: side };
  }
  // Standing to watch something, or to look at it, behind it: it turns no further than side-on to the viewer
  // and watches with a turn of its head, never its back to the room for long (the same checklist).
  if (!petting && desire.goal === null && desire.posture === 'stand' && desire.face !== null && stablePosture(dog) === 'stand' &&
    (d.routine.kind === 'watch' || d.routine.kind === 'look')) {
    const toViewer = headingTo(dog.pos, viewerPoint(c.layout));
    const wanted = faceHeading(desire.face, dog.pos, c.layout.player);
    const off = wanted === null ? 0 : angleDelta(toViewer, wanted);
    const aim = Math.abs(off) > BACK_TO_VIEWER_RAD ? Math.sign(off) * SIDE_ON_RAD : off;
    if (aim !== off) desire = { ...desire, face: angleDelta(0, toViewer + aim) };
    // After a full look around, the shorter turn to watch a visitor can lead
    // further away. Come round through the front while that whole arc is clear.
    const r = d.routine;
    if (r.kind === 'watch' && !tossWatch && !close && d.holding === null &&
      (r.viaViewer || (m.body.gesture === 'look_around' && m.body.until <= now))) {
      const from = angleDelta(toViewer, dog.heading);
      const across = aim - from;
      if ((r.viaViewer || Math.abs(from) > BACK_TO_VIEWER_RAD) && Math.abs(across) > Math.PI &&
        c.others.some((o) => o.id === r.target && visiting(o, now)) &&
        sweepClear(dog.pos, dog.heading, toViewer + aim, Math.sign(across), withHead(pack, false, HEAD_DOWN.has(dog.action)), c.neighbours)) {
        if (!r.viaViewer) d.routine = { ...r, viaViewer: true };
        desire = { ...desire, face: toViewer };
      } else if (r.viaViewer) {
        d.routine = { kind: 'watch', target: r.target, until: r.until };
      }
    }
  }
  // A dog sitting or lying down always faces the room: never with its back to it, facing the window
  // wall (the portrayal red flags, 8.2 turning away and 8.4 waiting at a window); a sitting one faces out
  // toward the viewer as well (seatedHeading). With nowhere in particular to face, the heading is chosen
  // once as it settles and kept in its rest routine; a dog settling to watch something behind it turns its
  // body roomward and only looks round.
  const settling = !petting && desire.posture !== 'stand' && stablePosture(dog) === 'stand' &&
    (desire.goal === null || arrived(dog.pos, desire.goal));
  if (settling) {
    const wanted = faceHeading(desire.face, dog.pos, c.layout.player);
    const roomHeading = roomward(wanted ?? dog.heading, dog.pos);
    // Sitting up, it also faces out toward the viewer (SEATED_VIEW_RAD); lying down, facing the room is enough.
    const heading = desire.posture === 'sit' ? seatedHeading(roomHeading, dog.pos, c.layout) : roomHeading;
    if (wanted === null && d.routine.kind === 'rest' && d.routine.facing === null) d.routine = { ...d.routine, facing: heading };
    if (wanted === null || heading !== wanted) desire = { ...desire, face: heading };
  }
  // A lying toy holds its turn: it makes it the other way round, or a small step from here, where there is room.
  // (Not while it noses a toy aside, no body it keeps clear of meanwhile (world.ts), nor while a toy is in the air.)
  const mayTurn = (turnHeldFor > 0 || m.turnStep != null) && free && !atCare && (!nudge || nudge.stage === 'done') && Object.values(scratch.toys).every((t) => !t?.inFlight);
  // (Begun where it settled short of a place, it is not drawn back there before it is done.)
  // (One begun late, below, goes on while a toy is in the air, until a close visit begins or it noses a toy aside.)
  // (Past the toys it is seen through, with its step off, whatever the dog would do next: a one-shot plays in between, and a close visit
  // or a call waits for it. So it is not left over a toy.)
  // (In a game, picking its toy up or setting it down ends the turn: the game takes it on from there.)
  // (A hand laid on it meanwhile leaves it to finish; a dog after a toy has its own ways round, fetch.ts.)
  // (Nor while the other dog, for which it let its turn be, is still right by it.)
  const letBe = turnLetBe(dog, giveWay, selfSpace, dogs);
  const sameStay = m.turnStep && (petting !== null || (goal === null ? m.turnStep.stay === null : m.turnStep.stay !== null && distance(goal, m.turnStep.stay) < SAME_GOAL_M));
  const going = m.turnStep?.over
    ? dog.posture === 'stand' && onFloor && !(d.body.gesture !== null && fetching(dog) !== null)
    : (m.turnStep?.late ? free && !atCare && d.routine.kind !== 'attend' && (!nudge || nudge.stage === 'done') : mayTurn) && sameStay && !letBe;
  let turnStep = going && m.turnStep && m.turnStep.until > now ? m.turnStep : null;
  // (Kept until its routine is another, or has it go elsewhere; a step to give way is no such place.)
  let offFrom = m.offFrom && m.offFrom.during === d.routine.kind && (goal === null || steppingAside || distance(goal, m.offFrom.goal) < SAME_GOAL_M) ? m.offFrom : null;
  // (Until it is clear of them after that turn, wherever it walks: also of one it goes after meanwhile, should it let that game be again.)
  let overToy = m.overToy === true && (turnStep?.over === true || overAToy(dog, d.holding !== null, c));
  // That turn is over with a toy still under it, held part-way by the other dog until its time was out, or it set off from it and was held up:
  // rather than settle right there it stands and looks for a way off first.
  // (Not under a hand: a stroked dog stays standing with it, and steps off once it lifts; the owner, 2026-12-31.)
  // (With no way off for now and its back to the viewer, it comes round side-on meanwhile.)
  if (overToy && !turnStep && free && !petting && !atMeal && !walksOn && !steppingAside && d.routine.kind !== 'toy' && (!nudge || nudge.stage === 'done')) {
    const toViewer = headingTo(dog.pos, viewerPoint(c.layout)), aside = angleDelta(toViewer, dog.heading);
    const face = Math.abs(aside) > BACK_TO_VIEWER_RAD ? angleDelta(0, toViewer + Math.sign(aside) * SIDE_ON_RAD) : dog.heading;
    const off = offToys(dog.pos, dog.heading, d.holding !== null, HEAD_DOWN.has(dog.action), fetching(dog), c);
    if (goal !== null) offFrom = { goal, during: d.routine.kind };
    turnStep = { to: off === 'clear' ? null : off, face: off === null ? face : dog.heading, round: null, stay: goal, until: now + TURN_STEP_MAX_S, late: true, over: true };
  }
  if (turnStep?.over && d.body.gesture !== null) turnStep = { ...turnStep, until: turnStep.until + SIM_DT };
  // (A step that gets nowhere ends at once, as when giving way.)
  // (Stepping off a toy, it looks for another way off instead, for as long as it has, and else goes on the way it was going: the rest of a
  // narrow way may not be found again from part-way.)
  if (turnStep?.to && d.body.gesture === null && turnStep.until - now < TURN_STEP_MAX_S - PRESS_ROUND_S && dog.speed < MOVING_MPS) {
    turnStep = turnStep.over ? { ...turnStep, to: null, then: turnStep.to, until: turnStep.until - PRESS_ROUND_S } : null;
  }
  const heldSteps = Math.round(turnHeldFor / SIM_DT);
  if (!turnStep && !letBe && heldSteps > 0 && heldSteps % Math.round((visitOn(dog, c) ? VISIT_STEP_S : TURN_STEP_S) / SIM_DT) === 0 && mayTurn && desire.goal === null && desire.face !== null &&
    (petting || d.routine.kind === 'player' || (d.routine.kind !== 'toy' && (m.backTurnedFor ?? 0) > 0))) {
    const spot = turnRoom(dog, desire.face, c);
    if (spot) turnStep = { ...spot, face: desire.face, stay: goal, until: now + TURN_STEP_MAX_S };
  }
  const lateSteps = heldSteps - Math.round(TURN_OVER_S / SIM_DT), lateLook = lateSteps >= 0 && lateSteps % Math.round(TURN_STEP_S / SIM_DT) === 0;
  // Still held with its back to the viewer. It looks once more for room (the regular look waits while a toy is in the air);
  // with none, it turns past the toys where it stands. (Not at a bowl, where the turn onto its food keeps off the toy, body.ts,
  // and a dog waits its turn. A close visit tries its own ways round first, for VISIT_OVER_S.)
  const inVisit = d.routine.kind === 'attend';
  if (!turnStep && !letBe && free && !atCare && lateLook && (inVisit || (m.backTurnedFor ?? 0) > 0) && desire.goal === null && desire.face !== null &&
    (!inVisit || heldSteps >= Math.round(VISIT_OVER_S / SIM_DT)) && (!nudge || nudge.stage === 'done')) {
    const begun = { stay: goal, until: now + TURN_STEP_MAX_S, late: !inVisit }, spot = turnRoom(dog, desire.face, c);
    const past = spot ? null : turnPastToys(dog, desire.face, d.holding !== null, c);
    if (spot) turnStep = { ...spot, face: desire.face, ...begun };
    else if (past) {
      turnStep = { to: null, ...past, ...begun, over: true };
      offFrom = goal === null ? null : { goal, during: d.routine.kind };
      overToy = true;
    }
  }
  if (turnStep) {
    const inside = pack.meal !== undefined && propExit(dog.pos, pack.radius, c.layout) !== null;
    if (turnStep.to && !inside && arrived(dog.pos, turnStep.to)) turnStep = { ...turnStep, to: null };
    // (It finishes the turn it found room for, whatever it would like to face meanwhile.)
    const face = turnStep.face;
    const left = angleDelta(dog.heading, faceHeading(face, dog.pos, c.layout.player) ?? dog.heading);
    // (Past the toys, it steps off one still under it before it does anything else.)
    // (Held part-way after all, by another dog that has come up, it steps off from there.)
    const round = Math.abs(left) < ALIGN_RAD, partWay = m.turnStep?.over === true && heldSteps > 0 && heldSteps % Math.round(TURN_OVER_HELD_S / SIM_DT) === 0;
    if (turnStep.over && !turnStep.to && ((round && now >= (turnStep.again ?? 0)) || partWay)) {
      const off = offToys(dog.pos, dog.heading, d.holding !== null, HEAD_DOWN.has(dog.action), fetching(dog), c) ?? (round && turnStep.then && canSetOff(dog, turnStep.then, d.holding !== null, c) ? turnStep.then : null);
      // (With no way off for now, it goes on trying to come round and looks again in a moment. Round already, it stands there
      // until there is one, never sitting or lying down over the toy, unless it is about to walk on.)
      // (It turns to where there is one, if that is what it takes.)
      const turnTo = off === null && round && !walksOn ? headingOff(dog, d.holding !== null, c) : null;
      if (off === 'clear' || (off === null && walksOn)) turnStep = null;
      else if (turnTo !== null) turnStep = { ...turnStep, face: turnTo, round: null, then: null, again: now + TURN_OVER_HELD_S, until: now + TURN_STEP_MAX_S };
      else turnStep = { ...turnStep, to: off, again: now + TURN_OVER_HELD_S, until: off !== null ? now + TURN_STEP_MAX_S : round ? Math.max(turnStep.until, now + 2 * TURN_OVER_HELD_S) : turnStep.until };
    }
    if (!turnStep) { /* It is done, clear of the toys. */ } else if (turnStep.to) desire = { ...desire, posture: 'stand', goal: turnStep.to, gait: 'walk', face: null, loop: 'idle', ...(inside ? {} : { back: true }) };
    else if (Math.abs(left) < TURNED_RAD && !turnStep.over) turnStep = null;
    else {
      if (turnStep.round !== null && Math.sign(left) === turnStep.round) turnStep = { ...turnStep, round: null };
      desire = { ...desire, goal: null, face, ...(turnStep.over ? { posture: 'stand', loop: petting ? 'petted' : 'idle' } : {}) };
    }
  }
  // Whatever it would do next: it neither sits nor lies down before it is clear of that toy.
  if (overToy && desire.posture !== 'stand' && stablePosture(dog) === 'stand') desire = { ...desire, posture: 'stand', loop: petting ? 'petted' : 'idle' };
  // A reach down to pick a toy up waits in the queue only while something still wants it (its fetch at the
  // pickup, or a nudge's push), and a set-down only while it carries a toy: a dog called away meanwhile
  // never puts its head down at nothing later (the toss audit saw a pickup at nothing; the heads check
  // found one played long after, into the other dog's face).
  const wantsPickup = (d.routine.kind === 'toy' && d.routine.stage === 'pickup') || nudge?.stage === 'push';
  if ((!wantsPickup && d.body.queue.includes('pickup')) || (d.holding === null && d.body.queue.includes('drop'))) {
    d.body = { ...d.body, queue: d.body.queue.filter((g) => (g !== 'pickup' || wantsPickup) && (g !== 'drop' || d.holding !== null)) };
  }
  // What a hold is counted against (Mind.stuck, Mind.onSpot): the routine's goal, or, with none, the one
  // added above (finishing a hop, backing out of a bowl, stepping clear of a rim), so a dog held up on
  // one of those still shows its idle and its routine's give-up still comes (the review found a back-out
  // from the bowl held by a toy, showing its walk on the spot for 15 s).
  const heldGoal = goal ?? desire.goal;
  const heldAligned = goal ? aligned : desire.align === true;
  const frame = {
    pos: dog.pos, heading: dog.heading, speed: dog.speed, action: dog.action, actionStartedAt: dog.actionStartedAt,
    posturePhase: dog.posturePhase, posture: dog.posture, body: d.body,
  };
  // The turn onto its food, made on its place there: no other turn at the bowl (side-on to the viewer, say).
  const meal = d.routine.kind === 'food' ? bowlPlaces(env, 'food-bowl') : null;
  const res = stepBody(frame, desire, { pack, layout: c.layout, neighbours: c.neighbours, holding: d.holding !== null, now, round: turnStep?.to === null ? turnStep.round : null, pastToys: turnStep?.over === true,
    // (Its step to where it can turn keeps clear of every toy, however long it stood here first.)
    heldFor: turnStep?.to ? 0 : Math.max(heldShort?.seconds ?? 0, m.onSpot?.seconds ?? 0), tripFor: toBowl ? m.bowlTrip?.seconds : undefined,
    stillTurn: d.routine.kind === 'attend' || (atCare && (desire.align || desire.loop === 'sniff' || desire.loop === 'eat' || desire.loop === 'drink') &&
      (!desire.goal || arrived(dog.pos, desire.goal)))
      ? { visit: d.routine.kind === 'attend', meal: meal !== null && desire.face === meal.face && onBowlPlace(dog.pos, meal), heldFor: turnHeldFor, toys: lyingToys(scratch.toys, null) }
      : undefined,
    // (Waiting for a toy still in the air, any time on one spot counts: it is not yet held up on its way.)
    heldHere: firm === 'waiting' ? m.onSpot?.seconds ?? 0 : Math.min(m.onSpot?.seconds ?? 0, heldShort?.seconds ?? 0) });
  d.body = res.body;
  // Toys change hands at the one-shot's contact; the clip itself plays on to its end. A reach down to
  // nose a toy aside pushes it on as its nose meets it, then (rarely) a fetch's own pickup waiting on
  // the same reach still gets its go.
  const carried = d.holding;
  let nosed = m.nosed ?? null;
  // (Its reach waited for room, so its nose is still coming down as the time for the push is over: that is its one try too.)
  const late = m.nudge?.stage === 'push' && nudge?.stage === 'done' && now >= m.nudge.until && dog.mind.body.gesture === 'pickup' ? m.nudge : null;
  if (late) nosed = withNosed(nosed, late);
  if (res.contact === 'pickup' && nudge?.stage === 'push') {
    const pushed = pushToy(nudge, res.pos, res.heading, env, c);
    if (pushed) glance = pushed;
    // (Its nose came down and nothing moved.)
    else nosed = withNosed(nosed, nudge);
    nudge = { ...nudge, stage: 'done', until: now + NUDGE_AGAIN_S };
    if (d.routine.kind === 'toy' && d.routine.stage === 'pickup') toyContact(env, d, 'pickup', res.pos, res.heading);
  } else if (res.contact === 'pickup' || res.contact === 'drop') toyContact(env, d, res.contact, res.pos, res.heading);
  // On its way to a toy and not going after it any more: the game a visit met there is over (Mind.metGame).
  if (d.metGame && d.holding !== d.metGame.toy && (d.routine.kind !== 'toy' || d.routine.toy !== d.metGame.toy)) d.metGame = undefined;
  // A toy it has just set down is left where it is for a moment (world.ts): it never noses aside what it has just let go of.
  const setDown = carried !== null && d.holding === null ? { toy: carried, at: res.pos, until: now + SET_DOWN_S } : m.setDown && m.setDown.until > now ? m.setDown : null;
  if (d.holding !== null) {
    const toy = scratch.toys[d.holding];
    if (toy) scratch.toys[d.holding] = { ...toy, heldBy: dog.id, inFlight: null, pos: mouthPoint(res.pos, res.heading, pack) };
  }

  // Authored gestures and naps keep their own head motion; the gaze layer stays out of them, and out
  // of an eat clip that aims the head itself at the bowl (a player's glance still lifts it).
  const clipAims = pack.meal?.clipAimsHead === true && glancing === null && desire.lookAt !== 'player' &&
    res.action === resolveAction(pack, 'eat') && (d.routine.kind === 'food' || d.routine.kind === 'water');
  const aimed = res.body.gesture !== null || res.posture === 'nap' || clipAims ? null : desire.lookAt;
  // Never a turn of the head across another dog's face close by: it looks straight ahead instead.
  let lookAt = aimed !== null && acrossAHead(aimed, res.pos, res.heading, pack, c) ? null : aimed;
  // Getting up to go somewhere (still sitting or lying, rising, with somewhere to be): it looks where it
  // is going, or straight ahead (when what it watches is past another dog's head, up at the player or
  // straight ahead), its head up; never left to its clip's head, low or turned aside, while it rises
  // (the review of the toss fixes: a dog sent after a toss rising with its head down to one side).
  if (lookAt === null && res.body.gesture === null && res.posture !== 'stand' && res.posture !== 'nap' && desire.goal !== null) {
    const straight = ahead(res.pos, res.heading, LOOK_AHEAD_M);
    // (A goal right in front of it would tip its head down to the floor: then straight ahead, near level.)
    const ways: readonly LookTarget[] = aimed !== null ? ['player', straight] : distance(res.pos, desire.goal) >= LOOK_GOAL_MIN_M ? [desire.goal, straight] : [straight];
    lookAt = ways.find((at) => !acrossAHead(at, res.pos, res.heading, pack, c)) ?? null;
  }
  const shownWant = noticeableWant({ wants: d.wants });
  const backTurned = res.posture === 'stand' && res.speed < MOVING_MPS &&
    Math.abs(angleDelta(headingTo(res.pos, viewerPoint(c.layout)), res.heading)) > BACK_TO_VIEWER_RAD;
  // Walking on round the toys in its way, it is getting there: any hold starts afresh from here, as the trip's own
  // count does (world.ts tripOn), so nothing of an earlier hold, or of an earlier toy, goes with it.
  // (Only while it walks: that count also waits at none, while another dog stands close on ahead.)
  const walkedOn = roundToys && m.bowlTrip?.seconds === 0 && dog.speed >= pack.walkSpeed / 2 && m.bowlTrip.round < ROUND_MOST_S;
  // Inside a bowl's circle its body still has to back out (navigation cameTo, as body.ts has it), however near its goal lies: it is not there yet.
  const short = (goal: Vec2): boolean => !cameTo(res.pos, goal, pack.radius, c.layout, pack.meal !== undefined);
  // A bowl visit starts walking only after the dog finishes getting up.
  const changingPostureForBowl = atCare && (res.posturePhase === 'enter' || res.posturePhase === 'exit');
  const next: SimDog = {
    id: dog.id,
    pos: res.pos,
    heading: res.heading,
    speed: res.speed,
    action: res.action,
    actionStartedAt: res.actionStartedAt,
    posturePhase: res.posturePhase,
    posture: res.posture,
    mood: dog.mood,
    wants: d.wants,
    // The brighter look eases back toward the resting expression over time.
    attentive: d.attentive,
    lookAt,
    holding: d.holding,
    petting,
    rng: d.rng,
    mind: {
      ...m,
      routine: d.routine,
      body: d.body,
      greeted: d.greeted,
      crowdedFor,
      // Short of a final pose means further than the body's own exactness allows, not just the loose arrival.
      // (While a one-shot plays, it gets up for a bowl, or it steps up to a toy to nose it aside, it is not held
      // up on its way: the hold waits; nor while the toy it is going to pick up is still in the air.)
      // (Stepping aside to give way, Mind.giveWay, neither adds to a hold nor ends it: back on its way, the
      // routine's own give-up still comes in time.)
      // (Where it stepped off a toy at its place it is not held up either: Mind.offFrom.)
      // (Nor while it turns past a toy first: it has not set off yet.)
      stuck: desire.back || turnStep?.over ? heldShort : heldGoal && !(offFrom && desire.goal === null && steppedOffAt(dog, heldGoal)) && firm !== 'waiting' && (heldAligned ? distance(res.pos, heldGoal) > ALIGN_M : short(heldGoal))
        ? res.body.gesture !== null || changingPostureForBowl || (nudge && nudge.stage !== 'done') ? heldShort : holdShortOf(walkedOn ? null : heldShort, heldGoal, res.pos, res.speed)
        : null,
      turnHeldFor: res.held && !takingMouthful ? turnHeldFor + SIM_DT : 0,
      turnStep,
      offFrom,
      overToy,
      backTurnedFor: backTurned ? (m.backTurnedFor ?? 0) + SIM_DT : 0,
      glance,
      tossWatch,
      setDown,
      nextToy,
      via,
      pressedFor,
      giveWay,
      // On its way somewhere, how long it has stayed within HOLD_M of one spot (body.ts stands it still past a moment).
      onSpot: turnStep?.over ? m.onSpot ?? null : heldGoal && !(offFrom && desire.goal === null && steppedOffAt(dog, heldGoal)) && !heldAligned && short(heldGoal)
        ? changingPostureForBowl
          ? (m.onSpot ?? null)
          : m.onSpot && distance(res.pos, m.onSpot.at) < HOLD_M ? { at: m.onSpot.at, seconds: m.onSpot.seconds + SIM_DT } : { at: res.pos, seconds: 0 }
        : null,
      nudge: nudge && nudge.until > now ? nudge : null,
      nosed,
      moodHold: d.moodHold && d.moodHold.until > now ? d.moodHold : null,
      wagUntil: d.wagUntil,
      ateServing: d.ateServing,
      ...(d.metGame !== m.metGame && { metGame: d.metGame }),
      startedMovingAt: dog.speed < MOVING_MPS && res.speed >= MOVING_MPS ? now : m.startedMovingAt,
      shownWant,
      askedAt,
      asks,
      invitedAt,
      answered,
    },
  };
  const mood = deriveMood(next, next.mind, now, c.newMoods);
  if (mood !== dog.mood) scratch.events.push({ kind: 'mood', dog: dog.id, mood });
  if (shownWant !== m.shownWant) scratch.events.push({ kind: 'want', dog: dog.id, want: shownWant });
  return mood === dog.mood ? next : { ...next, mood };
}
