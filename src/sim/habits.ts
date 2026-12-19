/**
 * Pack habits (DogPack.habits) as behaviour, plus the shy and mischievous moments that come from
 * personality. A habit shows only for a dog whose pack declares it and whose traits fit it
 * (activeHabit); nothing here asks which dog it is. Every moment is gentle and short, ends by
 * itself, and leaves the dog content: never a fright, a scolding or a refusal.
 *
 * Shy is only ever about something new: a spot on the floor the player points to for the first
 * time, or a toy the dog has not seen this session, and only the first SHY_MAX times a session. It
 * never comes from the player: a call, a tap or a stroke always gets the same warm answer, however
 * long it has been, and ends a shy moment at once. Shy and mischievous show only while gate G1's
 * `dogs.newMoods` switch is on (SimContext.newMoods), as they wait on the owner's confirmation.
 */
import { activeHabit, type DogPack } from '../dogs/types';
import type { HomeLayout } from '../scenes/home/layout';
import { queueGesture, type Desire } from './body';
import { ahead, angleDelta, distance, headingTo } from './math';
import { reachablePoint, settlePoint } from './navigation';
import {
  bowlPlaces, emit, finish, GIVE_UP_S, playerSlot, reached, startFood, still, stablePosture, stuckTime, toward, travel, viewerPoint, type Draft, type PlanEnv,
} from './plan';
import { nextRandom, randomRange } from './rng';
import type { Routine, SimDog } from './state';
import type { Vec2 } from './types';
import { NOTICE_AT, type Wants } from './wants';

type Of<K extends Routine['kind']> = Extract<Routine, { kind: K }>;

// --- Shy: personality, not a habit. Watching something new from a little way off, then curious. ---

/** Below this boldness a dog is shy of something new for a moment. */
export const SHY_BOLDNESS = 0.5;

export const isShy = (pack: DogPack): boolean => pack.personality.boldness < SHY_BOLDNESS;

/** A shy dog is shy of something new only this many times a session; after that, new things are simply interesting. */
export const SHY_MAX = 2;

/** Whether this dog can still have a shy moment this session. */
export const shyReady = (dog: SimDog, pack: DogPack): boolean => isShy(pack) && dog.mind.shyMoments < SHY_MAX;

/** A tapped spot this close to one the player has already pointed this dog to is nothing new. */
const NEW_SPOT_M = 0.8;

/** Whether the player pointing here is something new to this dog this session. */
export const isNewSpot = (dog: SimDog, at: Vec2): boolean => dog.mind.seenSpots.every((p) => distance(p, at) >= NEW_SPOT_M);

/**
 * The dog's pointed-to spots with this one added. Every spot is kept for the whole session; a spot
 * near one already kept adds nothing, so the list stays short (the room holds only a dozen or so).
 */
export const withSpot = (dog: SimDog, at: Vec2): readonly Vec2[] => (isNewSpot(dog, at) ? [...dog.mind.seenSpots, at] : dog.mind.seenSpots);

/**
 * Something new on the floor: a shy moment watching it from here (the only shy part), then, curious,
 * a little closer at a walk, a pause, and a sniff.
 */
export function startApproach(dog: SimDog, pack: DogPack, at: Vec2, layout: HomeLayout, now: number): { readonly routine: Routine; readonly rng: number } {
  const [watch, rng] = randomRange(dog.rng, 1.5, 3);
  const goal = reachablePoint(toward(at, dog.pos, 0.3 + pack.radius), pack.radius, layout);
  return { routine: { kind: 'approach', at, goal, stage: 'watch', stageUntil: now + watch, until: now + 25 }, rng };
}

export function planApproach(env: PlanEnv, d: Draft, r: Of<'approach'>): Desire {
  const { dog, now } = env;
  switch (r.stage) {
    case 'watch': {
      if (now >= r.stageUntil) d.routine = { ...r, stage: 'near' };
      const posture = stablePosture(dog);
      return still(posture, 'idle', posture === 'stand' ? r.at : null, r.at);
    }
    case 'near':
      if (reached(dog, r.goal) || stuckTime(dog, r.goal) > GIVE_UP_S) d.routine = { ...r, stage: 'pause', stageUntil: now + 1.2 };
      return travel(r.goal, 'walk', r.at, 'stand', r.at);
    case 'pause':
      if (now >= r.stageUntil) d.routine = { ...r, stage: 'sniff', stageUntil: now + 2.5 };
      return still('stand', 'idle', r.at, r.at);
    case 'sniff':
      if (now >= r.stageUntil) finish(d, now);
      return still('stand', 'sniff', r.at, r.at);
  }
}

// --- attention-bark ---

/** Ignored this long while wanting attention before one soft bark. */
const ASK_IGNORED_S = 40;
/** Never more than once a minute; each bark that goes unanswered doubles the wait, up to eight minutes. */
const ASK_GAP_S = 60;
const ASK_GAP_MAX_S = 480;
/**
 * After this many unanswered barks the dog stops asking until the player next reaches out: the
 * game never keeps calling for the player by itself (the portrayal contract, 4.4 and 5.5).
 */
export const ASK_MAX = 3;
const ASK_WAIT_S = 7;

export function askReady(dog: SimDog, pack: DogPack, wants: Wants, now: number): boolean {
  if (!activeHabit(pack, 'attention-bark') || !pack.sounds.bark) return false;
  const m = dog.mind;
  if (m.asks >= ASK_MAX) return false;
  if (wants.attention < NOTICE_AT || now - m.attendedAt < ASK_IGNORED_S) return false;
  if (dog.petting !== null || dog.holding !== null || stablePosture(dog) === 'nap') return false;
  return m.askedAt < 0 || now - m.askedAt >= Math.min(ASK_GAP_MAX_S, ASK_GAP_S * 2 ** m.asks);
}

export const startAsk = (now: number): Routine => ({ kind: 'ask', stage: 'face', stageUntil: now + 2, until: now + 18 });

export function planAsk(env: PlanEnv, d: Draft, r: Of<'ask'>): Desire {
  const { dog, pack, now, layout } = env;
  if (r.stage === 'face') {
    const facing = stablePosture(dog) === 'stand' && Math.abs(angleDelta(dog.heading, headingTo(dog.pos, viewerPoint(layout)))) < 0.25;
    if (facing || now >= r.stageUntil) {
      const habit = activeHabit(pack, 'attention-bark');
      const cue = pack.sounds.bark;
      if (cue) emit(env, { kind: 'cue', dog: dog.id, cue });
      emit(env, { kind: 'habit', dog: dog.id, habit: 'attention-bark' });
      if (habit) d.body = queueGesture(d.body, habit.gesture);
      d.routine = { ...r, stage: 'wait', stageUntil: now + ASK_WAIT_S };
    }
    return still('stand', 'idle', 'player', 'player');
  }
  if (now >= r.stageUntil) finish(d, now);
  // A hopeful wait, sitting and looking at the player.
  return still('sit', 'idle', 'player', 'player');
}

// --- begging ---

const BEG_S = 30;

/** Free to come and beg: not being petted, carrying, napping, or already busy with food, water or a call. */
export function begReady(dog: SimDog, pack: DogPack): boolean {
  if (!activeHabit(pack, 'begging') || dog.petting !== null || dog.holding !== null || stablePosture(dog) === 'nap') return false;
  const r = dog.mind.routine;
  if (r.kind === 'player') return !(r.called && r.stage === 'go');
  return !(r.kind === 'food' || r.kind === 'water' || r.kind === 'toy' || r.kind === 'dodge' || (r.kind === 'rest' && r.posture === 'nap'));
}

export const startBeg = (now: number): Routine => ({ kind: 'beg', until: now + BEG_S });

export function planBeg(env: PlanEnv, d: Draft, r: Of<'beg'>): Desire {
  const { scratch, now, dog } = env;
  // Food in the bowl that this dog has not had yet: off to eat (that is what it was waiting for).
  if (scratch.bowls.food !== null && scratch.bowls.foodLeft > 0 && !d.ateServing) {
    // A serving that arrived during a stroke waits for resumeServings to offer it.
    // After the stroke leave the route from the player's side to the bowl clear.
    if (dog.mind.pendingServing) {
      if (dog.petting || scratch.eater === null) return still(stablePosture(dog));
      return travel(bowlPlaces(env, 'food-bowl').wait, 'walk', 'player', 'sit', 'player');
    }
    d.routine = startFood(now);
    return still(stablePosture(dog));
  }
  if (now >= r.until) finish(d, now);
  const slot = playerSlot(env);
  // Sitting just in front of the player's place: facing out toward the viewer, looking up at the player.
  return travel(slot, distance(dog.pos, slot) > 1.2 ? 'trot' : 'walk', viewerPoint(env.layout), 'sit', 'player');
}

// --- keep-away ---

export function keepAwayReady(dog: SimDog, pack: DogPack): boolean {
  const r = dog.mind.routine;
  return activeHabit(pack, 'keep-away') !== undefined && dog.holding !== null && r.kind === 'toy' && !r.teased &&
    (r.stage === 'carry' || r.stage === 'play' || r.stage === 'slip');
}

/** Off with the toy in a loop around the player, then back to be caught (the carry stage drops it there). */
export function startKeepAway(dog: SimDog, pack: DogPack, layout: HomeLayout, now: number): { readonly routine: Routine; readonly rng: number } {
  const r = dog.mind.routine as Of<'toy'>;
  const [u, rng] = nextRandom(dog.rng);
  const side = u < 0.5 ? -1 : 1;
  const out = headingTo(layout.player, dog.pos);
  const reach = Math.max(0.7, distance(layout.player, dog.pos));
  const points = [
    reachablePoint(ahead(layout.player, out + side * 0.6, reach + 0.45), pack.radius, layout),
    reachablePoint(ahead(layout.player, out + side * 1.3, reach + 0.25), pack.radius, layout),
  ];
  return {
    routine: { ...r, stage: 'tease', toPlayer: true, points, leg: 0, teased: true, stageUntil: 0, until: Math.max(r.until, now + 22) },
    rng,
  };
}

/** Where a dog that keeps a toy for itself slips off to: a little way from the player and the others. */
export function slipPoint(env: PlanEnv, pos: Vec2): Vec2 {
  const { layout, pack, others } = env;
  let away = forwardFrom(layout.player, pos);
  for (const o of others) {
    const d = distance(o.pos, pos);
    if (d < 1.2 && d > 1e-6) away = { x: away.x + (pos.x - o.pos.x) / d, z: away.z + (pos.z - o.pos.z) / d };
  }
  const len = Math.hypot(away.x, away.z) || 1;
  return reachablePoint({ x: pos.x + (away.x / len) * 0.7, z: pos.z + (away.z / len) * 0.7 }, pack.radius, layout);
}

const forwardFrom = (from: Vec2, to: Vec2): Vec2 => {
  const d = distance(from, to);
  return d > 1e-6 ? { x: (to.x - from.x) / d, z: (to.z - from.z) / d } : { x: 0, z: -1 };
};

// --- play invitations and play-flee ---

/** Only a playful, lively dog invites another to play, and not more than once in this long. */
const INVITE_PLAYFULNESS = 0.7;
const INVITE_ENERGY = 0.5;
const INVITE_GAP_S = 45;
/** How far from the other dog the invitation bounce happens. */
const INVITE_STAND_M = 0.55;

/** At ease and free to be invited: awake, up and about, not eating, drinking, playing, resting or being petted. */
export function freeToPlay(o: SimDog): boolean {
  if (o.petting !== null || o.holding !== null || o.posture !== 'stand') return false;
  const k = o.mind.routine.kind;
  return k === 'idle' || k === 'wander' || k === 'sniff' || k === 'look' || k === 'watch';
}

export function inviteTarget(dog: SimDog, pack: DogPack, others: readonly SimDog[], now: number): SimDog | null {
  const p = pack.personality;
  if (p.playfulness < INVITE_PLAYFULNESS || p.energy < INVITE_ENERGY) return null;
  if (dog.mind.invitedAt >= 0 && now - dog.mind.invitedAt < INVITE_GAP_S) return null;
  let best: SimDog | null = null;
  for (const o of others) if (freeToPlay(o) && (!best || distance(o.pos, dog.pos) < distance(best.pos, dog.pos))) best = o;
  return best;
}

export function planInvite(env: PlanEnv, d: Draft, r: Of<'invite'>): Desire {
  const { dog, now, pack, layout } = env;
  const target = env.others.find((o) => o.id === r.target);
  if (!target || now >= r.until) {
    finish(d, now);
    return still(stablePosture(dog));
  }
  if (r.stage === 'go') {
    if (!freeToPlay(target)) {
      finish(d, now);
      return still(stablePosture(dog));
    }
    const at = settlePoint(toward(target.pos, dog.pos, INVITE_STAND_M), pack.radius, layout);
    if (reached(dog, at) || distance(dog.pos, target.pos) < INVITE_STAND_M + 0.05) {
      const [seconds, rng] = randomRange(d.rng, 2, 3);
      d.rng = rng;
      d.routine = { ...r, stage: 'bounce', stageUntil: now + seconds };
      return still('stand', 'play_bounce', target.pos, target.pos);
    }
    if (stuckTime(dog, at) > GIVE_UP_S) finish(d, now);
    return travel(at, 'trot', target.pos, 'stand', target.pos);
  }
  if (now >= r.stageUntil) finish(d, now);
  return still('stand', 'play_bounce', target.pos, target.pos);
}

/**
 * Answers a play invitation aimed at this dog, once each: a dog with play-flee runs off lightly and
 * circles back; another playful dog bounces back; a calmer one simply watches. Returns the key of
 * the invitation answered this step, if any.
 */
export function answerInvite(env: PlanEnv, d: Draft, answered: string | null): string | null {
  const { dog, pack, now, layout } = env;
  for (const o of env.others) {
    const r = o.mind.routine;
    if (r.kind !== 'invite' || r.target !== dog.id || r.stage !== 'bounce') continue;
    const key = `${o.id}@${r.until}`;
    if (answered === key || !freeToPlay(dog)) return null;
    if (activeHabit(pack, 'play-flee')) {
      const [u, rng] = nextRandom(d.rng);
      d.rng = rng;
      const side = u < 0.5 ? -1 : 1;
      const away = headingTo(o.pos, dog.pos);
      const points = [
        reachablePoint(ahead(dog.pos, away + side * 0.5, 1), pack.radius, layout),
        reachablePoint(ahead(o.pos, away + side * 1.7, 0.9), pack.radius, layout),
      ];
      d.routine = { kind: 'dodge', from: o.id, points, leg: 0, stageUntil: 0, until: now + 16 };
      emit(env, { kind: 'habit', dog: dog.id, habit: 'play-flee' });
    } else if (pack.personality.playfulness >= 0.5) {
      d.routine = { kind: 'romp', with: o.id, until: now + 2.2 };
    } else {
      d.routine = { kind: 'watch', target: o.id, until: now + 3 };
    }
    return key;
  }
  return null;
}

export function planDodge(env: PlanEnv, d: Draft, r: Of<'dodge'>): Desire {
  const { dog, now } = env;
  const from = env.others.find((o) => o.id === r.from)?.pos ?? env.layout.player;
  const goal = r.points[r.leg];
  if (goal) {
    if (reached(dog, goal) || stuckTime(dog, goal) > GIVE_UP_S) {
      const leg = r.leg + 1;
      d.routine = { ...r, leg, stageUntil: leg >= r.points.length ? now + 1.5 : 0 };
    }
    return travel(goal, 'trot', from, 'stand', r.leg === 0 ? null : from);
  }
  // Back round again: a bright look at the other dog, tail going.
  if (now >= r.stageUntil) finish(d, now);
  return still('stand', 'wag', from, from);
}

export function planRomp(env: PlanEnv, d: Draft, r: Of<'romp'>): Desire {
  const other = env.others.find((o) => o.id === r.with);
  if (!other || env.now >= r.until) finish(d, env.now);
  const at = other?.pos ?? null;
  return still('stand', 'play_bounce', at, at);
}

// --- touching-nap ---

/** Petted within this long, a sleepy dog with touching-nap naps pressed up against the player. */
const TOUCH_NAP_WINDOW_S = 120;

export function napsTouching(dog: SimDog, pack: DogPack, now: number): boolean {
  const pettedAt = dog.mind.petInputAt;
  return activeHabit(pack, 'touching-nap') !== undefined && pettedAt > 0 && now - pettedAt <= TOUCH_NAP_WINDOW_S;
}
