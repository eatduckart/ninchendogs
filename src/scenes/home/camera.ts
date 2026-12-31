/**
 * The home camera: follow (gate G2, decided 2026-12-17). It stands toward +Z, square to the back
 * wall, looking slightly down, and keeps every dog at home on screen.
 *
 * Follow moves between two framings, fitted to the screen's shape:
 * - far: the whole walkable floor across the width, sitting low, just above the Care button.
 * - near: nearer and lower, the window's lower part and its arch at the top (the crown just
 *   cut), the front of the floor above the Care button; on a portrait phone each dog shows about
 *   three times taller than at the far framing.
 * Between them the distance changes by an even ratio, so each step of zoom grows or shrinks the
 * dogs by about the same share. It takes the nearest framing that keeps every dog on screen with
 * a little floor to spare around each, sliding sideways to centre them, then rises until the
 * lowest dog sits just above the Care button (less bare floor below the dogs). It counts a moving
 * dog both where it is and where its pace is taking it, so it sets off early. It holds still while
 * the dogs move about inside the frame, and moves at a bounded pace: a top speed for the slide,
 * the rise and the zoom, a top rate for the dogs growing or shrinking on screen (slower when
 * coming nearer), and a gentle gathering and shedding of speed. A dog trotting toward the screen's
 * edge raises those bounds, smoothly and only so far, until it is framed again. It slides no
 * further than shows a little more of the room's side walls than the far framing does. Under
 * reduced motion it never moves by itself: it holds one still framing that fits the whole floor.
 *
 * For a toss (gate G2 'home.tossView') the game keeps this follow view while the player chooses or
 * drags a toy; once a toss is asked for the camera comes to rest where it is, and it holds that view
 * until the toy is down. Then it follows the dogs again as usual. It never stops dead: a hold that
 * finds it moving brakes within its calm bound. A hold gives way when a dog reaches the edge of the
 * picture, and on a screen wider than tall a little before it at the bottom (WIDE_FLOOR, or in the
 * wider room WIDER_ROOM_FLOOR): the follow goes on at its calm pace until every dog is well inside again. A fold or rotation while a toy flies cuts to the
 * whole floor of the new shape, so wherever the toy was going stays in view. (It can also ease out to
 * the whole floor, CameraFrame.widen: the toss view until 2026-12-31, and since then for arranging the room.)
 *
 * Pure: the same numbers drive the Babylon camera and the tests.
 */
import type { HudInsets } from '../../game/hudInsets';
import type { HomeLayout } from './layout';
import { isWiderRoom } from './roomSize';

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface CameraFit {
  readonly position: Vec3;
  readonly target: Vec3;
  /** Vertical field of view, radians (the horizontal one follows the aspect). */
  readonly fov: number;
  /** Downward tilt, radians. */
  readonly pitch: number;
}

export interface FarOptions {
  readonly fov: number;
  /** Screen height fraction, from the top, where the front edge of the floor lands. */
  readonly frontLine: number;
  /** A dog's head at the back of the floor stays at or below this fraction from the top. */
  readonly topClear: number;
  /** Share of the half-width the front floor corners reach. */
  readonly widthFill: number;
  /** Extra floor shown beyond the walkable edges, metres. */
  readonly margin: number;
  /** Height of a standing dog's head, metres, for the back-of-room check. */
  readonly dogHeight: number;
  /** Downward tilt on a tall phone (aspect 0.5 and under) and on a wide screen (1.6 and over). */
  readonly tallPitch: number;
  readonly widePitch: number;
}

const DEG = Math.PI / 180;

export const FAR_FIT: FarOptions = {
  // A wide lens keeps the far framing near the room, so the camera has less way to travel.
  fov: 60 * DEG,
  // The floor sits low, its front edge just above the Care button, the window above.
  frontLine: 0.74,
  topClear: 0.2,
  widthFill: 0.94,
  // About a dog's body beyond the walkable edge: a dog in a front corner is whole on screen.
  margin: 0.25,
  dogHeight: 0.55,
  // A gentle tilt: the dogs stand taller on screen than when seen from high above.
  tallPitch: 30 * DEG,
  widePitch: 26 * DEG,
};

/** Tall phone screens look further down so the floor fills more of the height. */
export function pitchForAspect(aspect: number, options: FarOptions = FAR_FIT): number {
  const t = Math.min(1, Math.max(0, (aspect - 0.5) / (1.6 - 0.5)));
  return lerp(options.tallPitch, options.widePitch, t);
}

interface Axes {
  readonly forward: Vec3;
  readonly up: Vec3;
}

const axesFor = (pitch: number): Axes => ({
  forward: { x: 0, y: -Math.sin(pitch), z: -Math.cos(pitch) },
  up: { x: 0, y: Math.cos(pitch), z: -Math.sin(pitch) },
});

const safeAspect = (aspect: number): number => (Number.isFinite(aspect) && aspect > 0 ? aspect : 0.5);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A camera at `position` tilted down by `pitch`. */
function cameraAt(position: Vec3, pitch: number, fov: number): CameraFit {
  const { forward } = axesFor(pitch);
  return {
    position,
    target: { x: position.x + forward.x * 10, y: position.y + forward.y * 10, z: position.z + forward.z * 10 },
    fov,
    pitch,
  };
}

/** Where a point lands on screen: x and y as fractions from the top-left, and its depth. */
export function projectToScreen(fit: CameraFit, aspect: number, point: Vec3): { x: number; y: number; depth: number } {
  const { forward, up } = axesFor(fit.pitch);
  const r = { x: point.x - fit.position.x, y: point.y - fit.position.y, z: point.z - fit.position.z };
  const depth = r.x * forward.x + r.y * forward.y + r.z * forward.z;
  const lift = r.x * up.x + r.y * up.y + r.z * up.z;
  const t = Math.tan(fit.fov / 2);
  return { x: 0.5 + r.x / (depth * t * aspect) / 2, y: 0.5 - lift / (depth * t) / 2, depth };
}

/** The far framing: the whole walkable floor (follow's widest view). */
export function fitFarFraming(aspect: number, layout: HomeLayout, options: FarOptions = FAR_FIT): CameraFit {
  const a = safeAspect(aspect);
  const pitch = pitchForAspect(a, options);
  const { forward, up } = axesFor(pitch);
  const t = Math.tan(options.fov / 2);
  const halfWidth = Math.max(Math.abs(layout.floor.minX), Math.abs(layout.floor.maxX)) + options.margin;
  const front: Vec3 = { x: 0, y: 0, z: layout.floor.maxZ + options.margin };
  const back: Vec3 = { x: 0, y: options.dogHeight, z: layout.floor.minZ - options.margin };
  const frontLift = 1 - 2 * options.frontLine;

  const place = (depth: number): CameraFit => {
    // The front edge sits `depth` along the view and frontLift below the centre line.
    const lift = frontLift * depth * t;
    return cameraAt({
      x: front.x,
      y: front.y - forward.y * depth - up.y * lift,
      z: front.z - forward.z * depth - up.z * lift,
    }, pitch, options.fov);
  };

  // Fit the width first; step back while the far end of the room would crowd the top.
  let depth = halfWidth / (options.widthFill * t * a);
  if (isWiderRoom(layout)) {
    // In the wider room a front corner can be in view at floor level while
    // the top of the same box is nearer the lens. Include that depth too.
    const corner = { x: halfWidth - options.margin, z: layout.floor.maxZ, y: 0, height: options.dogHeight };
    for (const p of subjectPoints(corner)) {
      const along = forward.y * p.y + forward.z * (p.z - front.z);
      depth = Math.max(depth, Math.abs(p.x) / (t * a) - along);
    }
  }
  let fit = place(depth);
  for (let i = 0; i < 80 && projectToScreen(fit, a, back).y < options.topClear; i++) {
    depth *= 1.04;
    fit = place(depth);
  }
  return fit;
}

export interface NearOptions {
  readonly fov: number;
  /** Screen fraction from the top where the top of the window's arch lands on a portrait screen. */
  readonly topLine: number;
  /**
   * On screens wider than square the arch may rise above the top edge, by this much of the screen
   * height per unit of aspect over 1, so a short landscape window still comes closer than the far framing.
   */
  readonly topLineSlope: number;
  /** Screen fraction from the top where the front edge of the floor lands: above the Care button. */
  readonly frontLine: number;
  /** Downward tilt: the gentlest that keeps the dogs at the back clear of the ones in front. */
  readonly pitch: number;
}

export const NEAR_FIT: NearOptions = {
  fov: 50 * DEG,
  // The arch's crown just above the top edge: the window still reads, and the dogs come nearer.
  topLine: -0.07,
  topLineSlope: 0.35,
  frontLine: 0.8,
  pitch: 10 * DEG,
};

/**
 * The camera, for a tilt, that puts point T at screen height yT and point F at yF (both centred).
 * Each condition is one linear equation in the camera's height and distance.
 */
function throughTwoLines(pitch: number, fov: number, T: Vec3, yT: number, F: Vec3, yF: number): CameraFit {
  const { forward, up } = axesFor(pitch);
  const t = Math.tan(fov / 2);
  const row = (p: Vec3, y: number): [number, number, number] => {
    const k = (1 - 2 * y) * t;
    const ny = up.y - k * forward.y;
    const nz = up.z - k * forward.z;
    return [ny, nz, p.y * ny + p.z * nz];
  };
  const [a1, b1, c1] = row(T, yT);
  const [a2, b2, c2] = row(F, yF);
  const det = a1 * b2 - a2 * b1;
  return cameraAt({ x: 0, y: (c1 * b2 - c2 * b1) / det, z: (a1 * c2 - a2 * c1) / det }, pitch, fov);
}

/** The near framing: the window's arch at the top line and the front of the floor at the front line. */
export function fitNearFraming(aspect: number, layout: HomeLayout, options: NearOptions = NEAR_FIT): CameraFit {
  const a = safeAspect(aspect);
  const top: Vec3 = { x: 0, y: layout.window.spring + layout.window.halfWidth, z: layout.wallZ };
  const front: Vec3 = { x: 0, y: 0, z: layout.floor.maxZ };
  const topLine = options.topLine - options.topLineSlope * Math.max(0, a - 1);
  return throughTwoLines(options.pitch, options.fov, top, topLine, front, options.frontLine);
}

/** The middle of the floor: zooming moves it steadily across the screen, never in a swoop. */
const ANCHOR: Vec3 = { x: 0, y: 0, z: 0 };

/** How far along a framing's view the anchor lies, and how far off the centre line it shows (1 - 2y). */
function anchorView(fit: CameraFit): { depth: number; offset: number } {
  const s = projectToScreen(fit, 1, ANCHOR);
  return { depth: s.depth, offset: 1 - 2 * s.y };
}

/** Over the first part of a descent, blend the backward travel in gently. */
const LOWER_BLEND_M = 0.44;

/**
 * A framing between near (0) and far (1), slid sideways by `pan` metres and raised by `lift`
 * metres (which sets everything lower on screen). Tilt, field of view and where the middle of the
 * floor shows move evenly; the distance moves by an even ratio, so each step of zoom grows or
 * shrinks the dogs by about the same share, from the nearest to the farthest.
 */
export function blendFit(near: CameraFit, far: CameraFit, zoom: number, pan = 0, lift = 0): CameraFit {
  // A lowered view makes room for the HUD. Ease into travel parallel to the image plane so a
  // deep descent keeps both sides in view. The sim uses this same signed lift for a toss.
  if (lift < 0) {
    const base = blendFit(near, far, zoom, pan);
    const { x, y, z } = base.position;
    const share = 1 - Math.max(0, 1 + lift / LOWER_BLEND_M) ** 2;
    return cameraAt({ x, y: y + lift, z: z - share * lift * Math.tan(base.pitch) }, base.pitch, base.fov);
  }
  const z = clamp(zoom, 0, 1);
  const x = lerp(near.position.x, far.position.x, z) + pan;
  if (z === 0) return cameraAt({ ...near.position, x, y: near.position.y + lift }, near.pitch, near.fov);
  if (z === 1) return cameraAt({ ...far.position, x, y: far.position.y + lift }, far.pitch, far.fov);
  const pitch = lerp(near.pitch, far.pitch, z);
  const fov = lerp(near.fov, far.fov, z);
  const a = anchorView(near);
  const b = anchorView(far);
  const depth = a.depth ** (1 - z) * b.depth ** z;
  const offset = lerp(a.offset, b.offset, z) * depth * Math.tan(fov / 2);
  const { forward, up } = axesFor(pitch);
  return cameraAt({
    x,
    y: ANCHOR.y - forward.y * depth - up.y * offset + lift,
    z: ANCHOR.z - forward.z * depth - up.z * offset,
  }, pitch, fov);
}

/** Metres over which the room to slide eases away to nothing. */
const PAN_EASE = 0.1;

/** How far either side of its centre a framing sees where the floor meets the back wall, metres. */
function halfSeenAtWall(fit: CameraFit, aspect: number, layout: HomeLayout): number {
  const corner = projectToScreen(fit, aspect, { x: fit.position.x, y: 0, z: layout.wallZ });
  return corner.depth * Math.tan(fit.fov / 2) * aspect;
}

/**
 * Metres of side wall a slid framing may show beyond what the far framing shows at the back wall.
 * Without it, a dog at a front corner could be seen from near and from far but not in between, and
 * a zoom out would leave it behind the screen's edge for a moment.
 */
const SIDE_WALL_GLIMPSE = 0.3;

/**
 * How far the frame's edge may reach, where the floor meets the back wall: to the side walls, or a
 * little past what the far framing itself shows (on a tall phone it sees a strip of each side wall).
 */
export function wallReach(far: CameraFit, aspect: number, layout: HomeLayout): number {
  return Math.max(layout.roomHalfWidth, halfSeenAtWall(far, aspect, layout) + SIDE_WALL_GLIMPSE);
}

/**
 * How far a framing may slide sideways: until the frame's edge, where the floor meets the back
 * wall, reaches `reach` (the side walls, by default; see `wallReach`). Measured before the camera
 * rises (see `lowLine`); a risen camera sees a few centimetres more.
 */
export function panLimit(fit: CameraFit, aspect: number, layout: HomeLayout, reach = layout.roomHalfWidth): number {
  const halfSeen = halfSeenAtWall(fit, aspect, layout);
  // The last of the room eases away rather than stopping short, so a slide never halts with a jolt.
  const room = reach - halfSeen;
  return room > PAN_EASE ? room - PAN_EASE / 2 : room > 0 ? (room * room) / (2 * PAN_EASE) : 0;
}

/**
 * A change of screen shape bigger than this (a share of the aspect) is a rotation, a fold or a new
 * window: the camera cuts to the new framing. Smaller changes (a phone's address bar sliding away,
 * about 7 percent; a change of quality at the same size) refit the framings and keep easing.
 */
const SNAP_ASPECT_CHANGE = 0.1;

/** Whether a resize is a new screen shape (first fit, rotation, fold) that the camera cuts to. */
export function shapeChanged(previous: number | null, next: number): boolean {
  return previous === null || !Number.isFinite(previous) || Math.abs(next - previous) > SNAP_ASPECT_CHANGE * Math.abs(previous);
}

/** A dog for the follow framing: where it stands (on the floor or a perch) and how tall it is. */
export interface FramingSubject {
  readonly x: number;
  readonly z: number;
  /** Height of the surface it stands on. */
  readonly y: number;
  readonly height: number;
  /** Its navigation radius, metres, when known: the box reaches at least this far out. */
  readonly radius?: number;
}

interface Rect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/**
 * How the follow framing is chosen and held. Every dog stays inside the `safe` screen rectangle.
 * A new framing keeps `aimRoom` metres of floor around each dog inside it; the framing is then
 * held until a dog, with `comfortRoom` metres around it, would cross it (so a dog moving about
 * inside the frame never moves the camera). A moving dog counts both where it is and where its
 * pace takes it `lead` seconds on, so the camera sets off early and calmly rather than catching
 * up fast.
 */
export interface FollowOptions {
  /** Screen rectangle every dog stays inside: fractions from the top-left. */
  readonly safe: Rect;
  /** Floor kept around each dog, metres, when a framing is held, and when a new one is chosen. */
  readonly comfortRoom: number;
  readonly aimRoom: number;
  /** How much closeness (zoom) aiming with room to spare may cost, at most, over the nearest safe fit. */
  readonly aimSlack: number;
  /** Zoom steps tried from near (0) to far (1). */
  readonly steps: number;
  /** Seconds ahead a moving dog is framed: where its present pace takes it, kept on the floor. */
  readonly lead: number;
  /** Seconds over which a dog's pace is averaged for the lead (a turn or a shuffle barely moves it). */
  readonly paceTime: number;
  /** Pace, metres a second, below which a dog counts as heading nowhere; above it, the excess leads. */
  readonly leadFrom: number;
  /** Seconds the last of a move takes to settle: the gentle end of every slide and zoom. */
  readonly settleTime: number;
  /**
   * The same, widening for a toss (CameraFrame.widen): a toss waits for the camera to get there, so it
   * settles briskly, braking within its usual bounds (planned on `widenBrakeShare` of them, so it
   * always comes to rest without a jolt).
   */
  readonly widenSettle: number;
  readonly widenBrakeShare: number;
  /** Fastest the camera slides sideways, metres a second. */
  readonly maxPanSpeed: number;
  /** Fastest the camera travels toward or away from the room (the zoom), metres a second. */
  readonly maxZoomSpeed: number;
  /** Fastest the dogs shrink on screen as the view widens: a share of their size per second. */
  readonly maxScaleRate: number;
  /** Fastest they grow as the view comes nearer: slower, so the camera can always turn back in a moment. */
  readonly maxCloserRate: number;
  /**
   * How quickly the slide, the rise and the zoom each gather or shed speed, metres a second, each
   * second (each on its own: the camera's own speed and its change are their sum, so a move on all
   * three at once is a little brisker than any one).
   */
  readonly maxAccel: number;
  /**
   * A dog trotting toward the screen's edge (about 0.6 metres a second) can leave the calm pace
   * behind, so as a moving dog's body comes within `hurryWithin` of the safe rectangle's edge (a
   * share of the screen), or any dog is past it, the bounds for widening, the slide and coming
   * down rise smoothly toward the hurried ones below. Coming nearer and rising (which take room
   * away) never hurry.
   */
  readonly hurryWithin: number;
  /** Pace (metres a second) from which a dog counts as moving for this, and at which it counts fully. */
  readonly hurryFrom: number;
  readonly hurryFull: number;
  readonly hurryScaleRate: number;
  readonly hurryPanSpeed: number;
  readonly hurryZoomSpeed: number;
  readonly hurryAccel: number;
  readonly hurrySettle: number;
  /** Seconds the hurry takes to build up fully, and to fade away once the dogs are framed again. */
  readonly hurryRise: number;
  readonly hurryFall: number;
  /** How much nearer the view must be able to come, for how long, before it does. */
  readonly closerBy: number;
  readonly closerAfter: number;
  /** How far off-centre (metres) the dogs may drift, for how long, before the view re-centres. */
  readonly recentreBy: number;
  readonly recentreAfter: number;
  /**
   * With a dog near the edge (but still inside the safe rectangle), a new framing is taken only if
   * it differs from the held one by more than this much zoom or this many metres of slide, so a dog
   * shuffling at the edge never sets the camera drifting.
   */
  readonly reaimZoom: number;
  readonly reaimPan: number;
  /**
   * Setting the dogs low: the camera rises (at most `maxLift` metres) until the lowest dog, with
   * `aimRoom` around it, reaches `lowLine` on screen. With a dog near the bottom edge it comes
   * down by more than `reaimLift` at a time; it rises again only once it could rise by `liftBy`
   * for `closerAfter` seconds, as when coming nearer.
   */
  readonly lowLine: number;
  readonly maxLift: number;
  readonly reaimLift: number;
  readonly liftBy: number;
  /** Fastest the camera rises or comes down, metres a second, calm and hurried. */
  readonly maxLiftSpeed: number;
  readonly hurryLiftSpeed: number;
}

export const FOLLOW: FollowOptions = {
  // The bottom edge keeps every dog above the caption line and the Care button (the bottom 14
  // percent of a phone); the sides and top leave a hair of screen beyond each dog's body.
  safe: { left: 0.03, right: 0.97, top: 0.06, bottom: 0.86 },
  comfortRoom: 0.22,
  aimRoom: 0.1,
  aimSlack: 0.15,
  steps: 20,
  lead: 0.8,
  paceTime: 0.25,
  leadFrom: 0.15,
  settleTime: 0.8,
  widenSettle: 0.1,
  widenBrakeShare: 0.7,
  maxPanSpeed: 1.2,
  maxZoomSpeed: 2.5,
  maxScaleRate: 0.45,
  maxCloserRate: 0.15,
  maxAccel: 3.5,
  hurryWithin: 0.15,
  hurryFrom: 0.2,
  hurryFull: 0.4,
  hurryScaleRate: 1.1,
  hurryPanSpeed: 2,
  hurryZoomSpeed: 3,
  hurryAccel: 6,
  hurrySettle: 0.3,
  hurryRise: 0.15,
  hurryFall: 1.2,
  closerBy: 0.08,
  closerAfter: 3.5,
  recentreBy: 0.3,
  recentreAfter: 3,
  reaimZoom: 0.09,
  reaimPan: 0.1,
  // The lowest dog's feet just above the Care button, with a little floor to spare below it.
  lowLine: 0.84,
  maxLift: 0.5,
  reaimLift: 0.08,
  liftBy: 0.15,
  maxLiftSpeed: 0.6,
  hurryLiftSpeed: 1.2,
};

/**
 * The box a dog fills, whichever way it faces: from its feet to just over its head, and half a body
 * length (about its height, and never less than its navigation radius) out from its centre on every side.
 */
function subjectPoints(s: FramingSubject, room = 0): Vec3[] {
  const reach = Math.max(0.5 * s.height, s.radius ?? 0) + room;
  const head = s.y + 1.15 * s.height;
  const points: Vec3[] = [];
  for (const x of [s.x - reach, s.x + reach]) {
    for (const z of [s.z - reach, s.z + reach]) points.push({ x, y: s.y, z }, { x, y: head, z });
  }
  return points;
}

const shift = (fit: CameraFit, pan: number): CameraFit =>
  pan === 0 ? fit : cameraAt({ ...fit.position, x: fit.position.x + pan }, fit.pitch, fit.fov);

function inside(fit: CameraFit, aspect: number, points: readonly Vec3[], safe: Rect): boolean {
  return points.every((p) => {
    const s = projectToScreen(fit, aspect, p);
    return s.depth > 0.1 && s.x >= safe.left && s.x <= safe.right && s.y >= safe.top && s.y <= safe.bottom;
  });
}

/** How far inside the rectangle the nearest of the points lies (a share of the screen; below 0 past it). */
function roomInside(fit: CameraFit, aspect: number, points: readonly Vec3[], safe: Rect): number {
  let room = Infinity;
  for (const p of points) {
    const s = projectToScreen(fit, aspect, p);
    if (s.depth <= 0.1) return -1;
    room = Math.min(room, s.x - safe.left, safe.right - s.x, s.y - safe.top, safe.bottom - s.y);
  }
  return room;
}

/** The slide that centres the points across the screen (their leftmost and rightmost even), within ±limit. */
function centringPan(fit: CameraFit, aspect: number, points: readonly Vec3[], limit: number): number {
  if (!points.length || limit <= 0) return 0;
  // A slide moves each point across the screen in a straight line: x = x0 - pan * k (k from its depth).
  const t = Math.tan(fit.fov / 2);
  const lines = points.map((p) => {
    const s = projectToScreen(fit, aspect, p);
    return { x0: s.x, k: 1 / (2 * Math.max(1e-6, s.depth) * t * aspect) };
  });
  const balance = (pan: number): number => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const { x0, k } of lines) {
      const x = x0 - pan * k;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    return lo + hi - 1;
  };
  let lo = -limit;
  let hi = limit;
  if (balance(lo) <= 0) return lo;
  if (balance(hi) >= 0) return hi;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (balance(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The slide nearest `toward` (within ±limit) that keeps every point inside the rectangle, for the
 * unslid framing `fit`; the centring slide when no slide does.
 */
function slideKeeping(fit: CameraFit, aspect: number, points: readonly Vec3[], rect: Rect, toward: number, limit: number): number {
  const t = Math.tan(fit.fov / 2);
  let lo = -limit;
  let hi = limit;
  for (const p of points) {
    // A slide moves each point across the screen in a straight line: x = x0 - pan * k.
    const s = projectToScreen(fit, aspect, p);
    const k = 1 / (2 * Math.max(1e-6, s.depth) * t * aspect);
    lo = Math.max(lo, (s.x - rect.right) / k);
    hi = Math.min(hi, (s.x - rect.left) / k);
  }
  return lo <= hi ? clamp(toward, lo, hi) : centringPan(fit, aspect, points, limit);
}

export interface Framing {
  /** 0 is the near framing, 1 the far one. */
  readonly zoom: number;
  /** Sideways slide, metres. */
  readonly pan: number;
  /** How far the camera is raised, metres: the dogs sit lower on screen. */
  readonly lift: number;
}

/** The camera for a framing. */
export function framingFit(near: CameraFit, far: CameraFit, framing: Framing): CameraFit {
  return blendFit(near, far, framing.zoom, framing.pan, framing.lift);
}

/**
 * The lift that brings the lowest of the points down to `line` on screen (never more than `most`):
 * a raised camera sets the dogs lower, nearer the Care button, with less bare floor below them.
 */
function liftToward(fit: CameraFit, aspect: number, points: readonly Vec3[], line: number, most: number): number {
  const lowest = (lift: number): number => {
    const raised = lift === 0 ? fit : cameraAt({ ...fit.position, y: fit.position.y + lift }, fit.pitch, fit.fov);
    let y = -Infinity;
    for (const p of points) y = Math.max(y, projectToScreen(raised, aspect, p).y);
    return y;
  };
  if (!points.length || most <= 0 || lowest(0) >= line) return 0;
  if (lowest(most) <= line) return most;
  let lo = 0;
  let hi = most;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (lowest(mid) <= line) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * The framing to aim for, centred on the dogs: the nearest between near and far that keeps every
 * dog, with `aimRoom` of floor around it, inside the safe rectangle, but never more than `aimSlack`
 * of zoom wider than the nearest that keeps the dogs themselves inside it (a dog curled on the
 * sofa, by the wall, can only ever sit near the safe edge on a narrow phone, and the view should
 * not back away for it); then raised to set the lowest dog low (see `lowLine`). It moves steadily
 * with the dogs: a dog stepping outward never brings the view nearer. The far framing when nothing
 * nearer fits.
 */
export function followFraming(
  near: CameraFit,
  far: CameraFit,
  aspect: number,
  layout: HomeLayout,
  subjects: readonly FramingSubject[],
  options: FollowOptions = FOLLOW,
): Framing {
  const a = safeAspect(aspect);
  const points = subjects.flatMap((s) => subjectPoints(s));
  const reach = wallReach(far, a, layout);
  const framings: Framing[] = [];
  for (let i = 0; i <= options.steps; i++) {
    const zoom = i / options.steps;
    const base = blendFit(near, far, zoom);
    framings.push({ zoom, pan: centringPan(base, a, points, panLimit(base, a, layout, reach)), lift: 0 });
  }
  const fits = (f: Framing, rect: Rect): boolean => inside(shift(blendFit(near, far, f.zoom), f.pan), a, points, rect);
  const last = framings.length - 1;
  const safe = framings.findIndex((f) => fits(f, options.safe));
  if (safe < 0) return framings[last] ?? { zoom: 1, pan: 0, lift: 0 };
  const roomy = subjects.flatMap((s) => subjectPoints(s, options.aimRoom));
  const aim = framings.findIndex((f) => inside(shift(blendFit(near, far, f.zoom), f.pan), a, roomy, options.safe));
  const chosen = Math.min(aim < 0 ? last : aim, safe + Math.round(options.aimSlack * options.steps), last);
  // Wider normally shows more; should the slide's limits say otherwise here, the safe fit stands.
  const framing = fits(framings[chosen]!, options.safe) ? framings[chosen]! : framings[safe]!;
  // Then lower: the camera rises until the lowest dog, with room to spare, reaches the low line.
  const lift = liftToward(shift(blendFit(near, far, framing.zoom), framing.pan), a, roomy, options.lowLine, options.maxLift);
  return { ...framing, lift };
}

/** A dog's height for framings that hold the whole room (a little over the tallest dog). */
const ROOM_DOG_M = 0.55;

/**
 * Every place a dog can be: a dog at each corner and the middle of each edge of the walkable floor,
 * and one on each perch (the sofa's seat, a bed).
 */
export function roomSubjects(layout: HomeLayout): FramingSubject[] {
  const { minX, maxX, minZ, maxZ } = layout.floor;
  const subjects: FramingSubject[] = [];
  for (const x of [minX, (minX + maxX) / 2, maxX]) {
    for (const z of [minZ, (minZ + maxZ) / 2, maxZ]) subjects.push({ x, z, y: 0, height: ROOM_DOG_M });
  }
  for (const perch of layout.perches ?? []) {
    const spot = layout.spots[perch.spot];
    if (spot) subjects.push({ x: spot.x, z: spot.z, y: perch.height, height: ROOM_DOG_M });
  }
  return subjects;
}

/** The one still framing that keeps every place a dog can be in view (follow, under reduced motion). */
export function roomFraming(near: CameraFit, far: CameraFit, aspect: number, layout: HomeLayout, options: FollowOptions = FOLLOW): Framing {
  return followFraming(near, far, aspect, layout, roomSubjects(layout), options);
}

/**
 * On a screen wider than tall the nearest view stands low and close: a dog trotting to the front edge
 * goes down the picture by about a fifth of its height a second, sooner than the view can start back.
 * Two things answer that there. The follow keeps this much more floor below the dogs (a share of the
 * height) wherever the controls at the bottom leave its usual edge, whatever grows along the top; taller
 * ones already keep more. And, whatever the controls, it goes by a dog's pace averaged once, not twice.
 * A held view gives way at that same line, but for a dog as it stands. Were it to look ahead as the
 * follow does, it would move in more flights and more often draw the toy across a dog. (The frame a toss
 * is judged in, sim/tossPath FRAME, and the robot player's own view keep FOLLOW's edge.)
 */
export const WIDE_FLOOR = 0.02;
/**
 * The same in the wider room, where a dog can trot further before the view has started back. With WIDE_FLOOR, 10 of
 * 720 runs of corner tosses there took a dog's feet past 0.87 of the height, 0.881 at most; with this none (2026-12-31).
 */
export const WIDER_ROOM_FLOOR = 0.03;

/** Closer to the goal than this (and slower), an eased value has arrived. */
const SETTLED_EPS = 1e-4;

export interface Eased {
  readonly value: number;
  readonly velocity: number;
}

export interface EaseLimits {
  /** Fastest it may go, units a second. */
  readonly maxSpeed: number;
  /** Most its speed may change, units a second, each second. */
  readonly maxAccel: number;
  /** Seconds the last of the way takes: it slows gently as it arrives. */
  readonly settleTime: number;
  /**
   * Share of `maxAccel` its braking plans on (absent: all of it). Planning on less leaves room to make
   * up a frame's lag, so a quick settle never meets the goal at speed.
   */
  readonly brakeShare?: number;
  /** When supplied, the remaining step must also fit the stopping distance in world space. */
  readonly canSettle?: (from: number, to: number) => boolean;
}

/**
 * One step toward `goal` at a calm, bounded pace: the speed never passes `maxSpeed` and changes by
 * at most `maxAccel` a second, each second, so a move gathers speed, glides and eases in without a
 * jolt. It starts braking in time to arrive, and slows gently over the last of the way.
 */
export function easeToward(value: number, goal: number, velocity: number, limits: EaseLimits, dt: number): Eased {
  if (dt <= 0) return { value, velocity };
  const gap = goal - value;
  const distance = Math.abs(gap);
  const want = Math.sign(gap) * Math.min(distance / Math.max(1e-3, limits.settleTime), limits.maxSpeed, Math.sqrt(2 * limits.maxAccel * (limits.brakeShare ?? 1) * distance));
  const step = limits.maxAccel * dt;
  const speed = velocity + clamp(want - velocity, -step, step);
  const next = value + speed * dt;
  // Arrived: within a hair of the goal and barely moving (no endless creeping), or about to pass it.
  const passed = gap !== 0 && (goal - next > 0) !== (gap > 0);
  const close = Math.abs(goal - next) < SETTLED_EPS && Math.abs(speed) < SETTLED_EPS / Math.max(1e-3, limits.settleTime) * 2;
  if ((close || (passed && Math.abs(speed) <= step)) && (!limits.canSettle || limits.canSettle(value, goal))) {
    return { value: goal, velocity: 0 };
  }
  return { value: next, velocity: speed };
}

/** Distances measured by the HUD, in the same CSS pixels as the visible canvas. */
export interface CameraHud extends HudInsets {
  readonly heightPx: number;
}

/** A growing drawer may briefly call for a quicker rise of the picture, still below the measured
 * quarter-metre-per-second change of camera velocity per draw at 60 Hz. */
const HUD_CLEAR_ACCEL = 10.5;

/** The usual controls already fit the approved view. Larger controls keep a little floor clear. */
function hudSpace(options: FollowOptions, hud: CameraHud | undefined, reserved: number): FollowOptions {
  if (!hud || !(hud.heightPx > 0)) return options;
  const { topPx, bottomPx, heightPx } = hud;
  const top = topPx > 52 ? clamp((topPx + 8) / heightPx, options.safe.top, 0.3) : options.safe.top;
  // A wrapped caption and every Toy note can leave just over a fifth of a phone for the room.
  const edge = bottomPx > 108 ? 1 - (bottomPx + 12) / heightPx : options.safe.bottom;
  const bottom = clamp(Math.min(edge, reserved), top + 0.2, options.safe.bottom);
  if (top === options.safe.top && bottom === options.safe.bottom) return options;
  return { ...options, safe: { ...options.safe, top, bottom }, lowLine: options.lowLine - (options.safe.bottom - bottom) };
}

/**
 * Keep the chosen zoom and slide wherever possible. Lower the camera just enough to lift the dogs
 * clear of the controls. If the gap above the drawer is small, stand a little further back
 * before lowering, keeping the camera above the dogs' heads.
 */
function aboveHud(
  source: Framing, near: CameraFit, far: CameraFit, aspect: number, layout: HomeLayout,
  points: readonly Vec3[], options: FollowOptions, wholeRoom = false,
): Framing {
  if (!points.length) return source;
  const { safe } = options;
  // When the whole floor must shift, leave another strip of floor for a wrapping caption.
  // The camera will hold this view while a toy flies.
  const lowLine = wholeRoom ? options.lowLine - (safe.bottom - options.lowLine) : options.lowLine;
  const fit = framingFit(near, far, source);
  if (points.every((p) => {
    const y = projectToScreen(fit, aspect, p).y;
    return y >= safe.top && y <= (wholeRoom ? safe.bottom : lowLine);
  })) return source;
  for (let zoom = source.zoom; ; zoom = Math.min(1, zoom + 1 / options.steps)) {
    const base = blendFit(near, far, zoom);
    const c = Math.cos(base.pitch), s = Math.sin(base.pitch), span = 2 * Math.tan(base.fov / 2);
    let min = 0.65 - base.position.y, max = options.maxLift;
    for (const point of points) {
      const { depth, y } = projectToScreen(base, aspect, point);
      // Above the base fit, lifting vertically also increases depth. Below, aim along the image
      // plane. The padding at both edges allows for the small blend into that direction.
      const at = (line: number): number => (line - y) * depth * span
        * (line < y ? c : 1 / (c - s * (line - 0.5) * span));
      min = Math.max(min, at(safe.top));
      max = Math.min(max, at(lowLine));
    }
    if (min <= max || zoom === 1) {
      const limit = panLimit(base, aspect, layout, wallReach(far, aspect, layout));
      const pan = zoom === source.zoom ? source.pan : centringPan(base, aspect, points, limit);
      return { zoom, pan, lift: clamp(source.lift, min, Math.max(min, max)) };
    }
  }
}

export interface CameraFrame {
  readonly hud?: CameraHud;
  readonly aspect: number;
  readonly layout: HomeLayout;
  /** The dogs at home this frame. */
  readonly subjects: readonly FramingSubject[];
  /** Real seconds since the last frame. */
  readonly dt: number;
  readonly reducedMotion: boolean;
  /**
   * Hold the framing where it is (a toy the player tossed is in the air, or waits to be tossed): the
   * toss was judged in this view (sim/tossPath), so the camera neither eases nor re-aims until it is
   * down. A toss goes once the camera stands still (see `still`), so it is already at rest; should it
   * still be moving, it comes to rest within its calm braking bound, never in one frame (and the toss
   * was judged with that resting place in view, see tossCameraOf). A new screen shape cuts to the
   * whole-floor framing of the new shape, so wherever the toy was going stays in view.
   *
   * The dogs come first: once one of them reaches the follow's own safe edge, the hold gives way. That
   * is FOLLOW.safe (controls that grow do not count), and on a screen wider than tall WIDE_FLOOR
   * (in the wider room WIDER_ROOM_FLOOR) sooner at the bottom while the controls there have their usual size. The view follows on within the usual
   * calm bounds, with every dog and the `landing` places in it and never nearer, until it rests; then
   * it holds there.
   */
  readonly hold?: boolean;
  /** Where the tossed toys in the air come down: kept in the picture when a hold gives way. */
  readonly landing?: readonly { readonly x: number; readonly z: number }[];
  /**
   * Ease out to the whole-floor framing (the one reduced motion holds) at the usual calm pace, so a
   * toss has open floor in view: while the player chooses a toy, and while a toss waits for this view
   * (gate G2 'home.tossView', 'widen'). A hold still comes first; a new screen shape cuts straight to it.
   */
  readonly widen?: boolean;
  /**
   * Come to rest where it is, braking within the calm bounds, and stay (no new aim): a toss waits for
   * this so it is judged in the view drawn while it flies (gate G2 'home.tossView', 'stay', and a
   * wider view that is slow to come). A hold or a widen comes first.
   */
  readonly still?: boolean;
}

export interface CameraDirector {
  /** The next frame jumps straight to its framing (first frame, resize, fold, rotation). */
  snap(): void;
  step(frame: CameraFrame): CameraFit;
  /** Where the camera is between the near and far framings now, its slide and its rise. */
  readonly framing: Framing;
  /** The framing it is easing toward (null before the first frame). */
  readonly goal: Framing | null;
  /**
   * Whether the last frame asked it to widen (or reduced motion holds the whole floor) and it stands
   * still in that whole-floor framing: a toss judged in this view now is judged in the view drawn.
   */
  readonly widened: boolean;
  /** Whether it stands still: every part of its framing at rest after the last frame. */
  readonly resting: boolean;
  /**
   * Where it would come to rest were it to brake now, within its calm braking bound (its framing
   * itself when it already stands still): the last view a toss sent now could be drawn in.
   */
  readonly restingAt: Framing;
}

/** A place a toy comes down, framed as a small body lying there. */
const landingSubject = ({ x, z }: { readonly x: number; readonly z: number }): FramingSubject => ({ x, z, y: 0, height: 0.12, radius: 0.12 });

/** One step of braking toward rest at `accel` (units a second, each second): it slows, never turns back. */
export function brakeToRest(eased: Eased, accel: number, dt: number): Eased {
  if (dt <= 0 || eased.velocity === 0) return eased;
  const step = accel * dt;
  const velocity = Math.abs(eased.velocity) <= step ? 0 : eased.velocity - Math.sign(eased.velocity) * step;
  return { value: eased.value + velocity * dt, velocity };
}

/** How far braking at `accel` carries a value moving at `velocity` before it rests (a little over, never short). */
const brakingReach = (velocity: number, accel: number): number => (velocity * Math.abs(velocity)) / (2 * Math.max(1e-6, accel));

/** How tall a half-metre dog on the rug shows at a zoom: how the picture's scale follows the zoom. */
function rugScale(fit: CameraFit, aspect: number, layout: HomeLayout): number {
  const { x, z } = layout.spots.rug;
  return projectToScreen(fit, aspect, { x, y: 0, z }).y - projectToScreen(fit, aspect, { x, y: 0.5, z }).y;
}

const between = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Near a zoom: how many metres the camera travels per unit of zoom (`way`), and how fast the picture's
 * scale changes per unit of zoom (`growth`, as a log rate).
 */
function zoomRates(near: CameraFit, far: CameraFit, aspect: number, layout: HomeLayout, zoom: number): { way: number; growth: number } {
  const lo = clamp(zoom - 0.02, 0, 0.96);
  const hi = lo + 0.04;
  const fitLo = blendFit(near, far, lo);
  const fitHi = blendFit(near, far, hi);
  return {
    way: Math.max(1e-3, between(fitLo.position, fitHi.position) / (hi - lo)),
    growth: Math.abs(Math.log(rugScale(fitHi, aspect, layout) / rugScale(fitLo, aspect, layout))) / (hi - lo),
  };
}

/**
 * Keeps the camera's place between the near and far framings (zoom), its slide (pan) and its rise
 * (lift, both metres), and moves them toward a goal that follows the dogs, lazily: only when a dog
 * (where it is, or where its pace is taking it), with a little floor around it, would cross the
 * safe rectangle, or the view could come nearer, rise or re-centre for a few seconds running, and
 * then it aims with room to spare. Its pace is bounded: a top speed for the slide, the rise and the
 * zoom (each in metres a second), a top rate at which the dogs grow or shrink on screen (gentler
 * coming nearer), and a gentle gathering and shedding of speed; a dog trotting toward the edge may
 * raise those bounds, smoothly and only so far, for widening, sliding and coming down. Under
 * reduced motion the camera never eases: it holds the framing that fits the whole floor, and any
 * change (a new screen shape) is a cut.
 */
export function createCameraDirector(options: FollowOptions = FOLLOW): CameraDirector {
  /** The same follow on a wide screen, in the usual room and in the wider one. */
  const withFloor = (more: number): FollowOptions => ({
    ...options, safe: { ...options.safe, bottom: options.safe.bottom - more }, lowLine: options.lowLine - more,
  });
  const onWideToday = withFloor(WIDE_FLOOR), onWideWider = withFloor(WIDER_ROOM_FLOOR);
  let snapNext = true;
  let zoom: Eased = { value: 1, velocity: 0 };
  let slide: Eased = { value: 0, velocity: 0 };
  let rise: Eased = { value: 0, velocity: 0 };
  /** 0 calm, 1 fully hurried: eased up and down so the bounds never change in a jump. */
  let hurry = 0;
  let goal: Framing | null = null;
  let closerFor = 0;
  let offCentreFor = 0;
  let wasReduced: boolean | null = null;
  let bounds = options;
  let returningFromHud = false;
  let clearingHud = false;
  /** A dog reached the edge while a toss held the view: the follow goes on until it rests with every dog inside. */
  let givingWay = false;
  /** The last frame asked to widen, or held the whole floor under reduced motion. */
  let wideAsked = false;
  /** Where the camera stood as it began widening for a toss: the slide and rise keep pace with the zoom from there. */
  let wideFrom: Framing | null = null;
  /** Each dog's last place and averaged pace (metres a second), in the order the frame lists them. */
  let paces: { x: number; z: number; ux: number; uz: number; vx: number; vz: number }[] = [];
  // The near and far framings depend only on the screen's shape and the room: fitted once per shape.
  let fitted: { aspect: number; layout: HomeLayout; near: CameraFit; far: CameraFit; room: Framing; reach: number } | null = null;
  /** Braking for a hold or to stand still: the bound it moves under now (calm, or hurried while a dog is near the edge). */
  const brakingAccel = (): number => lerp(options.maxAccel, options.hurryAccel, hurry);
  const atRoom = (room: Framing): boolean => zoom.value === room.zoom && slide.value === room.pan && rise.value === room.lift
    && zoom.velocity === 0 && slide.velocity === 0 && rise.velocity === 0;
  const fitsFor = (aspect: number, layout: HomeLayout): NonNullable<typeof fitted> => {
    if (!fitted || fitted.aspect !== aspect || fitted.layout !== layout) {
      const near = fitNearFraming(aspect, layout);
      const far = fitFarFraming(aspect, layout);
      const full = roomFraming(near, far, aspect, layout, options);
      const room = bounds === options ? full
        : aboveHud(full, near, far, aspect, layout, roomSubjects(layout).flatMap((s) => subjectPoints(s)), bounds, true);
      fitted = { aspect, layout, near, far, room, reach: wallReach(far, aspect, layout) };
    }
    return fitted;
  };

  return {
    get framing() {
      return { zoom: zoom.value, pan: slide.value, lift: rise.value };
    },
    get goal() {
      return goal;
    },
    get widened() {
      const room = fitted?.room;
      return wideAsked && !!room && !!goal && goal.zoom === room.zoom && goal.pan === room.pan && goal.lift === room.lift
        && atRoom(room);
    },
    get resting() {
      return goal !== null && zoom.velocity === 0 && slide.velocity === 0 && rise.velocity === 0;
    },
    get restingAt() {
      const here = { zoom: zoom.value, pan: slide.value, lift: rise.value };
      if (!fitted || (zoom.velocity === 0 && slide.velocity === 0 && rise.velocity === 0)) return here;
      const { near, far, aspect, layout, reach } = fitted;
      const accel = brakingAccel();
      const z = clamp(zoom.value + brakingReach(zoom.velocity, accel / zoomRates(near, far, aspect, layout, zoom.value).way), 0, 1);
      const limit = panLimit(blendFit(near, far, z), aspect, layout, reach);
      return { zoom: z, pan: clamp(slide.value + brakingReach(slide.velocity, accel), -limit, limit), lift: rise.value + brakingReach(rise.velocity, accel) };
    },
    snap() {
      snapNext = true;
    },
    step(frame) {
      const a = safeAspect(frame.aspect);
      // Toy can be shorter than Care. Reserve the taller tray while widening, even when
      // closing the picker brings a notice back above the room. Keep the top edge live.
      const reserved = frame.widen && !snapNext ? bounds.safe.bottom : options.safe.bottom;
      const nextBounds = hudSpace(options, frame.hud, reserved);
      // A smaller usable screen can need a new static whole-floor fit. In reduced motion, keep
      // that fit when controls recede, so a passing caption never moves the camera back and forth.
      const maintain = frame.reducedMotion && wasReduced && !snapNext && (frame.hold
        || (bounds.safe.top >= nextBounds.safe.top && bounds.safe.bottom <= nextBounds.safe.bottom));
      if (!maintain && (bounds.safe.bottom !== nextBounds.safe.bottom || bounds.safe.top !== nextBounds.safe.top)) {
        returningFromHud = nextBounds === options;
        // Switching to a slightly shorter picker need not interrupt a rise still in progress.
        clearingHud = nextBounds.safe.bottom < bounds.safe.bottom || (clearingHud && nextBounds !== options);
        bounds = nextBounds;
        fitted = null;
      }
      const { near, far, room, reach } = fitsFor(a, frame.layout);
      const wide = a > 1;
      const onWide = isWiderRoom(frame.layout) ? onWideWider : onWideToday;
      // Measured at the bottom alone: a notice or the Pet and Call keys along the top leave this floor
      // be, and controls taller than usual at the bottom already keep more of it clear.
      const follows = wide && bounds.safe.bottom > onWide.safe.bottom ? onWide : options;
      const edges = follows === options ? bounds : bounds === options ? onWide
        : { ...bounds, safe: { ...bounds.safe, bottom: onWide.safe.bottom }, lowLine: onWide.lowLine };
      const { safe } = edges;
      const dt = Math.min(0.1, Math.max(0, frame.dt));
      const reduced = frame.reducedMotion;
      // Leaving reduced motion, the camera aims afresh from where the camera stands.
      if (wasReduced === true && !reduced) goal = null;
      wasReduced = reduced;
      // Each dog's pace, averaged twice over a moment (a back-and-forth shuffle cancels out, a
      // steady walk comes through; on a wide screen once, which tells a trot sooner), and where it is
      // heading: kept on the floor.
      const same = !snapNext && paces.length === frame.subjects.length;
      const blend = 1 - Math.exp(-dt / options.paceTime);
      paces = frame.subjects.map((s, i) => {
        const before = same ? paces[i] : undefined;
        if (!before) return { x: s.x, z: s.z, ux: 0, uz: 0, vx: 0, vz: 0 };
        if (dt <= 0) return { ...before, x: s.x, z: s.z };
        const ux = before.ux + ((s.x - before.x) / dt - before.ux) * blend;
        const uz = before.uz + ((s.z - before.z) / dt - before.uz) * blend;
        return { x: s.x, z: s.z, ux, uz, vx: before.vx + (ux - before.vx) * blend, vz: before.vz + (uz - before.vz) * blend };
      });
      const { floor } = frame.layout;
      const heading = frame.subjects.map((s, i) => {
        const pace = paces[i];
        const vx = (wide ? pace?.ux : pace?.vx) ?? 0, vz = (wide ? pace?.uz : pace?.vz) ?? 0;
        // Only pace above a stroll's start counts: a dog shuffling on the spot is heading nowhere.
        const speed = Math.hypot(vx, vz);
        const ahead = speed > options.leadFrom ? (options.lead * (speed - options.leadFrom)) / speed : 0;
        return { ...s, x: clamp(s.x + vx * ahead, floor.minX, floor.maxX), z: clamp(s.z + vz * ahead, floor.minZ, floor.maxZ) };
      });
      const framed = [...frame.subjects, ...heading];
      const points = framed.flatMap((s) => subjectPoints(s));
      wideAsked = reduced || !!frame.widen;
      if (!frame.hold || snapNext || reduced || !goal) givingWay = false;
      else if (!inside(blendFit(near, far, zoom.value, slide.value, rise.value), a, frame.subjects.flatMap((s) => subjectPoints(s)), follows.safe)) givingWay = true;
      else if (zoom.velocity === 0 && slide.velocity === 0 && rise.velocity === 0
        && zoom.value === goal.zoom && slide.value === goal.pan && rise.value === goal.lift) givingWay = false;
      if ((frame.hold || frame.still) && !givingWay && !snapNext && !reduced && goal) {
        // Held for a toss: the toss was judged in this very view (sim/tossPath), so the camera stays
        // where it is until the toy is down; or standing still so a toss can be judged in the view
        // drawn. It is normally at rest already; if not, it comes to rest within its braking bound
        // (never stopping dead in a frame), where the toss's view said it would (restingAt). The
        // paces above keep up meanwhile, so the follow carries on smoothly afterwards.
        clearingHud = false;
        const accel = brakingAccel();
        zoom = brakeToRest(zoom, accel / zoomRates(near, far, a, frame.layout, zoom.value).way, dt);
        if (zoom.value < 0 || zoom.value > 1) zoom = { value: clamp(zoom.value, 0, 1), velocity: 0 };
        slide = brakeToRest(slide, accel, dt);
        rise = brakeToRest(rise, accel, dt);
        // Its braking bound stays as it began until it rests (so it rests where restingAt said).
        if (zoom.velocity === 0 && slide.velocity === 0 && rise.velocity === 0) hurry = 0;
        closerFor = 0;
        offCentreFor = 0;
        // A screen a little taller or shorter (an address bar sliding away) may see less room to slide.
        const limit = panLimit(blendFit(near, far, zoom.value), a, frame.layout, reach);
        if (Math.abs(slide.value) > limit) slide = { value: clamp(slide.value, -limit, limit), velocity: 0 };
        return blendFit(near, far, zoom.value, slide.value, rise.value);
      }
      if (reduced) {
        goal = room;
      } else if ((frame.widen || frame.hold) && (snapNext || !goal)) {
        // A new screen shape (a fold, a rotation) while a toss is waited for, waits or flies: a cut to
        // the whole floor of the new shape, so wherever the toy goes (judged in the old view) is in view.
        goal = room;
        wideFrom = null;
      } else if (frame.widen) {
        // Widening for a toss: the whole floor, at the usual calm pace. Once it is no longer asked, the
        // follow carries on lazily from there (it comes nearer only after the dogs have settled).
        if (goal !== room) {
          const here = { zoom: zoom.value, pan: slide.value, lift: rise.value };
          // A quick tap on Toy can arrive as the drawer opens. Keep easing to the clear height
          // while the zoom sets off, instead of waiting for the whole floor to come into view.
          const start = clearingHud ? aboveHud(here, near, far, a, frame.layout, points, bounds) : here;
          wideFrom = { ...here, lift: Math.min(here.lift, start.lift) };
        }
        goal = room;
        closerFor = 0;
        offCentreFor = 0;
      } else {
        // Giving way under a toy in the air, the places it comes down count too, and the view never comes nearer.
        const kept = givingWay ? [...framed, ...(frame.landing ?? []).map(landingSubject)] : framed;
        const follow = followFraming(near, far, a, frame.layout, kept, follows);
        const nearest = bounds === options ? follow : aboveHud(follow, near, far, a, frame.layout, kept.flatMap((s) => subjectPoints(s)), edges);
        const needed = givingWay && nearest.zoom < zoom.value ? { ...nearest, zoom: zoom.value } : nearest;
        if (givingWay) closerFor = offCentreFor = 0;
        if (!goal || snapNext) {
          goal = needed;
          returningFromHud = false;
        } else {
          const held = framingFit(near, far, goal);
          // Coming nearer, or rising to set the dogs lower, waits until the dogs have settled.
          closerFor = returningFromHud || needed.zoom < goal.zoom - options.closerBy || needed.lift > goal.lift + options.liftBy ? closerFor + dt : 0;
          offCentreFor = Math.abs(needed.pan - goal.pan) > options.recentreBy ? offCentreFor + dt : 0;
          // Near the edge the view only ever widens, slides or comes down; it comes nearer or rises
          // only once the dogs have settled.
          // In a wider room each zoom step covers more ground. Let the follow start widening
          // one step sooner near an edge, keeping the same ease and the same calm pace.
          const reaimZoom = isWiderRoom(frame.layout) ? options.reaimZoom / 2 : options.reaimZoom;
          const differs = needed.zoom - goal.zoom > reaimZoom
            || Math.abs(needed.pan - goal.pan) > options.reaimPan
            || goal.lift - needed.lift > options.reaimLift;
          const nearEdge = !inside(held, a, framed.flatMap((s) => subjectPoints(s, options.comfortRoom)), safe) && differs;
          if (!inside(held, a, points, safe) || nearEdge || closerFor >= options.closerAfter || offCentreFor >= options.recentreAfter) {
            goal = needed;
            returningFromHud = false;
            closerFor = 0;
            offCentreFor = 0;
          }
        }
      }
      const snapped = snapNext || reduced;
      if (snapped) {
        // A cut: the first frame, a new screen shape, or any change at all under reduced motion.
        clearingHud = false;
        zoom = { value: goal.zoom, velocity: 0 };
        slide = { value: goal.pan, velocity: 0 };
        rise = { value: goal.lift, velocity: 0 };
        hurry = 0;
        // Following no one yet (the dogs are not placed): keep the snap for the first frame with dogs.
        snapNext = !reduced && frame.subjects.length === 0;
      } else {
        // How hurried: a moving dog's body close to (or past) the safe rectangle's edge, seen from
        // where the camera stands now. Eased, so the bounds below change smoothly.
        const now = blendFit(near, far, zoom.value, slide.value, rise.value);
        let want = 0;
        frame.subjects.forEach((s, i) => {
          const room = roomInside(now, a, subjectPoints(s), safe);
          // Already past the safe edge (the view fell behind): hurry, moving or not.
          const past = clamp(-room / 0.02, 0, 1);
          // Pace averaged once: a dog setting off is noticed within a moment.
          const { ux = 0, uz = 0 } = paces[i] ?? {};
          const moving = clamp((Math.hypot(ux, uz) - options.hurryFrom) / Math.max(1e-6, options.hurryFull - options.hurryFrom), 0, 1);
          const close = clamp(1 - room / options.hurryWithin, 0, 1);
          want = Math.max(want, past, moving * close);
        });
        hurry = want > hurry ? Math.min(want, hurry + dt / options.hurryRise) : Math.max(want, hurry - dt / options.hurryFall);
        // Widening, or still carrying outward speed: a hurried move also brakes at its hurried rate.
        const widening = goal.zoom >= zoom.value || zoom.velocity > 0;
        // Widening for a toss settles more briskly (the speed and gathering bounds stay), so a toss waits less.
        const forToss = !!frame.widen && goal === room;
        const landscapeToss = forToss && a > 1;
        const settle = forToss ? options.widenSettle : options.settleTime;
        const brakeShare = forToss ? options.widenBrakeShare : undefined;
        const h = widening ? hurry : 0;
        // The zoom's top speed: metres a second along the camera's own way here, and the rate at which
        // the dogs grow or shrink on screen, whichever is gentler.
        const { way, growth } = zoomRates(near, far, a, frame.layout, zoom.value);
        const scaleRate = widening ? lerp(options.maxScaleRate, options.hurryScaleRate, h) : options.maxCloserRate;
        const accel = lerp(options.maxAccel, options.hurryAccel, h);
        const beforeZoom = zoom;
        const targetZoom = goal.zoom;
        const easeZoom = (allowance: number): Eased => easeToward(beforeZoom.value, targetZoom, beforeZoom.velocity, {
          maxSpeed: Math.min(lerp(options.maxZoomSpeed, options.hurryZoomSpeed, h) / way, scaleRate / Math.max(1e-6, growth)),
          maxAccel: accel / way,
          settleTime: lerp(settle, options.hurrySettle, h),
          brakeShare,
          // Measure the final zoom step in metres. Stopping next frame takes distance / dt².
          canSettle: forToss ? (from, to) => from === to ||
            between(blendFit(near, far, from).position, blendFit(near, far, to).position) <= allowance * options.maxAccel * dt * dt : undefined,
        }, dt);
        zoom = easeZoom(1.1);
        // Widening narrows the span of a landscape slide. Check where both axes
        // would stop before the wall forces a sudden step back toward centre.
        const step = accel * dt / way;
        if (landscapeToss && zoom.velocity > step) {
          const ahead = Math.min(1, zoom.value + brakingReach(zoom.velocity, accel / way));
          const limit = panLimit(blendFit(near, far, ahead), a, frame.layout, reach);
          const outward = Math.max(0, Math.sign(slide.value) * slide.velocity);
          if (Math.abs(slide.value) + brakingReach(outward, accel) > limit) {
            // Keep a step from rest available even if the slide needs the full width.
            const velocity = Math.max(step, beforeZoom.velocity - step);
            zoom = { value: beforeZoom.value + velocity * dt, velocity };
          }
        }
        // Never past the near or the far framing.
        if (zoom.value < 0 || zoom.value > 1) zoom = { value: clamp(zoom.value, 0, 1), velocity: 0 };
        // Widening for a toss, the rise keeps pace with the zoom (the same share of its way as the zoom
        // has come), and the slide heads for the whole floor's only as far as keeps every dog (and where
        // it is heading) in view at the zoom it has reached, so it never leaves a dog behind an edge.
        const from = forToss ? wideFrom : null;
        const share = from && Math.abs(goal.zoom - from.zoom) > 1e-6 ? clamp((zoom.value - from.zoom) / (goal.zoom - from.zoom), 0, 1) : 1;
        // On the way back from a toss the final lift can put a dog behind the drawer while
        // the view is still wide. Ease toward the clear height at the zoom we have reached.
        const returning = !forToss && bounds !== options && zoom.value > goal.zoom;
        const liftGoal = returning
          ? aboveHud({ ...goal, zoom: zoom.value }, near, far, a, frame.layout, points, edges).lift
          : from && share < 1 ? lerp(from.lift, goal.lift, share) : goal.lift;
        // The slide, in metres, toward the goal's slide, but never asked past what the framing here
        // may show; should the view widen faster than the slide comes in, the frame's edge holds at
        // its reach.
        const base = blendFit(near, far, zoom.value);
        const limit = panLimit(base, a, frame.layout, reach);
        const panGoal = from && share < 1 ? slideKeeping(base, a, points, bounds.safe, goal.pan, limit) : goal.pan;
        slide = easeToward(slide.value, clamp(panGoal, -limit, limit), slide.velocity, {
          maxSpeed: lerp(options.maxPanSpeed, options.hurryPanSpeed, hurry),
          maxAccel: lerp(options.maxAccel, options.hurryAccel, hurry),
          // Once the whole width is available, finish the slide at the usual toss pace.
          settleTime: landscapeToss && share === 1 ? settle : lerp(settle, options.hurrySettle, hurry),
          brakeShare,
        }, dt);
        if (Math.abs(slide.value) > limit) {
          const held = Math.sign(slide.value) * limit;
          slide = { value: held, velocity: dt > 0 ? (held - (slide.value - slide.velocity * dt)) / dt : 0 };
        }
        // The lift: coming down (more room below the dogs) may hurry; rising is always calm.
        const lowering = liftGoal <= rise.value || rise.velocity < 0;
        // Keep vertical acceleration calm while the other two axes ease together.
        const hl = lowering && !landscapeToss ? hurry : 0;
        // Ease clear of a growing drawer, braking early so the view settles without reversing.
        const clearing = clearingHud && lowering;
        // As the zoom gathers speed too, keep the rise within the usual calm acceleration.
        const clearAccel = forToss ? options.maxAccel : HUD_CLEAR_ACCEL;
        rise = easeToward(rise.value, liftGoal, rise.velocity, {
          maxSpeed: clearing ? options.maxZoomSpeed : lerp(options.maxLiftSpeed, options.hurryLiftSpeed, hl),
          maxAccel: clearing ? clearAccel : lerp(options.maxAccel, options.hurryAccel, hl),
          settleTime: clearing ? options.widenSettle : lerp(settle, options.hurrySettle, hl),
          brakeShare: clearing ? options.widenBrakeShare : brakeShare,
        }, dt);
        if (!clearing || rise.velocity === 0) clearingHud = false;
        // While the slide or lift continues, the usual zoom allowance applies. When all three
        // would finish together the next frame can hold, so use the strict limit from this same start.
        if (forToss && beforeZoom.value !== room.zoom && atRoom(room)) zoom = easeZoom(1);
      }
      return blendFit(near, far, zoom.value, slide.value, rise.value);
    },
  };
}

/**
 * How the player sees the room now, for a toss (sim TossCamera): the screen's shape, the framing drawn
 * and, only while the camera is still moving, where it comes to rest. From the next frame the camera
 * holds (CameraFrame.hold): a toss normally goes once it stands still, so the view now is the view
 * drawn; one sent while it moves is judged with every view on its way to rest.
 */
export function tossCameraOf(director: CameraDirector, aspect: number): {
  readonly aspect: number;
  readonly zoom: number;
  readonly pan: number;
  readonly lift: number;
  readonly goal: { readonly zoom: number; readonly pan: number; readonly lift: number } | null;
} {
  const { zoom, pan, lift } = director.framing;
  const rest = director.restingAt;
  const moving = Math.abs(rest.zoom - zoom) > 1e-6 || Math.abs(rest.pan - pan) > 1e-6 || Math.abs(rest.lift - lift) > 1e-6;
  return { aspect, zoom, pan, lift, goal: moving ? { zoom: rest.zoom, pan: rest.pan, lift: rest.lift } : null };
}
