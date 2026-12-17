/**
 * Where a tossed toy flies and lands, kept clear of every dog. Pure geometry over the floor plane;
 * no state.
 *
 * A toss leaves from the front of the room (the player's place, on the camera's side) and travels
 * in a straight line over the floor to where it lands; the engine draws it as an arc above that
 * line (homeScene flightPoint). The arc's height is never relied on: each dog is treated as filling
 * the whole height of the room over its footprint (footprint.ts), so a toss whose line over the
 * floor keeps PATH_CLEAR_M from every dog's body never meets one at any height, and never lands on
 * one or out of sight behind one.
 *
 * At launch the whole line keeps PATH_CLEAR_M from every body. While the toy is in the air its
 * remaining line (from where it is now to where it lands) is a body of its own on the floor
 * (flightBodies), which every dog's steering already keeps clear of (navigation footprintsAllow):
 * a dog may stand, turn or move beside it, never step, turn or reach into it. The line only shrinks
 * as the toy flies, so a dog that moves during the flight still never meets the toy.
 */
import type { HomeLayout } from '../scenes/home/layout';
import { closestPair, FOOTPRINT_GAP_M, spine, type Placed } from './footprint';
import { distance, headingTo } from './math';
import { reachablePoint, type Neighbour } from './navigation';
import type { ToyState, Vec2 } from './types';

/** Half the longest toy (the rope and the chicken are about 22 cm long, and a toy turns as it flies). */
export const TOY_REACH_M = 0.11;
/** Free floor kept between a toy in the air (whichever way it turns) and every dog's body. */
export const FLIGHT_CLEAR_M = 0.05;
/** Half the width of a flying toy's remaining line, as a body dogs keep clear of. */
export const FLIGHT_HALF_WIDTH_M = TOY_REACH_M + FLIGHT_CLEAR_M;
/**
 * At launch, the line from where a toss leaves to where it lands keeps at least this far from every
 * dog's body: the flight's own width, the gap footprints keep (so no dog starts the flight already
 * closer to it than steering allows), and a little more.
 */
export const PATH_CLEAR_M = FLIGHT_HALF_WIDTH_M + FOOTPRINT_GAP_M + 0.03;
/**
 * Whether a landing spot is in plain view is judged along the floor from this far behind the player's
 * place: about where the close and follow framings stand on a portrait phone (camera.ts), low and
 * looking along the room, so a dog hides much of the floor behind it. The camera looks down a little,
 * so a line along the floor is the stricter test.
 */
const VIEW_BACK_M = 2.9;
/** In plain view: the whole toy clears every dog's outline as seen from there. */
export const SIGHT_CLEAR_M = TOY_REACH_M;
/**
 * A toss may leave from anywhere along the front of the room (one from the side reads as a toss from
 * beside the camera), but within this of the player's place it starts on screen even in the close
 * framing on a portrait phone (camera.ts; tossPath.test checks it), so it leaves from farther along
 * only when nothing nearer is clear.
 */
export const ON_SCREEN_SHIFT_M = 0.6;
const ORIGIN_STEP_M = 0.1;
/** The floor is searched on this grid for a clear landing spot when the asked-for one is not clear. */
const GRID_M = 0.1;
/**
 * The middle of the view, where a moved landing spot is looked for first: well inside the close
 * framing on a portrait phone (camera.ts), which widens with distance, so no further to either side
 * of the view point than this share of the way from it.
 */
const VIEW_SPREAD = 0.2;
/** A moved landing spot is at least this far into the room, clear of the Care drawer along the bottom of the screen. */
export const MIN_TOSS_M = 0.6;
/**
 * Scoring a moved toss, in metres of distance from the asked-for spot: a spot not in plain view
 * counts as far away indeed (it is only chosen when nothing in view is clear), and one outside the
 * middle of the view or a toss leaving farther along the front than ON_SCREEN_SHIFT_M as far away
 * too (each only when nothing nearer the middle is clear); one farther from the player than a dog
 * counts a little extra per dog (open floor in front of the dogs is preferred), one close to a dog a
 * little extra, and a toss leaving away from the player's place a little extra per metre (more per
 * metre beyond ON_SCREEN_SHIFT_M, so a toss from off to the side stays as near the middle as it can).
 */
const HIDDEN_COST = 100;
const ASIDE_COST = 10;
const BEHIND_COST = 0.4;
const OPEN_M = 0.4;
const ORIGIN_COST = 0.5;
const FAR_ORIGIN_COST = 2;

/** The least free floor between the line `from`-`to` and any of `bodies` (Infinity with none). */
export function pathClearance(from: Vec2, to: Vec2, bodies: readonly Placed[]): number {
  let least = Infinity;
  for (const b of bodies) {
    const [p, q] = spine(b.pos, b.heading, b.footprint);
    least = Math.min(least, closestPair(from, to, p, q).distance - b.footprint.halfWidth);
  }
  return least;
}

/** Where landing spots are judged from: behind the player's place, on the camera's side. */
export const viewPoint = (layout: HomeLayout): Vec2 => ({ x: layout.player.x, z: layout.player.z + VIEW_BACK_M });

/** Whether a toy at `spot` is in plain view, not hidden behind any of `bodies`. */
export const inView = (spot: Vec2, layout: HomeLayout, bodies: readonly Placed[]): boolean =>
  pathClearance(viewPoint(layout), spot, bodies) >= SIGHT_CLEAR_M;

/** Whether a toss from `from` to `to` keeps clear of every one of `bodies` all the way. */
export const clearToss = (from: Vec2, to: Vec2, bodies: readonly Placed[]): boolean =>
  pathClearance(from, to, bodies) >= PATH_CLEAR_M;

export interface TossPath {
  readonly from: Vec2;
  readonly to: Vec2;
}

/**
 * Points along the front of the room a toss may leave from, nearest first: the player's place, then
 * out to either side as far as the floor goes, starting on the side the toss was asked toward.
 */
export function tossOrigins(layout: HomeLayout, requested: Vec2): Vec2[] {
  const { player, floor } = layout;
  const first = requested.x >= player.x ? 1 : -1;
  const out: Vec2[] = [player];
  const steps = Math.floor(Math.max(floor.maxX - player.x, player.x - floor.minX) / ORIGIN_STEP_M + 1e-9);
  for (let k = 1; k <= steps; k++) {
    for (const side of [first, -first]) {
      const x = player.x + side * k * ORIGIN_STEP_M;
      if (x >= floor.minX - 1e-9 && x <= floor.maxX + 1e-9) out.push({ x, z: player.z });
    }
  }
  return out;
}

/** Whether `spot` is in the middle of the view, where a moved toss is looked for first. */
export function inMiddleOfView(spot: Vec2, layout: HomeLayout): boolean {
  const view = viewPoint(layout);
  return Math.abs(spot.x - view.x) <= VIEW_SPREAD * (view.z - spot.z) + 1e-9;
}

/** landingSpots depends only on the layout and the radius, so each set is worked out once. */
const spotCache = new WeakMap<HomeLayout, Map<number, readonly Vec2[]>>();

/**
 * The spots a moved toss may land on, besides the asked-for one: a grid over the whole floor, from
 * MIN_TOSS_M into the room back to the far wall, each where a dog of `radius` can walk, each listed
 * once (grid points beside a prop can come to the same walkable spot), in a fixed order.
 */
export function landingSpots(layout: HomeLayout, radius: number): readonly Vec2[] {
  let byRadius = spotCache.get(layout);
  if (!byRadius) spotCache.set(layout, (byRadius = new Map()));
  const known = byRadius.get(radius);
  if (known) return known;
  const { player, floor } = layout;
  const out: Vec2[] = [];
  const seen = new Set<string>();
  const cols = Math.floor((floor.maxX - floor.minX) / GRID_M + 1e-9), rows = Math.floor((floor.maxZ - floor.minZ) / GRID_M + 1e-9);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const p = reachablePoint({ x: floor.minX + i * GRID_M, z: floor.minZ + j * GRID_M }, radius, layout);
      const key = `${p.x},${p.z}`;
      if (p.z > player.z - MIN_TOSS_M + 1e-9 || seen.has(key)) continue;
      seen.add(key);
      out.push(Object.freeze(p));
    }
  }
  const spots = Object.freeze(out);
  byRadius.set(radius, spots);
  return spots;
}

/**
 * Where a toss toward `requested` leaves from and lands, given the dogs' `bodies` as they stand. A
 * landing spot is one a dog of `radius` can walk to (reachablePoint), so every toss can end in a
 * pick-up. The asked-for spot is kept whenever the line to it from the player's place is clear of
 * every dog and it is in plain view. Otherwise the clear toss scoring best is chosen: never one
 * landing hidden behind a dog while one in view is clear, nor one leaving farther along the front
 * than ON_SCREEN_SHIFT_M or landing outside the middle of the view while a toss in view nearer the
 * middle is clear; among the rest, the landing nearest the asked-for spot, preferring open floor in front of
 * the dogs. The toss leaves from along the front of the room instead of the player's own place
 * whenever that scores better: when a dog is in the way there (most often one that has just brought
 * a toy back and sits at the player's feet), or when leaving half a metre along brings the landing
 * more than a quarter of a metre nearer the asked-for spot. Null only when no line from anywhere
 * along the front into the room is clear (dogs crowding the whole front of the room); the toss then
 * does not happen, as with a toy a dog is holding.
 */
export function tossPath(requested: Vec2, radius: number, layout: HomeLayout, bodies: readonly Placed[]): TossPath | null {
  const asked = reachablePoint(requested, radius, layout);
  const player = layout.player;
  if (clearToss(player, asked, bodies) && inView(asked, layout, bodies)) return { from: player, to: asked };

  const spots = [asked, ...landingSpots(layout, radius)];
  // How each spot looks from the player's side, worked out once. The asked-for spot is never aside.
  const extra = spots.map((spot, i) => {
    const hidden = inView(spot, layout, bodies) ? 0 : HIDDEN_COST;
    const aside = i > 0 && !inMiddleOfView(spot, layout) ? ASIDE_COST : 0;
    const out = distance(player, spot);
    let behind = 0;
    for (const b of bodies) if (out > distance(player, b.pos)) behind += BEHIND_COST;
    return hidden + aside + behind + Math.max(0, OPEN_M - pathClearance(spot, spot, bodies));
  });

  let best: TossPath | null = null, bestScore = Infinity;
  // Origins come nearest first and their cost only grows, so once it alone reaches the best score no later one can win.
  for (const from of tossOrigins(layout, requested)) {
    const along = distance(from, player);
    const beyond = along - ON_SCREEN_SHIFT_M;
    const shift = along * ORIGIN_COST + (beyond > 1e-9 ? ASIDE_COST + beyond * FAR_ORIGIN_COST : 0);
    if (shift >= bestScore) break;
    if (pathClearance(from, from, bodies) < PATH_CLEAR_M) continue;
    const shortest = Math.min(MIN_TOSS_M, distance(from, asked));
    for (let i = 0; i < spots.length; i++) {
      const to = spots[i] as Vec2;
      const score = distance(to, asked) + (extra[i] as number) + shift;
      if (score >= bestScore || distance(from, to) < shortest || !clearToss(from, to, bodies)) continue;
      best = { from, to };
      bestScore = score;
    }
  }
  return best;
}

/**
 * Each toy in the air as a body on the floor: its remaining line, from where it is now to where it
 * lands, FLIGHT_HALF_WIDTH_M wide each side. Dogs keep clear of these as they keep clear of each
 * other (stepWorld passes them along with the other dogs), so nothing a dog does meets a flying toy.
 */
export function flightBodies(toys: Readonly<Partial<Record<string, ToyState>>>): Neighbour[] {
  const out: Neighbour[] = [];
  for (const key of Object.keys(toys).sort()) {
    const toy = toys[key];
    const f = toy?.inFlight;
    if (!toy || !f) continue;
    out.push({
      pos: toy.pos,
      radius: 0,
      heading: headingTo(toy.pos, f.to),
      footprint: { front: distance(toy.pos, f.to), rear: 0, halfWidth: FLIGHT_HALF_WIDTH_M },
    });
  }
  return out;
}
