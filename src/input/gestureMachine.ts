/**
 * Pointer gestures as a pure state machine: what a press, a drag, a hold or a release means, and
 * which intents that sends. The DOM wiring (gestures.ts) only feeds it events and picks.
 *
 *   tap a dog            -> tap-dog
 *   tap the floor        -> tap-floor (bowls and the basket count as the floor where they stand)
 *   tap anything else    -> no intent (the wall, the window)
 *   press and drag a dog -> pet start, pet move (with stroke speed in CSS px/s), pet end
 *   drag a floor toy     -> aim that toy until the hand lifts, wherever the finger travels
 *   drag onto a dog      -> the same: a hand that began beside a dog and slides onto it strokes it
 *   press and hold a dog -> pet start too: a still hand is a pet
 *   a hand resting still -> a gentle pet move (stroke speed 0) about once a second, so the sim's
 *                           petting timeout never ends a stroke while the player is still touching
 * One pointer at a time; a second finger is ignored, never treated as a new gesture.
 */
import type { DogId } from '../dogs/types';
import type { PickResult } from '../engine/types';
import type { ToyId } from '../game/ids';
import type { Intent, PetRegion, Vec2 } from '../sim/types';

export const GESTURE = {
  /** Movement beyond this many CSS px turns a press into a drag. */
  slopPx: 10,
  /** A press held this long on a dog, without moving, starts petting. */
  holdMs: 320,
  /** A tap is released sooner than this. */
  tapMs: 450,
  /** Stroke speed is measured over this recent window. */
  speedWindowMs: 120,
  /** Look back this far from the last movement for a turn. */
  flickWindowMs: 100,
  /** Minimum span for speed, except for a shorter flick straight from the press. */
  flickSpanMs: 35,
  /** A rest this long needs fresh movement before a flick can add distance. */
  flickRestMs: 50,
  /** Radius in CSS px around the first resting report. */
  flickRestPx: 1,
  /** Bound the history even when many reports have the same time. */
  flickSamples: 160,
  /** Speed in CSS px/s above which a flick adds distance. */
  flickStart: 300,
  /** Speed in CSS px/s for the full distance. */
  flickFull: 1100,
  /** Most a flick can add to the aim along the floor, in metres. */
  flickMaxM: 0.6,
  /** At most one pet move per this many ms (the sim reads intents at 60 Hz). */
  moveIntervalMs: 16,
  /**
   * A hand resting still on a dog sends a gentle pet move this often (well inside the sim's
   * 2.5 s petting timeout), carrying stroke speed 0: a still hand is the gentlest stroke.
   */
  stillPetMs: 1000,
} as const;

export interface PointerSample {
  readonly x: number;
  readonly y: number;
  /** Milliseconds, from the event clock. */
  readonly t: number;
}

interface DragStart extends PointerSample {
  readonly press?: true;
}

interface DragSample extends DragStart {
  /** Inside the tap area, watch for turns without shortening the span used for speed. */
  readonly inTap?: true;
  /** When the hand was moving before pickup, keep its starting point and time together. */
  readonly movingFrom?: DragStart;
  /** Centre and start time of a rest, even when it began before the movement window. */
  readonly stillFrom?: PointerSample;
}

interface ToyStart {
  /** The press, or the first moving report after a pause inside the tap area. */
  readonly first: DragStart;
  readonly samples: readonly DragSample[];
}

/** Direction in the drawn view and the extra distance to aim along the floor. */
export interface Flick {
  readonly dx: number;
  readonly dy: number;
  readonly metres: number;
}

export type GestureState =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'pressed';
      readonly pointer: number;
      readonly start: PointerSample;
      readonly target: PickResult;
      readonly toyStart?: ToyStart;
    }
  | { readonly kind: 'aiming'; readonly pointer: number; readonly toy: ToyId; readonly samples: readonly DragSample[] }
  | {
      readonly kind: 'petting';
      readonly pointer: number;
      readonly dog: DogId;
      readonly region: PetRegion;
      readonly samples: readonly PointerSample[];
      readonly lastMoveAt: number;
    }
  /** Pressed somewhere that is not a dog and moved away: nothing more until release, unless it slides onto a dog. */
  | { readonly kind: 'ignored'; readonly pointer: number };

export const IDLE: GestureState = { kind: 'idle' };

export interface GestureStep {
  readonly state: GestureState;
  readonly intents: readonly Intent[];
}

const stay = (state: GestureState): GestureStep => ({ state, intents: [] });

function trackRest(previous: DragSample, next: PointerSample): DragSample {
  // Measure from a fixed centre so a succession of small steps can leave it.
  const { x, y, t } = previous;
  const centre = previous.stillFrom ?? { x, y, t };
  // A diagonal at exactly one pixel can round up when added to canvas coordinates.
  const rounding = Number.EPSILON * (1 + Math.abs(centre.x) + Math.abs(centre.y));
  return Math.hypot(next.x - centre.x, next.y - centre.y) <= GESTURE.flickRestPx + rounding
    ? { ...next, stillFrom: centre }
    : next;
}

function recentDrag(samples: readonly DragSample[], next: DragSample): DragSample[] {
  // Keep the whole movement window through a short delay before lift, even if the
  // browser repeats a stationary touch. Bound the count for events sharing a timestamp.
  const keepMs = GESTURE.flickWindowMs + GESTURE.flickRestMs;
  const recent = samples.filter(p => next.t <= p.t + keepMs);
  if (recent.length === GESTURE.flickSamples) recent.shift();
  recent.push(next);
  return recent;
}

/** A turn can begin before pickup. Keep those reports in the same bounded history. */
function toyStart(press: PointerSample, prior: ToyStart | undefined, sample: PointerSample, inTap: boolean): ToyStart {
  const first: DragStart = prior?.first ?? { ...press, press: true };
  const previous: DragSample = prior ? prior.samples[prior.samples.length - 1] : first;
  const next = trackRest(previous, sample);
  const gap = next.t >= (previous.stillFrom ?? previous).t + GESTURE.flickRestMs;
  if (inTap) {
    const samples = recentDrag(prior?.samples ?? [{ ...first, inTap: true }], { ...next, inTap: true });
    return { first: prior && gap && !next.stillFrom ? next : first, samples };
  }
  const pickup = prior && !gap ? { ...next, movingFrom: first } : next;
  return { first, samples: recentDrag(prior?.samples ?? [first], pickup) };
}

/** A new flick after a pause needs a full span of movement, even with a delayed lift. */
function shortRestart(recent: readonly DragSample[], end: PointerSample): boolean {
  const first = recent[0].movingFrom ?? recent[0];
  if (!first.press && end.t < first.t + GESTURE.flickSpanMs) return true;
  for (let j = 1; j < recent.length; j++) {
    const a = recent[j - 1], b = recent[j];
    // The first step includes any movement inside tap slop. Its time already
    // counts towards speed from the press. Look for pauses once dragging.
    if (a.press || (a.x === b.x && a.y === b.y)) continue;
    // A single step into the lift can itself be a fast movement. Repeated
    // touches in place before that step tell us the hand was resting.
    if (b === end && !a.stillFrom) break;
    if (end.t < b.t + GESTURE.flickSpanMs && b.t >= (a.stillFrom ?? a).t + GESTURE.flickRestMs) return true;
  }
  return false;
}

function turnsBack(history: readonly DragSample[], dx: number, dy: number): boolean {
  let a = history[0];
  for (let j = 1; j < history.length; j++) {
    const b = history[j];
    if (b.t < history[j - 1].t) return true;
    // A drift within the resting circle before pickup is still the same point.
    if (b.inTap && b.stillFrom) continue;
    if ((b.x - a.x) * dx + (b.y - a.y) * dy < 0) return true;
    a = b;
  }
  return false;
}

/** A diagonal exactly at the speed boundary can round up at canvas coordinates. */
function atDragSpeed(from: PointerSample, to: PointerSample, distance = Math.hypot(to.x - from.x, to.y - from.y)): boolean {
  const rounding = Number.EPSILON * (1 + Math.abs(from.x) + Math.abs(from.y) + Math.abs(to.x) + Math.abs(to.y));
  return to.t >= from.t + 1000 * (distance - rounding) / GESTURE.flickStart;
}

/** A short, consistent movement as the hand lifts. Pausing or turning back keeps the precise aim. */
export function flickAtLift(samples: readonly DragSample[], up: PointerSample): Flick | undefined {
  // End the window at the last movement. A lift at the same point a draw later
  // should neither change the speed nor push a turn back out of the window.
  let i = samples.length - 1;
  while (i >= 0 && samples[i].x === up.x && samples[i].y === up.y) i--;
  if (i < 0) return;
  const last = samples[i], end = samples[i + 1] ?? up;
  if (up.t >= end.t + GESTURE.flickRestMs) return;
  // If the sample cap could have hidden a turn inside the window, aim under the finger.
  // Compare clock readings directly so a turn exactly on the boundary stays in view.
  const inWindow = (p: PointerSample) => end.t <= p.t + GESTURE.flickWindowMs;
  if (samples.length >= GESTURE.flickSamples && inWindow(samples[0])) return;
  const history: DragSample[] = [...samples.filter(inWindow), up];
  const recent = history.filter(p => !p.inTap);
  if (shortRestart(recent, end)) return;
  // If the hand slowed to a drag, earlier speed should not carry it past the finger.
  if (atDragSpeed(last, end)) return;
  let from = recent.length - 1;
  while (from > 0 && end.t < recent[from].t + GESTURE.flickSpanMs) from--;
  // The tap area may have taken most of the movement. If the aimed part is
  // short, read the whole start, even when the press has left the turn window.
  const base = recent[from];
  const start = base.movingFrom && end.t < base.t + GESTURE.flickSpanMs ? base.movingFrom : base;
  // A single late lift with no movement beyond the tap area before it stays precise.
  if (base === end && !inWindow(start)) return;
  const dx = up.x - start.x, dy = up.y - start.y;
  const distance = Math.hypot(dx, dy);
  const speed = 1000 * distance / (end.t - start.t);
  if (!Number.isFinite(speed) || atDragSpeed(start, end, distance) || distance <= GESTURE.slopPx) return;
  if (turnsBack(history, dx, dy)) return;
  const strength = (speed - GESTURE.flickStart) / (GESTURE.flickFull - GESTURE.flickStart);
  return { dx, dy, metres: GESTURE.flickMaxM * Math.min(1, strength) };
}

/** Path length over time across the recent samples, CSS px per second. */
export function strokeSpeed(samples: readonly PointerSample[], now: number): number {
  const recent = samples.filter((s) => now - s.t <= GESTURE.speedWindowMs);
  if (recent.length < 2) return 0;
  let distance = 0;
  for (let i = 1; i < recent.length; i++) distance += Math.hypot(recent[i].x - recent[i - 1].x, recent[i].y - recent[i - 1].y);
  const span = recent[recent.length - 1].t - recent[0].t;
  return span > 0 ? (distance / span) * 1000 : 0;
}

const pet = (dog: DogId, region: PetRegion, phase: 'start' | 'move' | 'end', speed: number): Intent => ({
  kind: 'pet', dog, region, phase, strokeSpeed: Math.round(speed),
});

function startPetting(pointer: number, dog: DogId, region: PetRegion, samples: readonly PointerSample[]): GestureStep {
  const now = samples[samples.length - 1].t;
  return {
    state: { kind: 'petting', pointer, dog, region, samples, lastMoveAt: now },
    intents: [pet(dog, region, 'start', 0)],
  };
}

export function pointerDown(state: GestureState, pointer: number, sample: PointerSample, target: PickResult): GestureStep {
  if (state.kind !== 'idle') return stay(state);
  return stay({ kind: 'pressed', pointer, start: sample, target });
}

/** `target` is what lies under the pointer now (the stroke may slide from head to back). */
export function pointerMove(state: GestureState, pointer: number, sample: PointerSample, target: PickResult): GestureStep {
  if (state.kind === 'pressed' && state.pointer === pointer) {
    const inTap = Math.hypot(sample.x - state.start.x, sample.y - state.start.y) <= GESTURE.slopPx;
    if (state.target.kind === 'toy') {
      const lead = toyStart(state.start, state.toyStart, sample, inTap);
      if (inTap) return stay({ ...state, toyStart: lead });
      return stay({ kind: 'aiming', pointer, toy: state.target.toy, samples: lead.samples });
    }
    if (inTap) return stay(state);
    if (state.target.kind === 'dog') return startPetting(pointer, state.target.dog, state.target.region, [state.start, sample]);
    // Pressed just beside a dog and stroking onto it (it moved a little under the hand): that is a stroke too.
    if (target.kind === 'dog') return startPetting(pointer, target.dog, target.region, [state.start, sample]);
    return stay({ kind: 'ignored', pointer });
  }
  if (state.kind === 'aiming' && state.pointer === pointer) {
    const next = trackRest(state.samples[state.samples.length - 1], sample);
    return stay({ ...state, samples: recentDrag(state.samples, next) });
  }
  // A hand that began off the dogs and slides onto one strokes it: a dog under a stroking hand always
  // answers it (the calm audit, 2026-12-18, saw a stroke over a dog that missed its first touch go unanswered).
  if (state.kind === 'ignored' && state.pointer === pointer && target.kind === 'dog') return startPetting(pointer, target.dog, target.region, [sample]);
  if (state.kind !== 'petting' || state.pointer !== pointer) return stay(state);
  const samples = [...state.samples.filter((s) => sample.t - s.t <= GESTURE.speedWindowMs), sample];
  // Sliding off the dog keeps the stroke going; sliding onto the other dog does not switch dogs.
  const region = target.kind === 'dog' && target.dog === state.dog ? target.region : state.region;
  if (sample.t - state.lastMoveAt < GESTURE.moveIntervalMs) return stay({ ...state, samples, region });
  return {
    state: { ...state, samples, region, lastMoveAt: sample.t },
    intents: [pet(state.dog, region, 'move', strokeSpeed(samples, sample.t))],
  };
}

/**
 * A timer tick while the pointer is down. A stroke that has had no pet move for `stillPetMs`
 * (the hand is resting still) sends a gentle keep-alive move with stroke speed 0, so the petting
 * goes on for as long as the player keeps touching. Anything other than petting is unchanged.
 */
export function pointerStill(state: GestureState, now: number): GestureStep {
  if (state.kind !== 'petting' || now - state.lastMoveAt < GESTURE.stillPetMs) return stay(state);
  return { state: { ...state, lastMoveAt: now }, intents: [pet(state.dog, state.region, 'move', 0)] };
}

/** The hold timer fired: a press still resting on a dog becomes a pet. */
export function pointerHeld(state: GestureState, now: number): GestureStep {
  if (state.kind !== 'pressed' || state.target.kind !== 'dog' || now - state.start.t < GESTURE.holdMs) return stay(state);
  return startPetting(state.pointer, state.target.dog, state.target.region, [{ ...state.start, t: now }]);
}

export function pointerUp(state: GestureState, pointer: number, sample: PointerSample, aim: Vec2 | null = null): GestureStep {
  if (state.kind === 'idle' || state.pointer !== pointer) return stay(state);
  if (state.kind === 'aiming') {
    return { state: IDLE, intents: aim ? [{ kind: 'toss-toy', toy: state.toy, to: aim, aim }] : [] };
  }
  if (state.kind === 'petting') {
    return { state: IDLE, intents: [pet(state.dog, state.region, 'end', strokeSpeed([...state.samples, sample], sample.t))] };
  }
  if (state.kind === 'ignored' || sample.t - state.start.t > GESTURE.tapMs) return stay(IDLE);
  const target = state.target;
  if (target.kind === 'dog') return { state: IDLE, intents: [{ kind: 'tap-dog', dog: target.dog }] };
  if (target.kind === 'floor' || target.kind === 'prop' || target.kind === 'toy') {
    return { state: IDLE, intents: [{ kind: 'tap-floor', at: target.at }] };
  }
  return { state: IDLE, intents: [] };
}

/**
 * The gesture cannot continue (the browser took the pointer, the page was hidden, the screen
 * rotated or folded). A stroke in progress ends gently; nothing else is sent.
 */
export function pointerCancel(state: GestureState, pointer: number | null = null): GestureStep {
  if (state.kind === 'idle' || (pointer !== null && state.pointer !== pointer)) return stay(state);
  if (state.kind === 'petting') {
    const last = state.samples[state.samples.length - 1];
    return { state: IDLE, intents: [pet(state.dog, state.region, 'end', last ? strokeSpeed(state.samples, last.t) : 0)] };
  }
  return stay(IDLE);
}
