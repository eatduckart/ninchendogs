/** G20. A closer view alongside Follow. It never changes the room framing used for a toss. */
import type { DogId, HeadReach } from '../../dogs/types';
import type { CameraFit, CameraHud, FramingSubject, Vec3 } from './camera';
import type { HomeLayout } from './layout';
import { viewerPoint } from '../../sim/plan';

const DEG = Math.PI / 180;
const DISTANCE = 1.65;
// Leave horizontal room for a sideways stroll even on the tallest cover screen.
const HEIGHT_SHARE = 0.555;
const MAX_SPEED = 4.8; // metres per second, including Follow's motion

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

/** Stay between the subject and the point it turns to during a stroke, inside the walls. */
export function closeUpFit(
  dog: CloseUpSubject, layout: HomeLayout, hud?: CameraHud, headAt?: Vec3, subjects: readonly FramingSubject[] = [],
): CameraFit {
  const viewer = viewerPoint(layout);
  const turn = Math.atan2(viewer.x - dog.x, viewer.z - dog.z);
  const feet = angleToFeet(dog, turn, subjects);
  // As the view rises, come a little nearer on the same line. Keep the angle
  // between the rays to the crown and the floor constant, so the lens stays still.
  const span = USUAL_ANGLE - Math.atan2(DISTANCE * Math.tan(USUAL_ANGLE) - dog.height, DISTANCE);
  const head = feet - span;
  const distance = feet === USUAL_ANGLE ? DISTANCE : dog.height / (Math.tan(feet) - Math.tan(head));
  const position = {
    x: dog.x + distance * Math.sin(turn),
    y: dog.y + distance * Math.tan(feet),
    z: dog.z + distance * Math.cos(turn),
  };

  // Size the lens and tilt to the centre of the free space, including safe areas.
  const top = hud && hud.heightPx > 0 ? hud.topPx / hud.heightPx : 0;
  const bottom = hud && hud.heightPx > 0 ? hud.bottomPx / hud.heightPx : 0;
  const free = Math.max(0.2, 1 - top - bottom);
  const lens = Math.tan(span / 2) / (HEIGHT_SHARE * free);
  let pitch = (feet + head) / 2 + Math.atan((bottom - top) * lens);
  // Aim halfway along the horizontal reach. This leaves room on the near side
  // when the gaze returns to the player before the body finishes turning.
  const heading = (dog.heading ?? turn) - turn;
  const reach = dog.reach?.lowReachM ?? 0;
  const across = reach * Math.sin(heading);
  // In perspective the lowered muzzle can project further out. Keep it within
  // half its widest arc, with a small margin for easing. Only the aim turns.
  const spread = Math.atan2(Math.abs(across), distance - reach * Math.cos(heading));
  const allowance = 0.495 * Math.asin(reach / distance);
  let side = Math.sign(across) * Math.max(Math.abs(across) / 2, distance * Math.tan(spread - allowance));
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
  return {
    get busy() { return busy; },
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
      if (reducedMotion) {
        aimWeight = 1;
        return shown = aimed(position, goal.target, trackingFov(position, goal));
      }

      // Travel with the camera, but never finish the whole turn in one frame when
      // reversing near the goal. A change of insets alone still eases the lens.
      const target = close?.target ?? roomTarget(room, shown.target.z);
      const priorTarget = close?.target ?? roomTarget(from, shown.target.z);
      const relativeSpeed = length(difference(velocity, pace));
      const travel = distance < 0.001 ? 1 : relativeSpeed * dt / distance;
      const remaining = Math.max(1 - travel, Math.exp(-dt / 0.1));
      // Once in close, follow a turn promptly enough to keep the muzzle on screen.
      // Entry, Back and the lens keep the slower ease through the room.
      const tracking = close && distance < 0.15 && Math.abs(shown.fov - goal.fov) < 0.01;
      const retain = tracking ? Math.exp(-dt / 0.008) : remaining;
      aimWeight = 1 - retain;
      const aim = advance(target, difference(shown.target, priorTarget), retain);
      let fov = goal.fov + remaining * (shown.fov - (close ? goal.fov : from.fov));
      // Leave entry and Back alone. Once alongside, take up the extra range
      // at most one radian per second and ease back on the usual curve.
      if (tracking && distance < 0.001) settled = true;
      if (tracking && settled) {
        const held = trackingFov(position, goal);
        if (held < goal.fov) fov = Math.min(fov, Math.max(shown.fov - dt, held));
      }
      if (distance < 1e-4 && relativeSpeed < 0.002 && length(difference(aim, target)) < 1e-4 && Math.abs(fov - goal.fov) < 1e-4) {
        velocity = pace;
        busy = !!close;
        aimWeight = 1;
        return shown = goal;
      }
      return shown = aimed(position, aim, fov);
    },
  };
}
