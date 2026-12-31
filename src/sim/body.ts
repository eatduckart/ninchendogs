/**
 * The posture machine. A brain says what it would like (a Desire); the body gets there only
 * through authored motion: a running one-shot or posture phase always plays to its end, any
 * non-standing posture is left through its exit, and gestures wait their turn in a queue.
 * Durations come from the pack's ClipRef seconds, so every dog keeps its own timing.
 */
import { resolveAction, type ActionId, type DogPack } from '../dogs/types';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { clearance, FOOTPRINT_GAP_M, gripReach, HEAD_DOWN, headSpace, withHead } from './footprint';
import { ahead, angleDelta, clamp, distance, forwardOf, headingTo, turnToward } from './math';
import {
  ALIGN_M, ALIGN_RAD, alignRoute, backOut, cameTo, clearPose, footprintsAllow, hop, isFree, perchRoute, settlePoint, steer, stepStraight, sweepClear, turnKeepsOff, turnRound, type Neighbour,
} from './navigation';
import { VIEWER_BEYOND_M } from './plan';
import type { BodyClock, SimDog } from './state';
import type { LyingToy } from './tossPath';
import { SIM_DT, type DogState, type LookTarget, type Posture, type Vec2 } from './types';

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
  readonly lookAt: LookTarget | null;
  /**
   * A floor point the running one-shot reaches for (a toy to pick up). Until the one-shot's contact
   * the body eases a little, so the grip meets it there. Only for one-shots with a contact cue.
   */
  readonly reach?: Vec2 | null;
  /**
   * The goal is a final pose (a meal at the bowl): reach it exactly, gliding the last of the way
   * (straight in when it lies inside a prop's circle), and show the loop only once facing exactly.
   */
  readonly align?: boolean;
  /**
   * The goal must be reached, never given up for somewhere near it (a dog going to pick up a toy must
   * stand where its mouth meets it): a hold short of it never counts as arrived (plan reached), the dog
   * presses on, going round what is in the way. With 'waiting' it is not yet held up on its way either
   * (the toy it is after is still in the air, and it keeps out of the player's view of it meanwhile).
   */
  readonly firm?: true | 'waiting';
  /**
   * Where to head first on the way to the goal: the way round what holds a dog up, or round toys on its way to
   * a bowl (navigation wayRound, brain.ts). Absent, it heads straight for the goal.
   */
  readonly via?: Vec2;
  /**
   * The goal is a short, calm step made without turning: giving way to another dog it is pressed up
   * against (brain.ts giveWay), straight back or straight on (navigation stepStraight).
   */
  readonly back?: true;
}

/** Held up this long all but still (slower than CREEP_MPS), a dog stands (its idle) rather than showing its walk or trot on the spot. */
const HELD_STAND_S = 0.5;
const CREEP_MPS = 0.02;
/** Held up this long on its way somewhere, a toy lying out right by it or under it no longer holds it (it steps past, off or over it). */
export const TOY_UNDER_ESCAPE_S = 1.5;
/**
 * Held up this long on the spot (BodyWorld.heldHere: stepping to and fro, or rocking its turn one way and
 * back, never more than a few centimetres from where the hold began), a dog shows its idle while it
 * still tries for a way on: never a walk or trot treading on the spot. Longer than a turn right round
 * (which may also get it no nearer), so a dog turning to go back the way it came still shows its gait.
 */
const TREAD_S = 0.8;
/** No further than this from anywhere it has been over the last TREAD_S (BodyClock.trail), a dog is treading there, not getting anywhere. */
const TREAD_M = 0.05;
/** Turned this far round from where it began on that spot, it is setting off somewhere, not treading. */
const TREAD_TURN_RAD = 1;
/** Where it has been is sampled this often (BodyClock.trail), enough samples to cover TREAD_S. */
const TRAIL_STEP_S = 0.2;
const TRAIL_SAMPLES = Math.round(TREAD_S / TRAIL_STEP_S);

/** The trail (BodyClock.trail) after this step of travel: a sample every TRAIL_STEP_S, the last TRAIL_SAMPLES + 1 kept; afresh after a break in travel. */
function stepTrail(was: BodyClock['trail'], pos: Vec2, heading: number, now: number): NonNullable<BodyClock['trail']> {
  if (!was || now - was.at > TRAIL_STEP_S + SIM_DT * 1.5) return { at: now, points: [{ pos, heading }] };
  if (now - was.at < TRAIL_STEP_S - 1e-6) return was;
  return { at: now, points: [...was.points, { pos, heading }].slice(-(TRAIL_SAMPLES + 1)) };
}

/** Smoothing for BodyClock.drift: each step's velocity counts this much (a time constant of about a fifth of a second). */
const DRIFT_SHARE = 0.08;
/** Netting this speed or more (BodyClock.drift), a dog is getting somewhere: it shows its gait. */
const DRIFT_MOVING_MPS = 0.06;

/** The smoothed velocity (BodyClock.drift) after this step of travel; afresh after a break in travel. */
function stepDrift(was: BodyClock['drift'], vx: number, vz: number, now: number): NonNullable<BodyClock['drift']> {
  if (!was || Math.abs(was.at - (now - SIM_DT)) > 1e-6) return { at: now, vx: vx * DRIFT_SHARE, vz: vz * DRIFT_SHARE };
  return { at: now, vx: was.vx + (vx - was.vx) * DRIFT_SHARE, vz: was.vz + (vz - was.vz) * DRIFT_SHARE };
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

/** How far ahead of the dog's centre its carry grip sits (defined with the footprint, which reaches past it). */
export { gripReach };

/**
 * The pack's own contact cue for a one-shot, in seconds from its start and within its length, or
 * null when it has none (then contact is the one-shot's end, as it always was). A gesture shown
 * through a fallback loop has none.
 */
export function contactCue(pack: DogPack, gesture: ActionId): number | null {
  const binding = pack.actions[resolveAction(pack, gesture)];
  if (binding?.kind !== 'once') return null;
  const cue = binding.contactSeconds;
  if (cue === undefined || !Number.isFinite(cue) || cue <= 0) return null;
  return clamp(cue, SIM_DT, gestureSeconds(pack, gesture));
}

/** How long a one-shot plays for this pack (its clip, or the fallback length). */
export function gestureSeconds(pack: DogPack, gesture: ActionId): number {
  const binding = pack.actions[resolveAction(pack, gesture)];
  const fallback = GESTURE_SECONDS[gesture] ?? 1;
  return Math.max(SIM_DT, binding?.kind === 'once' ? sane(binding.clip.seconds, fallback) : fallback);
}

function phaseSeconds(pack: DogPack, posture: Posture, phase: 'enter' | 'exit'): number {
  if (posture === 'stand') return SIM_DT;
  const binding = pack.actions[resolveAction(pack, posture)];
  return Math.max(SIM_DT, binding?.kind === 'posture' ? sane(binding[phase].seconds, SIM_DT) : SIM_DT);
}

/** A tap during a nap lets both settling in and getting up play out in the pack's own time. */
export function wakeSeconds(dog: SimDog, pack: DogPack, now: number): number {
  if (dog.posture !== 'nap') return 0;
  const remaining = Math.max(0, dog.mind.body.until - now);
  if (dog.posturePhase === 'exit') return remaining;
  return (dog.posturePhase === 'enter' ? remaining : 0) + phaseSeconds(pack, 'nap', 'exit');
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
  /** The one-shot that finished during this step, if any. */
  readonly finished: ActionId | null;
  /**
   * The one-shot that made contact during this step (pickups and drops hand toys over here): at its
   * contact cue, or on the step it finishes when it has none.
   */
  readonly contact: ActionId | null;
  /** Standing still at the goal, or settled in the wanted posture. */
  readonly settled: boolean;
  /**
   * A turn on the spot was held this step because it would swing this dog's body into another's
   * (it stands waiting for the room to turn); the brain hands a long hold on to the routine's give-up.
   */
  readonly held: boolean;
}

export interface BodyWorld {
  readonly pack: DogPack;
  readonly layout: HomeLayout;
  readonly neighbours: readonly Neighbour[];
  readonly holding: boolean;
  /** Time at the end of this step. */
  readonly now: number;
  /** Seconds it has been held up short of its goal so far, or kept on one spot on its way (Mind.stuck, Mind.onSpot); absent reads as none. */
  readonly heldFor?: number;
  /**
   * Seconds of that hold it has also stayed within a few centimetres of one spot (stepping to and fro,
   * or turning one way and back, on the spot: Mind.onSpot); absent reads as none.
   */
  readonly heldHere?: number;
  /** On its way to a bowl, how long toys have held it up on this trip (Mind.bowlTrip); absent otherwise. */
  readonly tripFor?: number;
  /** A turn on the spot goes this way round (+1 or -1) though it is the long way (Mind.turnStep); absent, the short way. */
  readonly round?: number | null;
  /** Its turn on the spot goes past the toys lying close by, and so does its step off them after it (Mind.turnStep over). */
  readonly pastToys?: boolean;
  /** A final turn at a bowl or toward the player, with the sizes of the toys lying nearby. `meal`: on its place at its food, it turns to face the bowl. */
  readonly stillTurn?: { readonly visit: boolean; readonly meal?: boolean; readonly heldFor: number; readonly toys: readonly LyingToy[] };
}

const show = (f: BodyFrame, action: ActionId, now: number, phase: DogState['posturePhase'], extra: Partial<BodyFrame> = {}): BodyFrame => ({
  ...f,
  speed: 0,
  action,
  posturePhase: phase,
  actionStartedAt: f.action === action && f.posturePhase === phase ? f.actionStartedAt : now,
  ...extra,
});

/**
 * The point a dog faces when it faces the player: out toward the camera, beyond the player's place (the
 * same point as plan.ts viewerPoint, from the player's place alone). A dog sitting right in front of the
 * player faces out of the screen, not across it at the player's feet, so its head never twists to the
 * edge of its turn to look at the player.
 */
export const viewerFrom = (player: Vec2): Vec2 => ({ x: player.x, z: player.z + VIEWER_BEYOND_M });

/** The heading a Desire's face asks for from `pos`, or null when it asks for none ('player' faces the viewer, viewerFrom). */
export function faceHeading(face: Desire['face'], pos: Vec2, player: Vec2): number | null {
  if (face === null) return null;
  if (typeof face === 'number') return face;
  return headingTo(pos, face === 'player' ? viewerFrom(player) : face);
}

const smoothstep = (u: number): number => u * u * (3 - 2 * u);

/** Further than this from the aligned pose is a real miss: only the heading eases, and the mouth's reach decides. */
const REACH_EASE_MAX_M = 0.12;

/**
 * One step of the small ease while a one-shot with a contact cue reaches for a floor point: the
 * heading and position move this step's share of a smoothstep toward the pose whose grip meets the
 * point at contact. Never faster than a stroll or a still turn, never into a prop, a seat's edge or
 * another dog, and never with its muzzle into another dog's body (it holds still instead).
 */
function easeToward(f: BodyFrame, reach: Vec2, contactAt: number, w: BodyWorld): Pick<BodyFrame, 'pos' | 'heading'> {
  const { pack, now } = w;
  const span = contactAt - f.actionStartedAt;
  if (span <= 1e-9) return f;
  const u1 = clamp((now - f.actionStartedAt) / span, 0, 1);
  const u0 = clamp((now - SIM_DT - f.actionStartedAt) / span, 0, 1);
  const left = 1 - smoothstep(u0);
  const share = left <= 1e-9 ? 1 : clamp((smoothstep(u1) - smoothstep(u0)) / left, 0, 1);
  const wantH = headingTo(f.pos, reach);
  const turn = angleDelta(f.heading, wantH);
  const heading = turnToward(f.heading, wantH, Math.min(Math.abs(turn) * share, STILL_TURN_RATE * SIM_DT));
  const ahead = forwardOf(wantH), reachM = gripReach(pack);
  const wantPos = { x: reach.x - ahead.x * reachM, z: reach.z - ahead.z * reachM };
  const gap = distance(f.pos, wantPos);
  const from = { pos: f.pos, heading: f.heading }, self = withHead(pack, w.holding, true);
  if (gap <= 1e-9 || gap > REACH_EASE_MAX_M) return clearPose(from, [{ pos: f.pos, heading }], self, w.neighbours);
  const stepM = Math.min(gap * share, pack.walkSpeed * SIM_DT);
  // Slide round a prop the dog already stands against rather than stopping at it.
  const stepped = { x: f.pos.x + ((wantPos.x - f.pos.x) / gap) * stepM, z: f.pos.z + ((wantPos.z - f.pos.z) / gap) * stepM };
  const pos = settlePoint(stepped, pack.radius, w.layout);
  const clear = distance(pos, f.pos) <= pack.walkSpeed * SIM_DT + 1e-9 && isFree(pos, pack.radius, w.layout) &&
    Math.abs(perchHeightAt(w.layout, pos) - perchHeightAt(w.layout, f.pos)) < 1e-6 &&
    w.neighbours.every((n) => { const d = distance(pos, n.pos); return n.radius <= 0 || d >= pack.radius + n.radius || d >= distance(f.pos, n.pos); });
  const to = clear ? pos : f.pos;
  return clearPose(from, [{ pos: to, heading }, { pos: to, heading: f.heading }, { pos: f.pos, heading }], self, w.neighbours);
}

/**
 * In a visit with a toy still in its grip, a second toy can leave no clear
 * turn in either direction. Round it with a short step toward the player.
 * The same sweep and spacing checks apply all the way round the turn.
 */
function carryRound(f: BodyFrame, target: number, w: BodyWorld, neighbours: readonly Neighbour[]): BodyFrame | null {
  const { pack, layout } = w;
  const toys = neighbours.filter((n) => n.toy);
  if (!toys.length) return null;
  const self = withHead(pack, true, HEAD_DOWN.has(f.action));
  if (sweepClear(f.pos, f.heading, target, 1, self, toys) || sweepClear(f.pos, f.heading, target, -1, self, toys)) return null;

  const step = pack.walkSpeed * SIM_DT;
  const pos = settlePoint(ahead(f.pos, target, step), pack.radius, layout);
  const moved = distance(f.pos, pos), travel = (f.body.carryTurnM ?? 0) + moved;
  const viewer = viewerFrom(layout.player);
  if (moved <= 1e-6 || moved > step + 1e-9 || travel > pack.radius || distance(pos, viewer) >= distance(f.pos, viewer) ||
    !isFree(pos, pack.radius, layout) || perchHeightAt(layout, pos) !== perchHeightAt(layout, f.pos)) return null;
  // Let the turn ease with the step as it follows the edge of a prop.
  const heading = turnToward(f.heading, target, Math.min(STILL_TURN_RATE * SIM_DT, moved / pack.radius));
  if (!footprintsAllow(f, { pos, heading }, self, neighbours)) return null;
  return show(f, resolveAction(pack, 'carry'), w.now, null, {
    pos, heading, speed: moved / SIM_DT, body: { ...f.body, carryTurnM: travel },
  });
}

export function stepBody(frame: BodyFrame, desire: Desire, w: BodyWorld): BodyResult {
  const { pack, now } = w;
  let f = frame;
  let finished: ActionId | null = null;
  let contact: ActionId | null = null;

  // 1. Whatever is timed keeps playing until it is done. A one-shot with its own contact cue eases
  //    toward what it reaches for until then, and makes contact on the step the cue arrives.
  if (f.body.until > now) {
    const gesture = f.body.gesture;
    if (gesture !== null && f.body.contactAt > 0 && contactCue(pack, gesture) !== null) {
      if (desire.reach) f = { ...f, ...easeToward(f, desire.reach, f.body.contactAt, w) };
      if (now + 1e-9 >= f.body.contactAt) {
        contact = gesture;
        f = { ...f, body: { ...f.body, contactAt: 0 } };
      }
    }
    return { ...f, speed: 0, finished, contact, settled: false, held: false };
  }

  // 2. Close the phase or one-shot that just ended. A one-shot still waiting for contact makes it now.
  if (f.posturePhase === 'enter') f = show(f, f.action, now, 'hold', { body: { ...f.body, until: 0 } });
  else if (f.posturePhase === 'exit') f = show(f, resolveAction(pack, 'idle'), now, null, { posture: 'stand', body: { ...f.body, until: 0 } });
  else if (f.body.gesture !== null) {
    finished = f.body.gesture;
    if (f.body.contactAt > 0) contact = f.body.gesture;
    f = { ...f, body: { ...f.body, until: 0, contactAt: 0, gesture: null } };
  }

  const exit = (): BodyResult => ({
    ...show(f, f.action, now, 'exit', { body: { ...f.body, until: now + phaseSeconds(pack, f.posture, 'exit') } }),
    finished,
    contact,
    settled: false,
    held: false,
  });

  // 3. Queued gestures come first; they are authored standing, so a seated dog rises first.
  const [next, ...rest] = f.body.queue;
  // A wait for room counts only for the one-shot it began for, without a break: never passed on to the next one.
  if ((f.body.roomWait ?? 0) > 0 && (next === undefined || f.body.roomWaitFor !== next)) f = { ...f, body: { ...f.body, roomWait: 0, roomWaitFor: undefined } };
  if (next !== undefined) {
    if (f.posture !== 'stand') return exit();
    const action = resolveAction(pack, next);
    // A head-down one-shot (setting a toy down, picking one up) with another dog's head or body just
    // ahead waits a moment for room for its head; setting a toy down, it steps calmly straight back meanwhile.
    const waiting = HEAD_DOWN.has(action) ? waitForRoom(f, next, w) : null;
    if (waiting) return { ...waiting, finished, contact };
    const length = gestureSeconds(pack, next);
    const contactAt = now + (contactCue(pack, next) ?? length);
    return {
      ...show(f, action, now, null, { body: { until: now + length, contactAt, gesture: next, queue: rest, roomWait: 0 } }),
      actionStartedAt: now,
      finished,
      contact,
      settled: false,
      held: false,
    };
  }

  const goalDist = desire.goal ? distance(f.pos, desire.goal) : 0;
  if (f.posture !== 'stand') {
    const mustMove = desire.goal !== null && goalDist > SETTLED_SLACK_M;
    if (mustMove || desire.posture !== f.posture) return exit();
    return { ...f, speed: 0, finished, contact, settled: f.posturePhase === 'hold', held: false };
  }

  // 4. Standing: travel, then face, then settle into the wanted posture or loop. A pack with a meal
  //    pose may stand inside a bowl's circle, so it steps straight back out before going anywhere.
  const align = desire.align === true;
  const exitProps = pack.meal !== undefined;
  const there = (goal: Vec2): boolean =>
    align ? distance(f.pos, goal) <= ALIGN_M : cameTo(f.pos, goal, pack.radius, w.layout, exitProps);
  if (desire.goal && !there(desire.goal)) {
    const speed = desire.gait === 'trot' ? pack.walkSpeed * TROT_FACTOR : pack.walkSpeed;
    // Onto or off a raised seat only by a straight hop from just in front of it (see perchRoute).
    const route = align
      ? alignRoute(f.pos, desire.goal, pack.radius, w.layout)
      : perchRoute(f.pos, desire.goal, pack.radius, w.layout, exitProps);
    const glide = align && route.target === desire.goal;
    // Every move keeps this dog's long body (footprint.ts) clear of the others'.
    const self = withHead(pack, w.holding);
    // Held up a while by a toy lying out right by it, or already under it (its hind end or its chin over it):
    // that toy no longer holds it, so it steps or turns past it, or off it, rather than standing there for good
    // (the review of the toss fixes found a dog backing out from its bowl held by a toy under it for 15 s, and
    // one 3 cm from a ball it could neither turn from nor walk past, through one routine after another).
    // (On its way to a bowl only this trip's own count says so, BodyWorld.tripFor.)
    // (Stepping off the toy it has just turned past, it is over it from the start.)
    const neighbours = w.pastToys ? w.neighbours.filter((n) => !n.toy || n.dog) : Math.min(w.heldFor ?? 0, w.tripFor ?? Infinity) >= TOY_UNDER_ESCAPE_S
      ? w.neighbours.filter((n) => !n.toy || clearance({ pos: f.pos, heading: f.heading, footprint: self }, n) >= 2 * FOOTPRINT_GAP_M)
      : w.neighbours;
    // Out of a prop's circle it backs straight out, keeping its heading, and turns only once clear.
    // Giving way to another dog, it steps calmly straight back (or on) without turning.
    const s = desire.back
      ? stepStraight(f.pos, f.heading, desire.goal, pack.walkSpeed, pack.radius, neighbours, w.layout, SIM_DT, self)
      : route.exit
      ? backOut(f.pos, f.heading, route.target, pack.walkSpeed, pack.radius, neighbours, SIM_DT, self)
      : route.hop
      ? hop(f.pos, f.heading, route.target, pack.walkSpeed, pack.radius, neighbours, SIM_DT, glide, self)
      // (A firm goal held up a moment, or a bowl with toys near the way: on by the way round, Desire.via.)
      : steer(f.pos, f.heading, desire.via && (route.target === desire.goal || align) ? desire.via : route.target, speed, pack.radius, neighbours, w.layout, SIM_DT, self);
    // Held up and all but still for a while: it stands, rather than walking or trotting on the spot.
    // (Waiting for a toy still in the air to come down, it stands at once.)
    // Held up on the spot a while longer (stepping to and fro within a few centimetres; its routine finds
    // another way, or gives up in time), it shows its idle too, never a walk or trot treading on the spot.
    // (Counted here too, whatever the goal, so a hold the brain does not see still stands it still.)
    const was = f.body.slow && Math.abs(f.body.slow.at - (now - SIM_DT)) < 1e-6 ? f.body.slow.seconds : 0;
    const slow = s.speed < CREEP_MPS ? { at: now, seconds: was + SIM_DT } : undefined;
    // (And where it has been over the last TREAD_S, whatever its goal: to and fro, rocking its turn, or creeping.)
    const trail = stepTrail(f.body.trail, s.pos, s.heading, now);
    const treading = trail.points.length > TRAIL_SAMPLES && trail.points.every((p) => distance(p.pos, s.pos) < TREAD_M) &&
      Math.abs(angleDelta((trail.points[0] as { heading: number }).heading, s.heading)) < TREAD_TURN_RAD;
    // (Really getting somewhere, it shows its gait whatever else holds: never its idle sliding along.)
    const drift = stepDrift(f.body.drift, (s.pos.x - f.pos.x) / SIM_DT, (s.pos.z - f.pos.z) / SIM_DT, now);
    const getting = Math.hypot(drift.vx, drift.vz) >= DRIFT_MOVING_MPS;
    const still = s.speed < CREEP_MPS && (desire.firm === 'waiting' || Math.max(w.heldFor ?? 0, slow?.seconds ?? 0) >= HELD_STAND_S);
    const held = !align && !route.hop && !route.exit && (w.heldHere ?? 0) >= TREAD_S;
    // A hop or the final glide into a meal pose slows on purpose. While still steering
    // to the entry, even close to the bowl, or backing out of it, a hold still counts.
    const tread = (!route.hop || route.exit === true) && treading;
    const standing = still || (!getting && (held || tread));
    const gaitAction: ActionId = standing ? 'idle' : w.holding ? 'carry' : desire.gait;
    const moving = show(f, resolveAction(pack, gaitAction), now, null, { body: { ...f.body, slow, trail, drift } });
    return { ...moving, pos: s.pos, heading: s.heading, speed: s.speed, finished, contact, settled: false, held: false };
  }

  // A final pose ends exactly on its point (at most a millimetre away, too small to see).
  if (align && desire.goal && (f.pos.x !== desire.goal.x || f.pos.z !== desire.goal.z)) f = { ...f, pos: desire.goal };
  const target = faceHeading(desire.face, f.pos, w.layout.player);
  const facing = target === null || Math.abs(angleDelta(f.heading, target)) < FACE_TOLERANCE;
  // A turn on the spot that would swing its muzzle or hind end into another dog's body waits until it is clear.
  let turned = target === null ? f.heading : w.round ? angleDelta(0, f.heading + w.round * STILL_TURN_RATE * SIM_DT) : turnToward(f.heading, target, STILL_TURN_RATE * SIM_DT);
  let heading = f.heading;
  if (turned !== heading) {
    const self = withHead(pack, w.holding, HEAD_DOWN.has(f.action));
    const turn = w.stillTurn;
    // Use each toy's size for the whole arc toward the player. At a bowl,
    // use it only after the usual wait inside the extra walking margin.
    // Both keep the full footprint gap, muzzle and every other neighbour.
    // Only the turn onto its food, on its place there and the short way round, may then come nearer to a toy than that
    // gap (the owner, 2026-12-22): never over it at any point of the turn. A toy it would pass over holds it as before.
    // (A turn past the toys, `pastToys`, leaves them all out.)
    const ontoFood = turn?.meal && !w.round ? target : null;
    const neighbours = w.pastToys ? w.neighbours.filter((n) => !n.toy || n.dog) : !turn ? w.neighbours : w.neighbours.flatMap((n) => {
      if (!n.toy || n.dog) return [n];
      const gap = clearance({ pos: f.pos, heading, footprint: self }, n);
      if (!turn.visit && (gap >= 2 * FOOTPRINT_GAP_M || (gap >= FOOTPRINT_GAP_M && turn.heldFor < TOY_UNDER_ESCAPE_S))) return [n];
      const toy = turn.toys.find((t) => t.pos === n.pos);
      if (!toy) return [n];
      const real = { ...n, footprint: { ...n.footprint, halfWidth: toy.reach } };
      if (ontoFood !== null && turnKeepsOff({ pos: f.pos, heading }, ontoFood, STILL_TURN_RATE * SIM_DT, self, real)) return [];
      return [toy.reach < n.footprint.halfWidth ? real : n];
    });
    if (turn?.visit && target !== null) {
      if (w.holding && desire.face === 'player') {
        const step = carryRound(f, target, w, neighbours);
        if (step) return { ...step, finished, contact, settled: false, held: false };
      }
      turned = turnRound(f.pos, heading, target, STILL_TURN_RATE * SIM_DT, self, neighbours);
    }
    heading = clearPose({ pos: f.pos, heading }, [{ pos: f.pos, heading: turned }], self, neighbours).heading;
  }
  if (desire.posture !== 'stand' && facing) {
    return {
      ...show(f, resolveAction(pack, desire.posture), now, 'enter', {
        posture: desire.posture,
        heading,
        body: { ...f.body, until: now + phaseSeconds(pack, desire.posture, 'enter') },
      }),
      actionStartedAt: now,
      finished,
      contact,
      settled: false,
      held: false,
    };
  }
  // A final pose turns until it faces exactly before its loop starts, so the loop blends in still.
  const squared = !align || target === null || Math.abs(angleDelta(heading, target)) <= ALIGN_RAD;
  // A loop with the head down (a sniff, a play bow, eating) puts the nose down well ahead: not with another
  // dog's head or body that close (it stands, head up, instead).
  const shown = resolveAction(pack, desire.loop);
  const loop = HEAD_DOWN.has(shown) && !lowClear({ pos: f.pos, heading }, f.action === shown, w) ? 'idle' : desire.loop;
  const still = show(f, resolveAction(pack, desire.posture === 'stand' && squared ? loop : 'idle'), now, null, { heading });
  return { ...still, finished, contact, settled: desire.posture === 'stand' && facing && squared, held: heading !== turned };
}

/**
 * Whether a dog standing at `at` has room to put its head down (a sniff, a play bow, a pickup): its head
 * down (footprint.ts headSpace), reaching further than standing, keeps the footprint gap from every other
 * dog's body and head. One already showing it goes on (the others keep clear of a lowered head, world.ts),
 * so it never flickers between the two.
 */
function lowClear(at: { readonly pos: Vec2; readonly heading: number }, already: boolean, w: BodyWorld): boolean {
  if (already) return true;
  const head = headSpace(w.pack, w.holding, true);
  return w.neighbours.every((n) => !n.dog || clearance({ pos: at.pos, heading: at.heading, footprint: head }, n) >= FOOTPRINT_GAP_M);
}

/** The longest a head-down one-shot waits for room for its head (BodyClock.roomWait); then it plays where it is. */
const ROOM_WAIT_S = 2;
/**
 * A pickup waits longer (ROOM_WAIT_S for a drop): standing over its toy it has nothing else to do, and the
 * other dog, pressed up against it or standing about, gives way or makes room within a second or so (brain.ts).
 */
const PICKUP_ROOM_WAIT_S = 2.5;
/** How far a dog setting a toy down steps back, at the most, to make room for its head. */
const ROOM_STEP_M = 0.1;

/**
 * A head-down one-shot about to start with no room for its head (lowClear): this step of its wait, or
 * null to start it now (room, or it has waited ROOM_WAIT_S). Setting a toy down, the dog steps calmly
 * straight back meanwhile (the toy goes down wherever its mouth is then); picking one up, it stands still,
 * its mouth kept over the toy, while the other dog moves on.
 */
function waitForRoom(f: BodyFrame, gesture: ActionId, w: BodyWorld): BodyResult | null {
  const waited = f.body.roomWaitFor === gesture ? f.body.roomWait ?? 0 : 0;
  if (waited >= (gesture === 'pickup' ? PICKUP_ROOM_WAIT_S : ROOM_WAIT_S) || lowClear({ pos: f.pos, heading: f.heading }, false, w)) return null;
  const { pack, now } = w;
  let pos = f.pos, speed = 0, heading = f.heading;
  if (gesture !== 'pickup' && isFree(f.pos, pack.radius, w.layout)) {
    const self = withHead(pack, w.holding);
    const ahead = forwardOf(f.heading);
    const back = { x: f.pos.x - ahead.x * ROOM_STEP_M, z: f.pos.z - ahead.z * ROOM_STEP_M };
    const s = stepStraight(f.pos, f.heading, back, pack.walkSpeed, pack.radius, w.neighbours, w.layout, SIM_DT, self);
    pos = s.pos;
    speed = s.speed;
    // With no room behind it either, it turns a little away from the other dog instead, on the spot.
    const other = speed < CREEP_MPS ? nearestDog(f.pos, w.neighbours) : null;
    if (other) {
      const away = -(Math.sign(angleDelta(f.heading, headingTo(f.pos, other.pos))) || 1);
      heading = clearPose({ pos, heading: f.heading }, [{ pos, heading: angleDelta(0, f.heading + away * STILL_TURN_RATE * SIM_DT) }], self, w.neighbours).heading;
    }
  }
  const action = resolveAction(pack, speed >= CREEP_MPS ? (w.holding ? 'carry' : 'walk') : 'idle');
  return { ...show(f, action, now, null, { body: { ...f.body, roomWait: waited + SIM_DT, roomWaitFor: gesture } }), pos, heading, speed, finished: null, contact: null, settled: false, held: false };
}

/** The nearest other dog among the neighbours, or null. */
function nearestDog(pos: Vec2, neighbours: readonly Neighbour[]): Neighbour | null {
  let best: Neighbour | null = null;
  for (const n of neighbours) if (n.dog && (!best || distance(pos, n.pos) < distance(pos, best.pos))) best = n;
  return best;
}

/** Adds a one-shot to the queue unless the same one is already waiting or playing. */
export function queueGesture(body: BodyClock, gesture: ActionId): BodyClock {
  if (body.gesture === gesture || body.queue.includes(gesture)) return body;
  return { ...body, queue: [...body.queue, gesture] };
}
