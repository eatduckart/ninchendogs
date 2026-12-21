/**
 * G22. A dog can step over a small toy on the way. Before settling, find room for
 * the whole pose, keeping ordinary prop, bed and head clearance.
 */
import type { DogPack } from '../dogs/types';
import type { ToyId } from '../game/ids';
import type { HomeLayout } from '../scenes/home/layout';
import { clearance, footprint, FOOTPRINT_GAP_M, gripReach, headSpace, pointClearance, type Placed } from './footprint';
import { ahead, distance, headingTo } from './math';
import { clearLine, isFree, type Neighbour } from './navigation';
import { bowlPlaces, type Draft, type PlanEnv } from './plan';
import { restPlace } from './routines';
import type { Mind, Routine, SimDog } from './state';
import { floorMotion, lyingToys } from './tossPath';
import { nudgeFlight, nudgeNoseGap, type FloorToy } from './toyBodies';
import type { Posture, Vec2 } from './types';

/** Check the entire capsule, including the small turn still possible at posture entry. */
export function restClear(pos: Vec2, heading: number, pack: DogPack, floor: readonly FloorToy[]): boolean {
  const body: Placed = { pos, heading, footprint: footprint(pack, false) };
  const turn = 0.2 * Math.max(body.footprint.front, body.footprint.rear);
  return floor.every((toy) => pointClearance(toy.pos, body) >= toy.reach + turn);
}

/**
 * The shortest nearby step with room to turn before lying down. Allow for the last
 * 5 cm of a walk. The chosen point stays with this routine, including while it gets up.
 */
export function stepClear(pos: Vec2, posture: Posture, pack: DogPack, layout: HomeLayout, floor: readonly FloorToy[], dogs: readonly Neighbour[]): Vec2 | null {
  const body = footprint(pack, false);
  const turnRoom = Math.max(body.front, body.rear) + body.halfWidth + 0.05;
  const towardRoom = headingTo(pos, layout.spots.rug);
  for (const step of [0.15, 0.25, 0.35, 0.45, 0.55, 0.65]) {
    for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
      const heading = towardRoom + turn * Math.PI / 6;
      const at = ahead(pos, heading, step);
      if (floor.some((t) => distance(at, t.pos) < turnRoom + t.reach)) continue;
      if (!isFree(at, pack.radius, layout) || !clearLine(pos, at, pack.radius, layout) || restPlace(at, posture, pack.radius, layout)) continue;
      const there = { pos: at, heading, footprint: headSpace(pack, false, false) };
      if (dogs.every((n) => clearance(there, n) >= FOOTPRINT_GAP_M)) return at;
    }
  }
  return null;
}

/** The final stand point and heading at a bowl, including the whole body behind the muzzle. */
export function bowlSpace(env: PlanEnv, r: Routine, floor: readonly FloorToy[]): { toy: FloorToy; reserve: Placed } | null {
  const { dog, scratch, pack } = env;
  if (r.kind !== 'food' && r.kind !== 'water') return null;
  if (r.stage === 'wait' || dog.mind.pendingServing) return null;
  const food = r.kind === 'food';
  const claim = food ? scratch.eater : scratch.drinker;
  if (claim !== null && claim !== dog.id) return null;
  if (food ? !scratch.bowls.foodLeft : scratch.bowls.water <= 0.05) return null;
  const place = bowlPlaces(env, food ? 'food-bowl' : 'water-bowl');
  const reserve = { pos: place.at, heading: place.face, footprint: footprint(pack, false) };
  const toy = floor.find((t) => pointClearance(t.pos, reserve) < t.reach + FOOTPRINT_GAP_M);
  return toy ? { toy, reserve } : null;
}

/** The last toy set down stays put for a moment unless this dog has already stepped clear. */
export function justSetDown(dog: SimDog, now: number): ToyId | null {
  const s = dog.mind.setDown;
  return s && s.until > now && distance(dog.pos, s.at) < 0.4 ? s.toy : null;
}

/**
 * Come to the nearest clear side, even if already standing over the toy. Try the roll
 * now and check it again at contact. A toy being watched, fetched, or just set down waits.
 */
export function prepareNudge(env: PlanEnv, d: Draft, toy: FloorToy, reserve: Placed): Mind['nudge'] {
  const { dog, now, pack, scratch, layout, bodies = [] } = env;
  if (dog.posture !== 'stand' || dog.posturePhase || d.holding || d.body.gesture || d.body.queue.length) return null;
  if (justSetDown(dog, now) === toy.id || (scratch.toys[toy.id]?.sight?.until ?? 0) > now) return null;
  if (env.others.some((o) => o.mind.routine.kind === 'toy' && o.mind.routine.toy === toy.id)) return null;
  const reach = gripReach(pack) + nudgeNoseGap(toy.id);
  const from = headingTo(toy.pos, dog.pos);
  const widest = Math.max(pack.radius, ...bodies.map((n) => n.radius));
  const lying = lyingToys(scratch.toys, toy.id);
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
    const standAt = ahead(toy.pos, from + turn * Math.PI / 6, reach);
    if (!isFree(standAt, pack.radius, layout)) continue;
    const heading = headingTo(standAt, toy.pos);
    const low = { pos: standAt, heading, footprint: headSpace(pack, false, true) };
    if (bodies.some((n) => clearance(low, n) < FOOTPRINT_GAP_M)) continue;
    const there = { pos: standAt, heading, footprint: footprint(pack, false) };
    if (!nudgeFlight(toy.pos, there, heading, bodies, widest, layout, now, floorMotion(toy.id), lying, toy.reach, reserve)) continue;
    return {
      toy: toy.id, at: toy.pos, way: heading, stage: 'approach', place: { standAt, reserve },
      kind: d.routine.kind, routineUntil: d.routine.until, until: now + 2 + distance(standAt, dog.pos) / pack.walkSpeed,
    };
  }
  return null;
}
