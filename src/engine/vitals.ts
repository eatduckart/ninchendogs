/**
 * Signs of life (guardrail 3): breathing and blinking never stop, whatever else is happening:
 * paused, reduced motion, a new clip loading in, a debug pose. Pure timing here; the dog actor
 * runs it on real time and writes the results to the pack's morph targets.
 */

/** Resting breaths per second before mood, posture and pace adjust it (about 18 a minute). */
export const BREATH_HZ = 0.3;

/** Advances the breath cycle (0..1, wrapping). */
export function stepBreath(phase: number, dt: number, hz: number): number {
  const next = phase + Math.max(0, dt) * Math.max(0, hz);
  return next - Math.floor(next);
}

/**
 * Breath shape for a phase, 0..1: a slightly quicker rise than fall and no hard edge, so the
 * chest reads as soft and continuous even at low frame rates.
 */
export function breathValue(phase: number): number {
  const p = phase - Math.floor(phase);
  const eased = p < 0.42 ? (p / 0.42) * 0.5 : 0.5 + ((p - 0.42) / 0.58) * 0.5;
  return 0.5 - 0.5 * Math.cos(eased * 2 * Math.PI);
}

export interface BlinkState {
  /** Real seconds until the next blink starts. */
  readonly wait: number;
  /** Seconds into the current blink, or -1 between blinks. */
  readonly at: number;
  /** The next blink follows quickly (a relaxed double blink). */
  readonly double: boolean;
  /** Deterministic stream, so each dog keeps its own rhythm and two dogs never blink in step. */
  readonly seed: number;
  /** Seconds a blink that is due has waited for the gaze to settle (see stepBlink). */
  readonly held: number;
  /** The wait under way is the short one before the second blink of a double (absent reads as no). */
  readonly follow?: boolean;
}

/**
 * The longest a blink that is due waits while the dog's head is turning (to look at something new, or
 * moving with its clip), so a blink never lands on a deliberate turn or dip of the head (eyes closing on
 * a head going down reads as heavy-lidded). Short enough that the rhythm of blinking carries on: the
 * longest the eyes stay open is the longest interval plus this.
 */
export const LOOK_SETTLE_S = 1;

const INTERVAL = { min: 2.2, max: 5.6 } as const;
const DOUBLE_GAP = 0.18;
const DOUBLE_CHANCE = 0.15;

/** mulberry32: tiny and fast; good enough for timing jitter. Returns [0..1), next seed. */
function random(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** A stable seed from any string (a dog id), so rhythms differ per dog but never per load. */
export function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function startBlink(seed: number): BlinkState {
  const [r, next] = random(seed >>> 0);
  return { wait: 0.6 + r * 2, at: -1, double: false, seed: next, held: 0 };
}

/**
 * Advances blinking by real seconds. `rate` above 1 blinks more often, below 1 less;
 * `duration` is how long one blink takes (the pack's authored blink, when it has one). While
 * `turning` (the head is turning or dipping, dogActor), a blink that falls due waits until the head
 * has settled, but never longer than LOOK_SETTLE_S; a blink already under way finishes as usual; and
 * the quick second blink of a double is let go when a turn starts (a fresh interval is drawn), so the
 * eyes never close on a head on its way somewhere.
 */
export function stepBlink(state: BlinkState, dt: number, rate: number, duration: number, turning = false): BlinkState {
  const step = Math.max(0, dt);
  const interval = (r: number): number => (INTERVAL.min + r * (INTERVAL.max - INTERVAL.min)) / Math.max(0.2, rate);
  if (state.at >= 0) {
    const at = state.at + step;
    if (at < duration) return { ...state, at };
    const [r1, s1] = random(state.seed);
    const [r2, s2] = random(s1);
    const wait = state.double ? DOUBLE_GAP : interval(r1);
    return { wait, at: -1, double: !state.double && r2 < DOUBLE_CHANCE, seed: s2, held: 0, follow: state.double };
  }
  const wait = state.wait - step;
  if (wait > 0) {
    if (!turning || !state.follow) return { ...state, wait };
    const [r, seed] = random(state.seed);
    return { ...state, wait: interval(r), seed, follow: false };
  }
  if (turning && state.held < LOOK_SETTLE_S) return { ...state, wait: 0, held: state.held + step };
  return { ...state, wait: 0, at: Math.min(-wait, duration * 0.5), follow: false };
}

/** 0..1 through the current blink, or null between blinks. */
export function blinkProgress(state: BlinkState, duration: number): number | null {
  return state.at < 0 || !(duration > 0) ? null : Math.min(1, state.at / duration);
}

/** Lid closure through a blink when the pack has no authored blink: close, hold, open. */
export function blinkClosure(progress: number): number {
  if (progress < 0.35) return progress / 0.35;
  if (progress < 0.5) return 1;
  return Math.max(0, 1 - (progress - 0.5) / 0.5);
}

/**
 * Influences for graded lid keys (slightly closed .. fully closed) that together show a lid
 * closure of 0..1. Neighbouring keys cross-fade, so the lid lowers smoothly through each shape.
 */
export function lidWeights(closure: number, keys: number): number[] {
  const weights = new Array<number>(Math.max(0, keys)).fill(0);
  if (keys <= 0) return weights;
  const c = Math.min(1, Math.max(0, closure));
  // Key i is fully shown at closure (i + 1) / keys; below the first key it fades in.
  const position = c * keys - 1;
  if (position <= 0) {
    weights[0] = Math.max(0, position + 1);
    return weights;
  }
  const lower = Math.min(keys - 1, Math.floor(position));
  const upper = Math.min(keys - 1, lower + 1);
  const blend = upper === lower ? 0 : position - lower;
  weights[lower] = 1 - blend;
  if (upper !== lower) weights[upper] = blend;
  return weights;
}
