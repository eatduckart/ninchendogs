/**
 * Steering inside the open home room. The room is small and convex with a few round props,
 * so local steering (seek, slide around circles, keep apart from other dogs) is enough and
 * stays cheap and deterministic; no grid search is needed. A raised seat (a layout perch, such
 * as the sofa) is reached only by a straight hop from the point just in front of its spot.
 */
import type { HomeLayout, Perch } from '../scenes/home/layout';
import { clearance, closestPair, contact, FOOTPRINT_GAP_M, footprintReach, pawsOf, pointClearance, spine, surelyApart, type Footprint, type Placed } from './footprint';
import { angleDelta, clamp, distance, forwardOf, headingTo, turnToward } from './math';
import { SIM_DT, type Vec2 } from './types';

/** Closer than this to a goal counts as arrived. */
const ARRIVE_M = 0.05;
/** How quickly a walking dog turns (rad/s); fast enough to follow a curve, never a snap. */
const TURN_RATE = 4.5;
/** How far ahead of a prop a dog starts curving round it. */
const AVOID_MARGIN = 0.3;
/** Extra gap two dogs keep between their navigation circles. */
const DOG_GAP = 0.08;

/**
 * A final pose (a meal at the bowl) is reached exactly: within this distance the body sets the dog
 * on the point itself, a move too small to see, and it starts its loop only once it faces within
 * ALIGN_RAD.
 */
export const ALIGN_M = 0.001;
export const ALIGN_RAD = 0.01;
/** The last of a glide into a final pose eases out: never slower than this (m/s), ... */
const GLIDE_MIN_MPS = 0.04;
/** ... and otherwise this many times the distance left, per second. */
const GLIDE_RATE = 4;
/** Backing straight out of a prop's circle runs at no more than this share of the pack's stroll. */
const BACK_FACTOR = 0.5;

/** The one arrival test, shared by planners and the body so they never disagree. */
export const arrived = (pos: Vec2, goal: Vec2): boolean => distance(pos, goal) <= ARRIVE_M;

export interface Neighbour {
  readonly pos: Vec2;
  readonly radius: number;
  /** Which way it faces, for its footprint. */
  readonly heading: number;
  /** Its long body on the floor (footprint.ts), which every other dog keeps clear of. */
  readonly footprint: Footprint;
  /**
   * Another dog (not a toy lying, flying or in the player's sight, which have radius 0): this dog keeps
   * its head as drawn clear of it too (its own Footprint.headed; the other's footprint is its headSpace).
   */
  readonly dog?: boolean;
  /** A toy lying on the floor (toyBodies restingToyBodies): a way round (wayRound) goes round it too. */
  readonly toy?: boolean;
  /** Only this dog's paws and body keep clear of it (footprint.ts pawsOf): a toy lying out, for a dog in a game with a toy of its own. */
  readonly paws?: boolean;
}

/** This dog's footprint as it keeps clear of `n`: with its head as drawn (Footprint.headed) from another dog, and only its paws and body where `n` asks for that (Neighbour.paws). */
const selfFor = (self: Footprint, n: Neighbour): Footprint => (n.dog ? self.headed ?? self : n.paws ? pawsOf(self) : self);

/** Where a body stands and which way it faces. */
export interface Pose {
  readonly pos: Vec2;
  readonly heading: number;
}

/** How far beyond the footprint gap a dog starts easing away from another dog's body. */
const BODY_AVOID_M = 0.25;
/**
 * Choosing a way round another body: the weight of the side of it the dog already stands on, the
 * goal's weight when the lean is even, and a wall's.
 */
const SIDE_LEAN = 0.5;
const SIDE_TIE = 1e-3;
const WALL_SIDE = 4;
/** Rounding allowance for "no closer": a slide along another body is never held up by it. */
const CLOSER_EPS_M = 1e-9;

/**
 * Whether going from `from` to `to` keeps this dog's footprint clear of every neighbour's: a pose
 * at least the footprint gap away is always fine, and closer than that it may only move apart or
 * slide along, never in; already over one, it may only move its middle away from it. Without a footprint of its own (circle-only callers) nothing is checked.
 */
export function footprintsAllow(from: Pose, to: Pose, self: Footprint | undefined, neighbours: readonly Neighbour[]): boolean {
  if (!self) return true;
  for (const n of neighbours) {
    const mine = selfFor(self, n);
    if (surelyApart({ pos: to.pos, heading: to.heading, footprint: mine }, n, FOOTPRINT_GAP_M)) continue;
    const after = clearance({ pos: to.pos, heading: to.heading, footprint: mine }, n);
    if (after >= FOOTPRINT_GAP_M) continue;
    const before = clearance({ pos: from.pos, heading: from.heading, footprint: mine }, n);
    if (after < before - CLOSER_EPS_M) return false;
    // Already over it (a toy it has just set down at its chin): its middle comes no nearer either, so
    // it steps back or turns away, never on over it (two bodies already crossing keep the same
    // clearance however far one slides along the other).
    if (after < 0 && middleGap(to.pos, n) < middleGap(from.pos, n) - CLOSER_EPS_M) return false;
  }
  return true;
}

/** How far a point is from the core of a neighbour's body (its footprint's spine). */
function middleGap(p: Vec2, n: Neighbour): number {
  const [a, b] = spine(n.pos, n.heading, n.footprint);
  return closestPair(p, p, a, b).distance;
}

/** Turns this large or larger (radians) on the spot are checked the whole way round before they start, and may go the long way (turnRound, turnSpot). */
export const ROUND_RAD = 1.4;
/** The step a turn is checked in, all the way round. */
const SWEEP_STEP_RAD = 0.15;

/**
 * Whether turning on the spot at `pos` from `from` to `to`, the way `dir` goes (+1 anticlockwise
 * seen from above, -1 clockwise; the long way round when that is not the short way), keeps this
 * dog's footprint clear of every neighbour all the way, step by step as footprintsAllow allows.
 */
export function sweepClear(pos: Vec2, from: number, to: number, dir: number, self: Footprint, neighbours: readonly Neighbour[]): boolean {
  let span = angleDelta(from, to);
  if (Math.sign(span) !== dir) span += dir * 2 * Math.PI;
  const steps = Math.max(1, Math.ceil(Math.abs(span) / SWEEP_STEP_RAD));
  // (One neighbour at a time, those out of reach whichever way it faces left out. A turn of one step brings no part of
  // it nearer than its reach times that angle, so with more room than that to spare the next steps need no measuring.)
  for (const n of neighbours) {
    const mine = selfFor(self, n), at = (i: number): Placed => ({ pos, heading: i === 0 ? from : from + (span * i) / steps, footprint: mine });
    if (surelyApart(at(0), n, FOOTPRINT_GAP_M)) continue;
    const perStep = (footprintReach(mine) * Math.abs(span)) / steps + 1e-6;
    for (let i = 1; i <= steps; i++) {
      const after = clearance(at(i), n);
      if (after >= FOOTPRINT_GAP_M) i += Math.floor((after - FOOTPRINT_GAP_M) / perStep);
      else if (after < clearance(at(i - 1), n) - CLOSER_EPS_M) return false;
    }
  }
  return true;
}

/**
 * One step of a turn toward `want`, at most `maxStep`: the short way, as ever, except for a large
 * turn whose short way would swing this dog's head into another body while the long way round is
 * clear all the way (a dog turning round beside another dog turns its back to it rather than
 * swinging its head across it). Decided afresh each step from where it stands, so it never rocks:
 * a turn already going the long way finds the short way still blocked.
 */
export function turnRound(pos: Vec2, heading: number, want: number, maxStep: number, self: Footprint | undefined, neighbours: readonly Neighbour[]): number {
  const delta = angleDelta(heading, want);
  const short = turnToward(heading, want, maxStep);
  if (!self || neighbours.length === 0 || Math.abs(delta) < ROUND_RAD) return short;
  // (Nothing within reach of a turn right round, its head included: the short way, unchecked.)
  const reach = footprintReach(self.headed ?? self) + FOOTPRINT_GAP_M;
  if (neighbours.every((n) => distance(pos, n.pos) > reach + footprintReach(n.footprint))) return short;
  const dir = Math.sign(delta) || 1;
  if (sweepClear(pos, heading, want, dir, self, neighbours) || !sweepClear(pos, heading, want, -dir, self, neighbours)) return short;
  return angleDelta(0, heading - dir * maxStep);
}

/**
 * Whether a dog turning on the spot to `want`, the short way in steps of `maxStep`, is never over `n` on the
 * way: the footprint gap is not asked for, only that no part of the two meets. Every pose it takes is measured.
 */
export function turnKeepsOff(at: Pose, want: number, maxStep: number, self: Footprint, n: Neighbour): boolean {
  const span = angleDelta(at.heading, want), steps = Math.ceil(Math.abs(span) / maxStep), mine = selfFor(self, n);
  for (let i = 0; i <= steps; i++) {
    const heading = i === steps ? want : at.heading + Math.sign(span) * i * maxStep;
    if (clearance({ pos: at.pos, heading, footprint: mine }, n) < 0) return false;
  }
  return true;
}

/** Whether a dog can turn on the spot to `want`, the short way, clear of every neighbour. */
export const turnClear = (pos: Vec2, heading: number, want: number, self: Footprint, neighbours: readonly Neighbour[]): boolean =>
  sweepClear(pos, heading, want, Math.sign(angleDelta(heading, want)) || 1, self, neighbours);

/**
 * How far a dog steps, at the most, to where a turn is clear, and the steps it is looked for in. Its walk plays
 * forward while it goes back or to a side, so its paws slide about as far as it steps: a short shuffle, never more.
 */
const TURN_SPOT_M = 0.2;
const TURN_SPOT_STEP_M = 0.05;
/** The ways it may step, off the way it faces: straight back or on, else more and more to either side of that. */
const waysOff = (degrees: readonly number[]): readonly number[] => degrees.flatMap((off) => [180 - off, off - 180, off, -off]).map((deg) => (deg * Math.PI) / 180);
const TURN_SPOT_WAYS_RAD = waysOff([0, 30, 60]);
/** The dog of a close visit is seen from near: it may step a little further, and more ways are tried. */
const VISIT_SPOT_M = 0.25;
const VISIT_SPOT_WAYS_RAD = waysOff([0, 15, 30, 45, 60]);
/** No step of TURN_SPOT_M takes longer than this. */
const TURN_SPOT_WALK_S = 5;
/** A step ends this little past its spot at the most: its turn keeps that much more room from the toys (and that little over a rim is only touching it). */
const TURN_SPOT_SLACK_M = 0.003;

/**
 * The bowls, the basket and the beds' rims as bodies a turn on the spot comes no nearer than touching.
 * (The same fields in the same order as the bodies a dog steers by, toyBodies restingToyBodies: another layout
 * slows every distance the sim measures from then on, a quarter more for each step in world.test.ts.)
 */
export const rims = (layout: HomeLayout): Neighbour[] =>
  layout.obstacles.map((o) => ({ pos: { x: o.x, z: o.z }, radius: 0, heading: 0, footprint: { front: 0, rear: 0, halfWidth: o.r - FOOTPRINT_GAP_M - TURN_SPOT_SLACK_M }, toy: false }));

/**
 * Where a dog whose turn on the spot is held by a toy lying out can make it, and which way round (+1 or -1,
 * as sweepClear): right here the other way round, or at the nearest spot a short step back or on, clear all
 * the way there without turning. All the way round it keeps the full gap from the `toys` lying out, stays
 * clear of every other neighbour, and its `body` (its legs and hind end as drawn, tail and all; its raised
 * head passes over them) comes no nearer the bowls, the basket and the beds' rims than touching. `want`
 * gives the heading it turns to from a spot. The goal returned lies ARRIVE_M past the spot, so a step that
 * counts as arrived has reached it (null right here). Null when there is no such spot, or no toy holds the turn.
 * A dog still inside a bowl's circle backs straight out to `out` first; no step is given that would stop on its way.
 */
export function turnSpot(
  pos: Vec2, heading: number, want: (at: Vec2) => number, self: Footprint, body: Footprint, toys: readonly Neighbour[], others: readonly Neighbour[],
  pack: { readonly radius: number; readonly walkSpeed: number }, layout: HomeLayout, out: Vec2 | null = null, visit = false,
): { readonly to: Vec2 | null; readonly round: number } | null {
  const props = rims(layout);
  const all = [...others, ...toys], { radius, walkSpeed } = pack;
  const roomy = (at: Vec2, goal: number, dir: number): boolean => {
    const short = angleDelta(heading, goal), span = short !== 0 && Math.sign(short) !== dir ? short + dir * 2 * Math.PI : short;
    const steps = Math.max(1, Math.ceil(Math.abs(span) / SWEEP_STEP_RAD));
    for (let i = 0; i <= steps; i++) {
      const pose: Placed = { pos: at, heading: heading + (span * i) / steps, footprint: self };
      if (toys.some((n) => clearance(pose, n) < FOOTPRINT_GAP_M + TURN_SPOT_SLACK_M)) return false;
    }
    return sweepClear(at, heading, goal, dir, self, others) && sweepClear(at, heading, goal, dir, body, props);
  };
  const way = (at: Vec2): number | null => {
    const goal = want(at), dir = Math.sign(angleDelta(heading, goal)) || 1;
    // (The other way round only for a large turn, as when walking (turnRound): never past its back for a small one.)
    return roomy(at, goal, dir) ? dir : Math.abs(angleDelta(heading, goal)) >= ROUND_RAD && roomy(at, goal, -dir) ? -dir : null;
  };
  /** Where its step to `goal` ends, taken step by step as body.ts takes it: out of the bowl's circle, then straight there; null when it does not get there. */
  const endOf = (goal: Vec2): Vec2 | null => {
    let at = pos;
    for (let i = 0; i < TURN_SPOT_WALK_S / SIM_DT; i++) {
      const exit = out && propExit(at, radius, layout);
      if (!exit && arrived(at, goal)) return at;
      const step = exit ? backOut(at, heading, exit, walkSpeed, radius, all, SIM_DT, self) : stepStraight(at, heading, goal, walkSpeed, radius, all, layout, SIM_DT, self);
      if (step.speed === 0 || step.heading !== heading) return null;
      at = step.pos;
    }
    return null;
  };
  // (What it backs out counts toward the step.)
  const base = out ?? pos, most = (visit ? VISIT_SPOT_M : TURN_SPOT_M) - distance(pos, base);
  // Only a turn a toy holds: one another dog's body holds waits for that dog.
  const first = want(pos);
  if (sweepClear(pos, heading, first, Math.sign(angleDelta(heading, first)) || 1, self, toys)) return null;
  // (Backing out, it stops as soon as it is clear of the bowl: the turn has its room there.)
  const stop = out ? endOf(out) : pos, here = stop && way(stop);
  if (here !== null) return { to: out, round: here };
  const ways = (visit ? VISIT_SPOT_WAYS_RAD : TURN_SPOT_WAYS_RAD).map((off) => ({ dir: forwardOf(heading + off), at: base, open: true }));
  for (let by = TURN_SPOT_STEP_M; by <= most + 1e-9; by += TURN_SPOT_STEP_M) {
    for (const w of ways) {
      if (!w.open) continue;
      const on = (m: number): Vec2 => ({ x: base.x + w.dir.x * m, z: base.z + w.dir.z * m });
      const at = on(by), from = { pos: w.at, heading }, to = { pos: at, heading };
      w.open = isFree(at, radius, layout) && footprintsAllow(from, to, self, all) && footprintsAllow(from, to, body, props);
      w.at = at;
      const round = w.open ? way(at) : null;
      if (round === null) continue;
      const goal = on(by + ARRIVE_M);
      if (endOf(goal)) return { to: goal, round };
    }
  }
  return null;
}

/** A dog steps off a toy at most this far straight on, or nearly so, as in any walk; any other way it is a short shuffle (TURN_SPOT_M). */
export const STEP_OFF_ON_M = 0.35;
/** The ways it may step off, off the way it faces: on first. */
const STEP_OFF_WAYS = [0, 30, -30, 180, 150, -150, 60, -60, 120, -120, 90, -90].map((deg) => ({ rad: (deg * Math.PI) / 180, most: Math.abs(deg) <= 30 ? STEP_OFF_ON_M : TURN_SPOT_M }));
/** It ends this clear of them, by each toy's own size: room to sit or lie down there without touching one; or, with no such spot, just clear. */
const STEP_OFF_CLEAR_M = [FOOTPRINT_GAP_M, 0.01] as const;

/**
 * Where a dog standing over a toy lying out steps to, without turning, so that none is under its paws or body (`under`)
 * any more: the nearest such spot it gets to, clear of the other dogs (`others`) and the furniture. `toys` have their own sizes; `every` has those it may be over as well.
 * The goal lies ARRIVE_M past the spot, as in turnSpot. Null when it is over none, or when there is no such spot.
 */
export function stepOff(
  pos: Vec2, heading: number, self: Footprint, under: Footprint, body: Footprint, toys: readonly Neighbour[], every: readonly Neighbour[], others: readonly Neighbour[],
  pack: { readonly radius: number; readonly walkSpeed: number }, layout: HomeLayout,
): Vec2 | null {
  const clear = (at: Vec2, room: number): boolean => toys.every((n) => clearance({ pos: at, heading, footprint: under }, n) >= room);
  if (clear(pos, 0)) return null;
  const props = rims(layout), { radius, walkSpeed } = pack;
  // (It passes over none that is not under it already, as on any other walk.)
  const beside = every.filter((n) => clearance({ pos, heading, footprint: under }, n) >= 0);
  // (Nor does it end inside a bowl's circle: it would back straight out of there again, perhaps over the toy.)
  const outside = propExit(pos, radius, layout) === null;
  let second: Vec2 | null = null;
  const ways = STEP_OFF_WAYS.map((w) => ({ ...w, dir: forwardOf(heading + w.rad), at: pos, open: true }));
  for (let by = TURN_SPOT_STEP_M; by <= STEP_OFF_ON_M + 1e-9; by += TURN_SPOT_STEP_M) {
    for (const w of ways) {
      if (!w.open || by > w.most + 1e-9) continue;
      const on = (m: number): Vec2 => ({ x: pos.x + w.dir.x * m, z: pos.z + w.dir.z * m });
      const at = on(by), from = { pos: w.at, heading }, to = { pos: at, heading };
      w.open = isFree(at, radius, layout) && footprintsAllow(from, to, self, others) && footprintsAllow(from, to, body, props) &&
        beside.every((n) => clearance({ pos: at, heading, footprint: under }, n) >= 0);
      w.at = at;
      const roomy = w.open && clear(at, STEP_OFF_CLEAR_M[0]);
      if (!w.open || (!roomy && (second || !clear(at, STEP_OFF_CLEAR_M[1])))) continue;
      const goal = on(by + ARRIVE_M);
      let here = pos;
      for (let i = 0; i < TURN_SPOT_WALK_S / SIM_DT && !arrived(here, goal); i++) {
        const step = stepStraight(here, heading, goal, walkSpeed, radius, others, layout, SIM_DT, self);
        if (step.speed === 0) break;
        here = step.pos;
      }
      if (!arrived(here, goal) || (outside && (propExit(here, radius, layout) || propExit(goal, radius, layout)))) continue;
      if (roomy) return goal;
      second = goal;
    }
  }
  return second;
}

/**
 * The first of `options` the footprints allow (footprintsAllow), else `from`: standing still is
 * always allowed, so a dog held up by another's body simply waits a step.
 */
export function clearPose(from: Pose, options: readonly Pose[], self: Footprint | undefined, neighbours: readonly Neighbour[]): Pose {
  if (!self || neighbours.length === 0) return options[0] ?? from;
  return options.find((to) => footprintsAllow(from, to, self, neighbours)) ?? from;
}

const onFloor = (p: Vec2, layout: HomeLayout): boolean =>
  p.x >= layout.floor.minX && p.x <= layout.floor.maxX && p.z >= layout.floor.minZ && p.z <= layout.floor.maxZ;

const toFloor = (p: Vec2, layout: HomeLayout): Vec2 =>
  ({ x: clamp(p.x, layout.floor.minX, layout.floor.maxX), z: clamp(p.z, layout.floor.minZ, layout.floor.maxZ) });

/**
 * Pinned between a prop and a wall: slide along the wall to the nearer side that is clear,
 * so a settled point is never pushed out of a prop and straight back in by the wall.
 */
function slideAlongWall(q: Vec2, o: Vec2, clear: number, layout: HomeLayout): Vec2 {
  const { minX, maxX, minZ, maxZ } = layout.floor;
  const along = (offset: number, centre: number, from: number, lo: number, hi: number): number | undefined => {
    const span = Math.sqrt(Math.max(0, clear * clear - offset * offset)) + 1e-6;
    const options = from >= centre ? [centre + span, centre - span] : [centre - span, centre + span];
    return options.find((v) => v >= lo && v <= hi);
  };
  if (q.z === minZ || q.z === maxZ) {
    const x = along(q.z - o.z, o.x, q.x, minX, maxX);
    if (x !== undefined) return { x, z: q.z };
  }
  if (q.x === minX || q.x === maxX) {
    const z = along(q.x - o.x, o.z, q.z, minZ, maxZ);
    if (z !== undefined) return { x: q.x, z };
  }
  return q;
}

/** Keeps a dog centre on the floor and outside every prop. */
export function settlePoint(p: Vec2, radius: number, layout: HomeLayout): Vec2 {
  let q = toFloor(p, layout);
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const o of layout.obstacles) {
      const dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz), clear = o.r + radius;
      if (d >= clear) continue;
      moved = true;
      // A centre exactly on a prop leaves toward the room's middle rather than an arbitrary side.
      const nx = d > 1e-6 ? dx / d : -Math.sign(o.x) || 1, nz = d > 1e-6 ? dz / d : 0;
      q = toFloor({ x: o.x + nx * (clear + 1e-6), z: o.z + nz * (clear + 1e-6) }, layout);
      if (distance(q, o) < clear) q = slideAlongWall(q, o, clear, layout);
    }
    if (!moved) break;
  }
  return q;
}

/** The prop under a named spot (a bowl or the basket), if there is one. */
function obstacleAt(layout: HomeLayout, spot: Vec2): (Vec2 & { readonly r: number }) | null {
  return layout.obstacles.find((o) => distance(o, spot) < 0.05) ?? null;
}

/**
 * Where to stand so the dog's front reaches a prop: just outside it, on the side the spot's
 * `facing` says a dog arrives from (or the side nearest `from` when the spot has no facing).
 */
export function standOff(layout: HomeLayout, spot: Vec2 & { readonly facing?: number }, radius: number, from: Vec2): Vec2 {
  const prop = obstacleAt(layout, spot);
  const reach = (prop ? prop.r : 0) + radius + 0.01;
  const facing = spot.facing ?? headingTo(from, spot);
  return settlePoint({ x: spot.x - Math.sin(facing) * reach, z: spot.z - Math.cos(facing) * reach }, radius, layout);
}

/**
 * The final meal pose at a bowl: `reachM` back from the spot along the side its `facing` says a dog
 * comes from (or the side nearest `from` when it has none). This lies inside the bowl's circle on
 * purpose, so it is kept on the floor but never settled out of the prop.
 */
export function mealPoint(layout: HomeLayout, spot: Vec2 & { readonly facing?: number }, reachM: number, from: Vec2): Vec2 {
  const facing = spot.facing ?? headingTo(from, spot);
  return toFloor({ x: spot.x - Math.sin(facing) * reachM, z: spot.z - Math.cos(facing) * reachM }, layout);
}

/** On a perch's seat or on the straight line of a hop onto one. */
function onPerchOrHop(pos: Vec2, radius: number, layout: HomeLayout): boolean {
  if (perchUnder(layout, pos)) return true;
  return (layout.perches ?? []).some((perch) => hopAt(pos, layout, perch, radius) !== null);
}

/**
 * Inside a prop's circle (as a dog in a meal pose is) and not on a perch or a hop: the point just
 * outside that circle, straight back out along the line from the prop's centre, else null. A dog
 * there backs straight out before anything else (backOut), so steering never has to push it out in
 * one step and it never turns round inside the circle.
 * For a dog at a bowl's meal point this is the bowl's ordinary stand-off point.
 */
export function propExit(pos: Vec2, radius: number, layout: HomeLayout): Vec2 | null {
  const inside = layout.obstacles.find((o) => distance(pos, o) < o.r + radius - 1e-3);
  if (!inside || onPerchOrHop(pos, radius, layout)) return null;
  const d = distance(pos, inside);
  const nx = d > 1e-6 ? (pos.x - inside.x) / d : -Math.sign(inside.x) || 1, nz = d > 1e-6 ? (pos.z - inside.z) / d : 0;
  const reach = inside.r + radius + 0.01;
  return settlePoint({ x: inside.x + nx * reach, z: inside.z + nz * reach }, radius, layout);
}

/**
 * Whether a dog has come to its goal: near it, and, for one that eats inside a bowl's circle (`exits`), out of
 * every such circle too. The body goes on backing out until then, and the brain counts it as held up as long.
 */
export const cameTo = (pos: Vec2, goal: Vec2, radius: number, layout: HomeLayout, exits: boolean): boolean =>
  arrived(pos, goal) && !(exits && propExit(pos, radius, layout));

export interface SteerResult {
  readonly pos: Vec2;
  readonly heading: number;
  /** Actual travel speed this step (m/s). */
  readonly speed: number;
  readonly arrived: boolean;
}

/**
 * One fixed step of travel toward `goal`. With the dog's own `footprint`, it also eases away from
 * and round other dogs' long bodies, and never steps or turns its muzzle (or anything else) into one.
 */
export function steer(
  pos: Vec2,
  heading: number,
  goal: Vec2,
  speed: number,
  radius: number,
  neighbours: readonly Neighbour[],
  layout: HomeLayout,
  dt: number,
  footprint?: Footprint,
): SteerResult {
  const gx = goal.x - pos.x, gz = goal.z - pos.z, dist = Math.hypot(gx, gz);
  if (dist <= ARRIVE_M) return { pos, heading, speed: 0, arrived: true };
  let dx = gx / dist, dz = gz / dist;

  for (const o of layout.obstacles) {
    const ox = pos.x - o.x, oz = pos.z - o.z, d = Math.hypot(ox, oz), clear = o.r + radius;
    if (d < 1e-6 || d > clear + AVOID_MARGIN) continue;
    const towardProp = -(ox * dx + oz * dz) / d;
    if (towardProp <= 0) continue;
    const w = ((clear + AVOID_MARGIN - d) / AVOID_MARGIN) * towardProp * 1.5;
    // Slide round the prop on the side nearer the goal direction, unless that side runs into
    // the room's edge (a prop close to a wall leaves only one way round).
    let tx = -oz / d, tz = ox / d;
    const side = (sx: number, sz: number): number =>
      sx * dx + sz * dz - (onFloor({ x: pos.x + sx * 0.25, z: pos.z + sz * 0.25 }, layout) ? 0 : 2);
    if (side(-tx, -tz) > side(tx, tz)) { tx = -tx; tz = -tz; }
    dx += tx * w;
    dz += tz * w;
  }
  for (const n of neighbours) {
    const nx = pos.x - n.pos.x, nz = pos.z - n.pos.z, d = Math.hypot(nx, nz), keep = radius + n.radius + DOG_GAP;
    if (d < 1e-6 || d > keep + 0.25) continue;
    // Another dog's circle eases it away whichever side it is on; a toy's body (radius 0, lying, flying
    // or in the player's sight) only steers a dog heading toward it, so toys lying beside it never push
    // it about (that could hold it against another dog it was going round).
    const toward = n.radius > 0 ? 1 : -(nx * dx + nz * dz) / d;
    if (toward <= 0) continue;
    const w = ((keep + 0.25 - d) / 0.25) * 0.9 * toward;
    dx += (nx / d) * w;
    dz += (nz / d) * w;
  }
  if (footprint) {
    const ux = gx / dist, uz = gz / dist;
    // Its own body is laid along the way to the goal here, not along its heading, so the way round
    // does not swing with every small turn (that would rock the heading to and fro). The checks
    // below use the real heading.
    const along = Math.atan2(ux, uz);
    for (const n of neighbours) {
      // Still heading into the nearest part of another body (a rump ahead, a head alongside): less
      // and less of the way in as it nears, turned instead round it. Only the part of the way that
      // heads in is taken, never more, so it is never pushed back the way it came: it slows and goes
      // round, or stops and waits.
      const placed = { pos, heading: along, footprint: selfFor(footprint, n) };
      if (surelyApart(placed, n, FOOTPRINT_GAP_M + BODY_AVOID_M)) continue;
      const c = contact(placed, n);
      if (c.clearance > FOOTPRINT_GAP_M + BODY_AVOID_M) continue;
      const into = -(c.nx * dx + c.nz * dz);
      if (into <= 0) continue;
      const share = Math.min(1, (FOOTPRINT_GAP_M + BODY_AVOID_M - c.clearance) / BODY_AVOID_M) * into;
      // Round on the side it already leans to: its way so far (which already rounds any prop), then
      // the side of the other dog it already stands on. Neither depends on its heading, so a small
      // turn never swaps the side (that rocked the heading to and fro), and going round only moves
      // it further onto the side it chose. The goal only breaks a tie, and never the side toward a wall.
      const ox = pos.x - n.pos.x, oz = pos.z - n.pos.z, o = Math.hypot(ox, oz) || 1;
      let tx = -c.nz, tz = c.nx;
      const side = (sx: number, sz: number): number =>
        sx * dx + sz * dz + ((sx * ox + sz * oz) / o) * SIDE_LEAN + (sx * ux + sz * uz) * SIDE_TIE -
        (onFloor({ x: pos.x + sx * 0.25, z: pos.z + sz * 0.25 }, layout) ? 0 : WALL_SIDE);
      if (side(-tx, -tz) > side(tx, tz)) { tx = -tx; tz = -tz; }
      dx += (c.nx + tx) * share;
      dz += (c.nz + tz) * share;
    }
  }
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return { pos, heading, speed: 0, arrived: false };
  dx /= len;
  dz /= len;

  const want = Math.atan2(dx, dz);
  const error = Math.abs(angleDelta(heading, want));
  // Turning round: the short way when its head swings clear of every body, else the long way round when that is clear.
  const nextHeading = turnRound(pos, heading, want, TURN_RATE * dt, footprint, neighbours);
  // A dog facing away from where it wants to go mostly turns first instead of sliding sideways.
  const pace = speed * (error > 1.4 ? 0.25 : 1 - error * 0.35);
  const travel = Math.min(dist, pace * dt);
  let next = settlePoint({ x: pos.x + dx * travel, z: pos.z + dz * travel }, radius, layout);
  // Never step into another dog's body; sliding along it is fine, closing in is not.
  for (const n of neighbours) {
    if (n.radius <= 0) continue;
    const keep = radius + n.radius;
    const d = distance(next, n.pos);
    if (d < keep && d < distance(pos, n.pos)) next = pos;
  }
  // Nor its muzzle into one: step and turn, else step only, else turn only, else wait a step.
  const from = { pos, heading };
  const to = clearPose(from, [{ pos: next, heading: nextHeading }, { pos: next, heading }, { pos, heading: nextHeading }], footprint, neighbours);
  const moved = distance(pos, to.pos);
  return { pos: to.pos, heading: to.heading, speed: moved / dt, arrived: arrived(to.pos, goal) };
}

/**
 * Which parts of the floor a dog of a given size can actually walk to from the middle of the
 * room. Props near walls can close off small pockets (behind a bowl in a corner); goals there
 * would never be reached. Computed once per layout and radius on a 10 cm grid.
 */
const CELL_M = 0.1;
/** Gaps narrower than this (a hairline between a prop and a wall) count as closed. */
const PASSAGE_MARGIN_M = 0.05;
interface ReachGrid {
  readonly cols: number;
  readonly rows: number;
  readonly ok: Uint8Array;
}
const reachCache = new WeakMap<HomeLayout, Map<number, ReachGrid>>();

const isClear = (p: Vec2, radius: number, layout: HomeLayout): boolean =>
  onFloor(p, layout) && layout.obstacles.every((o) => distance(p, o) >= o.r + radius + PASSAGE_MARGIN_M);

function reachGrid(layout: HomeLayout, radius: number): ReachGrid {
  const byRadius = reachCache.get(layout) ?? new Map<number, ReachGrid>();
  reachCache.set(layout, byRadius);
  const cached = byRadius.get(radius);
  if (cached) return cached;
  const { minX, maxX, minZ, maxZ } = layout.floor;
  const cols = Math.floor((maxX - minX) / CELL_M) + 1, rows = Math.floor((maxZ - minZ) / CELL_M) + 1;
  const at = (i: number): Vec2 => ({ x: minX + (i % cols) * CELL_M, z: minZ + Math.floor(i / cols) * CELL_M });
  const ok = new Uint8Array(cols * rows);
  const centre = settlePoint({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }, radius, layout);
  const start = Math.round((centre.z - minZ) / CELL_M) * cols + Math.round((centre.x - minX) / CELL_M);
  const queue = [start];
  ok[start] = 1;
  while (queue.length > 0) {
    const i = queue.pop() as number;
    const cx = i % cols, cz = Math.floor(i / cols);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz, n = nz * cols + nx;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows || ok[n] || !isClear(at(n), radius, layout)) continue;
      ok[n] = 1;
      queue.push(n);
    }
  }
  const grid = { cols, rows, ok };
  byRadius.set(radius, grid);
  return grid;
}

/** The settled point if a dog can walk there, else the nearest point it can. */
export function reachablePoint(p: Vec2, radius: number, layout: HomeLayout): Vec2 {
  const q = settlePoint(p, radius, layout);
  const { cols, rows, ok } = reachGrid(layout, radius);
  const { minX, minZ } = layout.floor;
  const cx = clamp(Math.round((q.x - minX) / CELL_M), 0, cols - 1), cz = clamp(Math.round((q.z - minZ) / CELL_M), 0, rows - 1);
  if (ok[cz * cols + cx]) return q;
  let best = q, bestD = Infinity;
  for (let i = 0; i < ok.length; i++) {
    if (!ok[i]) continue;
    const c = { x: minX + (i % cols) * CELL_M, z: minZ + Math.floor(i / cols) * CELL_M };
    const d = distance(c, q);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best;
}

/** On the floor and clear of every prop: anywhere a dog can stand without being on a perch or hopping. */
export const isFree = (p: Vec2, radius: number, layout: HomeLayout): boolean =>
  onFloor(p, layout) && layout.obstacles.every((o) => distance(p, o) >= o.r + radius - 1e-3);

/** The perch whose seat holds this point, if any. */
function perchUnder(layout: HomeLayout, p: Vec2): Perch | undefined {
  return layout.perches?.find((r) => layout.spots[r.spot] && p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ);
}

/** Where a dog stands to hop onto a perch: just in front of the perch's spot. */
export function perchEntry(layout: HomeLayout, perch: Perch, radius: number): Vec2 | null {
  const spot = layout.spots[perch.spot];
  return spot ? standOff(layout, spot, radius, spot) : null;
}

function hopAt(pos: Vec2, layout: HomeLayout, perch: Perch, radius: number) {
  const spot = layout.spots[perch.spot];
  const entry = perchEntry(layout, perch, radius);
  return spot && entry && nearSegment(pos, entry, spot) ? { entry, spot } : null;
}

/** How far from the straight line between a perch's entry and its spot (or a glide's) still counts as on it. */
const HOP_LINE_M = 0.08;

function nearSegment(p: Vec2, a: Vec2, b: Vec2): boolean {
  const abx = b.x - a.x, abz = b.z - a.z, len2 = abx * abx + abz * abz;
  const t = len2 > 0 ? clamp(((p.x - a.x) * abx + (p.z - a.z) * abz) / len2, 0, 1) : 0;
  return distance(p, { x: a.x + abx * t, z: a.z + abz * t }) <= HOP_LINE_M;
}

/**
 * Part-way through a hop (neither free on the floor nor on a perch's seat, but on the straight line
 * between a perch's entry and its spot): the nearer end of that hop, else null. A dog stopped there
 * (a stroke, a glance at something) finishes the hop first, so it never stands, sits or lies in mid-air.
 */
export function hopEnd(pos: Vec2, radius: number, layout: HomeLayout): Vec2 | null {
  if (isFree(pos, radius, layout) || perchUnder(layout, pos)) return null;
  for (const perch of layout.perches ?? []) {
    const hop = hopAt(pos, layout, perch, radius);
    if (!hop) continue;
    const { entry, spot } = hop;
    return distance(pos, entry) <= distance(pos, spot) ? entry : spot;
  }
  return null;
}

export interface Route {
  /** Where to head this step. */
  readonly target: Vec2;
  /** A straight hop onto or off a perch, past the props that keep everyone else off it. */
  readonly hop: boolean;
  /** Straight back out of a prop's circle (see backOut): the dog keeps its heading until it is clear. */
  readonly exit?: boolean;
}

/**
 * The next leg toward a goal. A dog on a perch, or part-way through a hop, first hops back to the
 * perch's entry (or on up, when that perch is where it is going); a goal on a perch is reached by
 * walking to its entry and hopping from there. Everything else is ordinary steering.
 */
export function perchRoute(pos: Vec2, goal: Vec2, radius: number, layout: HomeLayout, exitProps = false): Route {
  const perches = layout.perches ?? [];
  if (perches.length === 0 && !exitProps) return { target: goal, hop: false };
  const goalPerch = perchUnder(layout, goal);
  if (!isFree(pos, radius, layout)) {
    for (const perch of perches) {
      const hop = hopAt(pos, layout, perch, radius);
      if (hop) return { target: perch === goalPerch ? goal : hop.entry, hop: true };
    }
    // Inside a prop's circle (a dog that has been in a meal pose): straight back out first.
    const out = exitProps ? propExit(pos, radius, layout) : null;
    if (out) return { target: out, hop: true, exit: true };
  }
  const entry = goalPerch && perchEntry(layout, goalPerch, radius);
  if (entry) {
    if (arrived(pos, entry)) return { target: goal, hop: true };
    // The entry sits right against the props round the seat; with a clear line, walk straight to it.
    return { target: entry, hop: clearLine(pos, entry, radius, layout) };
  }
  return { target: goal, hop: false };
}

/**
 * The next leg toward a final pose (`goal`, reached exactly). A goal inside a prop's circle (a meal
 * pose at a bowl) is reached by walking as usual to the point just outside that circle and gliding
 * straight in from there; a dog already on that line glides on. Any other goal is walked to as usual
 * and the last few centimetres glide.
 */
export function alignRoute(pos: Vec2, goal: Vec2, radius: number, layout: HomeLayout): Route {
  const entry = propExit(goal, radius, layout) ?? goal;
  if (arrived(pos, entry) || nearSegment(pos, entry, goal)) return { target: goal, hop: true };
  return perchRoute(pos, entry, radius, layout, true);
}

/**
 * One fixed step of a straight move (a hop, or the last clear stretch to a perch's entry): turn to
 * face it first, never into another dog's body, and all the way to the end, so a hop never stops
 * part-way inside the props round a seat. With `ease` (a glide into a final pose) it slows over the
 * last few centimetres and lands on the target exactly.
 */
export function hop(
  pos: Vec2,
  heading: number,
  target: Vec2,
  speed: number,
  radius: number,
  neighbours: readonly Neighbour[],
  dt: number,
  ease = false,
  footprint?: Footprint,
): SteerResult {
  return hopStep(pos, heading, target, speed, radius, neighbours, dt, ease, footprint, ease);
}

/**
 * Whether the old spacing of navigation circles holds a short move from `pos` to `next`: never closer
 * inside two radii. With `bodiesOnly` and the dog's own footprint, only the footprints decide (see
 * clearPose): a glide into a meal pose or a step back out of one is short and exact, and the circles,
 * wider than the bodies they stand for, would hold it a few centimetres short of the bowl with the
 * bodies still well apart.
 */
function circlesHold(pos: Vec2, next: Vec2, radius: number, neighbours: readonly Neighbour[], footprint: Footprint | undefined, bodiesOnly: boolean): boolean {
  if (bodiesOnly && footprint) return false;
  return neighbours.some((n) => {
    const d = distance(next, n.pos);
    return n.radius > 0 && d < radius + n.radius && d < distance(pos, n.pos);
  });
}

function hopStep(
  pos: Vec2,
  heading: number,
  target: Vec2,
  speed: number,
  radius: number,
  neighbours: readonly Neighbour[],
  dt: number,
  ease: boolean,
  footprint: Footprint | undefined,
  bodiesOnly: boolean,
): SteerResult {
  const dist = distance(pos, target);
  if (dist <= 1e-6) return { pos: target, heading, speed: 0, arrived: true };
  const want = headingTo(pos, target);
  const error = Math.abs(angleDelta(heading, want));
  const nextHeading = turnToward(heading, want, TURN_RATE * dt);
  let pace = error > 1 ? 0 : speed * (1 - error * 0.35);
  if (ease && pace > 0) pace = Math.min(pace, Math.max(GLIDE_MIN_MPS, dist * GLIDE_RATE));
  const travel = Math.min(dist, pace * dt);
  // A glide lands on its target exactly: its pace never drops below GLIDE_MIN_MPS, so it gets there.
  let next = ease && travel >= dist
    ? target
    : { x: pos.x + ((target.x - pos.x) / dist) * travel, z: pos.z + ((target.z - pos.z) / dist) * travel };
  if (circlesHold(pos, next, radius, neighbours, footprint, bodiesOnly)) next = pos;
  const from = { pos, heading };
  const to = clearPose(from, [{ pos: next, heading: nextHeading }, { pos: next, heading }, { pos, heading: nextHeading }], footprint, neighbours);
  return { pos: to.pos, heading: to.heading, speed: distance(pos, to.pos) / dt, arrived: arrived(to.pos, target) };
}

/**
 * One fixed step straight back out of a prop's circle (a dog leaving its meal pose at a bowl). A dog
 * facing into the prop keeps its heading and backs out at an unhurried, eased pace, so it never turns
 * round inside the circle and its hind end never swings over the prop; it turns only once clear. A
 * dog already facing out walks out as in a hop.
 */
export function backOut(
  pos: Vec2,
  heading: number,
  target: Vec2,
  speed: number,
  radius: number,
  neighbours: readonly Neighbour[],
  dt: number,
  footprint?: Footprint,
): SteerResult {
  const dist = distance(pos, target);
  if (dist <= 1e-6) return { pos: target, heading, speed: 0, arrived: true };
  if (Math.abs(angleDelta(heading, headingTo(pos, target))) <= Math.PI / 2) {
    return hopStep(pos, heading, target, speed, radius, neighbours, dt, false, footprint, true);
  }
  const pace = Math.min(speed * BACK_FACTOR, Math.max(GLIDE_MIN_MPS, dist * GLIDE_RATE));
  const travel = Math.min(dist, pace * dt);
  let next = travel >= dist
    ? target
    : { x: pos.x + ((target.x - pos.x) / dist) * travel, z: pos.z + ((target.z - pos.z) / dist) * travel };
  if (circlesHold(pos, next, radius, neighbours, footprint, true)) next = pos;
  // Its hind end never backs into another dog's body: it waits until that dog moves on.
  next = clearPose({ pos, heading }, [{ pos: next, heading }], footprint, neighbours).pos;
  return { pos: next, heading, speed: distance(pos, next) / dt, arrived: arrived(next, target) };
}

/**
 * One fixed step of a short, calm step made without turning (a dog giving way to another, brain.ts):
 * straight back, or straight on, toward `target` at the unhurried pace of a back-out, easing at the
 * end. It keeps its heading the whole way, stays on the floor and out of the props, and never moves
 * any part of itself into another dog's body (it stops instead).
 */
export function stepStraight(
  pos: Vec2,
  heading: number,
  target: Vec2,
  speed: number,
  radius: number,
  neighbours: readonly Neighbour[],
  layout: HomeLayout,
  dt: number,
  footprint?: Footprint,
): SteerResult {
  const dist = distance(pos, target);
  if (dist <= 1e-6) return { pos, heading, speed: 0, arrived: true };
  const pace = Math.min(speed * BACK_FACTOR, Math.max(GLIDE_MIN_MPS, dist * GLIDE_RATE));
  const travel = Math.min(dist, pace * dt);
  let next = settlePoint({ x: pos.x + ((target.x - pos.x) / dist) * travel, z: pos.z + ((target.z - pos.z) / dist) * travel }, radius, layout);
  if (distance(next, pos) > travel + 1e-9 || circlesHold(pos, next, radius, neighbours, footprint, true)) next = pos;
  next = clearPose({ pos, heading }, [{ pos: next, heading }], footprint, neighbours).pos;
  return { pos: next, heading, speed: distance(pos, next) / dt, arrived: arrived(next, target) };
}

/** A body of this radius can walk straight from a to b without touching a prop. */
export function clearLine(a: Vec2, b: Vec2, radius: number, layout: HomeLayout): boolean {
  const abx = b.x - a.x, abz = b.z - a.z, len2 = abx * abx + abz * abz;
  return layout.obstacles.every((o) => {
    const t = len2 > 0 ? clamp(((o.x - a.x) * abx + (o.z - a.z) * abz) / len2, 0, 1) : 0;
    return distance(o, { x: a.x + abx * t, z: a.z + abz * t }) >= o.r + radius - 1e-3;
  });
}

/** The way-round grid's cell (metres). */
const ROUND_CELL_M = 0.08;
/** Room a way round keeps from another dog's body, past the footprint gap (its turns and sway). */
const ROUND_DOG_ROOM_M = 0;
/** Grid cells this near where the dog stands count as clear for its way round (it is already there). */
const ROUND_HERE_M = 0.12;

/**
 * Whether a dog of `radius` (its body `halfWidth` across each side, `dogHalfWidth` from other dogs, its head as drawn) at `p` is clear, for a way round, of
 * the room's edge and the props, and of every other dog's body and every toy lying out among
 * `neighbours` (dogs given ROUND_DOG_ROOM_M more room; the short-lived bodies of a toy in the air or in
 * the player's sight are left to steering).
 */
function roundClear(p: Vec2, radius: number, halfWidth: number, layout: HomeLayout, neighbours: readonly Neighbour[], dogHalfWidth = halfWidth): boolean {
  if (!isFree(p, radius, layout)) return false;
  for (const n of neighbours) {
    if (!n.dog && !n.toy) continue;
    // (Another dog with its head as drawn, footprint.ts headSpace.)
    const room = (n.dog ? dogHalfWidth + ROUND_DOG_ROOM_M : halfWidth) + FOOTPRINT_GAP_M;
    if (pointClearance(p, n) < room) return false;
  }
  return true;
}

/** Whether the straight way from `a` to `b` stays clear (roundClear) all along, checked every half cell. */
function roundLine(a: Vec2, b: Vec2, radius: number, halfWidth: number, layout: HomeLayout, neighbours: readonly Neighbour[], dogHalfWidth = halfWidth): boolean {
  const span = distance(a, b), steps = Math.max(1, Math.ceil(span / (ROUND_CELL_M / 2)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!roundClear({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, radius, halfWidth, layout, neighbours, dogHalfWidth)) return false;
  }
  return true;
}

/**
 * Where a dog of `radius` (its body `halfWidth` each side) at `pos` heads next to get to `goal` when
 * the straight way is not clear (another dog's body, a toy lying out or the furniture across it): the
 * furthest point it can walk straight to along the shortest way round on a ROUND_CELL_M grid of floor
 * clear of all of them (roundClear). The goal itself when the straight way is clear, when the goal
 * cannot be reached at all, or when it stands where nothing is clear (steering eases it out first).
 * Local steering alone can hold a dog pressed against a body lying across its way; this always finds
 * the way round when there is one.
 */
export function wayRound(pos: Vec2, goal: Vec2, radius: number, halfWidth: number, layout: HomeLayout, neighbours: readonly Neighbour[], dogHalfWidth = halfWidth): Vec2 {
  if (roundLine(pos, goal, radius, halfWidth, layout, neighbours, dogHalfWidth)) return goal;
  const { minX, maxX, minZ, maxZ } = layout.floor;
  const cols = Math.floor((maxX - minX) / ROUND_CELL_M) + 1, rows = Math.floor((maxZ - minZ) / ROUND_CELL_M) + 1;
  const cellOf = (p: Vec2): number =>
    clamp(Math.round((p.z - minZ) / ROUND_CELL_M), 0, rows - 1) * cols + clamp(Math.round((p.x - minX) / ROUND_CELL_M), 0, cols - 1);
  const at = (i: number): Vec2 => ({ x: minX + (i % cols) * ROUND_CELL_M, z: minZ + Math.floor(i / cols) * ROUND_CELL_M });
  const free = new Int8Array(cols * rows).fill(-1);
  // (Right round where it stands counts as clear: it is already there, pressed against whatever holds it.)
  const clearCell = (i: number): boolean => {
    if (free[i] === -1) free[i] = distance(at(i), pos) <= ROUND_HERE_M || roundClear(at(i), radius, halfWidth, layout, neighbours, dogHalfWidth) ? 1 : 0;
    return free[i] === 1;
  };
  const start = cellOf(pos), end = cellOf(goal);
  // Breadth first over the clear cells (8-connected, a diagonal only past two clear sides), from the goal.
  const from = new Int32Array(cols * rows).fill(-2);
  from[end] = -1;
  const queue = [end];
  let found = false;
  for (let q = 0; q < queue.length && !found; q++) {
    const i = queue[q] as number, cx = i % cols, cz = Math.floor(i / cols);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const nx = cx + dx, nz = cz + dz, n = nz * cols + nx;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows || from[n] !== -2) continue;
      if (dx !== 0 && dz !== 0 && (!clearCell(cz * cols + nx) || !clearCell(nz * cols + cx))) continue;
      if (n === start) {
        from[n] = i;
        found = true;
        break;
      }
      if (!clearCell(n)) continue;
      from[n] = i;
      queue.push(n);
    }
  }
  if (!found) return goal;
  // Along the way from here toward the goal: the furthest point still in a straight, clear line.
  let i = from[start] as number;
  let best: Vec2 | null = null;
  while (i >= 0) {
    const p = i === end ? goal : at(i);
    if (roundLine(pos, p, radius, halfWidth, layout, neighbours, dogHalfWidth)) best = p;
    else if (best) break;
    i = from[i] as number;
  }
  return best ?? at(from[start] as number);
}
