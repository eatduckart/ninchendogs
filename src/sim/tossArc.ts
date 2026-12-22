/**
 * The arc a tossed toy follows, from the player's hand to where it lands: one formula, read by the
 * sim to keep the toy clear of every dog (tossPath.ts) and by the engine to draw it (homeScene), so
 * the toy is drawn exactly where the sim checked it would be. Pure; no state.
 *
 * Over the floor the toy travels in a straight line at an even pace. Its height above where it will
 * rest starts at the hand's height and comes down to nothing as it lands, with a rise on top that is
 * largest halfway (a parabola):
 *
 *   lift(u) = height · (1 − u) + 4 · arc · u · (1 − u),   u the share of the flight flown.
 *
 * It turns over once, high in the air, and not at all near the floor, so the end of a flight never
 * reads as a toy rolling along the rug.
 */
import { clamp } from './math';
import type { ToyFlight, ToyState, Vec2 } from './types';

/** The parts of a flight its shape depends on (not its timing). */
export type ArcShape = Pick<ToyFlight, 'from' | 'to' | 'height' | 'arc'>;

/** The toy turns over once between these shares of the flight, easing in and out. */
export const SPIN_FROM = 0.1;
export const SPIN_TO = 0.65;

const STEADY_PULL = 4; // metres per second squared

/**
 * Seconds for a toss of `span` metres. G24 optionally times it by the selected arc's rise
 * above the straight line. A constant downward pull gives arc = g × seconds² / 8 even with
 * different start and end heights. Bound very short hops and high lobs for a gentle pace.
 */
export const flightSeconds = (span: number, steadyArc?: number): number =>
  steadyArc === undefined
    ? 0.4 + 0.22 * Math.max(0, span)
    : clamp(Math.sqrt(8 * Math.max(0, steadyArc) / STEADY_PULL), 0.45, 1.1);
/** How long a toy takes to roll `span` metres along the floor back to the player's hand, in seconds. */
export const rollSeconds = (span: number): number => 0.2 + Math.max(0, span) / 3;

/** Where a toy will come to rest: where its toss lands (after any roll back to the hand first), or where it lies. */
export const restsAt = (toy: Pick<ToyState, 'pos' | 'inFlight' | 'then'>): Vec2 => toy.then?.to ?? toy.inFlight?.to ?? toy.pos;

/** Whether a flight goes along the floor (nosed aside, rolled back or in): it eases to a stop and never turns over. */
export const alongFloor = (f: Pick<ToyFlight, 'motion'>): boolean => f.motion === 'roll' || f.motion === 'slide';

/**
 * The share of the flight flown at sim time `t`, 0..1: even through the air, and easing out to a stop
 * along the floor (alongFloor). The sim and the engine both read it, so the toy is drawn where the sim has it.
 */
export const flightShare = (f: Pick<ToyFlight, 'startedAt' | 'duration' | 'motion'>, t: number): number => {
  const u = f.duration > 0 ? clamp((t - f.startedAt) / f.duration, 0, 1) : 1;
  return alongFloor(f) ? 1 - (1 - u) * (1 - u) : u;
};

/** Height above where the toy will rest, `u` of the way through the flight. */
export const arcLift = (f: Pick<ToyFlight, 'height' | 'arc'>, u: number): number =>
  f.height * (1 - u) + 4 * f.arc * u * (1 - u);

/** The point on the floor under the toy, `u` of the way through the flight. */
export const arcFloorPoint = (f: Pick<ToyFlight, 'from' | 'to'>, u: number): Vec2 =>
  ({ x: f.from.x + (f.to.x - f.from.x) * u, z: f.from.z + (f.to.z - f.from.z) * u });

/** How far the toy has turned over about its long axis (radians), `u` of the way through the flight. */
export function arcSpin(u: number): number {
  const s = clamp((u - SPIN_FROM) / (SPIN_TO - SPIN_FROM), 0, 1);
  return 2 * Math.PI * s * s * (3 - 2 * s);
}

export interface FlightPoint {
  readonly x: number;
  readonly z: number;
  /** Height above where the toy will rest (m). */
  readonly lift: number;
  /** Turn about its long axis (radians): once over high in a toss, never along the floor. */
  readonly spin: number;
  /** Share of the flight flown, 0..1. */
  readonly progress: number;
}

/** Where a toy in the air is at sim time `t`. */
export function flightPoint(f: ToyFlight, t: number): FlightPoint {
  const u = flightShare(f, t);
  const at = arcFloorPoint(f, u);
  return { x: at.x, z: at.z, lift: arcLift(f, u), spin: alongFloor(f) ? 0 : arcSpin(u), progress: u };
}

/**
 * The parts of the flight (as [from, to] shares, in order) where the toy is lower than `level`
 * metres above where it will rest. The arc is highest in one stretch and lower either side, so
 * these are at most a stretch at the start and one at the end (always, since it lands).
 */
export function lowSpans(f: Pick<ToyFlight, 'height' | 'arc'>, level: number): Array<readonly [number, number]> {
  const h = f.height, a = Math.max(0, f.arc);
  // lift(u) - level = -4a u² + (4a - h) u + (h - level)
  let high: readonly [number, number] | null;
  if (a < 1e-9) {
    // A straight line down from the hand: high only while above `level`.
    high = h > level ? [0, 1 - level / h] : null;
  } else {
    const b = 4 * a - h, disc = b * b + 16 * a * (h - level);
    if (disc < 0) high = null;
    else {
      const root = Math.sqrt(disc);
      high = [(b - root) / (8 * a), (b + root) / (8 * a)];
    }
  }
  if (!high || high[0] >= 1 || high[1] <= 0 || high[1] <= high[0]) return [[0, 1]];
  const spans: Array<readonly [number, number]> = [];
  if (high[0] > 0) spans.push([0, high[0]]);
  if (high[1] < 1) spans.push([high[1], 1]);
  return spans;
}
