/**
 * What a dog does next when nothing is asking for it: one seeded weighted draw over routines,
 * weighted only by the pack's personality, preferences and the dog's current wants. Calm,
 * low-energy dogs linger; energetic ones change activity more often.
 */
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import type { HomeLayout } from '../scenes/home/layout';
import { distance, forwardOf, headingTo } from './math';
import { reachablePoint, settlePoint } from './navigation';
import { nextRandom, pickWeighted, randomRange } from './rng';
import type { Routine, SimDog } from './state';
import type { BowlState, ToyState, Vec2 } from './types';
import { NOTICE_AT } from './wants';

export interface RoutineEnv {
  readonly pack: DogPack;
  readonly layout: HomeLayout;
  readonly now: number;
  readonly bowls: BowlState;
  readonly toys: Readonly<Partial<Record<ToyId, ToyState>>>;
  readonly others: readonly SimDog[];
}

/** Long enough to cross the room twice; past this a routine gives up quietly. */
const TRAVEL_S = 20;

/** Seconds scale: 0.4 for the most energetic dog, 1.4 for the calmest. */
const lingerOf = (pack: DogPack): number => 1.4 - pack.personality.energy;

const foodReady = (bowls: BowlState): boolean => bowls.food !== null && bowls.foodLeft > 0;
const waterReady = (bowls: BowlState): boolean => bowls.water > 0.05;

/** The nearest toy lying free on the floor, if any. */
function freeToy(pos: Vec2, toys: RoutineEnv['toys']): ToyId | null {
  let best: ToyId | null = null;
  let bestD = Infinity;
  for (const id of TOY_IDS) {
    const toy = toys[id];
    if (!toy || toy.heldBy !== null || toy.inFlight) continue;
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

export const startFood = (now: number): Routine => ({ kind: 'food', stage: 'go', stageUntil: 0, until: now + TRAVEL_S + 30 });
export const startWater = (now: number): Routine => ({ kind: 'water', stage: 'go', started: false, stageUntil: 0, until: now + TRAVEL_S + 10 });
export const startPlayer = (now: number, called: boolean): Routine =>
  ({ kind: 'player', stage: 'go', called, stageUntil: 0, until: now + TRAVEL_S + 12 });
export const startToy = (now: number, toy: ToyId, toPlayer: boolean, detour: Vec2 | null): Routine =>
  ({ kind: 'toy', toy, stage: 'chase', toPlayer, detour, stageUntil: 0, until: now + TRAVEL_S + 25 });
export const startLook = (now: number, at: Vec2 | 'player', seconds: number): Routine => ({ kind: 'look', at, until: now + seconds });

/** Somewhere about 1.2 m away from a dog that has stayed too close, clear of props and walls. */
export function spaceGoal(self: Vec2, other: Vec2, radius: number, layout: HomeLayout): Vec2 | null {
  const away = headingTo(other, self);
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) {
    const dir = forwardOf(away + (turn * Math.PI) / 8);
    const goal = reachablePoint({ x: self.x + dir.x * 1.2, z: self.z + dir.z * 1.2 }, radius, layout);
    if (distance(goal, other) > 0.65 && distance(goal, self) > 0.35) return goal;
  }
  return null;
}

type Choice = 'wander' | 'sniff' | 'look' | 'sit' | 'lie' | 'nap' | 'sunbeam' | 'food' | 'water' | 'toy' | 'player' | 'watch';

export function chooseRoutine(dog: SimDog, env: RoutineEnv): { readonly routine: Routine; readonly rng: number } {
  const { pack, layout, now } = env;
  const p = pack.personality, w = dog.wants, prefs = pack.preferences;
  const linger = lingerOf(pack);
  const toy = freeToy(dog.pos, env.toys);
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
  };
  const [choice, r0] = pickWeighted(dog.rng, weights);
  let rng = r0;
  const draw = (lo: number, hi: number): number => {
    const [v, next] = randomRange(rng, lo, hi);
    rng = next;
    return v;
  };
  const rest = (posture: 'sit' | 'lie' | 'nap', goal: Vec2 | null, hold: number, facing: number | null = null): Routine =>
    ({ kind: 'rest', posture, goal, facing, hold, settledAt: null, until: now + TRAVEL_S + hold });

  switch (choice) {
    case 'wander': {
      const [goal, next] = randomFloorPoint(rng, pack.radius, layout);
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
      const facing = draw(0, 1) < p.sociability ? headingTo(dog.pos, layout.player) : null;
      return { routine: rest('sit', null, draw(5, 12) * linger, facing), rng };
    }
    case 'lie':
      return { routine: rest('lie', null, draw(8, 16) * linger), rng };
    case 'nap': {
      const spot = layout.spots[prefs.napSpot];
      return { routine: rest('nap', settlePoint(spot, pack.radius, layout), draw(20, 40), spot.facing ?? null), rng };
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
