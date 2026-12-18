/**
 * Toy play: chase a toy (after it lands), pick it up, then either bring it back to the player
 * and drop it there, or slip off a little way with it and play alone for a while. A dog with
 * keep-away may first lead the player on a loop with the toy (tease) before it is caught. Every
 * toy ends on the floor, reachable, whatever interrupts the game.
 */
import type { DogPack } from '../dogs/types';
import { contactCue, gripReach, queueGesture, type Desire } from './body';
import { ahead, angleDelta, distance, headingTo } from './math';
import { arrived, settlePoint } from './navigation';
import { slipPoint } from './habits';
import { emit, finish, GIVE_UP_S, playerSlot, reached, still, stablePosture, stuckTime, toward, travel, type Draft, type PlanEnv } from './plan';
import { randomRange } from './rng';
import { restsAt } from './tossArc';
import type { Routine } from './state';
import { SIM_DT, type Vec2 } from './types';
import { easeWant } from './wants';

type ToyRoutine = Extract<Routine, { kind: 'toy' }>;

const PLAY_EASE = 0.05;
const DROP_PLAY_EASE = 0.25;
const FETCH_BOOST = 0.12;
/** A toy's resting radius on the floor. */
const TOY_RADIUS = 0.06;
/** How close the mouth must be for a pickup to take hold. */
export const MOUTH_REACH = 0.35;
/**
 * How square to a toy a dog turns before its pickup starts. A pickup with a contact cue eases the
 * last of the way itself, so it starts closer to square; one without keeps the looser tolerance.
 */
const REACH_FACE_TOLERANCE = 0.1;
const FACE_TOLERANCE = 0.3;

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
      if (stuckTime(dog, standAt) > GIVE_UP_S) finish(d, now);
      return travel(standAt, 'trot', target, 'stand', target);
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
 * Applies a pickup's or drop's contact: the toy changes hands here, and the clip plays on to its
 * end. `pos`/`heading` are the dog's after this step.
 */
export function toyContact(env: PlanEnv, d: Draft, gesture: 'pickup' | 'drop', pos: Vec2, heading: number): void {
  const { scratch, now, pack, dog, layout } = env;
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
  if (toy) scratch.toys[held] = { ...toy, heldBy: null, inFlight: null, pos: settlePoint(mouth, TOY_RADIUS, layout) };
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
