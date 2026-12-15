/**
 * DogBrain: one brain for every dog pack. Each step it lets wants rise, keeps petting and
 * crowding honest, picks or continues a routine, hands the routine's Desire to the posture
 * machine, and derives mood and gaze. Behaviour differs between dogs only through the pack's
 * personality, preferences, want rates and clip timings: no dog id is ever consulted.
 */
import type { DogPack } from '../dogs/types';
import type { HomeLayout } from '../scenes/home/layout';
import { queueGesture, stepBody, type Desire } from './body';
import { mouthPoint, toyGestureDone } from './fetch';
import { distance } from './math';
import { deriveMood } from './mood';
import { arrived, type Neighbour } from './navigation';
import { reached, stablePosture, stuckTime, type Draft, type PlanEnv, type Scratch } from './plan';
import { planRoutine } from './plans';
import { chooseRoutine, spaceGoal } from './routines';
import type { SimDog } from './state';
import { SIM_DT, type Vec2 } from './types';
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

/** Closer than this, another dog feels crowding: 0.3 m for the most tolerant, 0.75 m for the least. */
const comfortRadius = (pack: DogPack): number => 0.3 + (1 - pack.personality.crowdTolerance) * 0.45;

function nearestOther(dog: SimDog, others: readonly SimDog[]): SimDog | null {
  let best: SimDog | null = null;
  for (const o of others) if (!best || distance(o.pos, dog.pos) < distance(best.pos, dog.pos)) best = o;
  return best;
}

/** Routines that already involve being close to someone are never cut short by crowding. */
function crowdExempt(d: Draft, petting: boolean): boolean {
  const r = d.routine;
  return petting || r.kind === 'space' || r.kind === 'player' || r.kind === 'toy' || r.kind === 'water' ||
    (r.kind === 'food' && r.stage !== 'hopeful');
}

function idleGaze(dog: SimDog, c: BrainContext): Vec2 | 'player' | null {
  if (stablePosture(dog) === 'nap') return null;
  if ((c.now + c.index * 7.3) % GAZE_CYCLE_S > GAZE_ON_S) return null;
  if (c.pack.personality.sociability >= 0.5) return 'player';
  const other = nearestOther(dog, c.others);
  return other && distance(other.pos, dog.pos) < 2.2 ? other.pos : 'player';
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

  const other = nearestOther(dog, c.others);
  const crowded = !crowdExempt(d, petting !== null) && other !== null && distance(other.pos, dog.pos) < comfortRadius(pack);
  let crowdedFor = crowded ? m.crowdedFor + SIM_DT : 0;
  if (crowdedFor >= CROWD_S && other) {
    const goal = spaceGoal(dog.pos, other.pos, pack.radius, c.layout);
    if (goal) d.routine = { kind: 'space', goal, until: now + GIVE_SPACE_S };
    crowdedFor = 0;
  }

  if (now >= d.routine.until) {
    const next = chooseRoutine({ ...dog, wants: d.wants, rng: d.rng, mind: { ...m, snubbedServing: d.snubbedServing } }, {
      pack, layout: c.layout, now, bowls: scratch.bowls, toys: scratch.toys, others: c.others,
    });
    d.routine = next.routine;
    d.rng = next.rng;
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
  if (glance) desire = { ...desire, lookAt: glance.at };
  else if (desire.lookAt === null && desire.goal === null) desire = { ...desire, lookAt: idleGaze(dog, c) };

  // Blocked short of a loose goal for a while: settle here rather than press on.
  const goal = desire.goal;
  if (goal && reached(dog, goal)) desire = { ...desire, goal: null };
  const frame = {
    pos: dog.pos, heading: dog.heading, speed: dog.speed, action: dog.action, actionStartedAt: dog.actionStartedAt,
    posturePhase: dog.posturePhase, posture: dog.posture, body: d.body,
  };
  const res = stepBody(frame, desire, { pack, layout: c.layout, neighbours: c.neighbours, holding: d.holding !== null, now });
  d.body = res.body;
  if (res.finished === 'pickup' || res.finished === 'drop') toyGestureDone(env, d, res.finished, res.pos, res.heading);
  if (d.holding !== null) {
    const toy = scratch.toys[d.holding];
    if (toy) scratch.toys[d.holding] = { ...toy, heldBy: dog.id, inFlight: null, pos: mouthPoint(res.pos, res.heading, pack) };
  }

  // Authored gestures and naps keep their own head motion; the gaze layer stays out of them.
  const lookAt = res.body.gesture !== null || res.posture === 'nap' ? null : desire.lookAt;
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
    attentive: d.attentive,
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
      stuck: goal && !arrived(res.pos, goal) && res.speed < MOVING_MPS ? { goal, seconds: stuckTime(dog, goal) + SIM_DT } : null,
      glance,
      moodHold: d.moodHold && d.moodHold.until > now ? d.moodHold : null,
      ateServing: d.ateServing,
      snubbedServing: d.snubbedServing,
      startedMovingAt: dog.speed < MOVING_MPS && res.speed >= MOVING_MPS ? now : m.startedMovingAt,
      shownWant,
    },
  };
  const mood = deriveMood(next, next.mind, now);
  if (mood !== dog.mood) scratch.events.push({ kind: 'mood', dog: dog.id, mood });
  if (shownWant !== m.shownWant) scratch.events.push({ kind: 'want', dog: dog.id, want: shownWant });
  return mood === dog.mood ? next : { ...next, mood };
}
