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
  /** Seconds a blink that is due has waited for the head to settle (see stepBlink). */
  readonly held: number;
  /** The wait under way is the short one before the second blink of a double (absent reads as no). */
  readonly follow?: boolean;
  /** Seconds the eyes have been open since the last blink ended (absent reads as none). */
  readonly open?: number;
}

/**
 * The longest a blink that is due waits while the dog's head has not settled (it is turning to look at
 * something new, moving with its clip, or its face is below level), so a blink never lands on a turn or
 * a dip of the head (eyes closing on a head going down reads as heavy-lidded). Reached with the head
 * still unsettled, that blink is let go and a fresh wait drawn (stepBlink), never fired at the bottom of
 * a dip. Short enough that the rhythm of blinking carries on (openMaxSeconds).
 */
export const LOOK_SETTLE_S = 1;

const INTERVAL = { min: 2.2, max: 5.6 } as const;

/**
 * However slow the mood and the clip make blinking, the eyes never stay open longer than this: a long
 * stare reads as unblinking (the portrayal checklist, 8.3). The toss audit (2026-12-18) measured 14.2 s
 * on a focused dog in a clip that blinks on its own (its rate 0.36).
 */
export const OPEN_MOST_S = 8;

/**
 * The longest the eyes stay open between blinks at `rate`: the longest interval plus LOOK_SETTLE_S
 * (6.6 s at the ordinary rate), never more than OPEN_MOST_S. However long the head stays unsettled, a
 * blink comes by then: signs of life never stop (guardrail 3).
 */
export const openMaxSeconds = (rate: number): number => Math.min(OPEN_MOST_S, INTERVAL.max / Math.max(0.2, rate) + LOOK_SETTLE_S);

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
  return { wait: 0.6 + r * 2, at: -1, double: false, seed: next, held: 0, open: 0 };
}

/**
 * Advances blinking by real seconds. `rate` above 1 blinks more often, below 1 less; `duration` is how
 * long one blink takes (the pack's authored blink, when it has one; its shape and pace are its own).
 *
 * While `unsettled` (the dog actor: the head is turning, the gaze has just turned to something new, or
 * the face is below level), a blink that falls due waits; it comes as soon as the head has settled,
 * after at most LOOK_SETTLE_S. Reached with the head still unsettled, that blink is let go and a fresh
 * wait drawn, leaving room for another full wait before openMaxSeconds; at openMaxSeconds the eyes blink
 * whatever the head is doing. The quick second blink of a double is let go when the head becomes
 * unsettled (a fresh interval is drawn). A blink already under way finishes as usual.
 */
export function stepBlink(state: BlinkState, dt: number, rate: number, duration: number, unsettled = false): BlinkState {
  const step = Math.max(0, dt);
  const r = Math.max(0.2, rate);
  const interval = (u: number): number => (INTERVAL.min + u * (INTERVAL.max - INTERVAL.min)) / r;
  if (state.at >= 0) {
    const at = state.at + step;
    if (at < duration) return { ...state, at };
    const [r1, s1] = random(state.seed);
    const [r2, s2] = random(s1);
    const wait = state.double ? DOUBLE_GAP : interval(r1);
    return { wait, at: -1, double: !state.double && r2 < DOUBLE_CHANCE, seed: s2, held: 0, follow: state.double, open: 0 };
  }
  const open = (state.open ?? 0) + step;
  const limit = openMaxSeconds(rate);
  const wait = state.wait - step;
  // Open as long as they ever stay (a slow rate drew a long wait): blink now, whatever is left of it.
  if (open >= limit) return { ...state, wait: 0, at: 0, follow: false, held: 0, open };
  if (wait > 0) {
    if (!unsettled || !state.follow) return { ...state, wait, open };
    const [u, seed] = random(state.seed);
    return { ...state, wait: Math.min(interval(u), Math.max(0, limit - LOOK_SETTLE_S - open)), seed, follow: false, double: false, open };
  }
  const fire = (): BlinkState => ({ ...state, wait: 0, at: Math.min(-wait, duration * 0.5), follow: false, held: 0, open });
  // Settled, or the eyes have been open as long as they ever stay: blink now.
  if (!unsettled || open >= limit) return fire();
  // Not yet settled: wait for it, up to LOOK_SETTLE_S (and never past the longest open gap).
  const held = state.held + step;
  if (held < LOOK_SETTLE_S && open < limit) return { ...state, wait: 0, held, open };
  // Still unsettled at the end of the wait: let this blink go, and draw a fresh wait that leaves room
  // for another full wait before the longest open gap.
  const [u, seed] = random(state.seed);
  return { wait: Math.min(interval(u), Math.max(0, limit - LOOK_SETTLE_S - open)), at: -1, double: false, seed, held: 0, follow: false, open };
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
