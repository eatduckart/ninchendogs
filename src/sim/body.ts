/**
 * The posture machine. A brain says what it would like (a Desire); the body gets there only
 * through authored motion: a running one-shot or posture phase always plays to its end, any
 * non-standing posture is left through its exit, and gestures wait their turn in a queue.
 * Durations come from the pack's ClipRef seconds, so every dog keeps its own timing.
 */
import { resolveAction, type ActionId, type DogPack } from '../dogs/types';
import type { HomeLayout } from '../scenes/home/layout';
import { angleDelta, distance, headingTo, turnToward } from './math';
import { arrived, hop, perchRoute, steer, type Neighbour } from './navigation';
import type { BodyClock } from './state';
import { SIM_DT, type DogState, type Posture, type Vec2 } from './types';

export type Gait = 'walk' | 'trot';

export interface Desire {
  readonly posture: Posture;
  /** Where to go first (only ever walked to while standing). */
  readonly goal: Vec2 | null;
  readonly gait: Gait;
  /** What to face once still: a heading, a point, or the player. */
  readonly face: number | Vec2 | 'player' | null;
  /** The loop to show while standing still. */
  readonly loop: ActionId;
  readonly lookAt: Vec2 | 'player' | null;
}

/** Trotting is a little under twice the pack's ordinary stroll. */
const TROT_FACTOR = 1.9;
/** A dog already sitting or lying this close to its goal stays put rather than standing up. */
const SETTLED_SLACK_M = 0.2;
const STILL_TURN_RATE = 3;
const FACE_TOLERANCE = 0.2;

/** Fallback lengths for one-shots a pack shows through a loop binding. */
const GESTURE_SECONDS: Partial<Record<ActionId, number>> = {
  greet: 1.8, look_around: 2.2, pickup: 0.7, drop: 0.6, bark: 0.8, shake_off: 1.2, yawn: 1.6, stretch: 2, blink: 0.3,
};

const sane = (seconds: number, fallback: number): number =>
  Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 8) : fallback;

function gestureSeconds(pack: DogPack, gesture: ActionId): number {
  const binding = pack.actions[resolveAction(pack, gesture)];
  const fallback = GESTURE_SECONDS[gesture] ?? 1;
  return Math.max(SIM_DT, binding?.kind === 'once' ? sane(binding.clip.seconds, fallback) : fallback);
}

function phaseSeconds(pack: DogPack, posture: Posture, phase: 'enter' | 'exit'): number {
  if (posture === 'stand') return SIM_DT;
  const binding = pack.actions[resolveAction(pack, posture)];
  return Math.max(SIM_DT, binding?.kind === 'posture' ? sane(binding[phase].seconds, SIM_DT) : SIM_DT);
}

export interface BodyFrame {
  readonly pos: Vec2;
  readonly heading: number;
  readonly speed: number;
  readonly action: ActionId;
  readonly actionStartedAt: number;
  readonly posturePhase: DogState['posturePhase'];
  readonly posture: Posture;
  readonly body: BodyClock;
}

export interface BodyResult extends BodyFrame {
  /** The one-shot that finished during this step, if any (pickups and drops land here). */
  readonly finished: ActionId | null;
  /** Standing still at the goal, or settled in the wanted posture. */
  readonly settled: boolean;
}

export interface BodyWorld {
  readonly pack: DogPack;
  readonly layout: HomeLayout;
  readonly neighbours: readonly Neighbour[];
  readonly holding: boolean;
  /** Time at the end of this step. */
  readonly now: number;
}

const show = (f: BodyFrame, action: ActionId, now: number, phase: DogState['posturePhase'], extra: Partial<BodyFrame> = {}): BodyFrame => ({
  ...f,
  speed: 0,
  action,
  posturePhase: phase,
  actionStartedAt: f.action === action && f.posturePhase === phase ? f.actionStartedAt : now,
  ...extra,
});

/** The heading a Desire's face asks for from `pos`, or null when it asks for none. */
export function faceHeading(face: Desire['face'], pos: Vec2, player: Vec2): number | null {
  if (face === null) return null;
  if (typeof face === 'number') return face;
  return headingTo(pos, face === 'player' ? player : face);
}

export function stepBody(frame: BodyFrame, desire: Desire, w: BodyWorld): BodyResult {
  const { pack, now } = w;
  let f = frame;
  let finished: ActionId | null = null;

  // 1. Whatever is timed keeps playing until it is done.
  if (f.body.until > now) return { ...f, speed: 0, finished, settled: false };

  // 2. Close the phase or one-shot that just ended.
  if (f.posturePhase === 'enter') f = show(f, f.action, now, 'hold', { body: { ...f.body, until: 0 } });
  else if (f.posturePhase === 'exit') f = show(f, resolveAction(pack, 'idle'), now, null, { posture: 'stand', body: { ...f.body, until: 0 } });
  else if (f.body.gesture !== null) {
    finished = f.body.gesture;
    f = { ...f, body: { ...f.body, until: 0, gesture: null } };
  }

  const exit = (): BodyResult => ({
    ...show(f, f.action, now, 'exit', { body: { ...f.body, until: now + phaseSeconds(pack, f.posture, 'exit') } }),
    finished,
    settled: false,
  });

  // 3. Queued gestures come first; they are authored standing, so a seated dog rises first.
  const [next, ...rest] = f.body.queue;
  if (next !== undefined) {
    if (f.posture !== 'stand') return exit();
    const action = resolveAction(pack, next);
    return {
      ...show(f, action, now, null, { body: { until: now + gestureSeconds(pack, next), gesture: next, queue: rest } }),
      actionStartedAt: now,
      finished,
      settled: false,
    };
  }

  const goalDist = desire.goal ? distance(f.pos, desire.goal) : 0;
  if (f.posture !== 'stand') {
    const mustMove = desire.goal !== null && goalDist > SETTLED_SLACK_M;
    if (mustMove || desire.posture !== f.posture) return exit();
    return { ...f, speed: 0, finished, settled: f.posturePhase === 'hold' };
  }

  // 4. Standing: travel, then face, then settle into the wanted posture or loop.
  if (desire.goal && !arrived(f.pos, desire.goal)) {
    const speed = desire.gait === 'trot' ? pack.walkSpeed * TROT_FACTOR : pack.walkSpeed;
    // Onto or off a raised seat only by a straight hop from just in front of it (see perchRoute).
    const route = perchRoute(f.pos, desire.goal, pack.radius, w.layout);
    const s = route.hop
      ? hop(f.pos, f.heading, route.target, pack.walkSpeed, pack.radius, w.neighbours, SIM_DT)
      : steer(f.pos, f.heading, route.target, speed, pack.radius, w.neighbours, w.layout, SIM_DT);
    const gaitAction: ActionId = w.holding ? 'carry' : desire.gait;
    const moving = show(f, resolveAction(pack, gaitAction), now, null);
    return { ...moving, pos: s.pos, heading: s.heading, speed: s.speed, finished, settled: false };
  }

  const target = faceHeading(desire.face, f.pos, w.layout.player);
  const facing = target === null || Math.abs(angleDelta(f.heading, target)) < FACE_TOLERANCE;
  const heading = target === null ? f.heading : turnToward(f.heading, target, STILL_TURN_RATE * SIM_DT);
  if (desire.posture !== 'stand' && facing) {
    return {
      ...show(f, resolveAction(pack, desire.posture), now, 'enter', {
        posture: desire.posture,
        heading,
        body: { ...f.body, until: now + phaseSeconds(pack, desire.posture, 'enter') },
      }),
      actionStartedAt: now,
      finished,
      settled: false,
    };
  }
  const still = show(f, resolveAction(pack, desire.posture === 'stand' ? desire.loop : 'idle'), now, null, { heading });
  return { ...still, finished, settled: desire.posture === 'stand' && facing };
}

/** Adds a one-shot to the queue unless the same one is already waiting or playing. */
export function queueGesture(body: BodyClock, gesture: ActionId): BodyClock {
  if (body.gesture === gesture || body.queue.includes(gesture)) return body;
  return { ...body, queue: [...body.queue, gesture] };
}
