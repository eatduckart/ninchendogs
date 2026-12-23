/**
 * Toy play: chase a toy (after it lands), pick it up, then either bring it back to the player
 * and drop it there, or slip off a little way with it and play alone for a while. A dog with
 * keep-away may first lead the player on a loop with the toy (tease) before it is caught. Every
 * toy ends on the floor, reachable, whatever interrupts the game.
 */
import type { DogPack } from '../dogs/types';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { contactCue, gripReach, queueGesture, type Desire } from './body';
import type { ToyId } from '../game/ids';
import { clearance, footprint, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, MUZZLE_M, passingSpace, pawsOf, withHead } from './footprint';
import { lyingToys, STAND_SHIFT_M, TOY_GAP_M, TOY_SIZE_M } from './tossPath';
import { ahead, angleDelta, distance, headingTo } from './math';
import { arrived, isFree, settlePoint, sweepClear, turnClear } from './navigation';
import { slipPoint } from './habits';
import { emit, finish, GIVE_UP_S, playerSlot, reached, recordCare, startToy, still, stablePosture, stuckTime, travel, turnLetBe, type Draft, type PlanEnv } from './plan';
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
/** Turned to within this of the heading it sets a toy down at (setDownHeading), it sets it down (radians). */
const SET_DOWN_FACE_RAD = 0.1;
/** The longest a dog turns to where its head has room before it sets a toy down for another (roomyHeading), and how long that turn may be held (seconds). */
const SET_DOWN_TURN_S = 2;
const TURN_HELD_S = 0.25;
/** Turned to within this of that heading, it is there (radians). */
const ROOMY_FACE_RAD = 0.01;
/** Room its lowered head keeps from a bowl, the basket and a bed's rim as drawn (metres). */
const HEAD_ROOM_M = 0.015;
/** How often it goes on a little further to find that room, and how much longer each lets the game last (seconds). */
const ROOMY_TRIES = 2;
/** How far the basket's rim and a bed's long end are drawn past the circle dogs walk round (props.ts, metres). */
const BASKET_PAST_M = 0.027;
const BED_PAST_M = 0.036;
/** How far off it looks for such a place (metres), and how much further it would rather go than turn round by a radian. */
const ROOMY_WALKS_M: readonly number[] = [0.3, 0.45, 0.6, 0.75, 0.9];
const ROOMY_TURN_COST_M = 0.1;
const ROOMY_TRY_S = 10;
/** Each metre a set-down toy would reach under another dog counts as this many metres less room. */
const UNDER_DOG_WEIGHT = 10;
/** A spot for a toy that the floor's edge would move further than this (a wall, a bowl, a bed's rim right there) is not used. */
const SET_DOWN_SHIFT_M = 0.02;
/** Having brought a toy back, a dog with another tossed toy waiting for it (Mind.nextToy) pauses only this long before going after it. */
const NEXT_TOY_PAUSE_S = 0.8;
/** How close the mouth must be for a pickup to take hold. */
export const MOUTH_REACH = 0.35;
/**
 * How square to a toy a dog turns before its pickup starts. A pickup with a contact cue eases the
 * last of the way itself, so it starts closer to square; one without keeps the looser tolerance.
 */
export const REACH_FACE_TOLERANCE = 0.1;
const FACE_TOLERANCE = 0.3;
/**
 * The ways round a toy a dog may come to it from, as turns from the way straight from where the dog
 * is (radians), nearest first: another dog at the toy, or a prop or wall right there, and it comes to
 * it from the next side that is clear.
 */
const STAND_TURNS: readonly number[] = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.1, -2.1, Math.PI];
/**
 * A dog whose grip, turned to a toy, would be within this of it reaches for it from where it stands
 * (its pickup eases the last of the way): held up this long a little short of where it would stand, or
 * with no side of the toy clear.
 */
const STRETCH_M = 0.05;
const STRETCH_AFTER_S = 0.5;
/** Whether a dog at `pos`, turned to a toy at `target`, has its grip within STRETCH_M of it (never with the toy under its chin). */
const withinStretch = (pos: Vec2, target: Vec2, pack: DogPack): boolean => Math.abs(distance(pos, target) - gripReach(pack)) <= STRETCH_M;
/** With no side of a toy clear (another dog right at it), a dog waits this long, watching it, before it lets it be. */
const TAKEN_WAIT_S = 1.5;
/** A side of a toy within this of one a dog was held up on its way to counts as that side (routine blocked). */
const BLOCKED_SIDE_RAD = 0.4;
/** Held up this long on its way to where it would stand to pick up a toy, a dog comes to the toy from another side. */
const ROUND_AFTER_S = 1;

/**
 * Where a dog stands to pick up `toy`, lying at `target`: its grip reach from the toy, on the side
 * it comes from, or, when that place is inside another dog's room (its head given room), by another
 * toy lying out, or moved off by a prop or the room's edge, on the nearest side round the toy that is
 * clear (one by another toy only when no side is clear of the toys);
 * `keep` (the side it is already coming to) while that stays clear, so it never wavers between two. Never
 * on a side in `blocked`. Null when no side is clear just now.
 */
export function pickupStand(env: PlanEnv, target: Vec2, toy: ToyId, blocked: readonly number[] = [], keep: number | null = null): { readonly at: Vec2; readonly side: number } | null {
  const { dog, pack, layout } = env;
  // (In its game with a toy it walks round every other toy lying out with its paws and body, toyBodies restingToyBodies.)
  const paws = pawsOf(footprint(pack, false));
  const lying = lyingToys(env.scratch.toys, toy);
  const reach = gripReach(pack);
  const from = distance(dog.pos, target) > 1e-6 ? headingTo(target, dog.pos) : dog.heading + Math.PI;
  // (Its head down to the toy there, kept clear of the other dogs.)
  const mine = headSpace(pack, false, true);
  const floor = perchHeightAt(layout, target);
  // The side it is already coming to, while that stays clear, then the nearest sides first; a side clear of
  // the other toys too before one with a toy by it (which it noses aside on its way, world.ts startNudge).
  const sides = [...(keep === null ? [] : [keep]), ...STAND_TURNS.map((turn) => from + turn)];
  let roomy: { readonly at: Vec2; readonly side: number } | null = null;
  for (const side of sides) {
    if (blocked.some((b) => Math.abs(angleDelta(b, side)) < BLOCKED_SIDE_RAD)) continue;
    const want = ahead(target, side, reach);
    const at = settlePoint(want, pack.radius, layout);
    if (distance(at, want) > STAND_SHIFT_M || Math.abs(perchHeightAt(layout, at) - floor) > 1e-6) continue;
    const self = { pos: at, heading: headingTo(at, target), footprint: mine };
    if (!(env.bodies ?? []).every((n) => clearance(self, n) >= FOOTPRINT_GAP_M)) continue;
    if (lying.every((t) => clearance({ ...self, footprint: paws }, { pos: t.pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: t.reach } }) >= FOOTPRINT_GAP_M)) return { at, side };
    roomy ??= { at, side };
  }
  return roomy;
}

/** Where the carry grip meets the floor, for a dog at `pos` facing `heading`. */
export const mouthPoint = (pos: Vec2, heading: number, pack: DogPack): Vec2 => ahead(pos, heading, gripReach(pack));

export function planToy(env: PlanEnv, d: Draft, start: ToyRoutine): Desire {
  const { scratch, now, pack, dog } = env;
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

  // One toy at a time: with another one still in its mouth, it first sets that down, turned to where its head has room.
  // With no such way to face, or that turn held (another dog or a toy right by it), it lets the new toy be and goes
  // off a little way with the one it has to where there is room, to play there and set it down the same way. (A toss is kept for after that.)
  if (d.holding !== null && d.holding !== r.toy) {
    if (d.body.gesture === 'drop' || d.body.queue.includes('drop')) return still('stand');
    const turn = roomyTurn(env, d.holding, r, set);
    if (turn === 'there') {
      d.body = queueGesture(d.body, 'drop');
      return still('stand');
    }
    if (turn) return turn;
    if (r.tossed) d.nextToy = r.toy;
    const own = startToy(now, d.holding, false, null) as ToyRoutine;
    set({ ...own, stage: 'slip', points: [roomyPoint(env, d.holding)], teased: true, roomy: ROOMY_TRIES });
  }

  switch (r.stage) {
    case 'chase': {
      // A distractible dog's sniff on the way, unless it is held up on its way there: then it goes
      // straight on after the toy, never dawdling on the spot.
      if (r.detour && r.stageUntil === 0 && !reached(dog, r.detour) && stuckTime(dog, r.detour) > ROUND_AFTER_S) set({ ...r, detour: null });
      if (r.detour) {
        if (!reached(dog, r.detour)) return travel(r.detour, 'walk', null);
        if (r.stageUntil === 0) set({ ...r, stageUntil: now + 1.5 });
        if (now < r.stageUntil) return still('stand', 'sniff');
        set({ ...r, detour: null, stageUntil: 0 });
      }
      const target = restsAt(toy);
      // While the toy is still in the air (or waits to be tossed), the dog only gets ready: it is not yet held up on its way.
      const flying = toy.inFlight !== null || (toy.then ?? null) !== null;
      // (Tossed again as it reached for it, the toy is a new one to come to.)
      if (flying && r.reaching) set({ ...r, reaching: false });
      let stand = pickupStand(env, target, start.toy, r.blocked, r.side ?? null);
      // Held up on its way there (another dog, a toy or the furniture in the way, and stepping round it
      // gets it no nearer): it comes to the toy from another side, never treading on the spot.
      if (!flying && stand && stuckTime(dog, stand.at) > ROUND_AFTER_S) {
        const blocked = [...(r.blocked ?? []), stand.side];
        set({ ...r, blocked });
        stand = pickupStand(env, target, start.toy, blocked);
      }
      const look: LookTarget = flying ? { toy: start.toy } : target;
      // There, and its turn to the toy let be for another dog still right by it (plan turnLetBe): it lets the toy be, as
      // one held up on its way does (brain.ts), rather than try the turn again and again. (Facing it already, or with room
      // to turn to it now, it picks it up. Under the player's hand it is another turn it lets be.)
      const reachTolerance = contactCue(pack, 'pickup') === null ? FACE_TOLERANCE : REACH_FACE_TOLERANCE;
      const facing = Math.abs(angleDelta(dog.heading, headingTo(dog.pos, target))) <= reachTolerance;
      const self = headSpace(pack, false, HEAD_DOWN.has(dog.action)), bodies = env.bodies ?? [];
      if (!flying && !facing && !dog.petting && (r.reaching || (stand && arrived(dog.pos, stand.at))) &&
        turnLetBe(dog, dog.mind.giveWay, self, bodies) && !turnClear(dog.pos, dog.heading, headingTo(dog.pos, target), withHead(pack, false), bodies)) {
        finish(d, now);
        return still('stand', 'idle', null, target);
      }
      // Already within a stretch of it (held a little short of where it would stand, or with no side clear
      // just now): it reaches for it from here.
      // (Once it does, it stays with that: a turn on the spot is no hold, so its hold would start afresh and it would set off again.)
      const stretch = !flying && (r.reaching === true || !stand || stuckTime(dog, stand.at) > STRETCH_AFTER_S) && withinStretch(dog.pos, target, pack);
      if (stretch) {
        if (!r.reaching) set({ ...r, reaching: true });
        if (!facing) return still('stand', 'idle', target, target);
        d.body = queueGesture(d.body, 'pickup');
        set({ ...r, stage: 'pickup', stageUntil: 0 });
        return { ...still('stand', 'idle', target, target), reach: target };
      }
      if (!stand) {
        // No side of the toy clear just now (another dog right at it, the furniture or other toys round it):
        // it never presses in, nor circles. It waits where it is, watching the toy, and if nothing has
        // cleared after TAKEN_WAIT_S it lets the toy be and does something else.
        // (Its wait starts only once the toy is down: while it flies, it only gets ready.)
        if (flying) { if (r.stageUntil !== 0) set({ ...r, stageUntil: 0 }); }
        else if (r.stageUntil === 0) set({ ...r, stageUntil: now + TAKEN_WAIT_S });
        else if (now >= r.stageUntil) finish(d, now);
        return still('stand', 'idle', target, look);
      }
      if (r.stageUntil !== 0) set({ ...r, stageUntil: 0 });
      if (r.side !== stand.side) set({ ...r, side: stand.side });
      const standAt = stand.at;
      if (!flying && arrived(dog.pos, standAt)) {
        // Turn to the toy first so the authored pickup actually meets it.
        if (!facing) return still('stand', 'idle', target, target);
        d.body = queueGesture(d.body, 'pickup');
        set({ ...r, stage: 'pickup' });
        return { ...still('stand', 'idle', target, target), reach: target };
      }
      // (While the toy flies, or waits to be tossed, its head follows the toy itself up its arc; only once
      // it is down does it look at the spot. Never down at the landing while the toy is still up.)
      // Where it stands to pick the toy up is firm: it never settles for somewhere near it, and it goes
      // round whatever is in the way (another dog at the toy: it comes to the toy from another side).
      // Only held up on its way that long with the toy down does it let the toy be.
      if (!flying && stuckTime(dog, standAt) > GIVE_UP_S) finish(d, now);
      return { ...travel(standAt, 'trot', target, 'stand', look), firm: flying ? 'waiting' : true };
    }
    case 'pickup':
      return { ...still('stand', 'idle', toy.pos, toy.pos), reach: toy.pos };
    case 'slip': {
      const goal = r.points[0];
      // (Playing on for want of room, it stays where it is held up rather than press on.)
      if (!goal || reached(dog, goal) || stuckTime(dog, goal) > (r.roomy === undefined ? GIVE_UP_S : TURN_HELD_S)) {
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
        // Turned a little, if it must, so there is room ahead of its muzzle to set the toy down (setDownHeading).
        const toward = dog.holding !== null && stablePosture(dog) === 'stand' ? setDownHeading(dog.pos, dog.heading, pack, dog.holding, env) : dog.heading;
        if (Math.abs(angleDelta(dog.heading, toward)) > SET_DOWN_FACE_RAD) return still('stand', 'idle', toward, 'player');
        d.body = queueGesture(d.body, 'drop');
        set({ ...r, stage: 'drop' });
        return still('stand', 'idle', toward === dog.heading ? 'player' : toward, 'player');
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
        // Here because its head had no room where it wanted to set the toy down: it looks for that room here too,
        // and with none goes on a little further, ROOMY_TRIES times at most.
        const turn = r.roomy !== undefined && d.holding !== null ? roomyTurn(env, d.holding, r, set) : 'there';
        if (turn && turn !== 'there') return turn;
        if (!turn && r.roomy) {
          set({ ...r, stage: 'slip', points: [roomyPoint(env, r.toy)], stageUntil: 0, until: r.until + ROOMY_TRY_S, roomy: r.roomy - 1, clear: undefined });
          return still('stand');
        }
        d.body = queueGesture(d.body, 'drop');
        set({ ...r, stage: 'drop' });
      }
      // (Its back to the viewer a while, it turns to be side-on at least: brain.ts BACK_TURN_S.)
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
  return setDownSearch(pos, heading, pack, toy, env).at;
}

/** The turns, either way, a dog that has brought a toy back tries before it sets it down, to find room ahead of its muzzle (radians). */
const SET_DOWN_TURNS = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05] as const;

/**
 * The heading a dog at `pos` turns to before it sets `toy` down: its own when there is room ahead of its
 * muzzle (setDownSpot finds a spot clear of every other toy and every dog), else the nearest turn either
 * way that has it; its own when none does. Toys brought back to the player's feet crowd there: it never
 * sets one into another (the busy-play check found one set 1.5 mm into another, at the front edge).
 */
export function setDownHeading(pos: Vec2, heading: number, pack: DogPack, toy: ToyId, env: PlanEnv): number {
  for (const turn of SET_DOWN_TURNS) if (setDownSearch(pos, heading + turn, pack, toy, env).clear) return angleDelta(0, heading + turn);
  return heading;
}

/** The turns, either way, a dog beside a bowl, the basket or a bed tries for room for its head (radians), nearest first; never right round, which could go either way. */
const ROOMY_TURNS: readonly number[] = [0, ...Array.from({ length: 11 }, (_, i) => (i + 1) * (Math.PI / 12)).flatMap((a) => [a, -a])];

/**
 * Whether a dog at `pos` facing `heading` can set `toy` down there: its lowered head and the whole toy clear of the bowls,
 * the basket and the beds as drawn, and room for the toy among the others (setDownSearch).
 */
function roomyAt(pos: Vec2, heading: number, pack: DogPack, toy: ToyId, env: PlanEnv): boolean {
  const self = { pos, heading, footprint: headSpace(pack, true, true) }, drawn = drawnProps(env.layout);
  if (!drawn.every((o) => clearance(self, { pos: o, heading: 0, footprint: { front: 0, rear: 0, halfWidth: o.r } }) >= HEAD_ROOM_M)) return false;
  const { at, clear } = setDownSearch(pos, heading, pack, toy, env);
  return clear && drawn.every((o) => distance(at, o) >= o.r + TOY_SIZE_M[toy]);
}

/** The furniture on the floor as far as it is drawn (props.ts): past the circles dogs walk round for the basket and the beds. */
export function drawnProps(layout: HomeLayout): readonly (Vec2 & { readonly r: number })[] {
  return layout.obstacles.map((o) => {
    const spot = Object.entries(layout.spots).find(([, at]) => at && distance(at, o) < 0.01)?.[0];
    return { x: o.x, z: o.z, r: o.r + (spot === 'toy-basket' ? BASKET_PAST_M : spot?.startsWith('bed-') ? BED_PAST_M : 0) };
  });
}

const propsOf = (layout: HomeLayout) => layout.obstacles.map((o) => ({ pos: { x: o.x, z: o.z }, radius: 0, heading: 0, footprint: { front: 0, rear: 0, halfWidth: o.r }, toy: false }));

/** The nearest heading with that room which a dog at `pos` can turn to, clear of everything on the way; null when there is none. */
function roomyHeading(pos: Vec2, heading: number, pack: DogPack, toy: ToyId, env: PlanEnv): number | null {
  const props = propsOf(env.layout), self = withHead(pack, true), body = passingSpace(pack, true, false);
  for (const turn of ROOMY_TURNS) {
    const to = angleDelta(0, heading + turn), dir = Math.sign(turn) || 1;
    if (roomyAt(pos, to, pack, toy, env) && (turn === 0 || (sweepClear(pos, heading, to, dir, self, env.bodies ?? []) && sweepClear(pos, heading, to, dir, body, props)))) return to;
  }
  return null;
}

/**
 * A place a little way off where a dog that walks straight there arrives with room to set `toy` down: the nearest, a
 * smaller turn first, with free floor all the way and no other dog by it; when there is none, off as after a pickup (slipPoint).
 */
function roomyPoint(env: PlanEnv, toy: ToyId): Vec2 {
  const { dog, pack, layout, others } = env;
  let best: Vec2 | null = null, least = Infinity;
  for (const turn of ROOMY_TURNS) for (const metres of ROOMY_WALKS_M) {
    const heading = dog.heading + turn, at = ahead(dog.pos, heading, metres), cost = metres + Math.abs(turn) * ROOMY_TURN_COST_M;
    if (cost >= least || others.some((o) => distance(o.pos, at) < pack.radius + env.radiusOf(o.id) + ROOMY_WALKS_M[0]!)) continue;
    if (!ROOMY_WALKS_M.every((m) => m > metres || isFree(ahead(dog.pos, heading, m), pack.radius, layout)) || perchHeightAt(layout, at) > 0) continue;
    if (roomyAt(at, heading, pack, toy, env)) [best, least] = [at, cost];
  }
  return best ?? slipPoint(env, dog.pos);
}

/**
 * A dog about to set `toy` down, turning to where its head has room: what it shows meanwhile, 'there' once it faces that
 * way, null when there is no such way or the turn is held. The way is chosen once and kept, so it never turns to and fro.
 */
function roomyTurn(env: PlanEnv, toy: ToyId, r: ToyRoutine, set: (next: ToyRoutine) => void): Desire | 'there' | null {
  const { now, pack, dog } = env;
  const to = r.clear?.to ?? roomyHeading(dog.pos, dog.heading, pack, toy, env);
  if (to === null || !roomyAt(dog.pos, to, pack, toy, env)) return null;
  // (Just short of it counts only with the same room there: a long toy can come to lie elsewhere for half a degree.)
  const off = Math.abs(angleDelta(dog.heading, to));
  if (off < 1e-6 || (off < ROOMY_FACE_RAD && roomyAt(dog.pos, dog.heading, pack, toy, env))) {
    set({ ...r, clear: undefined });
    return 'there';
  }
  if (r.clear && (now >= r.clear.by || dog.mind.turnHeldFor >= TURN_HELD_S)) return null;
  if (!r.clear) set({ ...r, clear: { to, by: now + SET_DOWN_TURN_S } });
  return still('stand', 'idle', to);
}

function setDownSearch(pos: Vec2, heading: number, pack: DogPack, toy: ToyId, env: PlanEnv): { readonly at: Vec2; readonly clear: boolean } {
  const front = gripReach(pack) + MUZZLE_M + FOOTPRINT_GAP_M + Math.min(TOY_SIZE_M[toy], SET_DOWN_REACH_M);
  const lying = lyingToys(env.scratch.toys, toy);
  const self = { pos, heading, footprint: footprint(pack, false) };
  /**
   * How far a toy set down at `at` would reach under another dog (its head given room), past the gap
   * bodies keep, weighed UNDER_DOG_WEIGHT to a metre of room: never under one while anywhere else will
   * do, and only as little under as it must.
   */
  const underDog = (at: Vec2): number => UNDER_DOG_WEIGHT * Math.max(0, ...(env.bodies ?? []).map((n) =>
    FOOTPRINT_GAP_M - clearance({ pos: at, heading: 0, footprint: { front: 0, rear: 0, halfWidth: TOY_SIZE_M[toy] } }, n)));
  /** How much room a toy set down at `at` has from every other toy, past the gap toys keep (TOY_GAP_M). */
  const room = (at: Vec2): number => Math.min(Infinity, ...lying.map((t) => distance(at, t.pos) - (TOY_SIZE_M[toy] + t.reach + TOY_GAP_M)));
  let best: Vec2 | null = null, most = -Infinity;
  for (const [reach, turn] of SET_DOWN_TRIES) {
    const want = ahead(pos, heading + turn, front + reach);
    const at = settlePoint(want, TOY_RADIUS, env.layout);
    // Where it was put, ahead of the muzzle: not moved off it by a wall or the furniture right there
    // (back under its chin or round beside its shoulder).
    if (distance(at, want) > SET_DOWN_SHIFT_M || clearance(self, { pos: at, heading: 0, footprint: { front: 0, rear: 0, halfWidth: 0 } }) < FOOTPRINT_GAP_M) continue;
    // (Wholly past the tip of its muzzle along the way it faces, however little the floor's edge moved it.)
    if ((at.x - pos.x) * Math.sin(heading) + (at.z - pos.z) * Math.cos(heading) <= self.footprint.front + self.footprint.halfWidth) continue;
    // (Room counted to a metre at most, so a spot under another dog never wins on room alone.)
    const under = underDog(at), r = Math.min(1, room(at)) - under;
    if (r >= 0 && under === 0) return { at, clear: true };
    // (Crowded all round, or another dog right there: the try with the most room, still ahead of its muzzle.)
    if (r > most) [best, most] = [at, r];
  }
  // Facing a wall or the furniture too closely for any of that, or another toy lying in every way ahead
  // with more room below its mouth (the front edge of the floor and a toy beside it): straight down from its mouth.
  const below = belowMouth(mouthPoint(pos, heading, pack), env.layout);
  return { at: best === null || Math.min(1, room(below)) - underDog(below) > most ? below : best, clear: false };
}

/**
 * Straight down from a dog's mouth: right there, even past the edge of the floor dogs stand on (its
 * head reaches out over it, by a wall); with its head over a bowl, the basket or a bed's rim, just off
 * the edge of it.
 */
function belowMouth(mouth: Vec2, layout: HomeLayout): Vec2 {
  // (The floor runs on toward the camera past the edge dogs stand on: a head reaching out over that edge sets it down right there too.)
  const inRoom = Math.abs(mouth.x) <= layout.roomHalfWidth - TOY_RADIUS && mouth.z >= layout.wallZ + TOY_RADIUS;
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
    // The pickup answers every waiting request right at contact, even between retries.
    scratch.toys[r.toy] = { ...toy, heldBy: dog.id, pos: mouth, ...(toy.asked ? { asked: null } : {}) };
    d.holding = r.toy;
    d.routine = r.attend && dog.mind.closeUntil !== undefined
      ? { kind: 'attend', until: dog.mind.closeUntil }
      : r.toPlayer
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
  recordCare(scratch, dog.id, 'play', r.tossed === true);
  d.wants = easeWant(d.wants, 'play', DROP_PLAY_EASE);
  if (r.toPlayer) {
    d.attentive = Math.min(1, d.attentive + FETCH_BOOST);
    d.moodHold = { mood: 'proud', until: now + 3 };
    // A short, hopeful sit in front of the player after bringing the toy back; only a moment's pause when
    // another toy the player tossed meanwhile waits for it (Mind.nextToy, brain.ts).
    const stay = dog.mind.nextToy ? NEXT_TOY_PAUSE_S : 6;
    d.routine = { kind: 'player', stage: 'stay', called: false, stageUntil: now + Math.min(4, stay), until: now + stay };
  } else finish(d, now);
}
