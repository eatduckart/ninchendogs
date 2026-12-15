/**
 * What the player does (Intents) and what the dogs notice (Stimuli). Intents change bowls,
 * toys and the dogs' routines; a call always gets a response. Stimuli give distractible
 * dogs (low focus) a chance to drop what they are doing; focused dogs finish their task, and a
 * food-loving dog at its bowl hardly notices anything at all.
 */
import { isFoodId, isToyId, type ToyId } from '../game/ids';
import type { DogId, DogPack } from '../dogs/types';
import { clamp, distance, forwardOf, headingTo, isFiniteVec } from './math';
import { reachablePoint, settlePoint } from './navigation';
import { toward, type Scratch } from './plan';
import { nextRandom } from './rng';
import { startFood, startLook, startPlayer, startToy, startWater } from './routines';
import type { Mind, SimDog } from './state';
import type { Intent, SimContext, Vec2 } from './types';

export interface Stimulus {
  readonly kind: 'toy' | 'call' | 'move';
  readonly at: Vec2;
  /** The dog the stimulus is about (called or moving); it does not distract itself. */
  readonly source: DogId | null;
  readonly toy: ToyId | null;
}

export interface IntentEnv {
  readonly ctx: SimContext;
  readonly now: number;
  readonly order: readonly DogId[];
  readonly dogs: Record<DogId, SimDog>;
  readonly scratch: Scratch;
  readonly stimuli: Stimulus[];
}

const TAP_BOOST = 0.03;

/** Slow strokes feel best: up to about 120 px/s is ideal, very fast swipes count a little. */
export const strokeQuality = (pxPerSecond: number): number =>
  Number.isFinite(pxPerSecond) ? clamp(1 - (Math.abs(pxPerSecond) - 120) / 900, 0.2, 1) : 0.5;

const largestRadius = (e: IntentEnv): number => Math.max(0.05, ...e.order.map((id) => packOf(e, id).radius));

const packOf = (e: IntentEnv, id: DogId): DogPack => e.ctx.packs.get(id) as DogPack;

function update(e: IntentEnv, id: DogId, patch: Partial<Omit<SimDog, 'mind'>>, mind: Partial<Mind> = {}): void {
  const dog = e.dogs[id];
  e.dogs[id] = { ...dog, ...patch, mind: { ...dog.mind, ...mind } };
}

/** Busy in a way a fleeting interest should not cut: being petted, carrying a toy, answering a call. */
function engaged(dog: SimDog): boolean {
  const r = dog.mind.routine;
  return dog.petting !== null || dog.holding !== null || (r.kind === 'player' && r.called && r.stage === 'go');
}

/** A dog that cares about food finishes its meal before anything else. */
function absorbedInMeal(dog: SimDog, pack: DogPack): boolean {
  const r = dog.mind.routine;
  return r.kind === 'food' && r.stage === 'eat' && pack.personality.foodDrive >= 0.5;
}

export function applyIntent(e: IntentEnv, intent: Intent): void {
  const { now, scratch, ctx } = e;
  switch (intent.kind) {
    case 'call': {
      const dog = e.dogs[intent.dog];
      if (!dog) return;
      const r = dog.mind.routine;
      const routine = r.kind === 'player' && r.stage === 'stay' ? { ...r, called: true, stageUntil: now + 6, until: now + 8 } : startPlayer(now, true);
      update(e, dog.id, {}, { routine, glance: { at: 'player', until: now + 1.5 } });
      e.stimuli.push({ kind: 'call', at: ctx.layout.player, source: dog.id, toy: null });
      return;
    }
    case 'tap-dog': {
      const dog = e.dogs[intent.dog];
      if (!dog) return;
      const hold = dog.mind.moodHold && dog.mind.moodHold.until > now ? dog.mind.moodHold : { mood: 'happy' as const, until: now + 2 };
      update(e, dog.id, { attentive: Math.min(1, dog.attentive + TAP_BOOST) }, {
        glance: { at: 'player', until: now + 2 }, wagUntil: now + 1.5, moodHold: hold,
      });
      return;
    }
    case 'pet': {
      const dog = e.dogs[intent.dog];
      if (!dog) return;
      if (intent.phase === 'end') {
        update(e, dog.id, { petting: null });
        return;
      }
      const quality = strokeQuality(intent.strokeSpeed);
      if (dog.petting === null) {
        update(e, dog.id, { petting: { region: intent.region, since: now } }, { petInputAt: now, strokeQuality: quality });
        scratch.events.push({ kind: 'petted', dog: dog.id, region: intent.region });
        scratch.events.push({ kind: 'care', dog: dog.id, what: 'pet' });
        scratch.events.push({ kind: 'cue', dog: dog.id, cue: 'pat' });
        return;
      }
      update(e, dog.id, { petting: { region: intent.region, since: dog.petting.since } }, {
        petInputAt: now, strokeQuality: dog.mind.strokeQuality * 0.8 + quality * 0.2,
      });
      return;
    }
    case 'serve-food': {
      if (!isFoodId(intent.food)) return;
      scratch.bowls = { ...scratch.bowls, food: intent.food, foodLeft: 1 };
      scratch.events.push({ kind: 'cue', dog: null, cue: 'bowl' });
      for (const id of e.order) {
        const dog = e.dogs[id];
        const pack = packOf(e, id);
        const favourite = intent.food === pack.preferences.favouriteFood;
        const interest = pack.personality.foodDrive * 0.6 + dog.wants.snack + (favourite ? 0.3 : 0);
        const comes = interest > 0.35 && !engaged(dog);
        update(e, id, {}, { ateServing: false, snubbedServing: false, ...(comes ? { routine: startFood(now) } : {}) });
      }
      return;
    }
    case 'serve-water': {
      scratch.bowls = { ...scratch.bowls, water: 1 };
      scratch.events.push({ kind: 'cue', dog: null, cue: 'water' });
      for (const id of e.order) {
        const dog = e.dogs[id];
        if (dog.wants.drink >= 0.3 && !engaged(dog) && dog.mind.routine.kind !== 'food') update(e, id, {}, { routine: startWater(now) });
      }
      return;
    }
    case 'toss-toy':
      tossToy(e, intent.toy, intent.to);
      return;
    case 'tap-floor':
      tapFloor(e, intent.at);
      return;
  }
}

function tossToy(e: IntentEnv, toy: ToyId, requested: Vec2): void {
  const { now, scratch, ctx } = e;
  if (!isToyId(toy) || !isFiniteVec(requested)) return;
  // A toy a dog is holding stays with that dog; the toss simply does not happen.
  if (scratch.toys[toy]?.heldBy) return;
  const from = ctx.layout.player;
  // Toys land where a dog can stand, so every toss can end in a pick-up.
  const to = reachablePoint(requested, largestRadius(e), ctx.layout);
  scratch.toys[toy] = { pos: from, heldBy: null, inFlight: { from, to, startedAt: now, duration: 0.4 + distance(from, to) * 0.3 } };
  scratch.events.push({ kind: 'cue', dog: null, cue: 'squeak' });
  e.stimuli.push({ kind: 'toy', at: to, source: null, toy });

  // The keenest free dog gets the first chance to fetch; each draw uses that dog's own stream.
  const candidates = e.order
    .map((id) => e.dogs[id])
    .filter((dog) => !engaged(dog) && !absorbedInMeal(dog, packOf(e, dog.id)) && packOf(e, dog.id).personality.playfulness >= 0.35)
    .map((dog) => ({ dog, score: packOf(e, dog.id).personality.playfulness + dog.wants.play * 0.5 - distance(dog.pos, to) * 0.1 }))
    .sort((a, b) => b.score - a.score);
  for (const { dog } of candidates) {
    const p = packOf(e, dog.id).personality;
    const [u, r1] = nextRandom(dog.rng);
    if (u >= 0.35 + p.playfulness * 0.65) {
      update(e, dog.id, { rng: r1 });
      continue;
    }
    const [v, r2] = nextRandom(r1);
    const [w, r3] = nextRandom(r2);
    const sideways = forwardOf(headingTo(dog.pos, to) + Math.PI / 2);
    const mid = toward(dog.pos, to, distance(dog.pos, to) / 2);
    const detour = w < (1 - p.focus) * 0.5
      ? settlePoint({ x: mid.x + sideways.x * 0.4, z: mid.z + sideways.z * 0.4 }, packOf(e, dog.id).radius, ctx.layout)
      : null;
    update(e, dog.id, { rng: r3 }, { routine: startToy(now, toy, v < 0.4 + p.sociability * 0.6, detour), glance: { at: to, until: now + 1 } });
    return;
  }
}

function tapFloor(e: IntentEnv, requested: Vec2): void {
  const { now, ctx } = e;
  if (!isFiniteVec(requested)) return;
  const at = settlePoint(requested, 0, ctx.layout);
  let nearest: SimDog | null = null;
  for (const id of e.order) {
    const dog = e.dogs[id];
    const r = dog.mind.routine;
    if (engaged(dog) || (r.kind === 'food' && r.stage === 'eat')) continue;
    if (!nearest || distance(dog.pos, at) < distance(nearest.pos, at)) nearest = dog;
  }
  if (!nearest) return;
  const pack = packOf(e, nearest.id);
  const [u, rng] = nextRandom(nearest.rng);
  const goes = u < 0.3 + pack.personality.boldness * 0.7;
  const goal = reachablePoint(toward(at, nearest.pos, pack.radius * 1.1), pack.radius, ctx.layout);
  const routine = goes ? { kind: 'wander' as const, goal, then: 'sniff' as const, until: now + 15 } : startLook(now, at, 2.5);
  update(e, nearest.id, { rng }, { routine, glance: { at, until: now + 1.5 } });
}

/** Gives each dog a chance to be distracted by each stimulus, in roster order. */
export function noticeStimuli(e: IntentEnv): void {
  const { now } = e;
  for (const s of e.stimuli) {
    for (const id of e.order) {
      if (s.source === id) continue;
      const dog = e.dogs[id];
      const r = dog.mind.routine;
      if (dog.petting || (r.kind === 'toy' && r.toy === s.toy)) continue;
      const p = packOf(e, id).personality;
      const napping = r.kind === 'rest' && r.posture === 'nap';
      let chance = (1 - p.focus) ** 2 * (s.kind === 'move' ? 0.4 : 0.8);
      if (r.kind === 'food' && r.stage === 'eat') chance = p.foodDrive >= 0.7 ? 0 : chance * (1 - p.foodDrive);
      if (r.kind === 'player' && r.called) chance *= 0.3;
      if (napping) chance *= 0.2;
      if (dog.holding !== null) chance = 0;
      const glance = !napping && s.kind !== 'move' ? { glance: { at: s.at, until: now + 1.2 } } : {};
      if (chance <= 0) {
        if (r.kind !== 'food' || r.stage !== 'eat') update(e, id, {}, glance);
        continue;
      }
      const [u, rng] = nextRandom(dog.rng);
      if (u >= chance) {
        update(e, id, { rng }, glance);
        continue;
      }
      const routine = s.kind === 'toy' && s.toy && p.playfulness >= 0.5
        ? startToy(now, s.toy, u < chance * (0.4 + p.sociability * 0.6), null)
        : s.kind === 'call'
          ? startPlayer(now, false)
          : s.kind === 'move' && s.source
            ? { kind: 'watch' as const, target: s.source, until: now + 2.5 }
            : startLook(now, s.at, 2);
      update(e, id, { rng }, { routine, glance: { at: s.at, until: now + 2 } });
    }
  }
}

/** Dogs that set off from standing still during the previous step. */
export function movementStimuli(dogs: Readonly<Record<DogId, SimDog>>, order: readonly DogId[], previousT: number): Stimulus[] {
  const out: Stimulus[] = [];
  for (const id of order) {
    const dog = dogs[id];
    if (dog.mind.startedMovingAt === previousT && previousT > 0) out.push({ kind: 'move', at: dog.pos, source: id, toy: null });
  }
  return out;
}
