/**
 * What a dog does next when nothing is asking for it: one seeded weighted draw over routines,
 * weighted only by the pack's personality, preferences, habits and the dog's current wants. Calm,
 * low-energy dogs linger; energetic ones change activity more often.
 */
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type SpotId, type ToyId } from '../game/ids';
import { BED_REACH, bedUnder, type HomeLayout } from '../scenes/home/layout';
import { viewerFrom } from './body';
import { inviteTarget, napsTouching } from './habits';
import { distance, forwardOf, headingTo } from './math';
import { reachablePoint, settlePoint } from './navigation';
import { besidePlayer, startFood, startLook, startPlayer, startToy, startWater, TRAVEL_S } from './plan';
import { nextRandom, pickWeighted, randomRange } from './rng';
import type { Routine, SimDog } from './state';
import type { BowlState, Posture, ToyState, Vec2 } from './types';
import { NOTICE_AT } from './wants';

export interface RoutineEnv {
  readonly pack: DogPack;
  readonly layout: HomeLayout;
  readonly now: number;
  readonly bowls: BowlState;
  readonly toys: Readonly<Partial<Record<ToyId, ToyState>>>;
  readonly others: readonly SimDog[];
  /** Roster position and size, for places beside the player. */
  readonly index: number;
  readonly count: number;
}

/** A named place, or the rug when this home has no such place (a layout older than the pack). */
const spotOf = (layout: HomeLayout, id: SpotId): HomeLayout['spots'][SpotId] =>
  (Object.hasOwn(layout.spots, id) ? layout.spots[id] : undefined) ?? layout.spots.rug;

/** Seconds scale: 0.4 for the most energetic dog, 1.4 for the calmest. */
const lingerOf = (pack: DogPack): number => 1.4 - pack.personality.energy;

const foodReady = (bowls: BowlState): boolean => bowls.food !== null && bowls.foodLeft > 0;
const waterReady = (bowls: BowlState): boolean => bowls.water > 0.05;

/** The nearest toy lying free on the floor that no other dog is already after, if any (two dogs at one toy meet nose to nose). */
function freeToy(pos: Vec2, toys: RoutineEnv['toys'], others: RoutineEnv['others']): ToyId | null {
  let best: ToyId | null = null;
  let bestD = Infinity;
  for (const id of TOY_IDS) {
    const toy = toys[id];
    if (!toy || toy.heldBy !== null || toy.inFlight) continue;
    if (others.some((o) => o.mind.routine.kind === 'toy' && o.mind.routine.toy === id)) continue;
    const d = distance(pos, toy.pos);
    if (d < bestD) { best = id; bestD = d; }
  }
  return best;
}

function randomFloorPoint(rng: number, radius: number, layout: HomeLayout): readonly [Vec2, number] {
  const { minX, maxX, minZ, maxZ } = layout.floor;
  const [x, a] = randomRange(rng, minX + 0.15, maxX - 0.15);
  const [z, b] = randomRange(a, minZ + 0.15, maxZ - 0.3);
  return [reachablePoint({ x, z }, radius, layout), b];
}

/** A random floor point that does not leave the dog standing across a bed's rim (a few draws). */
function wanderPoint(rng: number, radius: number, layout: HomeLayout): readonly [Vec2, number] {
  let [goal, next] = randomFloorPoint(rng, radius, layout);
  for (let tries = 0; tries < 6 && bedUnder(layout, goal, radius); tries++) [goal, next] = randomFloorPoint(next, radius, layout);
  return [goal, next];
}

/** How far past its middle a sitting dog's body reaches; a lying dog stretches about its radius. */
const SIT_REACH_M = 0.12;
/** Close enough to a bed's middle to be resting in the bed. */
export const IN_BED_M = 0.15;

/**
 * Where a dog about to sit or lie down where it stands should settle instead: null when right here
 * is fine (clear of every bed, or already in the middle of one), else just clear of the bed it
 * would lie across. A bed is only a resting place for a dog whose nap spot it is, since a dog
 * longer than the bed would hang over its rim.
 */
export function restPlace(pos: Vec2, posture: Posture, radius: number, layout: HomeLayout): Vec2 | null {
  const reach = posture === 'sit' ? SIT_REACH_M : radius;
  const bed = bedUnder(layout, pos, reach);
  if (!bed || distance(pos, bed) < IN_BED_M) return null;
  const clear = BED_REACH + reach + 0.05;
  // Away from the bed's middle, or toward the room's middle when a wall is in the way.
  const middle = { x: 0, z: 0 };
  for (const from of [pos, middle]) {
    const dir = forwardOf(distance(from, bed) > 1e-3 ? headingTo(bed, from) : headingTo(bed, middle));
    const goal = reachablePoint({ x: bed.x + dir.x * clear, z: bed.z + dir.z * clear }, radius, layout);
    if (!bedUnder(layout, goal, reach)) return goal;
  }
  return null;
}

/** Somewhere about 1.2 m away from a dog that has stayed too close, clear of props and walls. */
export function spaceGoal(self: Vec2, other: Vec2, radius: number, layout: HomeLayout): Vec2 | null {
  const away = headingTo(other, self);
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) {
    const dir = forwardOf(away + (turn * Math.PI) / 8);
    const goal = reachablePoint({ x: self.x + dir.x * 1.2, z: self.z + dir.z * 1.2 }, radius, layout);
    if (distance(goal, other) > 0.65 && distance(goal, self) > 0.35 && !bedUnder(layout, goal, radius)) return goal;
  }
  return null;
}

type Choice = 'wander' | 'sniff' | 'look' | 'sit' | 'lie' | 'nap' | 'sunbeam' | 'food' | 'water' | 'toy' | 'player' | 'watch' | 'invite';

export function chooseRoutine(dog: SimDog, env: RoutineEnv): { readonly routine: Routine; readonly rng: number } {
  const { pack, layout, now } = env;
  const p = pack.personality, w = dog.wants, prefs = pack.preferences;
  const linger = lingerOf(pack);
  const toy = freeToy(dog.pos, env.toys, env.others);
  const playmate = inviteTarget(dog, pack, env.others, now);
  const weights: Record<Choice, number> = {
    wander: 0.9 + p.energy,
    sniff: 0.5 + p.boldness * 0.6,
    look: 0.5 + (1 - p.boldness) * 0.4,
    sit: 0.6 * linger,
    lie: 0.4 * linger + w.rest,
    nap: w.rest >= NOTICE_AT ? 3 + w.rest * 4 : 0,
    sunbeam: prefs.sunbeamLover ? 1.4 + w.rest : 0,
    food: foodReady(env.bowls) && !dog.mind.snubbedServing && w.snack >= 0.25 ? 1 + w.snack * 6 * (0.4 + p.foodDrive) : 0,
    water: waterReady(env.bowls) && w.drink >= 0.3 ? 1 + w.drink * 5 : 0,
    toy: toy ? p.playfulness * (0.6 + w.play * 4) : 0,
    player: p.sociability * (0.5 + w.attention * 4),
    watch: 0.3 + p.focus * (1 - p.energy) * 1.6,
    invite: playmate ? 0.35 + w.play * 1.5 : 0,
  };
  const [choice, r0] = pickWeighted(dog.rng, weights);
  let rng = r0;
  const draw = (lo: number, hi: number): number => {
    const [v, next] = randomRange(rng, lo, hi);
    rng = next;
    return v;
  };
  const rest = (posture: 'sit' | 'lie' | 'nap', goal: Vec2 | null, hold: number, facing: number | null = null, touching = false): Routine =>
    ({ kind: 'rest', posture, goal, facing, hold, settledAt: null, ...(touching ? { touching } : {}), until: now + TRAVEL_S + hold });

  switch (choice) {
    case 'wander': {
      const [goal, next] = wanderPoint(rng, pack.radius, layout);
      rng = next;
      return { routine: { kind: 'wander', goal, then: draw(0, 1) < 0.6 ? 'sniff' : 'look', until: now + TRAVEL_S }, rng };
    }
    case 'sniff':
      return { routine: { kind: 'sniff', until: now + draw(2, 4.5) * linger }, rng };
    case 'look': {
      const toPlayer = draw(0, 1) < p.sociability;
      const [point, next] = randomFloorPoint(rng, 0, layout);
      rng = next;
      return { routine: startLook(now, toPlayer ? 'player' : point, draw(2, 4)), rng };
    }
    case 'sit': {
      const facing = draw(0, 1) < p.sociability ? headingTo(dog.pos, viewerFrom(layout.player)) : null;
      return { routine: rest('sit', null, draw(5, 12) * linger, facing), rng };
    }
    case 'lie':
      return { routine: rest('lie', null, draw(8, 16) * linger), rng };
    case 'nap': {
      // touching-nap: just petted, a sleepy dog naps pressed up against the player, facing them.
      if (napsTouching(dog, pack, now)) return { routine: rest('nap', besidePlayer(layout, pack, env.index, env.count), draw(20, 40), 0, true), rng };
      const spot = spotOf(layout, prefs.napSpot);
      // A spot on a perch (the sofa's seat, a bed) is the goal itself: the dog hops up or steps in.
      // Once there it curls up facing the room (the spot's own facing is the way it steps in).
      const onSeat = layout.perches?.some((perch) => perch.spot === prefs.napSpot) ?? false;
      const goal = onSeat ? spot : settlePoint(spot, pack.radius, layout);
      return { routine: rest('nap', goal, draw(20, 40), onSeat ? headingTo(spot, viewerFrom(layout.player)) : spot.facing ?? null), rng };
    }
    case 'sunbeam': {
      const spot = layout.spots.sunbeam;
      return { routine: rest('lie', settlePoint(spot, pack.radius, layout), draw(12, 24), spot.facing ?? null), rng };
    }
    case 'food':
      return { routine: startFood(now), rng };
    case 'water':
      return { routine: startWater(now), rng };
    case 'toy':
      if (toy) return { routine: startToy(now, toy, draw(0, 1) < 0.25 + p.sociability * 0.5, null), rng };
      break;
    case 'player':
      return { routine: startPlayer(now, false), rng };
    case 'invite':
      if (playmate) return { routine: { kind: 'invite', target: playmate.id, stage: 'go', stageUntil: 0, until: now + 14 }, rng };
      break;
    case 'watch': {
      const other = env.others.length > 0 && draw(0, 1) < 0.6 ? env.others[Math.floor(draw(0, env.others.length))] : undefined;
      return { routine: { kind: 'watch', target: other?.id ?? null, until: now + TRAVEL_S + draw(6, 12) * linger }, rng };
    }
    default:
      break;
  }
  const [, next] = nextRandom(rng);
  return { routine: { kind: 'idle', until: now + 1.5 }, rng: next };
}
