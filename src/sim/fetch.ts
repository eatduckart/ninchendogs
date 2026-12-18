/**
 * Toy play: chase a toy (after it lands), pick it up, then either bring it back to the player
 * and drop it there, or slip off a little way with it and play alone for a while. A dog with
 * keep-away may first lead the player on a loop with the toy (tease) before it is caught. Every
 * toy ends on the floor, reachable, whatever interrupts the game.
 */
import type { DogPack } from '../dogs/types';
import { ROOM_HALF_WIDTH, type HomeLayout } from '../scenes/home/layout';
import { contactCue, gripReach, queueGesture, type Desire } from './body';
import type { ToyId } from '../game/ids';
import { clearance, footprint, FOOTPRINT_GAP_M, MUZZLE_M, withHeadRoom } from './footprint';
import { lyingToys, TOY_GAP_M, TOY_SIZE_M } from './tossPath';
import { ahead, angleDelta, distance, headingTo } from './math';
import { arrived, settlePoint } from './navigation';
import { slipPoint } from './habits';
import { emit, finish, GIVE_UP_S, playerSlot, reached, still, stablePosture, stuckTime, toward, travel, type Draft, type PlanEnv } from './plan';
import { randomRange } from './rng';
import { restsAt } from './tossArc';
import type { Routine } from './state';
import { SIM_DT, type LookTarget, type Vec2 } from './types';
import { easeWant } from './wants';

type ToyRoutine = Extract<Routine, { kind: 'toy' }>;

const PLAY_EASE = 0.05;
const DROP_PLAY_EASE = 0.25;
const FETCH_BOOST = 0.12;
/** A toy's resting radius on the floor. */
const TOY_RADIUS = 0.06;
/** A toy is set down at most this far (its own reach, for a round one) past the gap in front of the muzzle. */
const SET_DOWN_REACH_M = 0.05;
/**
 * Where else a toy is set down when another toy lies where it would go: further on, and turned a little
 * either way (metres, radians), at most about 37 degrees, still in front of the muzzle (crowded by the
 * front edge of the floor and another toy, the widest turns find room).
 */
const SET_DOWN_TRIES: readonly (readonly [number, number])[] = [[0, 0], [0, 0.4], [0, -0.4], [0.08, 0], [0.08, 0.6], [0.08, -0.6], [0.16, 0], [0, 0.65], [0, -0.65]];
/** A spot for a toy that the floor's edge would move further than this (a wall, a bowl, a bed's rim right there) is not used. */
const SET_DOWN_SHIFT_M = 0.02;
/** How close the mouth must be for a pickup to take hold. */
export const MOUTH_REACH = 0.35;
/**
 * How square to a toy a dog turns before its pickup starts. A pickup with a contact cue eases the
 * last of the way itself, so it starts closer to square; one without keeps the looser tolerance.
 */
export const REACH_FACE_TOLERANCE = 0.1;
const FACE_TOLERANCE = 0.3;
/** Waiting this long, this near, for a toy lying at another dog's head, a dog lets it be (sooner than plan GIVE_UP_S). */
const TAKEN_WAIT_S = 1.5;
const TAKEN_NEAR_M = 0.6;

/** Where the carry grip meets the floor, for a dog at `pos` facing `heading`. */
export const mouthPoint = (pos: Vec2, heading: number, pack: DogPack): Vec2 => ahead(pos, heading, gripReach(pack));

export function planToy(env: PlanEnv, d: Draft, start: ToyRoutine): Desire {
  const { scratch, now, pack, dog, layout } = env;
  const toy = scratch.toys[start.toy];
  if (!toy || (toy.heldBy !== null && toy.heldBy !== dog.id)) {
    finish(d, now);
    return still(stablePosture(dog));
  }
  d.wants = easeWant(d.wants, 'play', PLAY_EASE * SIM_DT);
  let r = start;
  const set = (next: ToyRoutine): void => {
    r = next;
    d.routine = next;
  };

  switch (r.stage) {
    case 'chase': {
      if (r.detour) {
        if (!reached(dog, r.detour)) return travel(r.detour, 'walk', null);
        if (r.stageUntil === 0) set({ ...r, stageUntil: now + 1.5 });
        if (now < r.stageUntil) return still('stand', 'sniff');
        set({ ...r, detour: null, stageUntil: 0 });
      }
      const target = restsAt(toy);
      const standAt = settlePoint(toward(target, dog.pos, gripReach(pack)), pack.radius, layout);
      if (!toy.inFlight && arrived(dog.pos, standAt)) {
        // Turn to the toy first so the authored pickup actually meets it.
        const tolerance = contactCue(pack, 'pickup') === null ? FACE_TOLERANCE : REACH_FACE_TOLERANCE;
        if (Math.abs(angleDelta(dog.heading, headingTo(dog.pos, target))) > tolerance) return still('stand', 'idle', target, target);
        d.body = queueGesture(d.body, 'pickup');
        set({ ...r, stage: 'pickup' });
        return { ...still('stand', 'idle', target, target), reach: target };
      }
      // While the toy flies (or waits to be tossed) its head follows the toy itself up its arc; only
      // once it is down does it look at the spot. Never down at the landing while the toy is still up.
      const look: LookTarget = toy.inFlight || toy.then ? { toy: start.toy } : target;
      // A toy lying at another dog's head (where it would stand to pick it up is inside that dog's room):
      // it never presses in. It waits where it is, a polite way off, watching the toy, and if the other
      // dog is still there after TAKEN_WAIT_S it lets the toy be and does something else.
      const taken = !toy.inFlight && !toy.then && (env.bodies ?? []).some((n) =>
        clearance({ pos: standAt, heading: headingTo(standAt, target), footprint: withHeadRoom(footprint(pack, false)) }, n) < FOOTPRINT_GAP_M);
      if (taken && distance(dog.pos, standAt) < TAKEN_NEAR_M) {
        if (r.stageUntil === 0) set({ ...r, stageUntil: now + TAKEN_WAIT_S });
        else if (now >= r.stageUntil) finish(d, now);
        return still('stand', 'idle', target, look);
      }
      if (r.stageUntil !== 0) set({ ...r, stageUntil: 0 });
      if (stuckTime(dog, standAt) > GIVE_UP_S) finish(d, now);
      return travel(standAt, 'trot', target, 'stand', look);
    }
    case 'pickup':
      return { ...still('stand', 'idle', toy.pos, toy.pos), reach: toy.pos };
    case 'slip': {
      const goal = r.points[0];
      if (!goal || reached(dog, goal) || stuckTime(dog, goal) > GIVE_UP_S) {
        set({ ...r, stage: 'play', points: [], stageUntil: 0 });
        return still('stand', 'play_bounce');
      }
      return travel(goal, 'trot', null);
    }
    case 'tease': {
      // Off with the toy in a loop; after the last point it heads back to be caught (carry).
      const goal = r.points[r.leg];
      if (!goal) {
        set({ ...r, stage: 'carry' });
        return still('stand', 'idle', 'player', 'player');
      }
      if (reached(dog, goal) || stuckTime(dog, goal) > GIVE_UP_S) set({ ...r, leg: r.leg + 1, stage: r.leg + 1 >= r.points.length ? 'carry' : 'tease' });
      return travel(goal, 'trot', 'player', 'stand', r.leg + 1 >= r.points.length ? 'player' : null);
    }
    case 'carry': {
      const slot = playerSlot(env);
      if (reached(dog, slot)) {
        d.body = queueGesture(d.body, 'drop');
        set({ ...r, stage: 'drop' });
        return still('stand', 'idle', 'player', 'player');
      }
      if (stuckTime(dog, slot) > GIVE_UP_S) {
        // Held up on the way back for a while: it sets the toy down where it is and moves on.
        d.body = queueGesture(d.body, 'drop');
        set({ ...r, stage: 'drop', toPlayer: false });
        return still('stand');
      }
      return travel(slot, 'walk', 'player', 'stand', distance(dog.pos, slot) < 1 ? 'player' : null);
    }
    case 'play': {
      if (r.stageUntil === 0) {
        const [seconds, rng] = randomRange(d.rng, 4, 7);
        d.rng = rng;
        set({ ...r, stageUntil: now + seconds });
      }
      if (now >= r.stageUntil) {
        d.body = queueGesture(d.body, 'drop');
        set({ ...r, stage: 'drop' });
      }
      return still('stand', 'play_bounce');
    }
    case 'drop':
      return still('stand', 'idle', r.toPlayer ? 'player' : null, r.toPlayer ? 'player' : null);
  }
}

/**
 * Where a dog at `pos` facing `heading` sets a toy down: on the floor just clear of its muzzle, ahead
 * of it (the toy leaves its mouth forward and down, never back into its own body), and clear of every
 * other toy lying out; turned a little to one side, or a little further on, when another toy is there.
 * Facing a wall or the furniture too closely for any of that, straight down from its mouth.
 */
function setDownSpot(pos: Vec2, heading: number, pack: DogPack, toy: ToyId, env: PlanEnv): Vec2 {
  const front = gripReach(pack) + MUZZLE_M + FOOTPRINT_GAP_M + Math.min(TOY_SIZE_M[toy], SET_DOWN_REACH_M);
  const lying = lyingToys(env.scratch.toys, toy);
  const self = { pos, heading, footprint: footprint(pack, false) };
  /** How much room a toy set down at `at` has from every other toy, past the gap toys keep (TOY_GAP_M). */
  const room = (at: Vec2): number => Math.min(Infinity, ...lying.map((t) => distance(at, t.pos) - (TOY_SIZE_M[toy] + t.reach + TOY_GAP_M)));
  let best: Vec2 | null = null, most = -Infinity;
  for (const [reach, turn] of SET_DOWN_TRIES) {
    const want = ahead(pos, heading + turn, front + reach);
    const at = settlePoint(want, TOY_RADIUS, env.layout);
    // Where it was put, ahead of the muzzle: not moved off it by a wall or the furniture right there
    // (back under its chin or round beside its shoulder).
    if (distance(at, want) > SET_DOWN_SHIFT_M || clearance(self, { pos: at, heading: 0, footprint: { front: 0, rear: 0, halfWidth: 0 } }) < FOOTPRINT_GAP_M) continue;
    const r = room(at);
    if (r >= 0) return at;
    // (Crowded all round: the try with the most room, still ahead of its muzzle.)
    if (r > most) [best, most] = [at, r];
  }
  // Facing a wall or the furniture too closely for any of that, or another toy lying in every way ahead
  // with more room below its mouth (the front edge of the floor and a toy beside it): straight down from its mouth.
  const below = belowMouth(mouthPoint(pos, heading, pack), env.layout);
  return best === null || room(below) > most ? below : best;
}

/**
 * Straight down from a dog's mouth: right there, even past the edge of the floor dogs stand on (its
 * head reaches out over it, by a wall); with its head over a bowl, the basket or a bed's rim, just off
 * the edge of it.
 */
function belowMouth(mouth: Vec2, layout: HomeLayout): Vec2 {
  const inRoom = Math.abs(mouth.x) <= ROOM_HALF_WIDTH - TOY_RADIUS && mouth.z >= layout.wallZ + TOY_RADIUS && mouth.z <= layout.floor.maxZ;
  const clear = layout.obstacles.every((o) => distance(mouth, o) >= o.r + TOY_RADIUS);
  return inRoom && clear ? mouth : settlePoint(mouth, TOY_RADIUS, layout);
}

/**
 * Applies a pickup's or drop's contact: the toy changes hands here, and the clip plays on to its
 * end. `pos`/`heading` are the dog's after this step.
 */
export function toyContact(env: PlanEnv, d: Draft, gesture: 'pickup' | 'drop', pos: Vec2, heading: number): void {
  const { scratch, now, pack, dog } = env;
  const r = d.routine;
  const mouth = mouthPoint(pos, heading, pack);
  if (gesture === 'pickup') {
    if (r.kind !== 'toy' || r.stage !== 'pickup') return;
    const toy = scratch.toys[r.toy];
    if (!toy || toy.heldBy !== null || toy.inFlight || distance(mouth, toy.pos) > MOUTH_REACH) {
      // Missed: the toy stays where it is and the dog simply moves on.
      finish(d, now);
      return;
    }
    scratch.toys[r.toy] = { ...toy, heldBy: dog.id, pos: mouth };
    d.holding = r.toy;
    d.routine = r.toPlayer
      ? { ...r, stage: 'carry', stageUntil: 0 }
      : { ...r, stage: 'slip', points: [slipPoint(env, pos)], leg: 0, stageUntil: 0 };
    emit(env, { kind: 'pickup', dog: dog.id, toy: r.toy });
    return;
  }
  const held = d.holding;
  if (held === null) return;
  const toy = scratch.toys[held];
  if (toy) scratch.toys[held] = { ...toy, heldBy: null, inFlight: null, pos: setDownSpot(pos, heading, pack, held, env) };
  d.holding = null;
  emit(env, { kind: 'drop', dog: dog.id, toy: held });
  if (r.kind !== 'toy' || r.toy !== held) return;
  emit(env, { kind: 'care', dog: dog.id, what: 'play' });
  d.wants = easeWant(d.wants, 'play', DROP_PLAY_EASE);
  if (r.toPlayer) {
    d.attentive = Math.min(1, d.attentive + FETCH_BOOST);
    d.moodHold = { mood: 'proud', until: now + 3 };
    // A short, hopeful sit in front of the player after bringing the toy back.
    d.routine = { kind: 'player', stage: 'stay', called: false, stageUntil: now + 4, until: now + 6 };
  } else finish(d, now);
}
