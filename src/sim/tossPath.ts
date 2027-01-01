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
 * the floor and the player's view of a toss are bodies too (toyBodies.ts): the floor between the camera
 * and where it lands, and the floor where a dog would be seen under, behind or in front of it on screen
 * anywhere along what is left of its way (toyBodies flightSightBodies), so a dog that moves while it
 * flies is never drawn over it either.
 */
import {
  blendFit, fitFarFraming, fitNearFraming, followFraming, panLimit, projectToScreen, wallReach, type CameraFit, type Vec3,
} from '../scenes/home/camera';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { isWiderRoom } from '../scenes/home/roomSize';
import { boundsOf } from '../scenes/home/grid';
import { isItemId, PIECES } from '../game/items';
import type { ToyId } from '../game/ids';
import type { DogPack } from '../dogs/types';
import { arcFloorPoint, arcLift, flightShare, lowSpans, restsAt, type ArcShape } from './tossArc';
import { clearance, closestPair, footprint, FOOTPRINT_GAP_M, MUZZLE_M, pawsOf, spine, type Placed } from './footprint';
import { angleDelta, clamp, distance, headingTo } from './math';
import { reachablePoint, settlePoint, type Neighbour } from './navigation';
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
 * out of sight there (the near framing on a wide screen stands under 0.8 m), lower, in HAND_STEP_M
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
 * (camera.ts FOLLOW), above the Care button (choosing a toy closes the Care drawer before it is tossed).
 */
const FRAME = { left: 0.06, right: 0.94, top: 0.08, bottom: 0.86 } as const;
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
const BEHIND_COST = 1;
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

/** The near and far framings depend only on the room and the screen's shape, so each pair is worked out once. */
const fitCache = new WeakMap<HomeLayout, Map<number, { readonly near: CameraFit; readonly far: CameraFit; readonly reach: number }>>();

function fitsFor(layout: HomeLayout, aspect: number): { readonly near: CameraFit; readonly far: CameraFit; readonly reach: number } {
  let byAspect = fitCache.get(layout);
  if (!byAspect) fitCache.set(layout, (byAspect = new Map()));
  let fits = byAspect.get(aspect);
  if (!fits) {
    const far = fitFarFraming(aspect, layout);
    byAspect.set(aspect, (fits = { near: fitNearFraming(aspect, layout), far, reach: wallReach(far, aspect, layout) }));
  }
  return fits;
}

const finite = (...values: number[]): boolean => values.every((v) => Number.isFinite(v));

/** A view a toss can be judged in: a real screen shape, and a framing given in numbers. */
export function usableCamera(camera: TossCamera | null | undefined): camera is TossCamera {
  if (!camera || !finite(camera.aspect, camera.zoom, camera.pan, camera.lift ?? 0) || camera.aspect < 0.2 || camera.aspect > 5) return false;
  return camera.goal === null || finite(camera.goal.zoom, camera.goal.pan, camera.goal.lift ?? 0);
}

/**
 * The framings a toss is judged in: the player's view (`camera`), and, when that camera is still
 * easing, those between where it is and where it comes to rest (widened by PAN_SLACK_M and
 * ZOOM_SLACK, for a new aim on the way). Without a usable view: the follow framing for the dogs as
 * they stand (camera.ts followFraming) on a portrait phone, and those it may be easing between.
 */
export function tossView(layout: HomeLayout, bodies: readonly TossBody[], camera?: TossCamera | null): TossView {
  const usable = usableCamera(camera);
  const aspect = usable ? camera.aspect : VIEW_ASPECT;
  const { near, far, reach } = fitsFor(layout, aspect);
  // As the camera director draws it (camera.ts): the slide kept within what the framing may show.
  const at = (z: number, p: number, lift: number): CameraFit => {
    const zoom = clamp(z, 0, 1);
    const limit = panLimit(blendFit(near, far, zoom), aspect, layout, reach);
    return blendFit(near, far, zoom, clamp(p, -limit, limit), lift);
  };
  if (usable) {
    const lift = camera.lift ?? 0;
    const fit = at(camera.zoom, camera.pan, lift);
    const goal = camera.goal;
    if (!goal) return { aspect, fit, slack: [] };
    const goalLift = goal.lift ?? 0;
    const zooms = [Math.min(camera.zoom, goal.zoom), Math.min(1, Math.max(camera.zoom, goal.zoom) + ZOOM_SLACK)];
    const pans = [Math.min(camera.pan, goal.pan) - PAN_SLACK_M, Math.max(camera.pan, goal.pan) + PAN_SLACK_M];
    const lifts = [...new Set([lift, goalLift])];
    return { aspect, fit, slack: [at(goal.zoom, goal.pan, goalLift), ...zooms.flatMap((z) => pans.flatMap((p) => lifts.map((l) => at(z, p, l))))] };
  }
  const subjects = bodies.map((b) => ({ x: b.pos.x, z: b.pos.z, y: b.ground, height: b.height }));
  const { zoom, pan, lift } = followFraming(near, far, aspect, layout, subjects);
  return {
    aspect,
    fit: at(zoom, pan, lift),
    slack: [at(zoom, pan - PAN_SLACK_M, lift), at(zoom, pan + PAN_SLACK_M, lift), at(Math.min(1, zoom + ZOOM_SLACK), pan, lift)],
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
 * HAND_DEPTH_M in front of the camera. (The camera holds still while a tossed toy is in the air, so the
 * view at the toss is the one that counts here.)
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

/**
 * Where along the bottom edge of the view a toss may rise in (as a share of the width), in order of
 * preference: the middle (tossLaunch), then a little to each side, then further. The hand slides along
 * that edge only when the middle has no clear way (tossPath), so a toy never has to rise up through
 * dogs standing at the player's feet.
 */
const LAUNCH_XS = [0.32, 0.68, 0.16, 0.84] as const;
/** The hand stays this far inside the room's side walls. */
const HAND_WALL_M = 0.2;

/**
 * Every place a toss may leave the player's hand from, best first (see LAUNCH_XS): each below the
 * bottom edge of the view, in front of the camera, rising in through that edge at its share of the
 * width. With `onFloor`, the toy starts on the floor instead (rolled in along it: tossPath floorRoll).
 */
export function tossLaunches(layout: HomeLayout, view: TossView, onFloor = false): Hand[] {
  const { fit, aspect } = view;
  const t = Math.tan(fit.fov / 2);
  const out: Hand[] = onFloor ? [] : [tossLaunch(layout, view)];
  const forward = { y: -Math.sin(fit.pitch), z: -Math.cos(fit.pitch) };
  const hidden = (at: Vec2, height: number, depth: number): boolean => {
    const b = onFloor ? screenBox(fit, aspect, at, TOY_REACH_M, 0, TOY_TALL_M) : screenBox(fit, aspect, at, TOY_REACH_M, height - TOY_REACH_M, height + TOY_REACH_M);
    return b.near >= depth && b.top >= 1 && b.left >= 0 && b.right <= 1;
  };
  for (const share of onFloor ? [0.5, ...LAUNCH_XS] : LAUNCH_XS) {
    search: for (const depth of [HAND_DEPTH_M, 0.05]) {
      for (let height = onFloor ? 0 : HAND_HEIGHT_M; height >= (onFloor ? 0 : HAND_LOWEST_M) - 1e-9; height -= HAND_STEP_M) {
        for (let z = layout.player.z; z <= fit.position.z + 1e-9; z += LAUNCH_STEP_M) {
          // Along the view, the hand's depth does not depend on its x: slide it to rise in at this share of the width.
          const d = (height - fit.position.y) * forward.y + (z - fit.position.z) * forward.z;
          const x = fit.position.x + (share - 0.5) * 2 * d * t * aspect;
          if (Math.abs(x) > layout.roomHalfWidth - HAND_WALL_M) continue;
          const at = { x, z };
          if (!hidden(at, height, depth)) continue;
          if (!out.some((h) => distance(h.from, at) < 0.05 && Math.abs(h.height - height) < 1e-9)) out.push({ from: at, height });
          break search;
        }
      }
    }
  }
  return out;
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
  /**
   * A toy lying in view with a dog right beside it first rolls along the floor from `from` back to the
   * player's hand at `to`; or, neither that nor a hop from where it lies clear, a short way along the
   * floor to `to`, where it hops from (rollAside).
   */
  readonly back: { readonly from: Vec2; readonly to: Vec2; readonly arc: number } | null;
  /** No toss through the air was clear: the toy rolls in along the floor from just below the view (height and arc 0). */
  readonly roll?: boolean;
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

/**
 * How far each toy reaches from its middle (half its length, or half across for the round ones). A
 * flying toy is drawn on screen this big (plus SCREEN_MARGIN_M) for the screen rule, and lying toys
 * keep this much each, plus TOY_GAP_M, between them.
 */
export const TOY_SIZE_M: Readonly<Record<ToyId, number>> = { ball: 0.035, 'purple-chicken': 0.11, rope: 0.12, macaron: 0.045 };
/** The round toys, which roll along the floor; the long ones and the flat macaron slide (ToyFlight.motion). */
const ROUND_TOYS: ReadonlySet<ToyId> = new Set(['ball']);
/** How a toy moves along the floor (nosed aside, rolled back to the hand, rolled in): the ball rolls, the others slide. */
export const floorMotion = (toy: ToyId): 'roll' | 'slide' => (ROUND_TOYS.has(toy) ? 'roll' : 'slide');
/** Room kept on screen round a flying toy, beyond its own size, from every dog's outline. */
export const SCREEN_MARGIN_M = 0.02;
/** Free floor kept between two toys: one lying and one landing, rolling or flying low past it. */
export const TOY_GAP_M = 0.03;
/** A flying toy whose middle is lower than this over the floor can meet a toy lying there. */
const TOY_LOW_M = 0.16;
/** Free room kept between a flying toy and the furniture (bowls, basket, beds, the sofa). */
export const PROP_CLEAR_M = 0.03;
/** How far inside the room's walls a toy's line of sight must meet the floor (it is seen against the floor, never the wall). */
const FLOOR_MARGIN_M = 0.03;

/** A toy lying on the floor, as a toss keeps clear of it: where it lies and how far it reaches. */
export interface LyingToy {
  readonly pos: Vec2;
  readonly reach: number;
}

/**
 * Every toy but `except` that another toy keeps clear of: each one lying out, and each one on its way
 * along the floor or through the air where it will come to rest (so two toys never land into each
 * other); not one held in a mouth.
 */
export function lyingToys(toys: Readonly<Partial<Record<ToyId, ToyState>>>, except: ToyId | null): LyingToy[] {
  return (Object.keys(toys).sort() as ToyId[]).flatMap((id) => {
    const t = toys[id];
    return id !== except && t && t.heldBy === null ? [{ pos: restsAt(t), reach: TOY_SIZE_M[id] }] : [];
  });
}

/**
 * How tall the furniture stands over the floor it takes up (scenes/home/props.ts and sofa.ts draw it;
 * scenes/home/homeScene.test.ts holds these to the shapes drawn): the bowls and the basket, the beds'
 * rims, and the sofa over its whole box (layout.sofa).
 */
export const PROP_HEIGHT_M = { bowl: 0.09, basket: 0.22, bed: 0.14 } as const;

/** A piece of furniture as a toss keeps clear of it: a round one (centre and radius) or the sofa's box, and its height. */
export type PropVolume =
  | { readonly kind: 'round'; readonly at: Vec2; readonly r: number; readonly height: number }
  | { readonly kind: 'box'; readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number; readonly height: number };

const propCache = new WeakMap<HomeLayout, readonly PropVolume[]>();

/** The room's furniture as volumes a toss keeps clear of (worked out once per layout). */
export function propVolumes(layout: HomeLayout): readonly PropVolume[] {
  const known = propCache.get(layout);
  if (known) return known;
  const out: PropVolume[] = [];
  for (const o of layout.obstacles) {
    const spot = Object.entries(layout.spots).find(([, s]) => s && distance(s, o) < 0.05)?.[0];
    if (spot === 'food-bowl' || spot === 'water-bowl') out.push({ kind: 'round', at: o, r: o.r + 0.01, height: PROP_HEIGHT_M.bowl });
    else if (spot === 'toy-basket') out.push({ kind: 'round', at: o, r: o.r + 0.02, height: PROP_HEIGHT_M.basket });
    else if (spot?.startsWith('bed-')) out.push({ kind: 'round', at: o, r: o.r, height: PROP_HEIGHT_M.bed });
  }
  // The sofa stands against the left wall (layout.sofa): its whole box, whatever circles keep dogs off it.
  if (layout.spots.sofa && (layout.perches ?? []).some((p) => p.spot === 'sofa')) {
    const { centre, depth, length, height } = layout.sofa;
    out.push({
      kind: 'box',
      minX: centre.x - depth / 2, maxX: centre.x + depth / 2,
      minZ: centre.z - length / 2, maxZ: centre.z + length / 2,
      height,
    });
  }
  for (const p of layout.placed ?? []) {
    if (!isItemId(p.piece)) continue;
    const piece = PIECES[p.piece];
    if (piece.blocksWalking) out.push({ kind: 'box', ...boundsOf(layout, p), height: piece.height });
  }
  propCache.set(layout, out);
  return out;
}

/** Free floor between the line `a`-`b` and a piece of furniture's footprint (0 when it crosses it). */
function propGap(a: Vec2, b: Vec2, p: PropVolume): number {
  if (p.kind === 'round') return closestPair(a, b, p.at, p.at).distance - p.r;
  let least = Infinity;
  const n = Math.max(2, Math.ceil(distance(a, b) / 0.02));
  for (let i = 0; i <= n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n;
    const dx = Math.max(p.minX - x, 0, x - p.maxX), dz = Math.max(p.minZ - z, 0, z - p.maxZ);
    least = Math.min(least, Math.hypot(dx, dz));
  }
  return least;
}

/**
 * Whether a toy reaching `reach` along `arc` (landing on floor `base` high) keeps PROP_CLEAR_M from
 * every piece of furniture wherever it is low enough to meet it: it never passes into a bowl, the
 * basket, a bed's rim or the sofa, nor scrapes over one. From a spot it starts nearer one than that (a
 * toy set down or nosed aside by a bed's rim), it only moves away from it, so no toy lying out is ever
 * left where it cannot be tossed.
 */
export function clearOfProps(arc: ArcShape, base: number, reach: number, props: readonly PropVolume[]): boolean {
  for (const p of props) {
    const start = propGap(arc.from, arc.from, p);
    for (const [u0, u1] of lowSpans(arc, p.height + reach + PROP_CLEAR_M - base)) {
      if (propGap(arcFloorPoint(arc, u0), arcFloorPoint(arc, u1), p) < Math.min(reach + PROP_CLEAR_M, start) - 1e-9) return false;
    }
  }
  return true;
}

/**
 * Whether a toy reaching `reach` along `arc` keeps clear of every other toy lying on the floor: it
 * lands TOY_GAP_M clear of each, and wherever it is low enough to meet one it passes that far clear.
 * From a spot it starts nearer one than that (a hop of a toy lying close to another), it only moves away.
 */
export function clearOfToys(arc: ArcShape, base: number, reach: number, toys: readonly LyingToy[]): boolean {
  for (const t of toys) {
    const need = reach + t.reach + TOY_GAP_M;
    const start = distance(arc.from, t.pos);
    for (const [u0, u1] of lowSpans(arc, TOY_LOW_M - base)) {
      if (closestPair(arcFloorPoint(arc, u0), arcFloorPoint(arc, u1), t.pos, t.pos).distance < Math.min(need, start) - 1e-9) return false;
    }
    if (distance(arc.to, t.pos) < need) return false;
  }
  return true;
}

interface Pt {
  readonly x: number;
  readonly y: number;
}

/** A dog's outline on screen, as a convex polygon in screen heights (x scaled by the screen's shape, so distances are even). */
export type Outline = readonly Pt[];

/** Andrew's monotone chain: the convex hull of `points`. */
function convexHull(points: readonly Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [], upper: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2] as Pt, lower[lower.length - 1] as Pt, q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i] as Pt;
    while (upper.length >= 2 && cross(upper[upper.length - 2] as Pt, upper[upper.length - 1] as Pt, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Points round each end of a dog's footprint, for its outline. */
const OUTLINE_SIDES = 8;

/**
 * A dog's outline on screen as `fit` sees it: the hull of the upright prism over its footprint,
 * widened by its ears and fur (EAR_M), from what it stands on up to the top of its head and ears.
 * It covers all of the dog as drawn, whichever way it turns its head.
 */
export function dogOutline(fit: CameraFit, aspect: number, b: TossBody): Outline {
  const [p, q] = spine(b.pos, b.heading, b.footprint);
  const r = b.footprint.halfWidth + EAR_M;
  const pts: Pt[] = [];
  for (const c of [p, q]) {
    for (let k = 0; k < OUTLINE_SIDES; k++) {
      const a = (k / OUTLINE_SIDES) * 2 * Math.PI;
      for (const y of [b.ground, b.top]) {
        const s = projectToScreen(fit, aspect, { x: c.x + Math.cos(a) * r, y, z: c.z + Math.sin(a) * r });
        pts.push({ x: s.x * aspect, y: s.y });
      }
    }
  }
  return convexHull(pts);
}

/** Free room on screen between a disc (centre `c`, radius `r`) and an outline: negative when they overlap. */
/** Each outline's bounding box, worked out once per outline. */
const OUTLINE_BOXES = new WeakMap<Outline, { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number }>();
function boxOf(o: Outline): { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number } {
  let box = OUTLINE_BOXES.get(o);
  if (!box) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of o) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    OUTLINE_BOXES.set(o, (box = { minX, maxX, minY, maxY }));
  }
  return box;
}
/** Whether a disc (centre `c`, radius `r`) lies wholly clear of a box, with a little to spare. */
const farFromBox = (b: { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number }, c: Pt, r: number): boolean =>
  c.x + r < b.minX - 1e-6 || c.x - r > b.maxX + 1e-6 || c.y + r < b.minY - 1e-6 || c.y - r > b.maxY + 1e-6;

export function discGap(outline: Outline, c: Pt, r: number): number {
  let best = Infinity, pos = 0, neg = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i] as Pt, b = outline[(i + 1) % outline.length] as Pt;
    const ex = b.x - a.x, ey = b.y - a.y;
    const t = clamp(((c.x - a.x) * ex + (c.y - a.y) * ey) / (ex * ex + ey * ey || 1), 0, 1);
    best = Math.min(best, Math.hypot(a.x + ex * t - c.x, a.y + ey * t - c.y));
    const side = ex * (c.y - a.y) - ey * (c.x - a.x);
    if (side > 0) pos++;
    else if (side < 0) neg++;
  }
  const inside = outline.length >= 3 && (pos === 0 || neg === 0);
  return (inside ? -best : best) - r;
}

/** A toy reaching `reach` at `at`, as a disc on screen in `fit` (screen heights), with its depth. */
function toyDisc(fit: CameraFit, aspect: number, at: Vec3, reach: number): { readonly c: Pt; readonly r: number; readonly depth: number } {
  const s = projectToScreen(fit, aspect, at);
  return { c: { x: s.x * aspect, y: s.y }, r: reach / (Math.max(1e-6, s.depth) * Math.tan(fit.fov / 2)) / 2, depth: s.depth };
}

/**
 * Whether a toy lying at `spot` (on a floor `ground` high, reaching `reach` from its middle) is wholly
 * hidden from the camera of `fit` by a dog standing nearer the camera: its disc on screen lies wholly
 * inside that dog's outline (dogOutline, which covers all of the dog as drawn). A toy any of which shows
 * is in view: tossed, it goes from where it lies (or rolls from there), never vanishing from that spot.
 */
export function coveredByDog(spot: Vec2, fit: CameraFit, aspect: number, bodies: readonly TossBody[], reach: number, ground = 0): boolean {
  const disc = toyDisc(fit, aspect, { x: spot.x, y: toyMiddle(ground), z: spot.z }, reach);
  return bodies.some((b) => projectToScreen(fit, aspect, { x: b.pos.x, y: b.ground + b.height / 2, z: b.pos.z }).depth < disc.depth &&
    discGap(dogOutline(fit, aspect, b), disc.c, disc.r) <= -2 * disc.r);
}

/**
 * Whether a point is seen against the room's floor from `eye`: the line of sight through it meets the
 * floor inside the room, never the back wall, the window or a side wall behind it.
 */
export function againstFloor(eye: Vec3, p: Vec3, layout: HomeLayout): boolean {
  const drop = eye.y - p.y;
  if (drop <= 1e-6) return false;
  const t = eye.y / drop;
  const x = eye.x + (p.x - eye.x) * t, z = eye.z + (p.z - eye.z) * t;
  return z >= layout.wallZ + FLOOR_MARGIN_M && Math.abs(x) <= layout.roomHalfWidth - FLOOR_MARGIN_M;
}

/** Everything a toss is judged against, worked out once per toss. */
export interface TossScene {
  readonly layout: HomeLayout;
  readonly view: TossView;
  readonly bodies: readonly TossBody[];
  /** Each dog's outline on screen in the player's view. */
  readonly outlines: readonly Outline[];
  /** Every other toy lying on the floor. */
  readonly toys: readonly LyingToy[];
  readonly props: readonly PropVolume[];
  /** How far the tossed toy reaches (TOY_SIZE_M). */
  readonly reach: number;
  /**
   * A soft toy that would slide flat along the floor (floorMotion 'slide'): back to the hand, in along the
   * floor or a short way aside, it goes in a low lob (FLOOR_LOBS_M, BACK_LOBS_M) whenever one is clear, and
   * slides only when none is. A round toy rolls.
   */
  readonly lobs?: boolean;
}

/**
 * The low lobs a soft toy takes, where one is clear, where a round one rolls along the floor: in from the
 * hand, or a short way aside (metres of rise). The toss audit (2026-12-18) saw the rope and the chicken
 * skate along the floor by themselves, which read worst of all the ways a toy moved.
 */
export const FLOOR_LOBS_M = [0.12, 0.2, 0.3] as const;

/** The scene a toss is judged in: the view, the dogs (and their outlines in it), the toys lying out and the furniture. */
export function tossScene(layout: HomeLayout, bodies: readonly TossBody[], options: TossOptions = {}): TossScene {
  const view = tossView(layout, bodies, options.camera);
  return {
    layout, view, bodies,
    outlines: bodies.map((b) => dogOutline(view.fit, view.aspect, b)),
    toys: options.toys ?? [],
    props: propVolumes(layout),
    reach: options.toy ? TOY_SIZE_M[options.toy] : TOY_REACH_M,
    lobs: options.toy ? floorMotion(options.toy) === 'slide' : false,
  };
}

/**
 * Whether a toy flying (or rolling) along `arc` is seen as it should be in the player's view (the
 * camera holds still while a tossed toy is in the air, homeScene): wherever any of it is on screen it
 * never touches a dog's outline (with SCREEN_MARGIN_M to spare), so it is never drawn over a dog or
 * behind one, through it or on its head; and it is always seen against the floor, never against the
 * back wall, the window or a side wall. A toy lying beside a dog (a hop from where it lies) touches
 * no outline from the very start. With `away` (a roll back from beside a dog), it may start touching
 * an outline but only ever moves off it on screen, and never touches another.
 */
export function seenClear(arc: ArcShape, base: number, scene: TossScene, away = false): boolean {
  const { fit, aspect } = scene.view;
  const eye = fit.position;
  const r = scene.reach;
  let last: number[] | null = null;
  for (let i = 0; i <= FLIGHT_SAMPLES; i++) {
    const u = i / FLIGHT_SAMPLES;
    const at = arcFloorPoint(arc, u), y = base + arcLift(arc, u);
    if (!againstFloor(eye, { x: at.x, y: y + r, z: at.z }, scene.layout) ||
      !againstFloor(eye, { x: at.x - r, y, z: at.z }, scene.layout) || !againstFloor(eye, { x: at.x + r, y, z: at.z }, scene.layout)) return false;
    const disc = toyDisc(fit, aspect, { x: at.x, y, z: at.z }, r + SCREEN_MARGIN_M);
    // Still below the bottom edge (rising in from the hand, or rolled back out of view): not seen.
    if (disc.c.y - disc.r >= 1) {
      last = null;
      continue;
    }
    // (An outline whose box the disc is clear of is clear of it: only the sign of a clear gap matters here.)
    const gaps = scene.outlines.map((o) => (farFromBox(boxOf(o), disc.c, disc.r) ? 1 : discGap(o, disc.c, disc.r)));
    for (let k = 0; k < gaps.length; k++) {
      const g = gaps[k] as number;
      if (g >= 0) continue;
      // Touching an outline: only a roll back off a dog it lies beside, and only ever further off it.
      if (!away) return false;
      const before = last?.[k];
      if (i > 0 && (before === undefined || before >= 0 || g < before - 1e-9)) return false;
    }
    last = gaps;
  }
  return true;
}

/** Whether a toss along `arc` from the hand, or a hop from where it lies, is clear in every way a toss promises (tossPath). */
export function tossFits(arc: ArcShape, base: number, scene: TossScene, fromHand: boolean): boolean {
  // The quick checks first (in three dimensions), then the two that follow it across the screen.
  const clear = fromHand ? clearArc(arc, scene.bodies, base) : clearHop(arc, scene.bodies, base);
  return clear && clearOfToys(arc, base, scene.reach, scene.toys) && clearOfProps(arc, base, scene.reach, scene.props) &&
    seenClear(arc, base, scene) && flightShows(arc, base, scene.view, fromHand);
}

/** Whether the top of `arc` is already seen against the back wall (then every higher arc is too, from the same place). */
function overTheFloor(arc: ArcShape, base: number, scene: TossScene): boolean {
  const peak = arc.arc > 1e-9 ? clamp((4 * arc.arc - arc.height) / (8 * arc.arc), 0, 1) : 0;
  const at = arcFloorPoint(arc, peak);
  return !againstFloor(scene.view.fit.position, { x: at.x, y: base + arcLift(arc, peak) + scene.reach, z: at.z }, scene.layout);
}

/** The ways round a spot a dog may stand to pick up a toy lying there, checked by pickupRoom (radians). */
const PICKUP_SIDES = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);
/** A stand point the room's edge or a prop would move further than this is not one a mouth meets the toy from. */
export const STAND_SHIFT_M = 0.02;

/**
 * Whether a dog of `radius` can stand to pick up a toy lying at `spot`: on some side of it, its
 * grip reach away (about 1.1 radii, as footprint gripReach has it without a pack's own), on floor that
 * neither a prop nor the room's edge moves it off, with its paws and body (footprint pawsOf, as a dog in a
 * game with a toy walks round the others) clear of every other toy lying out (`toys`). A toss lands only where this holds, so every toss can end in a
 * pick-up (fetch.ts pickupStand finds that side).
 */
export function pickupRoom(spot: Vec2, radius: number, layout: HomeLayout, toys: readonly LyingToy[]): boolean {
  const reach = radius * 1.1;
  const paws = pawsOf({ front: Math.max(0, reach + MUZZLE_M - radius * 0.5), rear: radius * 0.5, halfWidth: radius * 0.5 });
  const floor = perchHeightAt(layout, spot);
  return PICKUP_SIDES.some((side) => {
    const want = { x: spot.x + Math.sin(side) * reach, z: spot.z + Math.cos(side) * reach };
    const at = settlePoint(want, radius, layout);
    if (distance(at, want) > STAND_SHIFT_M || Math.abs(perchHeightAt(layout, at) - floor) > 1e-6) return false;
    const self = { pos: at, heading: headingTo(at, spot), footprint: paws };
    return toys.every((t) => clearance(self, { pos: t.pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: t.reach } }) >= FOOTPRINT_GAP_M);
  });
}

/** The lowest arc from `from` to `to` that fits (tossFits), or null when none does. */
function lowestClearArc(from: Vec2, to: Vec2, start: number, scene: TossScene, fromHand: boolean): number | null {
  const base = perchHeightAt(scene.layout, to);
  for (const arc of arcOptions(distance(from, to))) {
    const shape = { from, to, height: start - base, arc };
    if (overTheTop(shape, base, scene.view) || overTheFloor(shape, base, scene)) return null;
    if (tossFits(shape, base, scene, fromHand)) return arc;
  }
  return null;
}

export interface TossOptions {
  /** The player's view at the toss (absent: a portrait phone's follow framing on the dogs). */
  readonly camera?: TossCamera | null;
  /** A drag has already lifted the toy. Only flights from the hand count. */
  readonly dragged?: boolean;
  /** Where the toy lies on the floor now, if it does: lying where the player can see it, it is tossed from there. */
  readonly lying?: Vec2 | null;
  /** Which toy, for its size (TOY_SIZE_M); absent, the longest toy's. */
  readonly toy?: ToyId | null;
  /** Every other toy lying on the floor, which the toss keeps clear of. */
  readonly toys?: readonly LyingToy[];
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

/** Whether a roll of a toy lying at `from` back to the hand at `to` is clear (rollsClear), keeps clear of the furniture and the other toys, and is seen moving only away from any dog it lies beside. */
export function rollBackFits(from: Vec2, to: Vec2, scene: TossScene): boolean {
  return rollBack(from, to, scene) !== null;
}

/** A toy rolled back to the hand that would meet another toy lying on its way hops over it instead, the lowest of these that is clear. */
export const BACK_LOBS_M = [0.25, 0.5, 0.8] as const;

/**
 * How a toy lying at `from` goes back to the player's hand at `to` (below the view): rolled along the
 * floor (its rise 0), or, another toy lying on that way, in a low hop over it (BACK_LOBS_M). Either way
 * clear of every dog (rollsClear: never nearer one it lies beside), the furniture and every other toy,
 * and seen moving only off any dog it lies beside. Null when neither is clear.
 */
export function rollBack(from: Vec2, to: Vec2, scene: TossScene): number | null {
  if (!rollsClear(from, to, scene.bodies)) return null;
  for (const arc of scene.lobs ? [...BACK_LOBS_M, 0] : [0, ...BACK_LOBS_M]) {
    const shape = { from, to, height: 0, arc };
    if (clearOfProps(shape, 0, scene.reach, scene.props) && clearOfToys(shape, 0, scene.reach, scene.toys) && seenClear(shape, 0, scene, true)) return arc;
  }
  return null;
}

/**
 * Where a toss toward `requested` lands and how high it flies, given the dogs' `bodies` as they
 * stand, judged in the player's view (tossView): from where it starts to where it lands it keeps
 * clear of every dog in three dimensions and on screen (seenClear: never drawn over or behind a dog,
 * always against the floor), of the furniture and of every other toy lying out. It leaves the
 * player's hand (tossLaunches: from under the camera, or slid along the bottom edge of the view when
 * that is clear and the middle is not). A drag has already lifted the toy into the hand.
 * For the Toy button a toy lying where the player can see it (in the frame and
 * hidden behind no dog) hops from the spot it lies on instead, or, when no hop from there is clear (a
 * dog right beside it, as after bringing it back), first rolls along the floor back to the player,
 * below the view, away from that dog (`back`), and is tossed from the hand. So a toy never vanishes
 * from a spot in view, and never comes out from behind a dog. A landing spot is one a dog of `radius`
 * can walk to (reachablePoint), so every toss can end in a pick-up. The asked-for spot is kept
 * whenever a toss to it is clear, it is in plain view (in the view and in those the camera may be
 * easing between) and no dog would have to turn its back to the player to watch it. Otherwise the
 * clear toss scoring best is chosen: never one landing hidden behind a dog while one in plain view is
 * clear, nor one outside the frame while one inside is clear; among the rest, the landing nearest the
 * asked-for spot, preferring floor in front of the dogs, floor no dog turns its back to watch, a lower
 * arc and the middle of the bottom edge. In the wider room, a turn to watch a toss from the hand
 * favours a path into plain view, for a drag only while that lands about as near (LOB_FURTHER_M).
 * The button can use a low lob or a roll along the floor.
 * For a drag, keep looking for a lob even if a nearer spot allows a roll or slide.
 * Null when no way is clear.
 */
export function tossPath(requested: Vec2, radius: number, layout: HomeLayout, bodies: readonly TossBody[], options: TossOptions = {}): TossPath | null {
  const scene = tossScene(layout, bodies, options);
  const { view } = scene;
  const launches = tossLaunches(layout, view);
  const lyingAt = options.dragged ? null : options.lying ?? null;
  // Lying where the player can see it: on screen, and not wholly hidden behind a dog (one wholly hidden is tossed from the hand, unseen).
  const ground = lyingAt ? perchHeightAt(layout, lyingAt) : 0;
  const lying = lyingAt && onScreen(lyingAt, view, ground) && !coveredByDog(lyingAt, view.fit, view.aspect, bodies, scene.reach, ground) ? lyingAt : null;
  const plain = (t: TossPath | null): boolean => t !== null && inPlainView(t.to, view, bodies, perchHeightAt(layout, t.to));
  if (lying) {
    // A hop from where it lies, unless only a roll back to the hand reaches floor in plain view.
    const hop = chooseToss(requested, radius, scene, [{ from: lying, height: perchHeightAt(layout, lying) }], false);
    if (plain(hop)) return hop;
    const back = launches.filter((hand) => rollBackFits(lying, hand.from, scene));
    const fromHand = back.length ? chooseToss(requested, radius, scene, back, true) : null;
    // Nothing through the air clear from the hand either: back to the hand, then rolled in along the floor.
    const onFloor = fromHand ? [] : tossLaunches(layout, view, true).filter((hand) => rollBackFits(lying, hand.from, scene));
    const next = fromHand ?? (onFloor.length ? floorRoll(requested, radius, scene, onFloor) : null);
    const rolled = next ? { ...next, back: { from: lying, to: next.from, arc: rollBack(lying, next.from, scene) ?? 0 } } : null;
    if (plain(rolled)) return rolled;
    // Neither: it rolls a little way along the floor from where it lies, out from the dogs and the walls
    // round it, and hops from there (so a toy in view never just vanishes, nor stays put).
    return rollAside(requested, radius, scene, lying, plain) ?? hop ?? rolled;
  }
  const flight = chooseToss(requested, radius, scene, launches, true);
  // In the wider room an arc to the edge of the frame can give a watcher too little time
  // to turn. Try a lower path into view, keeping a toy already lifted by hand in flight.
  if (!flight || (isWiderRoom(layout) && !plain(flight) &&
    bodies.some((b) => b.watches && Math.abs(angleDelta(b.heading, headingTo(b.pos, flight.to))) > WATCH_YAW_RAD))) {
    const rises = options.dragged ? FLOOR_LOBS_M : undefined;
    const lower = floorRoll(requested, radius, scene, undefined, rises);
    // A dragged toy goes where the player let go of it: never much further off for the sake of the view.
    if (lower && flight && options.dragged && distance(lower.to, requested) > distance(flight.to, requested) + LOB_FURTHER_M) return flight;
    return lower ?? flight;
  }
  return flight;
}

/**
 * A dragged toy's low lob into view may land this much further from where the player let go than its clear flight,
 * one square of the floor. In play on a phone (200 seeds, 2026-12-31) 193 of 243 lobs did. The other 50 landed 1.3 m
 * off on average where the flight landed 0.6 m off, and dogs turned in time for the flight at least as often.
 */
const LOB_FURTHER_M = 0.3;

/** How far a toy lying in view may first roll along the floor before it hops from there (rollAside), nearest first. */
const ASIDE_ROLLS_M = [0.25, 0.45] as const;
/** The ways it may roll, as headings from where it lies (toward the player first, then round). */
const ASIDE_HEADINGS = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, (-3 * Math.PI) / 4, Math.PI] as const;

/**
 * The last way a toss of a toy lying in view (at `lying`, on the floor) can go when neither a hop from
 * where it lies nor a roll back to the hand is clear (a dog right by it, or the back wall behind it that a
 * rising toy would be seen against): a short roll along the floor (ASIDE_ROLLS_M, nearest first, toward
 * the player first) to a spot from which a hop lands in plain view, the roll as clear as a roll back to the
 * hand (rollBack: never nearer a dog it lies beside, clear of the furniture and every other toy, seen moving
 * only off any dog), then the hop. Null when none is clear.
 */
function rollAside(requested: Vec2, radius: number, scene: TossScene, lying: Vec2, plain: (t: TossPath | null) => boolean): TossPath | null {
  const { layout } = scene;
  if (perchHeightAt(layout, lying) !== 0) return null;
  for (const step of ASIDE_ROLLS_M) {
    for (const heading of ASIDE_HEADINGS) {
      const want = { x: lying.x + Math.sin(heading) * step, z: lying.z + Math.cos(heading) * step };
      const at = settlePoint(want, TOY_REACH_M, layout);
      if (distance(at, want) > STAND_SHIFT_M || perchHeightAt(layout, at) !== 0 || pathClearance(at, at, scene.bodies) < PATH_CLEAR_M) continue;
      if (!rollsClear(lying, at, scene.bodies)) continue;
      // (A soft toy hops there in a low lob; a round one rolls.)
      const arc = (scene.lobs ? [...FLOOR_LOBS_M, 0] : [0]).find((lift) => {
        const shape = { from: lying, to: at, height: 0, arc: lift };
        return clearOfProps(shape, 0, scene.reach, scene.props) && clearOfToys(shape, 0, scene.reach, scene.toys) && seenClear(shape, 0, scene, true);
      });
      if (arc === undefined) continue;
      const hop = chooseToss(requested, radius, scene, [{ from: at, height: 0 }], false);
      if (hop && plain(hop)) return { ...hop, back: { from: lying, to: at, arc } };
    }
  }
  return null;
}

/** A slide of the hand along the bottom edge costs this much (in metres of landing) per step from the middle. */
const ASIDE_LAUNCH_COST = 0.3;

/** The best toss from one of `starts` (each `height` metres above the floor, in order of preference) toward `requested`, as tossPath chooses it. */
function chooseToss(requested: Vec2, radius: number, scene: TossScene, starts: readonly Hand[], fromHand: boolean): TossPath | null {
  const { layout, view, bodies } = scene;
  const eye = view.fit.position;
  const eyeFloor = { x: eye.x, z: eye.z };
  const groundOf = (spot: Vec2): number => perchHeightAt(layout, spot);
  const turnsAway = (spot: Vec2): number => bodies.filter((b) => turnsAwayFor(b, spot, eyeFloor)).length;
  const toss = (start: Hand, to: Vec2, arc: number): TossPath => ({ from: start.from, to, height: start.height - groundOf(to), arc, eye, back: null });
  /** The first start (by preference) with a clear arc to `to`, and its arc. */
  const firstClear = (to: Vec2): { start: Hand; arc: number; index: number } | null => {
    for (let index = 0; index < starts.length; index++) {
      const start = starts[index] as Hand;
      const arc = lowestClearArc(start.from, to, start.height, scene, fromHand);
      if (arc !== null) return { start, arc, index };
    }
    return null;
  };

  const asked = reachablePoint(requested, radius, layout);
  const landsClear = (spot: Vec2): boolean => pathClearance(spot, spot, bodies) >= PATH_CLEAR_M &&
    scene.toys.every((t) => distance(spot, t.pos) >= scene.reach + t.reach + TOY_GAP_M);
  // (Whether a dog can stand to pick it up there is the dearest check, so it comes last, for the spots tried.)
  const pickable = (spot: Vec2): boolean => pickupRoom(spot, radius, layout, scene.toys);
  if (landsClear(asked) && inPlainView(asked, view, bodies, groundOf(asked)) && clearInSlack(asked, view, bodies, groundOf(asked)) && turnsAway(asked) === 0 && pickable(asked)) {
    const first = firstClear(asked);
    if (first && first.index === 0) return toss(first.start, asked, first.arc);
  }

  // Each spot's standing, worked out once without its arc; then the spots are tried best first, and
  // once a spot's standing alone reaches the best score no later one can win.
  const candidates = [asked, ...landingSpots(layout, radius)].flatMap((spot) => {
    if (!landsClear(spot)) return [];
    const open = pathClearance(spot, spot, bodies);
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
    if (!pickable(spot)) continue;
    const first = firstClear(spot);
    if (!first) continue;
    const score = standing + (first.arc - (arcOptions(distance(first.start.from, spot))[0] ?? first.arc)) * ARC_COST + first.index * ASIDE_LAUNCH_COST;
    if (score < bestScore) {
      best = toss(first.start, spot, first.arc);
      bestScore = score;
    }
  }
  return best;
}

/** rollSpots depends only on the layout and the radius, so each set is worked out once. */
const rollSpotCache = new WeakMap<HomeLayout, Map<number, readonly Vec2[]>>();

/** Every walkable spot on the floor on a GRID_M grid, nearer the player than any toss lands included (for a roll in). */
function rollSpots(layout: HomeLayout, radius: number): readonly Vec2[] {
  let byRadius = rollSpotCache.get(layout);
  if (!byRadius) rollSpotCache.set(layout, (byRadius = new Map()));
  const known = byRadius.get(radius);
  if (known) return known;
  const { floor } = layout;
  const out: Vec2[] = [];
  const seen = new Set<string>();
  for (let z = floor.minZ; z <= floor.maxZ + 1e-9; z += GRID_M) {
    for (let x = floor.minX; x <= floor.maxX + 1e-9; x += GRID_M) {
      const p = reachablePoint({ x, z }, radius, layout);
      const key = `${p.x},${p.z}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(Object.freeze(p));
    }
  }
  const spots = Object.freeze(out);
  byRadius.set(radius, spots);
  return spots;
}

/**
 * The last way a toss can go when no usual flight is clear: a low lob or a roll along the floor
 * from just below the bottom edge of the view (from under the camera, or slid along the edge) to clear
 * floor in plain view, nearest the asked-for spot, keeping clear of every dog, the furniture and every
 * other toy (PATH_CLEAR_M from every dog, as a toss low enough to meet them keeps), and touching no
 * dog's outline on screen. Null when not even that is clear.
 */
function floorRoll(
  requested: Vec2, radius: number, scene: TossScene,
  starts: readonly Hand[] = tossLaunches(scene.layout, scene.view, true),
  rises: readonly number[] = scene.lobs ? [...FLOOR_LOBS_M, 0] : [0],
): TossPath | null {
  const { layout, view, bodies } = scene;
  const asked = reachablePoint(requested, radius, layout);
  const spots = rollSpots(layout, radius)
    .filter((spot) => perchHeightAt(layout, spot) === 0 && pathClearance(spot, spot, bodies) >= PATH_CLEAR_M && inPlainView(spot, view, bodies) &&
      scene.toys.every((t) => distance(spot, t.pos) >= scene.reach + t.reach + TOY_GAP_M) && pickupRoom(spot, radius, layout, scene.toys))
    .sort((a, b) => distance(a, asked) - distance(b, asked));
  for (const to of spots) {
    // Zero gives the button its roll or slide. Every positive rise also has to show as a flight.
    for (const arc of rises) {
      for (const start of starts) {
        const roll = { from: start.from, to, height: 0, arc };
        if (clearArc(roll, bodies, 0) && clearOfProps(roll, 0, scene.reach, scene.props) && clearOfToys(roll, 0, scene.reach, scene.toys) &&
          seenClear(roll, 0, scene) && (arc === 0 || flightShows(roll, 0, view, true))) {
          return arc > 0 ? { from: start.from, to, height: 0, arc, eye: view.fit.position, back: null } : { from: start.from, to, height: 0, arc: 0, eye: view.fit.position, back: null, roll: true };
        }
      }
    }
  }
  return null;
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
