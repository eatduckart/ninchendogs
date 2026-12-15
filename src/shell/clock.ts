/**
 * The fixed-step clock between animation frames and the simulation. Pure arithmetic, so the
 * rules are tested: real time is capped per frame, a frame runs only a few steps, and a backlog
 * is dropped rather than caught up. Time away (a hidden tab, a locked phone) therefore never
 * reaches the simulation.
 */
import { SIM_DT } from '../sim/types';

/** The longest stretch of real time one frame may hand the simulation. */
export const MAX_FRAME_MS = 250;
/** Steps one frame may run at normal speed (more only when a dev speed-up asks for it). */
export const MAX_STEPS_PER_FRAME = 5;

export interface ClockTick {
  readonly steps: number;
  /** Sim seconds carried to the next frame, always below one step. */
  readonly carry: number;
  /** 0..1 between the last two sim states, for drawing. */
  readonly alpha: number;
}

/**
 * Adds a frame's real time (ms) to `carry` (sim seconds) and says how many steps to run.
 * `scale` is the dev speed multiplier (1 = normal; never negative).
 */
export function tickClock(carry: number, elapsedMs: number, scale = 1): ClockTick {
  const speed = Number.isFinite(scale) && scale > 0 ? scale : 0;
  const real = Number.isFinite(elapsedMs) ? Math.min(MAX_FRAME_MS, Math.max(0, elapsedMs)) : 0;
  const total = Math.max(0, carry) + (real / 1000) * speed;
  const limit = MAX_STEPS_PER_FRAME * Math.max(1, Math.ceil(speed));
  const wanted = Math.floor(total / SIM_DT + 1e-9);
  const steps = Math.min(wanted, limit);
  // A backlog beyond the limit is dropped, never caught up later.
  const left = steps < wanted ? total % SIM_DT : total - steps * SIM_DT;
  const next = Math.min(Math.max(0, left), SIM_DT * (1 - 1e-9));
  return { steps, carry: next, alpha: next / SIM_DT };
}
