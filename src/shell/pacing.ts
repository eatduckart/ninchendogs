/**
 * How often the scene is drawn. Pure arithmetic, so the rules are tested without a GPU.
 *
 * Animation frames arrive at the display's rate (120 Hz on some phones), but the simulation steps
 * at 60 Hz, so drawing more often than 60 times a second costs battery and heat for nothing a
 * player can see. When frames stay slow for a few seconds (a phone working hard), drawing eases
 * to 30 a second for as long as the home stays loaded, so each frame has time to finish.
 * Breathing and blinking run on real time, so they keep moving at either rate.
 */

/** Milliseconds between draws at full and at eased cadence. */
export const DRAW_INTERVAL_MS = { full: 1000 / 60, eased: 1000 / 30 } as const;
/** A frame this close to its draw time draws now (display rates rarely divide 60 exactly). */
const SLACK_MS = 2;
/** Draws further apart than this on average count as slow. */
export const SLOW_FRAME_MS = 20;
/** Slow for this long in a row eases the cadence. */
export const SLOW_FOR_MS = 3000;
/** A gap this long is a pause (a hidden tab, a busy main thread once), not a slow GPU. */
const PAUSE_MS = 250;
/** Weight of the newest draw interval in the running average. */
const AVERAGE_WEIGHT = 0.1;

export interface PaceState {
  readonly cadence: 'full' | 'eased';
  /** When the next draw is due; null before the first draw. */
  readonly nextDraw: number | null;
  readonly lastDraw: number | null;
  /** Running average of the time between draws, in ms. */
  readonly averageMs: number;
  /** Since when the average has stayed slow, or null. */
  readonly slowSince: number | null;
}

export const FRESH_PACE: PaceState = { cadence: 'full', nextDraw: null, lastDraw: null, averageMs: DRAW_INTERVAL_MS.full, slowSince: null };

/** Whether to draw on the animation frame at `now`, and the state for the next frame. */
export function pace(state: PaceState, now: number): { readonly draw: boolean; readonly state: PaceState } {
  const interval = DRAW_INTERVAL_MS[state.cadence];
  if (state.nextDraw !== null && now < state.nextDraw - SLACK_MS) return { draw: false, state };
  // Due: the next draw follows on the same grid, unless this frame is already a whole interval late.
  const onGrid = state.nextDraw === null ? now + interval : state.nextDraw + interval;
  const nextDraw = onGrid <= now ? now + interval : onGrid;
  const gap = state.lastDraw === null ? null : now - state.lastDraw;
  if (gap === null || gap > PAUSE_MS) {
    return { draw: true, state: { ...state, nextDraw, lastDraw: now, slowSince: null } };
  }
  const averageMs = state.averageMs + (gap - state.averageMs) * AVERAGE_WEIGHT;
  const slow = state.cadence === 'full' && averageMs > SLOW_FRAME_MS;
  const slowSince = slow ? state.slowSince ?? now : null;
  if (slowSince !== null && now - slowSince >= SLOW_FOR_MS) {
    return { draw: true, state: { cadence: 'eased', nextDraw: now + DRAW_INTERVAL_MS.eased, lastDraw: now, averageMs, slowSince: null } };
  }
  return { draw: true, state: { ...state, nextDraw, lastDraw: now, averageMs, slowSince } };
}
