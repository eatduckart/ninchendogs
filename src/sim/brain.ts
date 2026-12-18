/**
 * DogBrain: one brain for every dog pack. Each step it lets wants rise, keeps petting and
 * crowding honest, answers play invitations, picks or continues a routine, hands the routine's
 * Desire to the posture machine, and derives mood and gaze. Behaviour differs between dogs only
 * through the pack's personality, preferences, habits, want rates and clip timings: no dog id is
 * ever consulted.
 */
import { resolveAction, type DogPack } from '../dogs/types';
import type { HomeLayout } from '../scenes/home/layout';
import { faceHeading, queueGesture, stepBody, type Desire } from './body';
import { mouthPoint, toyContact } from './fetch';
import { answerInvite, askReady, startAsk } from './habits';
import { angleDelta, distance } from './math';
import { deriveMood } from './mood';
import { ALIGN_M, arrived, hopEnd, isFree, propExit, type Neighbour } from './navigation';
import { finish, GIVE_UP_S, reached, stablePosture, startLook, TURN_BACK_S, withinWatch, type Draft, type PlanEnv, type Scratch } from './plan';
import { planRoutine } from './plans';
import { chooseRoutine, restPlace, spaceGoal } from './routines';
import type { Mind, SimDog } from './state';
import { SIM_DT, type LookTarget, type Vec2 } from './types';
import { easeWant, noticeableWant, riseWants } from './wants';

export interface BrainContext {
  readonly pack: DogPack;
  readonly layout: HomeLayout;
  /** Sim time at the end of this step. */
  readonly now: number;
  readonly index: number;
  readonly count: number;
  /** The other dogs at their latest state this step. */
  readonly others: readonly SimDog[];
  readonly neighbours: readonly Neighbour[];
  readonly scratch: Scratch;
  /** Gate G1's shy and mischievous moments (SimContext.newMoods). */
  readonly newMoods: boolean;
  /** Gate G4's visible care boost (SimContext.careBoost); off, `attentive` stays at 0. */
  readonly careBoost: boolean;
}

/** Petting ends by itself this long after the last stroke, in case a pointer-up is lost. */
const PET_TIMEOUT_S = 2.5;
const PET_BOOST_PER_S = 0.08;
const PET_ATTENTION_EASE = 0.1;
/** The care boost eases back toward zero with this time constant (never below zero). */
const ATTENTIVE_EASE_S = 75;
/** Another dog this long inside the comfort radius means it is time to step away calmly. */
const CROWD_S = 2;
const GIVE_SPACE_S = 10;
/** Idle gaze duty cycle: a few seconds of looking, then a long quiet break. */
const GAZE_CYCLE_S = 18;
const GAZE_ON_S = 5;
/** Faster than this counts as moving, for "the other dog started moving". */
const MOVING_MPS = 0.02;
/**
 * Short of its goal and never further than this from where it was held up, a dog is still held up
 * however it steps (to and fro, or round in a small loop), so the routine's give-up still comes.
 */
const HOLD_M = 0.05;
/** Past this, any hold short of a goal ends the routine: a little after a routine's own give-up (GIVE_UP_S), which comes first. */
const HELD_S = GIVE_UP_S + 1;
/** The same goal, for counting a hold (as in stuckTime). */
const SAME_GOAL_M = 0.05;

/**
 * This step's hold short of `goal`: standing still, or stepping about within HOLD_M of where the hold
 * began, adds the step to it; getting anywhere starts it again from here.
 */
function holdShortOf(prev: Mind['stuck'], goal: Vec2, pos: Vec2, speed: number): NonNullable<Mind['stuck']> {
  const same = prev && distance(prev.goal, goal) < SAME_GOAL_M ? prev : null;
  const near = same !== null && distance(pos, same.from) < HOLD_M;
  const from = near ? same.from : pos;
  return speed < MOVING_MPS || near ? { goal, from, seconds: (same?.seconds ?? 0) + SIM_DT } : { goal, from, seconds: 0 };
}

/** Closer than this, another dog feels crowding: 0.3 m for the most tolerant, 0.75 m for the least. */
export const comfortRadius = (pack: DogPack): number => 0.3 + (1 - pack.personality.crowdTolerance) * 0.45;

/** Within 90 degrees of facing straight at the back wall (heading pi is toward -z): its back is to the room. */
export function facesBackWall(heading: number): boolean {
  return Math.abs(angleDelta(Math.PI, heading)) < Math.PI / 2;
}

/**
 * How far from facing the back wall a dog that sits or lies down always turns: 105 degrees, so even
 * at the edge of turning (the body settles within about 11 degrees of its target) it is side-on or
 * partly toward the room, never with its back to it.
 */
const ROOMWARD_RAD = (105 * Math.PI) / 180;

/**
 * The heading a dog settles at when it would like `heading`: unchanged when that already faces the
 * room enough, else turned just far enough toward the room on the side it was already turning
 * (toward the room's middle when it faces the wall square on). Its gaze may still follow what it
 * watches: only the body turns.
 */
export function roomward(heading: number, pos: Vec2): number {
  const off = angleDelta(Math.PI, heading);
  if (Math.abs(off) >= ROOMWARD_RAD) return heading;
  const side = Math.abs(off) > 1e-3 ? Math.sign(off) : pos.x > 0 ? 1 : -1;
  return angleDelta(0, Math.PI + side * ROOMWARD_RAD);
}

function nearestOther(dog: SimDog, others: readonly SimDog[]): SimDog | null {
  let best: SimDog | null = null;
  for (const o of others) if (!best || distance(o.pos, dog.pos) < distance(best.pos, dog.pos)) best = o;
  return best;
}

/** Routines that already involve being close to someone, or moving off, are never cut short by crowding. */
function crowdExempt(d: Draft, petting: boolean): boolean {
  const r = d.routine;
  return petting || r.kind === 'space' || r.kind === 'player' || r.kind === 'toy' || r.kind === 'water' ||
    r.kind === 'ask' || r.kind === 'beg' || r.kind === 'invite' || r.kind === 'dodge' || r.kind === 'romp' ||
    (r.kind === 'food' && r.stage !== 'hopeful');
}

function idleGaze(dog: SimDog, c: BrainContext): Vec2 | 'player' | null {
  if (stablePosture(dog) === 'nap') return null;
  if ((c.now + c.index * 7.3) % GAZE_CYCLE_S > GAZE_ON_S) return null;
  if (c.pack.personality.sociability >= 0.5) return 'player';
  const other = nearestOther(dog, c.others);
  return other && distance(other.pos, dog.pos) < 2.2 ? other.pos : 'player';
}

/**
 * What a glance looks at this step: the player or a point as it is, and a toy wherever it is (in the
 * air, the engine follows it along its arc) only while it lies where the dog can watch it with a turn
 * of its head (plan WATCH_YAW_RAD). Off to one side or behind, the glance waits (a standing dog at
 * ease is already turning to face it, intents.ts noticeStimuli), so the head is never held at the
 * edge of its turn, half away from what it watches.
 */
function watched(at: LookTarget, dog: SimDog, scratch: Scratch): LookTarget | null {
  if (at === 'player' || !('toy' in at)) return at;
  const toy = scratch.toys[at.toy];
  return toy && withinWatch(dog, toy.pos) ? at : null;
}

export function stepDog(dog: SimDog, c: BrainContext): SimDog {
  const { pack, now, scratch } = c;
  const m = dog.mind;
  const env: PlanEnv = {
    dog, pack, layout: c.layout, now, index: c.index, count: c.count, others: c.others, scratch,
    radiusOf: (id) => c.neighbours[c.others.findIndex((other) => other.id === id)]?.radius ?? pack.radius,
  };
  const d: Draft = {
    routine: m.routine,
    wants: riseWants(dog.wants, pack.wantRates, SIM_DT),
    attentive: Math.max(0, dog.attentive * Math.exp(-SIM_DT / ATTENTIVE_EASE_S)),
    rng: dog.rng,
    body: m.body,
    greeted: m.greeted,
    moodHold: m.moodHold,
    ateServing: m.ateServing,
    snubbedServing: m.snubbedServing,
    holding: dog.holding,
  };

  const petting = dog.petting && now - m.petInputAt <= PET_TIMEOUT_S ? dog.petting : null;
  if (petting) {
    d.wants = easeWant(d.wants, 'attention', PET_ATTENTION_EASE * SIM_DT);
    d.attentive = Math.min(1, d.attentive + PET_BOOST_PER_S * m.strokeQuality * SIM_DT);
  }

  // A play invitation aimed at this dog gets one answer (a game of chase, a bounce back, or a look).
  const answered = answerInvite(env, d, m.answered) ?? m.answered;

  const other = nearestOther(dog, c.others);
  const crowded = !crowdExempt(d, petting !== null) && other !== null && distance(other.pos, dog.pos) < comfortRadius(pack);
  let crowdedFor = crowded ? m.crowdedFor + SIM_DT : 0;
  if (crowdedFor >= CROWD_S && other) {
    const goal = spaceGoal(dog.pos, other.pos, pack.radius, c.layout);
    if (goal) d.routine = { kind: 'space', goal, until: now + GIVE_SPACE_S };
    crowdedFor = 0;
  }

  // A turn on the spot held for a while by another dog's body (it stands waiting for room), or a
  // hold short of a goal that the routine's own give-up has not ended (and that is not close enough
  // to settle for): the routine ends quietly and the next one is chosen, so nobody waits for ever.
  let turnHeldFor = m.turnHeldFor, heldShort = m.stuck;
  const longHold = heldShort !== null && heldShort.seconds > HELD_S && !reached(dog, heldShort.goal);
  if (turnHeldFor > GIVE_UP_S || longHold) {
    if (d.routine.kind !== 'idle') finish(d, now);
    turnHeldFor = 0;
    heldShort = null;
  }

  let { askedAt, asks, invitedAt } = m;
  if (now >= d.routine.until) {
    if (d.routine.kind === 'look' && d.routine.then === 'player') {
      // Having turned to watch a toss land, it turns back to the player before anything else: a toss
      // never ends with its back to the player.
      d.routine = startLook(now, 'player', TURN_BACK_S);
    } else if (askReady(dog, pack, d.wants, now)) {
      // attention-bark: one soft bark and a hopeful wait, never more than once a minute.
      d.routine = startAsk(now);
      askedAt = now;
      asks = m.asks + 1;
    } else {
      const next = chooseRoutine({ ...dog, wants: d.wants, rng: d.rng, mind: { ...m, snubbedServing: d.snubbedServing } }, {
        pack, layout: c.layout, now, bowls: scratch.bowls, toys: scratch.toys, others: c.others, index: c.index, count: c.count,
      });
      d.routine = next.routine;
      d.rng = next.rng;
      if (next.routine.kind === 'invite') invitedAt = now;
    }
  }
  // A toy is only ever carried during toy play; anything else sets it down first.
  if (d.holding !== null && d.routine.kind !== 'toy') d.body = queueGesture(d.body, 'drop');

  let desire: Desire = planRoutine(env, d);
  if (petting) {
    const posture = stablePosture(dog);
    desire = { posture, goal: null, gait: 'walk', face: posture === 'stand' ? 'player' : null, loop: 'petted', lookAt: 'player' };
  } else if (m.wagUntil > now && desire.goal === null && desire.posture === 'stand' && desire.loop === 'idle') {
    desire = { ...desire, loop: 'wag' };
  }
  const glance = m.glance && m.glance.until > now ? m.glance : null;
  const glancing = glance ? watched(glance.at, dog, scratch) : null;
  if (glancing) desire = { ...desire, lookAt: glancing };
  else if (desire.lookAt === null && desire.goal === null) desire = { ...desire, lookAt: idleGaze(dog, c) };

  // Blocked short of a loose goal for a while: settle here rather than press on (never part-way up onto a seat).
  // A final pose (a meal at the bowl) is never loose: the body keeps it exact.
  const goal = desire.goal;
  const aligned = desire.align === true;
  if (goal && !desire.align && reached(dog, goal) && (arrived(dog.pos, goal) || isFree(dog.pos, pack.radius, c.layout))) {
    desire = { ...desire, goal: null };
  }
  // Stopped part-way through a hop onto or off a seat (a stroke, a look at something): finish the hop
  // first, at whichever end is nearer, keeping the routine's posture and any petting for when it lands.
  if (desire.goal === null) {
    const end = hopEnd(dog.pos, pack.radius, c.layout);
    if (end && !arrived(dog.pos, end)) desire = { ...desire, goal: end };
  }
  // Still inside a bowl's circle after a meal pose, with nowhere to go: step straight back out first,
  // so it never sits or lies down with its front in the bowl. Being stroked there is fine where it stands.
  if (pack.meal && !petting && desire.goal === null && !desire.align) {
    const out = propExit(dog.pos, pack.radius, c.layout);
    if (out) desire = { ...desire, goal: out };
  }
  // Never sit or lie down across a bed's rim: step just clear of it first.
  if (!petting && desire.goal === null && desire.posture !== 'stand' && stablePosture(dog) === 'stand') {
    const place = restPlace(dog.pos, desire.posture, pack.radius, c.layout);
    if (place) desire = { ...desire, goal: place };
  }
  // A dog sitting or lying down always faces the room: never with its back to it, facing the window
  // wall (the portrayal red flags, 8.2 turning away and 8.4 waiting at a window). With nowhere in
  // particular to face, the heading is chosen once as it settles and kept in its rest routine; a
  // dog settling to watch something behind it turns its body roomward and only looks round.
  const settling = !petting && desire.posture !== 'stand' && stablePosture(dog) === 'stand' &&
    (desire.goal === null || arrived(dog.pos, desire.goal));
  if (settling) {
    const wanted = faceHeading(desire.face, dog.pos, c.layout.player);
    const heading = roomward(wanted ?? dog.heading, dog.pos);
    if (wanted === null && d.routine.kind === 'rest' && d.routine.facing === null) d.routine = { ...d.routine, facing: heading };
    if (wanted === null || heading !== wanted) desire = { ...desire, face: heading };
  }
  const frame = {
    pos: dog.pos, heading: dog.heading, speed: dog.speed, action: dog.action, actionStartedAt: dog.actionStartedAt,
    posturePhase: dog.posturePhase, posture: dog.posture, body: d.body,
  };
  const res = stepBody(frame, desire, { pack, layout: c.layout, neighbours: c.neighbours, holding: d.holding !== null, now });
  d.body = res.body;
  // Toys change hands at the one-shot's contact; the clip itself plays on to its end.
  if (res.contact === 'pickup' || res.contact === 'drop') toyContact(env, d, res.contact, res.pos, res.heading);
  if (d.holding !== null) {
    const toy = scratch.toys[d.holding];
    if (toy) scratch.toys[d.holding] = { ...toy, heldBy: dog.id, inFlight: null, pos: mouthPoint(res.pos, res.heading, pack) };
  }

  // Authored gestures and naps keep their own head motion; the gaze layer stays out of them, and out
  // of an eat clip that aims the head itself at the bowl (a player's glance still lifts it).
  const clipAims = pack.meal?.clipAimsHead === true && glancing === null && desire.lookAt !== 'player' &&
    res.action === resolveAction(pack, 'eat') && (d.routine.kind === 'food' || d.routine.kind === 'water');
  const lookAt = res.body.gesture !== null || res.posture === 'nap' || clipAims ? null : desire.lookAt;
  const shownWant = noticeableWant({ wants: d.wants });
  const next: SimDog = {
    id: dog.id,
    pos: res.pos,
    heading: res.heading,
    speed: res.speed,
    action: res.action,
    actionStartedAt: res.actionStartedAt,
    posturePhase: res.posturePhase,
    posture: res.posture,
    mood: dog.mood,
    wants: d.wants,
    // Gate G4 "nothing extra": care still eases wants (above), but leaves no boost behind.
    attentive: c.careBoost ? d.attentive : 0,
    lookAt,
    holding: d.holding,
    petting,
    rng: d.rng,
    mind: {
      ...m,
      routine: d.routine,
      body: d.body,
      greeted: d.greeted,
      crowdedFor,
      // Short of a final pose means further than the body's own exactness allows, not just the loose arrival.
      stuck: goal && (aligned ? distance(res.pos, goal) > ALIGN_M : !arrived(res.pos, goal)) ? holdShortOf(heldShort, goal, res.pos, res.speed) : null,
      turnHeldFor: res.held ? turnHeldFor + SIM_DT : 0,
      glance,
      moodHold: d.moodHold && d.moodHold.until > now ? d.moodHold : null,
      ateServing: d.ateServing,
      snubbedServing: d.snubbedServing,
      startedMovingAt: dog.speed < MOVING_MPS && res.speed >= MOVING_MPS ? now : m.startedMovingAt,
      shownWant,
      askedAt,
      asks,
      invitedAt,
      answered,
    },
  };
  const mood = deriveMood(next, next.mind, now, c.newMoods);
  if (mood !== dog.mood) scratch.events.push({ kind: 'mood', dog: dog.id, mood });
  if (shownWant !== m.shownWant) scratch.events.push({ kind: 'want', dog: dog.id, want: shownWant });
  return mood === dog.mood ? next : { ...next, mood };
}
