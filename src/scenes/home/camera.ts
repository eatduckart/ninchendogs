/**
 * The home camera, three framings for gate G2 (switch `home.camera`). Every framing stands toward
 * +Z, square to the back wall, looking slightly down; they differ in how near and how low.
 *
 * - wide: the fixed diorama. The walkable floor spans the width, the dogs sit in the upper
 *   middle, and the bottom quarter stays free.
 * - close: a fixed camera nearer and lower. It frames the rug, the bowls and the basket with the
 *   window's arch still in view and the front of the floor above the Care button; on a portrait
 *   phone each dog shows about two and a half times taller than in wide. Being fixed and near, it
 *   cuts the room's sides on a portrait phone: the sofa's seat and the beds sit at the edges, and a
 *   dog walking by the sides can step out of the frame (on the unfolded Fold everything stays in
 *   view). The G2 captures say so; it is for comparing, not the option the family sees.
 * - follow: between close and wide, the nearest framing that keeps every dog at home on screen,
 *   sliding sideways to centre them. It eases slowly (a critically damped spring, so speed never
 *   jumps) and holds still while the dogs move about inside the frame: it re-aims only when a dog
 *   nears the edge, or the view could come closer or re-centre for a while, and then aims with room
 *   to spare. It never slides so far that the frame runs past the room's corners. Under reduced
 *   motion it never moves by itself: it holds one framing that fits the whole floor.
 *
 * Pure: the same numbers drive the Babylon camera and the tests.
 */
import type { CameraMode } from '../../engine/types';
import { ROOM_HALF_WIDTH, RUG, WINDOW_TOP_Y, type HomeLayout } from './layout';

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

export interface FitOptions {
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
}

const DEG = Math.PI / 180;

export const HOME_FIT: FitOptions = {
  fov: 40 * DEG,
  frontLine: 0.64,
  topClear: 0.2,
  widthFill: 0.94,
  margin: 0.12,
  dogHeight: 0.55,
};

/** Tall phone screens look further down so the floor fills more of the height. */
export function pitchForAspect(aspect: number): number {
  const t = Math.min(1, Math.max(0, (aspect - 0.5) / (1.6 - 0.5)));
  return (40 - 14 * t) * DEG;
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

/** The wide framing (the fixed diorama, today's view). */
export function fitHomeCamera(aspect: number, layout: HomeLayout, options: FitOptions = HOME_FIT): CameraFit {
  const a = safeAspect(aspect);
  const pitch = pitchForAspect(a);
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
  let fit = place(depth);
  for (let i = 0; i < 80 && projectToScreen(fit, a, back).y < options.topClear; i++) {
    depth *= 1.04;
    fit = place(depth);
  }
  return fit;
}

export interface CloseOptions {
  readonly fov: number;
  /** Screen fraction from the top where the top of the window's arch lands on a portrait screen. */
  readonly topLine: number;
  /**
   * On screens wider than square the arch may rise above the top edge, by this much of the screen
   * height per unit of aspect over 1, so a short landscape window still comes closer than wide.
   */
  readonly topLineSlope: number;
  /** Screen fraction from the top where the front edge of the floor lands: above the Care button. */
  readonly frontLine: number;
  /** Gentlest downward tilt: any lower and the dogs at the back hide behind the ones in front. */
  readonly minPitch: number;
  readonly maxPitch: number;
  /** Screen fraction kept clear beside the framed things. */
  readonly sideMargin: number;
}

export const CLOSE_FIT: CloseOptions = {
  fov: 50 * DEG,
  topLine: 0.05,
  topLineSlope: 0.35,
  frontLine: 0.8,
  minPitch: 10 * DEG,
  maxPitch: 40 * DEG,
  sideMargin: 0.02,
};

/**
 * What the close framing keeps across the screen: the rug's sides at its middle, and the outer
 * edges of the bowls and the toy basket (the obstacle under each spot).
 */
export function closeFocus(layout: HomeLayout): Vec3[] {
  const rug = layout.spots.rug;
  const points: Vec3[] = [
    { x: rug.x - RUG.width / 2, y: 0, z: rug.z },
    { x: rug.x + RUG.width / 2, y: 0, z: rug.z },
  ];
  for (const id of ['food-bowl', 'water-bowl', 'toy-basket'] as const) {
    const spot = layout.spots[id];
    const prop = layout.obstacles.find((o) => Math.hypot(o.x - spot.x, o.z - spot.z) < 0.05);
    const r = prop?.r ?? 0;
    points.push({ x: spot.x - r, y: 0, z: spot.z }, { x: spot.x + r, y: 0, z: spot.z });
  }
  return points;
}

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

const fitsAcross = (fit: CameraFit, aspect: number, points: readonly Vec3[], margin: number): boolean =>
  points.every((p) => {
    const s = projectToScreen(fit, aspect, p);
    return s.depth > 0.1 && s.x >= margin && s.x <= 1 - margin;
  });

/** The close framing: as near and low as keeps the rug, bowls and basket across the screen. */
export function fitCloseCamera(aspect: number, layout: HomeLayout, options: CloseOptions = CLOSE_FIT): CameraFit {
  const a = safeAspect(aspect);
  const top: Vec3 = { x: 0, y: WINDOW_TOP_Y, z: layout.wallZ };
  const front: Vec3 = { x: 0, y: 0, z: layout.floor.maxZ };
  const topLine = options.topLine - options.topLineSlope * Math.max(0, a - 1);
  const at = (pitch: number): CameraFit => throughTwoLines(pitch, options.fov, top, topLine, front, options.frontLine);
  const focus = closeFocus(layout);
  // A steeper tilt stands further back and shows more across; take the gentlest that fits.
  if (fitsAcross(at(options.minPitch), a, focus, options.sideMargin)) return at(options.minPitch);
  let lo = options.minPitch;
  let hi = options.maxPitch;
  if (!fitsAcross(at(hi), a, focus, options.sideMargin)) return at(hi);
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (fitsAcross(at(mid), a, focus, options.sideMargin)) hi = mid;
    else lo = mid;
  }
  return at(hi);
}

/** A framing between close (0) and wide (1), slid sideways by `pan` metres. */
export function blendFit(close: CameraFit, wide: CameraFit, zoom: number, pan = 0): CameraFit {
  const z = clamp(zoom, 0, 1);
  return cameraAt({
    x: lerp(close.position.x, wide.position.x, z) + pan,
    y: lerp(close.position.y, wide.position.y, z),
    z: lerp(close.position.z, wide.position.z, z),
  }, lerp(close.pitch, wide.pitch, z), lerp(close.fov, wide.fov, z));
}

/**
 * How far a framing may slide sideways: until the frame's edge, where the floor meets the back
 * wall, reaches a side wall. Beyond that the view would run past the room's corners.
 */
export function panLimit(fit: CameraFit, aspect: number, layout: HomeLayout): number {
  const corner = projectToScreen(fit, aspect, { x: fit.position.x, y: 0, z: layout.wallZ });
  const halfSeen = corner.depth * Math.tan(fit.fov / 2) * aspect;
  return Math.max(0, ROOM_HALF_WIDTH - halfSeen);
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
}

interface Rect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/**
 * Three nested screen rectangles (fractions from the top-left): a framing is chosen to fit the dogs
 * inside `aim`; it is kept until a dog steps out of `comfort` (so a dog moving about inside the
 * frame never moves the camera); `safe` is the edge no dog should cross, and the camera hurries
 * a little whenever one does.
 */
export interface FollowOptions {
  /** Screen rectangle every dog stays inside: fractions from the top-left. */
  readonly safe: Rect;
  /**
   * A smaller rectangle: once a dog steps out of it the camera starts to move, so it is already
   * on its way before the dog could reach the edge of the safe one.
   */
  readonly comfort: Rect;
  /** Smaller again: a new framing fits every dog in here, leaving room to move before re-aiming. */
  readonly aim: Rect;
  /** How much closeness (zoom) aiming with room to spare may cost, at most, over the nearest safe fit. */
  readonly aimSlack: number;
  /** Zoom steps tried from close (0) to wide (1). */
  readonly steps: number;
  /** Seconds for the slide and the zoom to settle (critically damped). */
  readonly panTime: number;
  readonly zoomTime: number;
  /** With a dog past the safe edge, the camera settles this many times faster until it is back. */
  readonly hurry: number;
  /** How much nearer the view must be able to come, for how long, before it does. */
  readonly closerBy: number;
  readonly closerAfter: number;
  /** How far off-centre (metres) the dogs may drift, for how long, before the view re-centres. */
  readonly recentreBy: number;
  readonly recentreAfter: number;
  /**
   * With a dog out of the comfort rectangle (but not the safe one), a new framing is taken only if
   * it differs from the held one by more than this much zoom or this many metres of slide, so a dog
   * shuffling at the edge never sets the camera drifting.
   */
  readonly reaimZoom: number;
  readonly reaimPan: number;
}

export const FOLLOW: FollowOptions = {
  // The bottom edge keeps every dog above the Care button (its top sits near 0.88 to 0.92 on a phone)
  // and above the open Care drawer's one row (its top near 0.8), with a little of the dog in view.
  safe: { left: 0.06, right: 0.94, top: 0.08, bottom: 0.86 },
  comfort: { left: 0.12, right: 0.88, top: 0.1, bottom: 0.84 },
  aim: { left: 0.18, right: 0.82, top: 0.13, bottom: 0.8 },
  aimSlack: 0.15,
  steps: 20,
  panTime: 1.1,
  zoomTime: 1.5,
  hurry: 2,
  closerBy: 0.12,
  closerAfter: 2.5,
  recentreBy: 0.3,
  recentreAfter: 3,
  reaimZoom: 0.075,
  reaimPan: 0.1,
};

/**
 * The box a dog fills, whichever way it faces: from its feet to just over its head, and half a body
 * length (about its height) out from its centre on every side.
 */
function subjectPoints(s: FramingSubject): Vec3[] {
  const reach = 0.5 * s.height;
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

export interface Framing {
  /** 0 is the close framing, 1 the wide one. */
  readonly zoom: number;
  /** Sideways slide, metres. */
  readonly pan: number;
}

/**
 * The framing to aim for, centred on the dogs: the nearest between close and wide that keeps every
 * dog inside the aim rectangle, but never more than `aimSlack` of zoom wider than the nearest that
 * keeps them inside the safe one (a dog curled on the sofa, by the wall, can only ever sit near the
 * safe edge on a narrow phone, and the view should not back away for it). It moves steadily with
 * the dogs: a dog stepping outward never brings the view nearer. The wide framing when nothing
 * nearer fits.
 */
export function followFraming(
  close: CameraFit,
  wide: CameraFit,
  aspect: number,
  layout: HomeLayout,
  subjects: readonly FramingSubject[],
  options: FollowOptions = FOLLOW,
): Framing {
  const a = safeAspect(aspect);
  const points = subjects.flatMap(subjectPoints);
  const framings: Framing[] = [];
  for (let i = 0; i <= options.steps; i++) {
    const zoom = i / options.steps;
    const base = blendFit(close, wide, zoom);
    framings.push({ zoom, pan: centringPan(base, a, points, panLimit(base, a, layout)) });
  }
  const fits = (f: Framing, rect: Rect): boolean => inside(shift(blendFit(close, wide, f.zoom), f.pan), a, points, rect);
  const last = framings.length - 1;
  const safe = framings.findIndex((f) => fits(f, options.safe));
  if (safe < 0) return framings[last] ?? { zoom: 1, pan: 0 };
  const aim = framings.findIndex((f) => fits(f, options.aim));
  const chosen = Math.min(aim < 0 ? last : aim, safe + Math.round(options.aimSlack * options.steps), last);
  // Wider normally shows more; should the slide's limits say otherwise here, the safe fit stands.
  return fits(framings[chosen]!, options.safe) ? framings[chosen]! : framings[safe]!;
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
    subjects.push({ x: spot.x, z: spot.z, y: perch.height, height: ROOM_DOG_M });
  }
  return subjects;
}

/** The one still framing that keeps every place a dog can be in view (follow, under reduced motion). */
export function roomFraming(close: CameraFit, wide: CameraFit, aspect: number, layout: HomeLayout, options: FollowOptions = FOLLOW): Framing {
  return followFraming(close, wide, aspect, layout, roomSubjects(layout), options);
}

/** Closer to the goal than this (and slower), an eased value has arrived. */
const SETTLED_EPS = 1e-4;

/** One step of a critically damped spring toward `goal` (smooth in position and speed). */
export function smoothDamp(value: number, goal: number, velocity: number, smoothTime: number, dt: number): { value: number; velocity: number } {
  if (dt <= 0) return { value, velocity };
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = value - goal;
  const temp = (velocity + omega * change) * dt;
  let next = goal + (change + temp) * decay;
  let speed = (velocity - omega * temp) * decay;
  // Never overshoot the goal; and within a hair of it, it is there and still (no endless creeping).
  if ((goal - value > 0) === (next > goal) || (Math.abs(next - goal) < SETTLED_EPS && Math.abs(speed) < SETTLED_EPS)) {
    next = goal;
    speed = 0;
  }
  return { value: next, velocity: speed };
}

export interface CameraFrame {
  readonly aspect: number;
  readonly layout: HomeLayout;
  /** The dogs at home this frame (only the follow framing reads them). */
  readonly subjects: readonly FramingSubject[];
  /** Real seconds since the last frame. */
  readonly dt: number;
  readonly reducedMotion: boolean;
  /**
   * Hold the framing where it is (a toy the player tossed is in the air, or waits to be tossed): the
   * toss was judged in this view (sim/tossPath), so the camera neither eases nor re-aims until it is
   * down. A new screen shape still cuts to its framing.
   */
  readonly hold?: boolean;
}

export interface CameraDirector {
  readonly mode: CameraMode;
  /** A new framing eases in from where the camera is (under reduced motion it cuts straight to it). */
  setMode(mode: CameraMode): void;
  /** The next frame jumps straight to its framing (first frame, resize, fold, rotation). */
  snap(): void;
  step(frame: CameraFrame): CameraFit;
  /** Where the camera is between close and wide now. */
  readonly framing: Framing;
  /** The framing it is easing toward (null before the first frame). */
  readonly goal: Framing | null;
}

/**
 * Keeps the camera's place between close and wide (zoom) and its slide (pan), and eases both
 * toward the chosen framing. Wide and close are fixed goals; follow's goal moves with the dogs,
 * lazily: only when a dog steps out of the comfort rectangle, or the view could come nearer or
 * re-centre for a few seconds running, and then it aims with room to spare. Under reduced motion
 * the camera never eases: follow holds the framing that fits the whole floor, and any change of
 * framing is a cut.
 */
export function createCameraDirector(initial: CameraMode, options: FollowOptions = FOLLOW): CameraDirector {
  let mode = initial;
  let snapNext = true;
  let zoom = { value: 1, velocity: 0 };
  let pan = { value: 0, velocity: 0 };
  let goal: Framing | null = null;
  let closerFor = 0;
  let offCentreFor = 0;
  let wasReduced: boolean | null = null;
  const fixedGoal = (m: CameraMode): Framing => ({ zoom: m === 'wide' ? 1 : 0, pan: 0 });
  // The two fixed framings depend only on the screen's shape and the room: fitted once per shape.
  let fitted: { aspect: number; layout: HomeLayout; close: CameraFit; wide: CameraFit; room: Framing } | null = null;
  const fitsFor = (aspect: number, layout: HomeLayout): { close: CameraFit; wide: CameraFit; room: Framing } => {
    if (!fitted || fitted.aspect !== aspect || fitted.layout !== layout) {
      const close = fitCloseCamera(aspect, layout);
      const wide = fitHomeCamera(aspect, layout);
      fitted = { aspect, layout, close, wide, room: roomFraming(close, wide, aspect, layout, options) };
    }
    return fitted;
  };

  return {
    get mode() {
      return mode;
    },
    get framing() {
      return { zoom: zoom.value, pan: pan.value };
    },
    get goal() {
      return goal;
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      goal = null;
    },
    snap() {
      snapNext = true;
    },
    step(frame) {
      const a = safeAspect(frame.aspect);
      const { close, wide, room } = fitsFor(a, frame.layout);
      const dt = Math.min(0.1, Math.max(0, frame.dt));
      const reduced = frame.reducedMotion;
      // Leaving reduced motion, follow aims afresh from where the camera stands.
      if (wasReduced === true && !reduced) goal = null;
      wasReduced = reduced;
      const points = frame.subjects.flatMap(subjectPoints);
      if (frame.hold && !snapNext && !reduced && goal) {
        // Held for a toss: exactly where it is, still.
        zoom = { value: zoom.value, velocity: 0 };
        pan = { value: pan.value, velocity: 0 };
        closerFor = 0;
        offCentreFor = 0;
        const held = blendFit(close, wide, zoom.value);
        const heldLimit = panLimit(held, a, frame.layout);
        if (Math.abs(pan.value) > heldLimit) pan = { value: clamp(pan.value, -heldLimit, heldLimit), velocity: 0 };
        return shift(held, pan.value);
      }
      if (mode !== 'follow') {
        goal = fixedGoal(mode);
      } else if (reduced) {
        goal = room;
      } else {
        const needed = followFraming(close, wide, a, frame.layout, frame.subjects, options);
        if (!goal || snapNext) {
          goal = needed;
        } else {
          const held = shift(blendFit(close, wide, goal.zoom), goal.pan);
          closerFor = needed.zoom < goal.zoom - options.closerBy ? closerFor + dt : 0;
          offCentreFor = Math.abs(needed.pan - goal.pan) > options.recentreBy ? offCentreFor + dt : 0;
          const differs = Math.abs(needed.zoom - goal.zoom) > options.reaimZoom || Math.abs(needed.pan - goal.pan) > options.reaimPan;
          const nearEdge = !inside(held, a, points, options.comfort) && differs;
          if (!inside(held, a, points, options.safe) || nearEdge || closerFor >= options.closerAfter || offCentreFor >= options.recentreAfter) {
            goal = needed;
            closerFor = 0;
            offCentreFor = 0;
          }
        }
      }
      if (snapNext || reduced) {
        // A cut: the first frame, a new screen shape, or any change at all under reduced motion.
        zoom = { value: goal.zoom, velocity: 0 };
        pan = { value: goal.pan, velocity: 0 };
        // Following no one yet (the dogs are not placed): keep the snap for the first frame with dogs.
        snapNext = mode === 'follow' && !reduced && frame.subjects.length === 0;
      } else {
        // A dog already past the safe edge: catch up a little faster (still smoothly).
        const now = shift(blendFit(close, wide, zoom.value), pan.value);
        const pace = mode === 'follow' && points.length > 0 && !inside(now, a, points, options.safe) ? 1 / options.hurry : 1;
        zoom = smoothDamp(zoom.value, goal.zoom, zoom.velocity, options.zoomTime * pace, dt);
        pan = smoothDamp(pan.value, goal.pan, pan.velocity, options.panTime * pace, dt);
      }
      // The slide allowed shrinks as the view widens: the frame never runs past the room's corners.
      const base = blendFit(close, wide, zoom.value);
      const limit = panLimit(base, a, frame.layout);
      if (Math.abs(pan.value) > limit) pan = { value: clamp(pan.value, -limit, limit), velocity: 0 };
      return shift(base, pan.value);
    },
  };
}
