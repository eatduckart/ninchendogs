/** A small visiting bird has its own visual clock and no effect on care or the simulation. */
import { nextRandom } from '../../sim/rng';
import type { World } from '../../sim/types';
import { projectToScreen, type CameraFit, type CameraHud } from './camera';
import { HOME, type HomeLayout } from './layout';

const NEAR_WINDOW_M = 0.85;
const TRAVEL_SECONDS = 1.5;
const PERCH_SECONDS = 3.6;
export const BIRD_VISIT_SECONDS = 2 * TRAVEL_SECONDS + PERCH_SECONDS;
const CLEAR_SECONDS = 0.8;
/** Both feet are within the outer edge of the existing sill, behind the mullions. */
export const BIRD_PERCH_Z = -0.137;

export interface BirdMoment {
  readonly x: number;
  readonly direction: -1 | 1;
  readonly flying: boolean;
  readonly wingAngle: number;
  /** Horizontal distance further behind the window during flight, clearing the reveal. */
  readonly depthOffset: number;
}

const ease = (t: number): number => {
  const a = Math.min(1, Math.max(0, t));
  return a * a * (3 - 2 * a);
};

/** The bird travels across at the same height, sits for a while, then continues across. */
export function birdMomentAt(seconds: number, direction: -1 | 1, opening = HOME.window): BirdMoment {
  const side = opening.halfWidth + 0.20;
  const departure = TRAVEL_SECONDS + PERCH_SECONDS;
  const flying = seconds < TRAVEL_SECONDS || seconds > departure;
  const x = seconds < TRAVEL_SECONDS ? direction * side * (ease(seconds / TRAVEL_SECONDS) - 1)
    : seconds > departure ? direction * side * ease((seconds - departure) / TRAVEL_SECONDS) : 0;
  const wingAngle = flying ? 1.12 + 0.98 * Math.sin(seconds * 2 * Math.PI * 5.5) : 0;
  const endOfFlight = TRAVEL_SECONDS * 0.2;
  const depthOffset = seconds < TRAVEL_SECONDS ? 0.10 * ease((TRAVEL_SECONDS - seconds) / endOfFlight)
    : seconds > departure ? 0.10 * ease((seconds - departure) / endOfFlight) : 0;
  return { x, direction, flying, wingAngle, depthOffset };
}

/** The perched bird's complete envelope must fit the actual camera framing. */
export function birdPerchVisible(fit: CameraFit, aspect: number, layout: HomeLayout, hud?: CameraHud): boolean {
  const top = hud && hud.heightPx > 0 ? Math.max(0.02, hud.topPx / hud.heightPx) : 0.02;
  const bottom = hud && hud.heightPx > 0 ? Math.min(0.98, 1 - hud.bottomPx / hud.heightPx) : 0.98;
  for (const x of [-0.12, 0.12]) for (const y of [layout.window.sill, layout.window.sill + 0.14]) for (const z of [-0.04, 0.04]) {
    const view = projectToScreen(fit, aspect, { x, y, z: layout.wallZ + BIRD_PERCH_Z + z });
    if (![view.x, view.y, view.depth].every(Number.isFinite) || view.depth <= 0
      || view.x < 0.02 || view.x > 0.98 || view.y < top || view.y > bottom) return false;
  }
  return true;
}

/** A due visit waits for a little clear space. An interrupted visit has a new gap. */
export function createBirdSchedule(seed: number, opening = HOME.window) {
  let rng = seed >>> 0;
  const draw = (): number => {
    const [value, next] = nextRandom(rng);
    rng = next;
    return value;
  };
  const interval = (): number => 150 + draw() * 120;
  let clock = 0;
  let nextVisit = interval();
  let clearFor = 0;
  let active: { readonly start: number; readonly direction: -1 | 1 } | null = null;
  return {
    step(seconds: number, clear: boolean): BirdMoment | null {
      const dt = Math.max(0, seconds);
      clock += dt;
      clearFor = clear ? Math.min(CLEAR_SECONDS, clearFor + dt) : 0;
      if (active && (!clear || clock - active.start >= BIRD_VISIT_SECONDS - 1e-6)) {
        active = null;
        nextVisit = clock + interval();
      }
      if (!active && clock >= nextVisit && clearFor >= CLEAR_SECONDS - 1e-6) {
        active = { start: clock, direction: draw() < 0.5 ? -1 : 1 };
      }
      return active ? birdMomentAt(clock - active.start, active.direction, opening) : null;
    },
    /** A new selection of who is home has a quiet minute, without restarting the clock or seed. */
    settle(): void {
      active = null;
      clearFor = 0;
      nextVisit = Math.max(nextVisit, clock + 60);
    },
  };
}

/** None when a dog is close to or attending toward the window, or while a toss is going on. */
export function clearForBird(world: Pick<World, 'dogs' | 'toys'>, wallZ: number): boolean {
  const dogs = Object.values(world.dogs);
  if (!dogs.length || Object.values(world.toys).some((toy) => toy && (toy.inFlight || toy.asked || toy.then))) return false;
  return dogs.every((dog) => {
    if (dog.pos.z - wallZ < NEAR_WINDOW_M || Math.cos(dog.heading) < 0.10) return false;
    const look = dog.lookAt;
    const target = look && typeof look === 'object' ? ('toy' in look ? world.toys[look.toy]?.pos : look) : null;
    return !target || target.z >= dog.pos.z - 0.05;
  });
}
