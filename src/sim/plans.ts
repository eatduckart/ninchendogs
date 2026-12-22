/**
 * Turns the dog's current routine into a Desire for the posture machine. Food, water, toy play and
 * pack habits have their own modules; the quieter routines live here.
 */
import { activeHabit } from '../dogs/types';
import { queueGesture, type Desire } from './body';
import { planFood, planWater } from './care';
import { planToy } from './fetch';
import { planApproach, planAsk, planBeg, planDodge, planInvite, planRomp } from './habits';
import { angleDelta, distance } from './math';
import { ALIGN_RAD } from './navigation';
import {
  besidePlayer, emit, finish, playerSlot, reached, still, stablePosture, travel, viewerPoint, withinWatch, type Draft, type PlanEnv,
} from './plan';
import { randomRange } from './rng';
import type { RestPosture, Routine } from './state';
import { SIM_DT } from './types';
import { easeWant } from './wants';

/** How much each resting posture eases the rest want, per second once settled. */
const REST_EASE: Readonly<Record<RestPosture, number>> = { sit: 0.01, lie: 0.025, nap: 0.06 };
const GREET_BOOST = 0.05;

export function planRoutine(env: PlanEnv, d: Draft): Desire {
  const r = d.routine;
  switch (r.kind) {
    case 'idle':
      return still(stablePosture(env.dog));
    case 'attend': {
      const rest = stablePosture(env.dog);
      const posture = rest === 'nap' ? 'stand' : rest;
      return still(posture, 'idle', posture === 'stand' ? 'player' : null, 'player');
    }
    case 'wander':
      return planWander(env, d, r);
    case 'sniff':
      return still('stand', 'sniff');
    case 'look': {
      const posture = r.wake ? 'stand' : stablePosture(env.dog);
      return still(posture, 'idle', posture === 'stand' ? r.at : null, r.at);
    }
    case 'rest':
      return planRest(env, d, r);
    case 'food':
      return planFood(env, d, r);
    case 'water':
      return planWater(env, d, r);
    case 'toy':
      return planToy(env, d, r);
    case 'player':
      return planPlayer(env, d, r);
    case 'watch':
      return planWatch(env, d, r);
    case 'space':
      if (r.facing !== undefined) {
        // Turn first. The same short step used for giving way keeps this
        // heading as it moves, even if the companion has started moving too.
        if (reached(env.dog, r.goal) || env.others.some((other) =>
          distance(other.pos, r.goal) < distance(other.pos, env.dog.pos))) {
          finish(d, env.now);
          return still('stand', 'idle', 'player', 'player');
        }
        if (Math.abs(angleDelta(env.dog.heading, r.facing)) > ALIGN_RAD) return still('stand', 'idle', r.facing, 'player');
        return { ...travel(r.goal, 'walk', 'player', 'stand', 'player'), back: true };
      }
      if (reached(env.dog, r.goal)) finish(d, env.now);
      return travel(r.goal, 'walk', null);
    case 'ask':
      return planAsk(env, d, r);
    case 'beg':
      return planBeg(env, d, r);
    case 'invite':
      return planInvite(env, d, r);
    case 'dodge':
      return planDodge(env, d, r);
    case 'romp':
      return planRomp(env, d, r);
    case 'approach':
      return planApproach(env, d, r);
  }
}

function planWander(env: PlanEnv, d: Draft, r: Extract<Routine, { kind: 'wander' }>): Desire {
  if (!reached(env.dog, r.goal)) return travel(r.goal, 'walk', null);
  if (r.then === 'sniff') {
    const [seconds, rng] = randomRange(d.rng, 2, 4);
    d.rng = rng;
    d.routine = { kind: 'sniff', until: env.now + seconds };
    return still('stand', 'sniff');
  }
  d.body = queueGesture(d.body, 'look_around');
  d.routine = { kind: 'idle', until: env.now + 2.5 };
  return still('stand');
}

function planRest(env: PlanEnv, d: Draft, r: Extract<Routine, { kind: 'rest' }>): Desire {
  const { dog, now } = env;
  const settled = dog.posture === r.posture && dog.posturePhase === 'hold';
  if (settled) {
    const settledAt = r.settledAt ?? now;
    if (r.settledAt === null) {
      d.routine = { ...r, settledAt };
      // touching-nap: told once, as the dog settles against the player.
      if (r.touching) emit(env, { kind: 'habit', dog: dog.id, habit: 'touching-nap' });
    }
    d.wants = easeWant(d.wants, 'rest', REST_EASE[r.posture] * SIM_DT);
    const rested = r.posture === 'nap' && now - settledAt > 12 && d.wants.rest < 0.03;
    if (now >= settledAt + r.hold || rested) {
      finish(d, now);
      // Waking from a nap ends with a stretch once standing; it is queued, never forced.
      if (r.posture === 'nap') d.body = queueGesture(d.body, 'stretch');
    }
  }
  return r.goal ? travel(r.goal, 'walk', r.facing, r.posture) : still(r.posture, 'idle', r.facing);
}

function planPlayer(env: PlanEnv, d: Draft, r: Extract<Routine, { kind: 'player' }>): Desire {
  const { dog, now, pack, layout } = env;
  const slot = playerSlot(env);
  if (r.stage === 'go') {
    // paws-up-greet: the first greeting of a session comes right up close for a paws-up lean.
    const lean = r.called && !d.greeted && activeHabit(pack, 'paws-up-greet') !== undefined;
    const target = lean ? besidePlayer(layout, pack, env.index, env.count) : slot;
    if (!reached(dog, target)) {
      return travel(target, r.called ? 'trot' : 'walk', 'player', 'stand', distance(dog.pos, target) < 1.2 ? 'player' : null);
    }
    if (r.called && !d.greeted) {
      d.greeted = true;
      d.body = queueGesture(d.body, 'greet');
      d.moodHold = { mood: 'excited', until: now + 3 };
      d.attentive = Math.min(1, d.attentive + GREET_BOOST);
      emit(env, { kind: 'greet', dog: dog.id });
      const cue = pack.sounds.greet;
      if (cue) emit(env, { kind: 'cue', dog: dog.id, cue });
      // The paws-up lean is told after the greeting, so its own line is the one shown.
      if (lean) emit(env, { kind: 'habit', dog: dog.id, habit: 'paws-up-greet' });
    }
    d.routine = { ...r, stage: 'stay', stageUntil: now + (r.called ? 6 : 3 + pack.personality.sociability * 6) };
    return still('stand', 'idle', 'player', 'player');
  }
  if (now >= r.stageUntil) finish(d, now);
  d.wants = easeWant(d.wants, 'attention', 0.01 * SIM_DT);
  // lap-rest: lie right up against the player, as on a lap (told once a stay, as it settles);
  // otherwise sit in front of them.
  if (activeHabit(pack, 'lap-rest')) {
    if (!r.lapped && d.routine === r && dog.posture === 'lie' && dog.posturePhase === 'hold') {
      d.routine = { ...r, lapped: true };
      emit(env, { kind: 'habit', dog: dog.id, habit: 'lap-rest' });
    }
    return travel(besidePlayer(layout, pack, env.index, env.count), 'walk', 'player', 'lie', 'player');
  }
  // Sitting just in front of the player's place: facing out toward the viewer, looking up at the player
  // (facing the player's place a hand's width away, it would sit twisted to look at the viewer).
  return travel(slot, 'walk', viewerPoint(layout), 'sit', 'player');
}

function planWatch(env: PlanEnv, d: Draft, r: Extract<Routine, { kind: 'watch' }>): Desire {
  const { dog, pack } = env;
  if (r.target !== null) {
    const other = env.others.find((o) => o.id === r.target);
    if (!other) {
      finish(d, env.now);
      return still(stablePosture(dog));
    }
    // Sitting, its body faces out toward the viewer (brain.ts seatedHeading): it watches with a turn of its
    // head while the other dog is within that turn, else it looks out at the player rather than hold its
    // head at the edge of its turn.
    const sits = pack.personality.focus >= 0.5;
    const seen = !sits || stablePosture(dog) !== 'sit' || withinWatch(dog, other.pos);
    return still(sits ? 'sit' : 'stand', 'idle', other.pos, seen ? other.pos : 'player');
  }
  // Calmly watching the room from right here, facing in. Never sitting at the window with its back
  // to the room, gazing out: that reads as waiting at a window (the portrayal red flags, 8.4).
  return still(pack.personality.focus >= 0.5 ? 'sit' : 'stand', 'idle', 'player', 'player');
}
