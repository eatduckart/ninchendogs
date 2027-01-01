/** G20. A closer view alongside Follow. It never changes the room framing used for a toss. */
import type { DogId, HeadReach } from '../../dogs/types';
import type { CameraFit, CameraHud, FramingSubject, Vec3 } from './camera';
import type { HomeLayout } from './layout';
import { FOOTPRINT_GAP_M } from '../../sim/footprint';
import { viewerPoint } from '../../sim/plan';
import { topOf } from '../../sim/tossPath';

const DEG = Math.PI / 180;
const DISTANCE = 1.65;
// Leave horizontal room for a sideways stroll even on the tallest cover screen.
const HEIGHT_SHARE = 0.555;
const MAX_SPEED = 4.8; // metres per second, including Follow's motion
// How long the aim takes to close most of what is left, on the way and once alongside.
const AIM_TRAVEL_S = 0.1, AIM_CLOSE_S = 0.008;

export interface CloseUpSubject extends FramingSubject {
  readonly heading?: number;
  readonly reach?: HeadReach;
}

const USUAL_ANGLE = 22 * DEG;

// Look over a companion in the foreground. Use the floor gap between the two
// footprints and the nearer back (about 85% of standing height). Ease in from the
// sides so walking across the sightline never flips the view from left to right.
function angleToFeet(dog: CloseUpSubject, turn: number, subjects: readonly FramingSubject[]): number {
  let angle = USUAL_ANGLE;
  const front = dog.radius ?? dog.height / 2;
  const sin = Math.sin(turn), cos = Math.cos(turn);
  for (const other of subjects) {
    const dx = other.x - dog.x, dz = other.z - dog.z;
    const along = dx * sin + dz * cos;
    const side = Math.abs(dx * cos - dz * sin);
    const radius = other.radius ?? other.height / 2;
    const width = front + radius;
    if (along <= 0 || radius <= 0 || along >= DISTANCE + radius || side >= width) continue;

    // Full clearance within half a radius of the line. Taper at either end too.
    const weight = Math.min(1, along / width, (width - side) / (width - radius / 2), (DISTANCE + radius - along) / radius);
    const over = Math.atan2(other.y + 0.85 * other.height - dog.y, Math.max(0, along - width));
    const lift = Math.min(30 * DEG, over) - USUAL_ANGLE;
    angle = Math.max(angle, USUAL_ANGLE + lift * weight * weight * (3 - 2 * weight));
  }
  return angle;
}

function playerDirection(dog: FramingSubject, layout: HomeLayout): number {
  const viewer = viewerPoint(layout);
  return Math.atan2(viewer.x - dog.x, viewer.z - dog.z);
}

/**
 * The furthest round the camera goes for a companion. Any further and it shows the side of the head the
 * player is stroking; from here it looks over the companion's back instead (closeUpFit).
 */
const MOST_ASIDE = 50 * DEG;

// At each end of a head capsule (including the low muzzle itself), find
// the two lines tangent to it and the nearer dog's outline. Across a small
// gap the head can project well past the line joining the centres.
function clearWay(
  dog: CloseUpSubject, layout: HomeLayout, subjects: readonly CloseUpSubject[], previous = 0,
): number {
  if (!dog.reach || dog.heading === undefined) return 0;
  const turn = playerDirection(dog, layout);
  const { halfWidthM, reachM, lowReachM } = dog.reach;
  const yaw = dog.heading - turn;
  let left = 0, right = 0;
  for (const other of subjects) {
    if (!other.reach || other.heading === undefined) continue;
    const dx = other.x - dog.x, dz = other.z - dog.z;
    const depth = dx * Math.sin(turn) + dz * Math.cos(turn);
    const rear = other.height / 2;
    if (depth <= 0 || depth - rear >= DISTANCE) continue;
    // A greeting can rise through the line from a low face at a quarter
    // height, even at the steepest permitted angle. Allow for it from entry.
    const above = dog.y + dog.height / 4 + Math.tan(30 * DEG) * (depth - rear - lowReachM);
    if (above >= topOf(other.y, other.height, true)) continue;

    const side = dx * Math.cos(turn) - dz * Math.sin(turn);
    const width = other.reach.halfWidthM;
    if (Math.abs(side) >= lowReachM + Math.max(rear, other.reach.reachM) + FOOTPRINT_GAP_M) continue;
    const facing = other.heading - turn;
    const across = Math.atan2(side, depth);
    // Seen broadside, the back reaches half a standing height from the
    // centre. Project that extra width before choosing the shorter way.
    const outline = width + Math.abs(Math.sin(facing)) * Math.max(0, rear - width);
    const halfAngle = Math.asin(Math.min(1, (halfWidthM + outline + FOOTPRINT_GAP_M) / Math.hypot(side, depth)));
    let low = across - halfAngle, high = across + halfAngle;
    for (const nose of [0, reachM - halfWidthM, lowReachM]) {
      // Allow the same half gap at each coat as the head-space checks.
      const radius = (nose === lowReachM ? 0 : halfWidthM) + FOOTPRINT_GAP_M / 2;
      for (const end of [width - rear, other.reach.reachM - width]) {
        const x = side + end * Math.sin(facing) - nose * Math.sin(yaw);
        const z = depth + end * Math.cos(facing) - nose * Math.cos(yaw);
        if (z <= 0) continue;
        const angle = Math.atan2(x, z);
        const spread = Math.asin(Math.min(1, (radius + width + FOOTPRINT_GAP_M / 2) / Math.hypot(x, z)));
        // The tangent passes the head at its edge. Intersect that line with
        // the camera's arc about the feet to get the actual angle to travel.
        const l = angle - spread, r = angle + spread;
        low = Math.min(low, l + Math.asin((nose * Math.sin(yaw - l) + radius) / DISTANCE));
        high = Math.max(high, r + Math.asin((nose * Math.sin(yaw - r) - radius) / DISTANCE));
      }
    }
    if (low >= 0 || high <= 0) continue;
    left = Math.min(left, low);
    right = Math.max(right, high);
  }
  if (!left && !right) return 0;

  // Keep the nearer tangent that fits, without flipping on a crossing.
  const wall = layout.roomHalfWidth - 0.01;
  const front = Math.acos(0.01 / DISTANCE);
  const low = Math.max(-front, -front - turn, Math.asin(Math.max(-1, (-wall - dog.x) / DISTANCE)) - turn);
  const high = Math.min(front, front - turn, Math.asin(Math.min(1, (wall - dog.x) / DISTANCE)) - turn);
  // A way round further than the camera goes ends behind the companion. With a clear one on the other side, take that.
  const over = previous ? 1.1 * MOST_ASIDE : MOST_ASIDE;
  if (right > over && -left <= MOST_ASIDE && left >= low) return left;
  if (-left > over && right <= MOST_ASIDE && right <= high) return right;
  // Once on an arc, follow the same side along the wall instead of flipping.
  if (previous < 0) return Math.max(left, -front, -front - turn);
  if (previous > 0) return Math.min(right, front, front - turn);
  const preferLeft = -left < right || (-left === right && dog.x >= 0);
  if (left >= low && (preferLeft || right > high)) return left;
  if (right <= high) return right;
  return left - low >= high - right ? low : high;
}

/** Changing sides, the camera turns back for a way this short on the side it comes from, never for a degree or two at the limit. */
const TURN_BACK = 0.96 * MOST_ASIDE;

const stepAside = (...at: Parameters<typeof clearWay>): number => Math.max(-MOST_ASIDE, Math.min(MOST_ASIDE, clearWay(...at)));

/** How far from the middle of the picture a low head may be, so both its ears fit the narrowest screen. */
const HEAD_SLACK_M = 0.02;

interface SideStep {
  readonly angle: number;
  readonly rate: number;
}

// Intersect the sightline with the side wall if the arc no longer fits.
// Blend across the corner over the stopping distance of the sideways pan.
// At rest this leaves the full radius wherever the chosen angle allows it.
function roomForArc(x: number, layout: HomeLayout, turn: number, rate: number): number {
  const sin = Math.sin(turn);
  const room = layout.roomHalfWidth - 0.01 - Math.sign(sin) * x;
  const across = DISTANCE * Math.abs(sin);
  const speed = rate * DISTANCE * Math.cos(turn);
  const ease = Math.min(room / 2, speed * speed / 12);
  if (across <= room - ease) return DISTANCE;
  if (across >= room + ease) return room / Math.abs(sin);
  const excess = (across - room + ease) ** 2 / (4 * ease);
  return (across - excess) / Math.abs(sin);
}

/** Keep a visit on the player's side of the subject and inside the walls. */
export function closeUpFit(
  dog: CloseUpSubject, layout: HomeLayout, hud?: CameraHud, headAt?: Vec3, subjects: readonly CloseUpSubject[] = [],
  step?: SideStep,
): CameraFit {
  const aside = step?.angle ?? stepAside(dog, layout, subjects);
  const turn = playerDirection(dog, layout) + aside;
  // A clear side view need not look down over a back. Come to face level
  // gradually, keeping the ordinary distance and standing scale.
  const lower = Math.min(1, Math.abs(aside) / (15 * DEG));
  const level = USUAL_ANGLE - 5 * DEG * lower * lower * (3 - 2 * lower);
  // As far round as it goes, it rises to look over a companion still in the way.
  const over = Math.max(0, Math.min(1, Math.abs(aside) / (0.2 * MOST_ASIDE) - 4));
  const feet = aside ? level + Math.max(0, angleToFeet(dog, turn, subjects) - USUAL_ANGLE) * over * over * (3 - 2 * over) : angleToFeet(dog, turn, subjects);
  const base = aside ? level : USUAL_ANGLE;
  const range = aside ? roomForArc(dog.x, layout, turn, step?.rate ?? 0) : DISTANCE;
  const span = base - Math.atan2(range * Math.tan(base) - dog.height, range);
  const head = feet - span;
  const distance = feet === base ? range : dog.height / (Math.tan(feet) - Math.tan(head));
  const position = {
    x: dog.x + distance * Math.sin(turn),
    y: dog.y + distance * Math.tan(feet),
    z: dog.z + distance * Math.cos(turn),
  };

  // Size the lens and tilt to the centre of the free space, including safe areas.
  const top = hud && hud.heightPx > 0 ? hud.topPx / hud.heightPx : 0;
  const bottom = hud && hud.heightPx > 0 ? hud.bottomPx / hud.heightPx : 0;
  const free = Math.max(0.2, 1 - top - bottom);
  const heading = (dog.heading ?? turn) - turn;
  // Move a third of the way (in scale) toward equal pixels per metre.
  // The full change would crop the ears on the narrowest cover screen.
  // Keep the original width as a sideways muzzle takes up more room.
  const relativeHeight = Math.max(1, dog.height / 0.375);
  const closer = Math.min(0.64, HEIGHT_SHARE * Math.cbrt(relativeHeight));
  const share = HEIGHT_SHARE + (closer - HEIGHT_SHARE) * Math.cos(heading) ** 4;
  const lens = Math.tan(span / 2) / (share * free);
  let pitch = (feet + head) / 2 + Math.atan((bottom - top) * lens);
  // Keep the same allowance for a head turning back ahead of the body at
  // either scale. The low muzzle can still pull the aim across as needed.
  const reach = dog.reach?.lowReachM ?? 0;
  const across = reach * Math.sin(heading);
  // In perspective the lowered muzzle can project further out. Keep it within
  // half its widest arc, with a small margin for easing. Only the aim turns.
  const spread = Math.atan2(Math.abs(across), distance - reach * Math.cos(heading));
  const allowance = 0.495 * Math.asin(reach / distance);
  const lead = Math.abs(across) / (2 * relativeHeight);
  let side = Math.sign(across) * Math.max(lead, distance * Math.tan(spread - allowance));
  if (headAt && headAt.y < dog.y + dog.height) {
    // Lying across the view or nosing the floor, the head is out to one side, lower and nearer than the
    // standing reach says. Bring the aim within HEAD_SLACK_M of its actual ray as it comes down.
    const dx = headAt.x - dog.x, dz = headAt.z - dog.z;
    const depth = distance - dx * Math.sin(turn) - dz * Math.cos(turn);
    const ray = (dx * Math.cos(turn) - dz * Math.sin(turn)) * distance / depth;
    const near = Math.max(ray - HEAD_SLACK_M, Math.min(ray + HEAD_SLACK_M, side));
    const low = Math.min(1, 6 * (1 - (headAt.y - dog.y) / dog.height));
    side += (near - side) * low * low * (3 - 2 * low);
  }
  if (headAt && headAt.y > dog.y + dog.height) {
    // In a tall greeting the head moves back over the feet. Ease the aim from
    // the standing reach to the head's actual ray as it rises by a quarter height.
    const dx = headAt.x - dog.x, dz = headAt.z - dog.z;
    const depth = distance - dx * Math.sin(turn) - dz * Math.cos(turn);
    const offset = dx * Math.cos(turn) - dz * Math.sin(turn);
    const lift = Math.min(1, 4 * ((headAt.y - dog.y) / dog.height - 1));
    side += (offset * distance / depth - side) * lift * lift * (3 - 2 * lift);

    // Leave a quarter standing height above the head bone for the crown and
    // coat. The opposite edge must still leave space under the feet.
    const crown = Math.atan2(position.y - headAt.y - dog.height / 4, Math.hypot(depth, offset));
    const high = crown + Math.atan((1 - 2 * top) * lens);
    const low = feet - Math.atan((1 - 2 * bottom - 0.04 * free) * lens);
    pitch = Math.max(low, Math.min(pitch, high));
  }
  const target = {
    x: dog.x + side * Math.cos(turn),
    y: position.y - Math.tan(pitch) * Math.hypot(distance, side),
    z: dog.z - side * Math.sin(turn),
  };
  return { position, target, pitch, fov: 2 * Math.atan(lens) };
}

const zero: Vec3 = { x: 0, y: 0, z: 0 };
const difference = (to: Vec3, from: Vec3): Vec3 => ({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z });
const length = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);
const advance = (p: Vec3, v: Vec3, t: number): Vec3 => ({ x: p.x + t * v.x, y: p.y + t * v.y, z: p.z + t * v.z });

function aimed(position: Vec3, target: Vec3, fov: number): CameraFit {
  const pitch = Math.atan2(position.y - target.y, Math.hypot(position.x - target.x, position.z - target.z));
  return { position, target, pitch, fov };
}

// A late draw can leave the camera a little farther away while its speed
// catches up. Keep the same span at the subject without moving the camera.
function trackingFov(position: Vec3, goal: CameraFit): number {
  const range = length(difference(goal.target, goal.position));
  const actual = length(difference(goal.target, position));
  return actual > range ? 2 * Math.atan(Math.tan(goal.fov / 2) * range / actual) : goal.fov;
}

// Follow aims straight into the room. Bring its target onto the same plane as
// the close view before blending, so the lens turns around the subject.
function roomTarget(room: CameraFit, z: number): Vec3 {
  const { position, pitch } = room;
  return { x: position.x, y: position.y - (position.z - z) * Math.tan(pitch), z };
}

/** Follow continues behind this layer. A toss waits until the drawn view is its own again. */
export function createCloseUpCamera() {
  let shown: CameraFit | undefined;
  let lastFollow: CameraFit | undefined;
  let lastClose: CameraFit | null = null;
  let lastSubject: DogId | undefined;
  let wasReduced = false;
  let velocity = zero;
  let busy = false;
  let settled = false;
  let aimWeight = 0;
  let aimTime = AIM_TRAVEL_S;
  let aside = 0, turnRate = 0;
  /** The way last chosen past a companion. */
  let chosen = 0;
  return {
    get busy() { return busy; },
    get sideStep(): SideStep { return { angle: aside, rate: turnRate }; },
    // Travel on an arc so the distance does not shorten through a crossing.
    // Even in reduced motion only entry or a change of subject can cut.
    visit(dog: CloseUpSubject & { readonly id?: DogId }, layout: HomeLayout, hud: CameraHud | undefined,
      subjects: readonly CloseUpSubject[], dt: number): CameraFit {
      const entering = !lastClose || lastSubject !== dog.id;
      let goal = stepAside(dog, layout, subjects, entering ? 0 : chosen || aside);
      if (!entering && chosen * aside < 0) {
        // On its way over to the other side it goes on, unless the side it comes from has become clearly the better one.
        const back = stepAside(dog, layout, subjects, aside);
        if (back * aside >= 0 && Math.abs(back) < TURN_BACK) goal = back;
      }
      chosen = goal;
      if (entering || (Math.abs(goal - aside) < 0.0001 && Math.abs(turnRate) < 0.001)) {
        aside = goal;
        turnRate = 0;
      } else if (dt > 0) {
        const arc = Math.abs(goal - aside);
        const wanted = Math.sign(goal - aside) * Math.min(1.5, arc / 0.065, Math.sqrt(5.6 * arc));
        turnRate += Math.max(-4 * dt, Math.min(4 * dt, wanted - turnRate));
        aside += turnRate * dt;
      }
      return closeUpFit(dog, layout, hud, undefined, subjects, { angle: aside, rate: turnRate });
    },
    // The actors need this frame's camera position to pose. Once they have,
    // finish just the aim with the same ease, keeping it for the next step or Back.
    followHead(close: CameraFit): CameraFit | undefined {
      if (!shown || !lastClose || !aimWeight) return;
      const correction = difference(close.target, lastClose.target);
      const target = advance(shown.target, correction, aimWeight);
      aimWeight = 0;
      return shown = aimed(shown.position, target, shown.fov);
    },
    step(room: CameraFit, close: CameraFit | null, dt: number, reducedMotion: boolean, subject?: DogId): CameraFit {
      // Cut on entering, switching subjects or going Back. Between cuts even
      // reduced motion needs the velocity bound when the subject turns.
      const cut = reducedMotion && (!wasReduced || !close || !lastClose || subject !== lastSubject);
      if (!close || subject !== lastSubject) settled = false;
      lastSubject = subject;
      wasReduced = reducedMotion;
      aimWeight = cut ? 1 : 0;
      const goal = close ?? room;
      const prior = close ? lastClose : lastFollow;
      lastClose = close;
      lastFollow = room;
      if (cut || (!close && !busy)) {
        // Inherit Follow's pace, never the displacement of its first placement or a refit.
        const pace = shown && dt > 0 ? advance(zero, difference(room.position, shown.position), 1 / dt) : zero;
        velocity = !reducedMotion && length(difference(pace, velocity)) < 0.25 ? pace : zero;
        busy = !!close;
        settled = !!close;
        aimTime = close ? AIM_CLOSE_S : AIM_TRAVEL_S;
        return shown = goal;
      }
      shown ??= room;
      if (!busy && close) shown = { ...shown, target: roomTarget(shown, close.target.z) };
      busy = true;
      if (dt <= 0) return shown;

      // Match the subject's motion while close, then Follow's pan on return.
      // Ease the distance still to travel. A refit is not a velocity.
      const moving = prior && length(difference(goal.position, prior.position)) < MAX_SPEED * dt;
      const from = moving ? prior : goal;
      const pace = advance(zero, difference(goal.position, from.position), 1 / dt);
      const delta = difference(from.position, shown.position);
      const distance = length(delta);
      // Bound the whole velocity vector, including on a turn, a fold and a quick Back.
      const accel = Math.min(12, 0.22 / dt);
      const speed = Math.min(MAX_SPEED - length(pace), distance / 0.08, Math.sqrt(1.3 * accel * distance));
      const wanted = distance ? advance(pace, delta, speed / distance) : pace;
      const change = difference(wanted, velocity);
      velocity = advance(velocity, change, Math.min(1, accel * dt / Math.max(1e-9, length(change))));
      const position = advance(shown.position, velocity, dt);
      const relativeSpeed = length(difference(velocity, pace));
      const arrived = distance < Math.min(1e-4, 0.01 * dt) && relativeSpeed < 0.002;
      if (reducedMotion) {
        aimWeight = 1;
        // End an eased side step exactly on a stationary goal. Keep a moving
        // subject on the same integrated path between cuts.
        if (arrived && length(pace) === 0) {
          velocity = pace;
          return shown = goal;
        }
        return shown = aimed(position, goal.target, trackingFov(position, goal));
      }

      // Travel with the camera, but never finish the whole turn in one frame when
      // reversing near the goal. A change of insets alone still eases the lens.
      const target = close?.target ?? roomTarget(room, shown.target.z);
      const priorTarget = close?.target ?? roomTarget(from, shown.target.z);
      const travel = distance < 0.001 ? 1 : relativeSpeed * dt / distance;
      const remaining = Math.max(1 - travel, Math.exp(-dt / AIM_TRAVEL_S));
      // Once in close, follow a turn promptly enough to keep the muzzle on screen.
      // A changing lens during that turn must not send us back to the entry ease.
      const tracking = close && distance < 0.15 && (settled || Math.abs(shown.fov - goal.fov) < 0.01);
      // Shortening the time by half of each step slows the last of the turn evenly to a stop,
      // where a switch straight to the quick ease would finish it in one picture.
      aimTime = tracking ? Math.max(AIM_CLOSE_S, aimTime - dt / 2) : AIM_TRAVEL_S;
      const retain = tracking ? Math.exp(-dt / aimTime) : remaining;
      aimWeight = 1 - retain;
      const aim = advance(target, difference(shown.target, priorTarget), retain);
      let fov = goal.fov + remaining * (shown.fov - (close ? goal.fov : from.fov));
      // Once alongside, track both a turn and a change of elevation. Bound
      // the lens change to one radian per second even on a late draw.
      if (tracking && distance < 0.001) settled = true;
      if (tracking && settled) {
        const held = trackingFov(position, goal);
        fov = shown.fov + Math.max(-dt, Math.min(dt, held - shown.fov));
      }
      if (arrived && length(difference(aim, target)) < 1e-4 && Math.abs(fov - goal.fov) < 1e-4) {
        velocity = pace;
        busy = !!close;
        aimWeight = 1;
        return shown = goal;
      }
      return shown = aimed(position, aim, fov);
    },
  };
}
