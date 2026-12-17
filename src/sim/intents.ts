/**
 * What the player does (Intents) and what the dogs notice (Stimuli). Intents change bowls,
 * toys and the dogs' routines; a call always gets a response. Stimuli give distractible
 * dogs (low focus) a chance to drop what they are doing; focused dogs finish their task, and a
 * food-loving dog at its bowl hardly notices anything at all. A call, tap or stroke is the player
 * reaching out to that dog (Mind.attendedAt), and pack habits answer some of these moments.
 */
import { isFoodId, isToyId, type ToyId } from '../game/ids';
import { activeHabit, type DogId, type DogPack } from '../dogs/types';
import { begReady, isNewSpot, keepAwayReady, shyReady, startApproach, startBeg, startKeepAway, withSpot } from './habits';
import { footprint } from './footprint';
import { clamp, distance, forwardOf, headingTo, isFiniteVec } from './math';
import { reachablePoint, settlePoint } from './navigation';
import { stablePosture, startFood, startLook, startPlayer, startToy, startWater, toward, type Scratch } from './plan';
import { nextRandom } from './rng';
import type { Mind, Routine, SimDog } from './state';
import { tossPath } from './tossPath';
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
/** paw-grumble: the paw stays tucked away this long, so the stroke that found it gets one grumble. */
const PAW_TUCK_S = 6;
/**
 * paw-grumble: told at most once in this long. Between times, and for a dog lying down or napping,
 * a stroke on the back paws is simply a stroke along the back, answered as warmly as any other.
 */
const PAW_GRUMBLE_GAP_S = 300;
/**
 * The player reaching out to this dog (a call, tap or stroke, a toy tossed for it, food it comes
 * for): it now feels attended to, and any unanswered attention-barks are behind it. Play it chose
 * for itself does not count.
 */
const attended = (now: number): Partial<Mind> => ({ attendedAt: now, asks: 0 });

/**
 * The player reaching out to a dog (a call, a tap on it, a stroke) always gets the same warm answer:
 * a shy or puzzled moment gives way at once, and a shy look from where it stands ends, so it comes
 * closer, curious.
 */
function warmed(dog: SimDog, now: number): Partial<Mind> {
  const hold = dog.mind.moodHold;
  const cool = hold !== null && hold.until > now && (hold.mood === 'shy' || hold.mood === 'puzzled');
  const r = dog.mind.routine;
  return {
    ...(cool ? { moodHold: null } : {}),
    ...(r.kind === 'approach' && r.stage === 'watch' ? { routine: { ...r, stage: 'near' as const } } : {}),
  };
}

/** Slow strokes feel best: up to about 120 px/s is ideal, very fast swipes count a little. */
export const strokeQuality = (pxPerSecond: number): number =>
  Number.isFinite(pxPerSecond) ? clamp(1 - (Math.abs(pxPerSecond) - 120) / 900, 0.2, 1) : 0.5;

const largestRadius = (e: IntentEnv): number => Math.max(0.05, ...e.order.map((id) => packOf(e, id).radius));

const packOf = (e: IntentEnv, id: DogId): DogPack => e.ctx.packs.get(id) as DogPack;

function update(e: IntentEnv, id: DogId, patch: Partial<Omit<SimDog, 'mind'>>, mind: Partial<Mind> = {}): void {
  const dog = e.dogs[id];
  e.dogs[id] = { ...dog, ...patch, mind: { ...dog.mind, ...mind } };
}

/** Busy in a way a fleeting interest should not cut: being petted, carrying a toy, answering a call, a game of chase. */
function engaged(dog: SimDog): boolean {
  const r = dog.mind.routine;
  return dog.petting !== null || dog.holding !== null || (r.kind === 'player' && r.called && r.stage === 'go') || r.kind === 'dodge';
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
      e.stimuli.push({ kind: 'call', at: ctx.layout.player, source: dog.id, toy: null });
      // keep-away: holding a toy, a dog with the habit answers by trotting off with it, to be caught.
      if (keepAwayReady(dog, packOf(e, dog.id))) {
        keepAway(e, dog);
        return;
      }
      // Always the same warm answer, however long it has been since the player last reached out.
      const r = dog.mind.routine;
      const routine = r.kind === 'player' && r.stage === 'stay'
        ? { ...r, called: true, stageUntil: now + 6, until: now + 8 }
        : startPlayer(now, true);
      update(e, dog.id, {}, { ...warmed(dog, now), routine, glance: { at: 'player', until: now + 1.5 }, ...attended(now) });
      return;
    }
    case 'tap-dog': {
      const dog = e.dogs[intent.dog];
      if (!dog) return;
      const pack = packOf(e, dog.id);
      if (keepAwayReady(dog, pack)) {
        keepAway(e, dog);
        return;
      }
      // A tap is always met warmly (a napping dog wakes brightly), however long it has been. A warm
      // moment already showing (a greeting, a proud drop) carries on; anything else gives way to happy.
      const warm = warmed(dog, now);
      const running = 'moodHold' in warm ? null : dog.mind.moodHold;
      const hold = running && running.until > now ? running : { mood: 'happy' as const, until: now + 2 };
      update(e, dog.id, { attentive: Math.min(1, dog.attentive + TAP_BOOST) }, {
        ...warm, glance: { at: 'player', until: now + 2 }, wagUntil: now + 1.5, moodHold: hold, ...attended(now),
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
      let region = intent.region;
      if (region === 'paws' && activeHabit(packOf(e, dog.id), 'paw-grumble')) {
        const at = dog.mind.pawGrumbledAt;
        // The rest of the stroke that found the paw: it is tucked away, so there is nothing to answer.
        if (at >= 0 && now - at < PAW_TUCK_S && dog.petting === null && intent.phase === 'move') return;
        const posture = stablePosture(dog);
        if ((at < 0 || now - at >= PAW_GRUMBLE_GAP_S) && (posture === 'stand' || posture === 'sit')) {
          pawGrumble(e, dog);
          return;
        }
        region = 'back';
      }
      const quality = strokeQuality(intent.strokeSpeed);
      if (dog.petting === null) {
        update(e, dog.id, { petting: { region, since: now } }, { ...warmed(dog, now), petInputAt: now, strokeQuality: quality, ...attended(now) });
        scratch.events.push({ kind: 'petted', dog: dog.id, region });
        scratch.events.push({ kind: 'care', dog: dog.id, what: 'pet' });
        scratch.events.push({ kind: 'cue', dog: dog.id, cue: 'pat' });
        return;
      }
      update(e, dog.id, { petting: { region, since: dog.petting.since } }, {
        ...warmed(dog, now), petInputAt: now, strokeQuality: dog.mind.strokeQuality * 0.8 + quality * 0.2, ...attended(now),
      });
      return;
    }
    case 'care-open': {
      // begging: a food-loving dog comes to sit by the player, looking up, until it is fed.
      for (const id of e.order) {
        const dog = e.dogs[id];
        if (!begReady(dog, packOf(e, id))) continue;
        if (dog.mind.routine.kind !== 'beg') scratch.events.push({ kind: 'habit', dog: id, habit: 'begging' });
        update(e, id, {}, { routine: startBeg(now), glance: { at: 'player', until: now + 1.5 } });
      }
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
        update(e, id, {}, { ateServing: false, snubbedServing: false, ...(comes ? { routine: startFood(now), ...attended(now) } : {}) });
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

function keepAway(e: IntentEnv, dog: SimDog): void {
  const { now, ctx, scratch } = e;
  const { routine, rng } = startKeepAway(dog, packOf(e, dog.id), ctx.layout, now);
  update(e, dog.id, { rng }, { routine, glance: { at: 'player', until: now + 1 }, wagUntil: now + 1, ...attended(now) });
  scratch.events.push({ kind: 'habit', dog: dog.id, habit: 'keep-away' });
}

/**
 * paw-grumble: one short, soft grumble, and the paw is tucked away (a standing dog that is at ease
 * sits down, which tucks its back paws under it). It is content again at once; the next stroke there
 * is a stroke along the back, and the grumble is told at most once in PAW_GRUMBLE_GAP_S.
 */
function pawGrumble(e: IntentEnv, dog: SimDog): void {
  const { now, scratch, ctx } = e;
  const cue = packOf(e, dog.id).sounds.grumble;
  if (cue) scratch.events.push({ kind: 'cue', dog: dog.id, cue });
  scratch.events.push({ kind: 'habit', dog: dog.id, habit: 'paw-grumble' });
  const r = dog.mind.routine;
  const atEase = r.kind === 'idle' || r.kind === 'sniff' || r.kind === 'look' || r.kind === 'watch' || (r.kind === 'player' && r.stage === 'stay');
  const tuck: Partial<Mind> = atEase && stablePosture(dog) === 'stand'
    ? { routine: { kind: 'rest', posture: 'sit', goal: null, facing: headingTo(dog.pos, ctx.layout.player), hold: 4, settledAt: null, until: now + 8 } satisfies Routine }
    : {};
  update(e, dog.id, { petting: null }, {
    pawGrumbledAt: now, moodHold: { mood: 'content', until: now + 2.5 }, glance: { at: 'player', until: now + 1.5 },
    ...tuck, ...attended(now),
  });
}

function tossToy(e: IntentEnv, toy: ToyId, requested: Vec2): void {
  const { now, scratch, ctx } = e;
  if (!isToyId(toy) || !isFiniteVec(requested)) return;
  // A toy a dog is holding stays with that dog; the toss simply does not happen.
  if (scratch.toys[toy]?.heldBy) return;
  // Toys land where a dog can stand, so every toss can end in a pick-up, and the toy's whole way
  // there keeps clear of every dog's body (tossPath.ts): never across a dog, nor out of sight behind one.
  const bodies = e.order.map((id) => {
    const dog = e.dogs[id];
    return { pos: dog.pos, heading: dog.heading, footprint: footprint(packOf(e, id), dog.holding !== null) };
  });
  const path = tossPath(requested, largestRadius(e), ctx.layout, bodies);
  // Dogs crowding the whole front of the room, so no line from it into the room is clear: the toss
  // does not happen, as with a toy a dog is holding, and the next one is worked out afresh.
  if (!path) return;
  const { from, to } = path;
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
    update(e, dog.id, { rng: r3 }, { routine: startToy(now, toy, v < 0.4 + p.sociability * 0.6, detour), glance: { at: to, until: now + 1 }, ...attended(now) });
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
  const seenSpots = withSpot(nearest, at);
  // Gate G1, proposed: a spot the player has not pointed to before is something new, and a shy dog
  // watches it from here for a moment first (only the first few times a session), then comes closer,
  // curious. A spot it already knows, or the gate held, gets the ordinary look.
  if (ctx.newMoods === true && shyReady(nearest, pack) && isNewSpot(nearest, at)) {
    const { routine, rng } = startApproach(nearest, pack, at, ctx.layout, now);
    update(e, nearest.id, { rng }, { routine, glance: { at, until: now + 1.5 }, seenSpots, shyMoments: nearest.mind.shyMoments + 1 });
    return;
  }
  const [u, rng] = nextRandom(nearest.rng);
  const goes = u < 0.3 + pack.personality.boldness * 0.7;
  const goal = reachablePoint(toward(at, nearest.pos, pack.radius * 1.1), pack.radius, ctx.layout);
  const routine = goes ? { kind: 'wander' as const, goal, then: 'sniff' as const, until: now + 15 } : startLook(now, at, 2.5);
  update(e, nearest.id, { rng }, { routine, glance: { at, until: now + 1.5 }, seenSpots });
}

/** Gives each dog a chance to be distracted by each stimulus, in roster order. */
export function noticeStimuli(e: IntentEnv): void {
  const { now } = e;
  for (const s of e.stimuli) {
    for (const id of e.order) {
      if (s.source === id) continue;
      // A toy this dog has not seen this session is something new; a shy dog is shy of it for a moment.
      // Never its own favourite toy, nor the toys lying out from the start (createWorld counts them seen).
      const newToy = s.kind === 'toy' && s.toy !== null && !e.dogs[id].mind.seenToys.includes(s.toy) &&
        s.toy !== packOf(e, id).preferences.favouriteToy;
      if (s.kind === 'toy' && s.toy !== null && !e.dogs[id].mind.seenToys.includes(s.toy)) {
        update(e, id, {}, { seenToys: [...e.dogs[id].mind.seenToys, s.toy] });
      }
      const dog = e.dogs[id];
      const r = dog.mind.routine;
      if (dog.petting || (r.kind === 'toy' && r.toy === s.toy)) continue;
      const pack = packOf(e, id);
      const p = pack.personality;
      const napping = r.kind === 'rest' && r.posture === 'nap';
      let chance = (1 - p.focus) ** 2 * (s.kind === 'move' ? 0.4 : 0.8);
      if (r.kind === 'food' && r.stage === 'eat') chance = p.foodDrive >= 0.7 ? 0 : chance * (1 - p.foodDrive);
      if (r.kind === 'player' && r.called) chance *= 0.3;
      if (napping) chance *= 0.2;
      if (dog.holding !== null || r.kind === 'dodge') chance = 0;
      // Gate G1, proposed: a brief shy look at a new toy (only the first few shy moments a session).
      const shyLook = e.ctx.newMoods === true && newToy && !napping && shyReady(dog, pack)
        ? { moodHold: { mood: 'shy' as const, until: now + 2 }, shyMoments: dog.mind.shyMoments + 1 }
        : {};
      const glance = !napping && s.kind !== 'move' ? { glance: { at: s.at, until: now + 1.2 }, ...shyLook } : {};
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
