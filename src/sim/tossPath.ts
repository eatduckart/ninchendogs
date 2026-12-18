/**
 * Where a tossed toy flies and lands, kept clear of every dog. Pure geometry; no state.
 *
 * A toss is judged in the player's own view: the home camera at that moment (TossCamera, which the
 * shell sends with the toss: the screen's shape and the camera's framing), or, without one, a
 * portrait phone's follow framing on the dogs. It leaves the player's hand: under the camera, at hand
 * height, in front of the camera and just below the bottom edge of the view, so the toy rises into
 * view from the bottom of the screen and never appears out of nowhere or from a side (flightShows
 * checks every arc in that view). A toy already lying in view is tossed from where it lies instead,
 * so it never vanishes from its spot. It flies along one arc (tossArc.ts), the same one the engine
 * draws, to a landing spot on clear floor.
 *
 * The check is in three dimensions. Each dog fills the space over its footprint (footprint.ts) up to
 * the top of its head and ears (STAND_SHARE of its standing height, or REAR_SHARE while it is up on
 * its hind legs in a greeting or on its way to one; both measured on the shipped models in
 * dogs/engine.test.ts). Wherever the toy is lower than that plus OVER_CLEAR_M, the floor under it
 * keeps PATH_CLEAR_M from the dog's body; higher up it may pass over a dog. The toy lands, so the end
 * of every flight keeps clear of every dog on the floor. Among arcs, the lowest that is clear is taken.
 *
 * The landing spot is judged in that view: never where a dog stands between the camera and the toy
 * on screen (on its head, just over it, behind its back or between its legs) while a spot in plain
 * view is clear, preferably in front of the dogs, inside the frame and above the Care drawer, and
 * preferably never where a dog at ease would have to turn its back to the player to watch it land.
 *
 * While the toy is in the air, the low parts of its remaining way (at each dog's own height) are a
 * body on the floor (flightBodies), which every dog's steering keeps clear of (navigation
 * footprintsAllow): a dog may stand, turn or move beside them, never step into them. Those parts only
 * shrink as the toy flies, so a dog that moves during the flight never meets the toy. Toys lying on
 * the floor and the player's view of a toss are bodies too (toyBodies.ts).
 */
import {
  blendFit, fitCloseCamera, fitHomeCamera, followFraming, panLimit, projectToScreen, type CameraFit, type Vec3,
} from '../scenes/home/camera';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import type { DogPack } from '../dogs/types';
import { arcFloorPoint, arcLift, flightShare, lowSpans, type ArcShape } from './tossArc';
import { closestPair, footprint, FOOTPRINT_GAP_M, spine, type Placed } from './footprint';
import { angleDelta, clamp, distance, headingTo } from './math';
import { reachablePoint, type Neighbour } from './navigation';
import { WATCH_YAW_RAD } from './plan';
import type { SimDog } from './state';
import type { TossCamera, ToyState, Vec2 } from './types';

/** Half the longest toy (the rope and the chicken are about 22 cm long, and a toy turns as it flies). */
export const TOY_REACH_M = 0.11;
/** Free floor kept between a toy in the air (whichever way it turns) and every dog's body. */
export const FLIGHT_CLEAR_M = 0.05;
/** Half the width of a flying toy's low way, as a body dogs keep clear of. */
export const FLIGHT_HALF_WIDTH_M = TOY_REACH_M + FLIGHT_CLEAR_M;
/**
 * At launch, wherever the toy is low enough to meet a dog, the floor under it keeps at least this far
 * from that dog's body: the flight's own width, the gap footprints keep (so no dog starts the flight
 * already closer to it than steering allows), and a little more. A landing spot keeps it too.
 */
export const PATH_CLEAR_M = FLIGHT_HALF_WIDTH_M + FOOTPRINT_GAP_M + 0.03;
/** The toy's lowest point passes at least this far over the top of a dog it flies over. */
export const OVER_CLEAR_M = 0.1;
/**
 * How tall a dog stands, as a share of its standing height (pack.model.heightM), to the top of its
 * ears: standing, sitting, walking or barking, in any mood, at most STAND_SHARE (as the follow
 * framing counts it, camera.ts subjectPoints); up on its hind legs in a greeting, at most
 * REAR_SHARE (about one and a half times its height). dogs/engine.test.ts holds every pack's shipped
 * model under both, in every clip and mood.
 */
export const STAND_SHARE = 1.15;
export const REAR_SHARE = 1.7;
/** How far ears and fur reach past a dog's body's width each side, as the camera sees it. */
export const EAR_M = 0.04;
/** How tall a toy lying on the floor stands (the macaron, the tallest, is about 7 cm). */
const TOY_TALL_M = 0.08;

/**
 * The toss leaves the hand at this height above the floor; under a camera too low for the toy to be
 * out of sight there (the close framing on a wide screen stands under 0.8 m), lower, in HAND_STEP_M
 * steps, down to HAND_LOWEST_M.
 */
export const HAND_HEIGHT_M = 0.6;
const HAND_STEP_M = 0.1;
const HAND_LOWEST_M = 0.2;
/**
 * The portrait phone a toss is judged on when the toss brings no view of its own (786 by 1704, as
 * recorded in the toss audit), in the follow framing on the dogs and those the camera may still be
 * easing between: slid PAN_SLACK_M either way, or ZOOM_SLACK wider. A toss that brings a view of a
 * camera that may move by itself is judged in the framings between where it is and where it is
 * easing to, widened by the same slack.
 */
export const VIEW_ASPECT = 786 / 1704;
const PAN_SLACK_M = 0.3;
const ZOOM_SLACK = 0.2;
/** The hand is at least this far in front of the camera (along its view), so the toy never passes beside the lens. */
const HAND_DEPTH_M = 0.3;
/** The hand is searched for from the player's place toward the camera in steps of this. */
const LAUNCH_STEP_M = 0.05;
/** How many points of each flight are checked on screen (about every 2 cm of a short toss). */
const FLIGHT_SAMPLES = 80;
/**
 * Where on screen a landing spot counts as in the frame: inside the follow framing's safe edges
 * (camera.ts FOLLOW), and above the open Care drawer (its top near 0.8 of the height).
 */
const FRAME = { left: 0.06, right: 0.94, top: 0.08, bottom: 0.78 } as const;
/**
 * A dog hides a toy when the player's line of sight to the middle of the toy passes within this of
 * the dog's body sideways (past its ears, EAR_M), or less than SIGHT_HEADROOM_M over the top of its
 * head and ears: a toy just over a dog's head or back reads as on it.
 */
export const SIGHT_SIDE_M = 0.03;
export const SIGHT_HEADROOM_M = 0.06;

/** The grid the floor is searched on for a clear landing spot when the asked-for one is not clear. */
const GRID_M = 0.1;
/** A moved landing spot is at least this far into the room, clear of the Care drawer along the bottom of the screen. */
export const MIN_TOSS_M = 0.6;
/**
 * The rise above the straight line down from the hand: a gentle lob at first (BASE_ARC_M plus
 * ARC_PER_M per metre of the toss), then higher in ARC_STEP_M steps up to MAX_ARC_M, only when a
 * lower arc would meet a dog, and never so high that the toy leaves the top of the view.
 */
const BASE_ARC_M = 0.15;
const ARC_PER_M = 0.05;
const ARC_STEP_M = 0.15;
export const MAX_ARC_M = 1.8;
/**
 * Scoring a moved landing, in metres of distance from the asked-for spot: a spot hidden behind a dog
 * in the view counts as far away indeed (it is only chosen when nothing in view is clear), one
 * outside the frame nearly as far, and one hidden only in a framing the camera may still be easing
 * toward a little less; one where a standing dog would have to turn its back to the player to watch
 * it land counts TURN_AWAY_COST per dog; one farther from the camera than a dog counts a little extra
 * per dog (open floor in front of the dogs is preferred), one close to a dog a little extra, and a
 * higher arc a little extra per metre.
 */
const HIDDEN_COST = 100;
const SLACK_HIDDEN_COST = 10;
const ASIDE_COST = 30;
const TURN_AWAY_COST = 10;
const BEHIND_COST = 0.4;
const OPEN_M = 0.4;
const ARC_COST = 0.5;

/** A dog as a toss sees it: its body on the floor, what it stands on and how tall it is. */
export interface TossBody extends Placed {
  /** Height of what it stands on (the floor, or a seat), metres. */
  readonly ground: number;
  /** Its standing height (pack.model.heightM), metres. */
  readonly height: number;
  /** The top of its head and ears above the floor (STAND_SHARE or REAR_SHARE of its height, on its ground), metres. */
  readonly top: number;
  /** A standing dog at ease, which turns round to watch a toss land behind it (intents noticeStimuli). */
  readonly watches?: boolean;
}

/**
 * Whether a dog is up on its hind legs in a greeting, or on its way to one (called, and not yet
 * greeted this session: plans.ts planPlayer greets once it arrives).
 */
export function rearsUp(dog: Pick<SimDog, 'action' | 'mind'>): boolean {
  const r = dog.mind.routine;
  return dog.action === 'greet' || (r.kind === 'player' && r.stage === 'go' && r.called && !dog.mind.greeted);
}

/** The top of a dog's head and ears above the floor: on its ground, STAND_SHARE (or REAR_SHARE, rearing) of its height. */
export const topOf = (ground: number, height: number, rearing: boolean): number => ground + (rearing ? REAR_SHARE : STAND_SHARE) * height;

export function tossBody(
  pack: DogPack,
  dog: { readonly pos: Vec2; readonly heading: number; readonly holding: unknown },
  layout: HomeLayout,
  rearing = false,
): TossBody {
  const ground = perchHeightAt(layout, dog.pos), height = pack.model.heightM;
  return {
    pos: dog.pos, heading: dog.heading, footprint: footprint(pack, dog.holding !== null),
    ground, height, top: topOf(ground, height, rearing),
  };
}

/** The lowest a toy's middle may be and still pass over a dog whose head and ears reach `top`. */
export const overLevel = (top: number): number => top + OVER_CLEAR_M + TOY_REACH_M;

/** The least free floor between the line `from`-`to` and any of `bodies` (Infinity with none). */
export function pathClearance(from: Vec2, to: Vec2, bodies: readonly Placed[]): number {
  let least = Infinity;
  for (const b of bodies) {
    const [p, q] = spine(b.pos, b.heading, b.footprint);
    least = Math.min(least, closestPair(from, to, p, q).distance - b.footprint.halfWidth);
  }
  return least;
}

/**
 * The least free floor between any dog and the toy wherever it is low enough to meet that dog
 * (Infinity when it is over or clear of all of them). The arc's lift is measured from `base`, the
 * height of the floor (or perch) where it lands.
 */
export function arcClearance(arc: ArcShape, bodies: readonly TossBody[], base = 0): number {
  let least = Infinity;
  for (const b of bodies) {
    for (const [u0, u1] of lowSpans(arc, overLevel(b.top) - base)) {
      least = Math.min(least, pathClearance(arcFloorPoint(arc, u0), arcFloorPoint(arc, u1), [b]));
    }
  }
  return least;
}

/** Whether a toss along `arc` keeps clear of every one of `bodies` all the way, passing over a dog only well above it. */
export const clearArc = (arc: ArcShape, bodies: readonly TossBody[], base = 0): boolean => arcClearance(arc, bodies, base) >= PATH_CLEAR_M;

/** A toy lying at least this far from every dog's body may hop up from there and away, though a dog is nearer than PATH_CLEAR_M. */
export const HOP_NEAR_M = 0.1;

/**
 * Whether a hop of a toy lying at the start of `arc` keeps clear of every dog: as clearArc, except
 * that from a dog it starts nearer than PATH_CLEAR_M to (but at least HOP_NEAR_M from), it only ever
 * moves away, never coming nearer than it started, while it is low enough to meet that dog.
 */
export function clearHop(arc: ArcShape, bodies: readonly TossBody[], base = 0): boolean {
  for (const b of bodies) {
    const start = pathClearance(arc.from, arc.from, [b]);
    if (start < HOP_NEAR_M) return false;
    if (arcClearance(arc, [b], base) < Math.min(PATH_CLEAR_M, start) - 1e-9) return false;
  }
  return true;
}

/** The rises a toss of `span` metres may take, lowest first. */
export function arcOptions(span: number): number[] {
  const base = BASE_ARC_M + ARC_PER_M * span;
  const out: number[] = [];
  for (let arc = base; arc < MAX_ARC_M - 1e-9; arc += ARC_STEP_M) out.push(arc);
  out.push(MAX_ARC_M);
  return out;
}

/** The camera framings a toss is judged in: the player's view, and those the camera may still be easing between. */
export interface TossView {
  readonly aspect: number;
  readonly fit: CameraFit;
  readonly slack: readonly CameraFit[];
}

/** The close and wide framings depend only on the room and the screen's shape, so each pair is worked out once. */
const fitCache = new WeakMap<HomeLayout, Map<number, { readonly close: CameraFit; readonly wide: CameraFit }>>();

function fitsFor(layout: HomeLayout, aspect: number): { readonly close: CameraFit; readonly wide: CameraFit } {
  let byAspect = fitCache.get(layout);
  if (!byAspect) fitCache.set(layout, (byAspect = new Map()));
  let fits = byAspect.get(aspect);
  if (!fits) byAspect.set(aspect, (fits = { close: fitCloseCamera(aspect, layout), wide: fitHomeCamera(aspect, layout) }));
  return fits;
}

const finite = (...values: number[]): boolean => values.every((v) => Number.isFinite(v));

/** A view a toss can be judged in: a real screen shape, and a framing given in numbers. */
export function usableCamera(camera: TossCamera | null | undefined): camera is TossCamera {
  if (!camera || !finite(camera.aspect, camera.zoom, camera.pan) || camera.aspect < 0.2 || camera.aspect > 5) return false;
  return camera.goal === null || finite(camera.goal.zoom, camera.goal.pan);
}

/**
 * The framings a toss is judged in: the player's view (`camera`), and, when that camera may move by
 * itself, those between where it is and where it is easing to (widened by PAN_SLACK_M and
 * ZOOM_SLACK, for a new aim on the way). Without a usable view: the follow framing for the dogs as
 * they stand (camera.ts followFraming) on a portrait phone, and those it may be easing between.
 */
export function tossView(layout: HomeLayout, bodies: readonly TossBody[], camera?: TossCamera | null): TossView {
  const usable = usableCamera(camera);
  const aspect = usable ? camera.aspect : VIEW_ASPECT;
  const { close, wide } = fitsFor(layout, aspect);
  const at = (z: number, p: number): CameraFit => {
    const zoom = clamp(z, 0, 1);
    const limit = panLimit(blendFit(close, wide, zoom), aspect, layout);
    return blendFit(close, wide, zoom, clamp(p, -limit, limit));
  };
  if (usable) {
    const fit = at(camera.zoom, camera.pan);
    const goal = camera.goal;
    if (!goal) return { aspect, fit, slack: [] };
    const zooms = [Math.min(camera.zoom, goal.zoom), Math.min(1, Math.max(camera.zoom, goal.zoom) + ZOOM_SLACK)];
    const pans = [Math.min(camera.pan, goal.pan) - PAN_SLACK_M, Math.max(camera.pan, goal.pan) + PAN_SLACK_M];
    return { aspect, fit, slack: [at(goal.zoom, goal.pan), ...zooms.flatMap((z) => pans.map((p) => at(z, p)))] };
  }
  const subjects = bodies.map((b) => ({ x: b.pos.x, z: b.pos.z, y: b.ground, height: b.height }));
  const { zoom, pan } = followFraming(close, wide, aspect, layout, subjects);
  return {
    aspect,
    fit: at(zoom, pan),
    slack: [at(zoom, pan - PAN_SLACK_M), at(zoom, pan + PAN_SLACK_M), at(Math.min(1, zoom + ZOOM_SLACK), pan)],
  };
}

/** The player's hand: where a toss from it leaves, and how high above the floor. */
export interface Hand {
  readonly from: Vec2;
  readonly height: number;
}

/**
 * Where a toss from the player's hand leaves from: under the camera (across the room as far as the
 * camera has slid), at HAND_HEIGHT_M (lower under a low camera), at the first place from the player's
 * spot toward the camera where the whole toy is below the bottom edge of the player's view, at least
 * HAND_DEPTH_M in front of the camera. It never moves aside for a dog. (The camera moves too gently
 * to matter in the moment the toy takes to rise into view, so the view at the toss is the one that
 * counts here.)
 */
export function tossLaunch(layout: HomeLayout, view: TossView): Hand {
  const x = clamp(view.fit.position.x, layout.floor.minX, layout.floor.maxX);
  const hidden = (z: number, height: number, depth: number): boolean => {
    const b = screenBox(view.fit, view.aspect, { x, z }, TOY_REACH_M, height - TOY_REACH_M, height + TOY_REACH_M);
    return b.near >= depth && b.top >= 1;
  };
  for (const depth of [HAND_DEPTH_M, 0.05]) {
    for (let height = HAND_HEIGHT_M; height >= HAND_LOWEST_M - 1e-9; height -= HAND_STEP_M) {
      for (let z = layout.player.z; z <= view.fit.position.z + 1e-9; z += LAUNCH_STEP_M) {
        if (hidden(z, height, depth)) return { from: { x, z }, height };
      }
    }
  }
  // The view sees all the way down under itself (no screen is that tall): under the camera itself.
  return { from: { x, z: view.fit.position.z }, height: HAND_LOWEST_M };
}

interface ScreenBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly near: number;
  readonly far: number;
}

/** The screen rectangle and depths of an upright box over the floor square round `at` (±`half`), from `y0` to `y1`. */
function screenBox(fit: CameraFit, aspect: number, at: Vec2, half: number, y0: number, y1: number): ScreenBox {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, near = Infinity, far = -Infinity;
  for (const dx of [-half, half]) {
    for (const dz of [-half, half]) {
      for (const y of [y0, y1]) {
        const s = projectToScreen(fit, aspect, { x: at.x + dx, y, z: at.z + dz });
        left = Math.min(left, s.x);
        right = Math.max(right, s.x);
        top = Math.min(top, s.y);
        bottom = Math.max(bottom, s.y);
        near = Math.min(near, s.depth);
        far = Math.max(far, s.depth);
      }
    }
  }
  return { left, right, top, bottom, near, far };
}

/** A toy lying at `spot` (on a floor or perch `ground` high), as `fit` sees it. */
const toyBox = (fit: CameraFit, aspect: number, spot: Vec2, ground = 0): ScreenBox =>
  screenBox(fit, aspect, spot, TOY_REACH_M, ground, ground + TOY_TALL_M);

/** The middle of a toy lying on a floor `ground` high, as the player's line of sight aims at it. */
export const toyMiddle = (ground: number): number => ground + TOY_TALL_M / 2;

/**
 * How far out from a toy lying at `spot` (its middle `from` metres up) toward a camera at `eye`, over
 * the floor, the player's line of sight to it is still lower than `top` (Infinity when the eye is no
 * higher than that).
 */
export function sightReach(spot: Vec2, from: number, eye: Vec3, top: number): number {
  const run = Math.hypot(eye.x - spot.x, eye.z - spot.z), rise = eye.y - from;
  if (rise <= 0) return Infinity;
  return Math.max(0, ((top - from) * run) / rise);
}

/**
 * Whether a toy lying at `spot` (on a floor `ground` high) is hidden behind a dog from the camera of
 * `fit`: the line of sight from the camera to the middle of the toy passes within SIGHT_SIDE_M of a
 * dog's body and ears (from the side) where it is lower than SIGHT_HEADROOM_M over the top of the
 * dog's head and ears, or the dog stands over the toy. A toy lying in front of a dog, or beside it,
 * is in plain view. Worked out in three dimensions, so it holds on any screen.
 */
export function hiddenBehindDog(spot: Vec2, fit: CameraFit, _aspect: number, bodies: readonly TossBody[], ground = 0): boolean {
  const eye = fit.position, from = toyMiddle(ground);
  const toward = { x: eye.x, z: eye.z };
  const run = distance(spot, toward);
  for (const b of bodies) {
    const [p, q] = spine(b.pos, b.heading, b.footprint);
    const near = b.footprint.halfWidth + EAR_M + SIGHT_SIDE_M;
    // Along the floor under the line of sight, from the toy toward the camera, only as far as the line is below the dog's top.
    const reach = Math.min(run, sightReach(spot, from, eye, b.top + SIGHT_HEADROOM_M));
    const end = run > 1e-9 ? { x: spot.x + ((toward.x - spot.x) * reach) / run, z: spot.z + ((toward.z - spot.z) * reach) / run } : spot;
    if (closestPair(spot, end, p, q).distance <= near) return true;
  }
  return false;
}

/** Whether a toy lying at `spot` shows inside the frame, above the Care drawer, as `fit` sees it. */
export function inFrame(spot: Vec2, fit: CameraFit, aspect: number, ground = 0): boolean {
  const box = toyBox(fit, aspect, spot, ground);
  return box.near > 0.1 && box.left >= FRAME.left && box.right <= FRAME.right && box.top >= FRAME.top && box.bottom <= FRAME.bottom;
}

/** Whether any of a toy lying at `spot` is on screen in the player's view (behind the Care drawer counts). */
export function onScreen(spot: Vec2, view: TossView, ground = 0): boolean {
  const box = toyBox(view.fit, view.aspect, spot, ground);
  return box.near > 0.05 && box.right > 0 && box.left < 1 && box.bottom > 0 && box.top < 1;
}

/** In plain view: inside the frame and hidden behind no dog, in the player's view itself. */
export const inPlainView = (spot: Vec2, view: TossView, bodies: readonly TossBody[], ground = 0): boolean =>
  inFrame(spot, view.fit, view.aspect, ground) && !hiddenBehindDog(spot, view.fit, view.aspect, bodies, ground);

/** Hidden behind no dog in any framing the camera may still be easing between. */
export const clearInSlack = (spot: Vec2, view: TossView, bodies: readonly TossBody[], ground = 0): boolean =>
  view.slack.every((fit) => !hiddenBehindDog(spot, fit, view.aspect, bodies, ground));

/**
 * Whether a dog standing at ease as `b` (one that turns round to watch a toss) would have to turn its
 * back to the player to watch a toy land at `spot`: it lies beyond the turn of its head (plan
 * WATCH_YAW_RAD) and more than a right angle round from the camera (at `eye`), as the dog stands.
 */
export function turnsAwayFor(b: Placed & { readonly watches?: boolean }, spot: Vec2, eye: Vec2): boolean {
  if (b.watches !== true || distance(b.pos, spot) < 0.05) return false;
  const toSpot = headingTo(b.pos, spot);
  return Math.abs(angleDelta(b.heading, toSpot)) > WATCH_YAW_RAD && Math.abs(angleDelta(headingTo(b.pos, eye), toSpot)) > Math.PI / 2;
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

export interface TossPath {
  readonly from: Vec2;
  readonly to: Vec2;
  /**
   * Where the toss starts above where it lands (the hand's height, HAND_HEIGHT_M under most cameras,
   * or the floor a lying toy is on, less the height of the floor or perch it lands on) and the arc's
   * rise: the flight's shape (tossArc.ts).
   */
  readonly height: number;
  readonly arc: number;
  /** The camera the toss was judged from: the player's eye, kept clear of dogs until the toy has landed (toyBodies sightBodies). */
  readonly eye: Vec3;
  /** A toy lying in view with a dog right beside it first rolls along the floor from `from` back to the player's hand at `to`. */
  readonly back: { readonly from: Vec2; readonly to: Vec2 } | null;
}

/** A toy's place on screen `u` of the way along `arc`, its lift measured from `base`. */
const flightBox = (fit: CameraFit, aspect: number, arc: ArcShape, base: number, u: number): ScreenBox => {
  const at = arcFloorPoint(arc, u), y = base + arcLift(arc, u);
  return screenBox(fit, aspect, at, TOY_REACH_M, y - TOY_REACH_M, y + TOY_REACH_M);
};

/** The whole toy on screen across the width and below the top edge (its bottom may still be below the bottom edge as it rises in). */
const showsWhole = (b: ScreenBox): boolean => b.near > 0.05 && b.left >= 0 && b.right <= 1 && b.top >= 0;

/**
 * Whether a toss along `arc` (landing on floor `base` high) shows as it should in the player's view.
 * From the hand: the toy is wholly below the bottom edge (in front of the camera) until it rises in
 * through that edge, whole across the width, never through a side or the top. From where it lies: it
 * never goes over the top edge, and if it starts part-way off a side it only comes in. Once it shows
 * whole it stays whole on screen, below the top edge, until it lands, and it lands whole on screen.
 */
export function flightShows(arc: ArcShape, base: number, view: TossView, fromHand: boolean): boolean {
  let whole = false;
  for (let i = 0; i <= FLIGHT_SAMPLES; i++) {
    const b = flightBox(view.fit, view.aspect, arc, base, i / FLIGHT_SAMPLES);
    if (showsWhole(b)) {
      whole = true;
      continue;
    }
    if (whole || b.near <= 0.05) return false;
    if (fromHand ? b.top < 1 : b.top < 0) return false;
  }
  return whole;
}

/** Whether the top of `arc` is already above the top edge of the player's view (then every higher arc is too). */
function overTheTop(arc: ArcShape, base: number, view: TossView): boolean {
  const peak = arc.arc > 1e-9 ? clamp((4 * arc.arc - arc.height) / (8 * arc.arc), 0, 1) : 0;
  const at = arcFloorPoint(arc, peak);
  const s = projectToScreen(view.fit, view.aspect, { x: at.x, y: base + arcLift(arc, peak) + TOY_REACH_M, z: at.z });
  return s.depth > 0.05 && s.y < 0;
}

/** The lowest clear arc from `from` to `to` that shows as it should, or null when every such arc would meet a dog. */
function lowestClearArc(from: Vec2, to: Vec2, start: number, layout: HomeLayout, bodies: readonly TossBody[], view: TossView, fromHand: boolean): number | null {
  const base = perchHeightAt(layout, to);
  for (const arc of arcOptions(distance(from, to))) {
    const shape = { from, to, height: start - base, arc };
    if (overTheTop(shape, base, view)) return null;
    const clear = fromHand ? clearArc(shape, bodies, base) : clearHop(shape, bodies, base);
    if (clear && flightShows(shape, base, view, fromHand)) return arc;
  }
  return null;
}

export interface TossOptions {
  /** The player's view at the toss (absent: a portrait phone's follow framing on the dogs). */
  readonly camera?: TossCamera | null;
  /** Where the toy lies on the floor now, if it does: lying where the player can see it, it is tossed from there. */
  readonly lying?: Vec2 | null;
}

/**
 * Whether a toy lying at `from` can roll along the floor to `to` without touching a dog: from every
 * dog it starts within ROLL_CLEAR_M of, it never comes nearer (and from under a dog's chin, where it
 * starts touching it, it rolls straight out, within ROLL_AWAY_RAD of directly away from that dog's
 * body, never along under it); every other dog it passes ROLL_CLEAR_M clear of. (Low on the floor,
 * rolling steadily and never turning in the air, it needs less room than a toss.)
 */
export function rollsClear(from: Vec2, to: Vec2, bodies: readonly Placed[]): boolean {
  const span = distance(from, to);
  if (span < 1e-9) return true;
  const dir = { x: (to.x - from.x) / span, z: (to.z - from.z) / span };
  for (const b of bodies) {
    const start = pathClearance(from, from, [b]);
    if (start >= ROLL_CLEAR_M) {
      if (pathClearance(from, to, [b]) < ROLL_CLEAR_M) return false;
      continue;
    }
    if (pathClearance(from, to, [b]) < start - 1e-9) return false;
    if (start >= TOY_REACH_M) continue;
    const [p, q] = spine(b.pos, b.heading, b.footprint);
    const near = closestPair(from, from, p, q).b;
    const away = { x: from.x - near.x, z: from.z - near.z }, length = Math.hypot(away.x, away.z);
    if (length < 1e-6 || (away.x * dir.x + away.z * dir.z) / length < Math.cos(ROLL_AWAY_RAD)) return false;
  }
  return true;
}

/** Free floor kept between a toy rolling back to the player and every dog's body (more than footprints keep). */
export const ROLL_CLEAR_M = FOOTPRINT_GAP_M + 0.05;
/** A toy rolled back to the player straight away from a dog beside it goes within this of directly away from the dog. */
const ROLL_AWAY_RAD = (50 * Math.PI) / 180;

/**
 * Where a toss toward `requested` lands and how high it flies, given the dogs' `bodies` as they
 * stand, judged in the player's view (tossView). It leaves the player's hand (tossLaunch); a toy lying
 * where the player can see it hops from the spot it lies on instead, or, when no hop from there is
 * clear (a dog right beside it, as after bringing it back), first rolls along the floor back to the
 * player, below the view, straight away from that dog (`back`), and is tossed from the hand. So a
 * toy never vanishes from a spot in view. A landing spot is one a dog of `radius` can walk to
 * (reachablePoint), so every toss can end in a pick-up. The asked-for spot is kept whenever an arc
 * to it is clear of every dog, it is in plain view (in the view and in those the camera may be
 * easing between) and no dog would have to turn its back to the player to watch it. Otherwise the
 * clear toss scoring best is chosen: never one landing hidden behind a dog while one in plain view is
 * clear, nor one outside the frame while one inside is clear; among the rest, the landing nearest the
 * asked-for spot, preferring floor no dog turns its back to watch, open floor in front of the dogs and
 * a lower arc. Null only when no toss is clear (dogs crowding the whole room, or round the lying toy);
 * the toss then does not happen, as with a toy a dog is holding.
 */
export function tossPath(requested: Vec2, radius: number, layout: HomeLayout, bodies: readonly TossBody[], options: TossOptions = {}): TossPath | null {
  const view = tossView(layout, bodies, options.camera);
  const lying = options.lying && onScreen(options.lying, view, perchHeightAt(layout, options.lying)) ? options.lying : null;
  if (lying) {
    // A hop from where it lies, unless only a roll back to the hand reaches floor in plain view.
    const plain = (t: TossPath | null): boolean => t !== null && inPlainView(t.to, view, bodies, perchHeightAt(layout, t.to));
    const hop = chooseToss(requested, radius, layout, bodies, view, lying, perchHeightAt(layout, lying), false);
    if (plain(hop)) return hop;
    const hand = tossLaunch(layout, view);
    const fromHand = rollsClear(lying, hand.from, bodies) ? chooseToss(requested, radius, layout, bodies, view, hand.from, hand.height, true) : null;
    const rolled = fromHand ? { ...fromHand, back: { from: lying, to: hand.from } } : null;
    return plain(rolled) ? rolled : hop ?? rolled;
  }
  const hand = tossLaunch(layout, view);
  return chooseToss(requested, radius, layout, bodies, view, hand.from, hand.height, true);
}

/** The best toss from `from` (`start` metres above the floor) toward `requested`, as tossPath chooses it. */
function chooseToss(
  requested: Vec2, radius: number, layout: HomeLayout, bodies: readonly TossBody[], view: TossView, from: Vec2, start: number, fromHand: boolean,
): TossPath | null {
  const eye = view.fit.position;
  const eyeFloor = { x: eye.x, z: eye.z };
  const groundOf = (spot: Vec2): number => perchHeightAt(layout, spot);
  const turnsAway = (spot: Vec2): number => bodies.filter((b) => turnsAwayFor(b, spot, eyeFloor)).length;
  const toss = (to: Vec2, arc: number): TossPath => ({ from, to, height: start - groundOf(to), arc, eye, back: null });

  const asked = reachablePoint(requested, radius, layout);
  if (inPlainView(asked, view, bodies, groundOf(asked)) && clearInSlack(asked, view, bodies, groundOf(asked)) && turnsAway(asked) === 0) {
    const arc = lowestClearArc(from, asked, start, layout, bodies, view, fromHand);
    if (arc !== null) return toss(asked, arc);
  }

  // Each spot's standing, worked out once without its arc; then the spots are tried best first, and
  // once a spot's standing alone reaches the best score no later one can win.
  const candidates = [asked, ...landingSpots(layout, radius)].flatMap((spot) => {
    const open = pathClearance(spot, spot, bodies);
    if (open < PATH_CLEAR_M) return [];
    const ground = groundOf(spot);
    const hidden = hiddenBehindDog(spot, view.fit, view.aspect, bodies, ground) ? HIDDEN_COST : 0;
    const slack = clearInSlack(spot, view, bodies, ground) ? 0 : SLACK_HIDDEN_COST;
    const aside = inFrame(spot, view.fit, view.aspect, ground) ? 0 : ASIDE_COST;
    let behind = 0;
    for (const b of bodies) if (spot.z < b.pos.z) behind += BEHIND_COST;
    const standing = distance(spot, asked) + hidden + slack + aside + turnsAway(spot) * TURN_AWAY_COST + behind + Math.max(0, OPEN_M - open);
    return [{ spot, standing }];
  }).sort((a, b) => a.standing - b.standing);

  let best: TossPath | null = null, bestScore = Infinity;
  for (const { spot, standing } of candidates) {
    if (standing >= bestScore) break;
    const arc = lowestClearArc(from, spot, start, layout, bodies, view, fromHand);
    if (arc === null) continue;
    const score = standing + (arc - (arcOptions(distance(from, spot))[0] ?? arc)) * ARC_COST;
    if (score < bestScore) {
      best = toss(spot, arc);
      bestScore = score;
    }
  }
  return best;
}

/**
 * Each toy in the air as bodies on the floor, for a dog whose toy-meeting level (overLevel, above the
 * floor) is `level`: the parts of its remaining way where it is low enough to meet that dog (its lift
 * counted from the floor or perch it lands on), FLIGHT_HALF_WIDTH_M wide each side. Dogs keep clear
 * of these as they keep clear of each other (stepWorld passes them along with the other dogs), so
 * nothing a dog does meets a flying toy.
 */
export function flightBodies(toys: Readonly<Partial<Record<string, ToyState>>>, now: number, level: number, layout: HomeLayout): Neighbour[] {
  const out: Neighbour[] = [];
  for (const key of Object.keys(toys).sort()) {
    const toy = toys[key];
    // The flight under way, and a toss still to come after it (toyBodies: a toy rolled back to the hand first).
    for (const f of [toy?.inFlight, toy?.inFlight ? toy.then : null]) {
      if (!f) continue;
      const flown = f === toy?.inFlight ? flightShare(f, now) : 0;
      for (const [u0, u1] of lowSpans(f, level - perchHeightAt(layout, f.to))) {
        if (u1 < flown) continue;
        const a = arcFloorPoint(f, Math.max(u0, flown)), b = arcFloorPoint(f, u1);
        const length = distance(a, b);
        out.push({
          pos: a,
          radius: 0,
          heading: length > 1e-9 ? headingTo(a, b) : 0,
          footprint: { front: length, rear: 0, halfWidth: FLIGHT_HALF_WIDTH_M },
        });
      }
    }
  }
  return out;
}

