/**
 * Food and water visits. Pickiness, food drive and favourites come from the pack, so the
 * same rules give every dog its own manners: a favourite is eaten at once, a picky dog
 * sniffs ordinary food, politely passes and watches the player hopefully, and a food-loving
 * dog eats whatever is there. Nobody ever refuses food in a distressed way.
 */
import { activeHabit, resolveAction } from '../dogs/types';
import type { Desire } from './body';
import { ahead, distance, headingTo } from './math';
import {
  atBowl, atBowlStill, bowlPlaces, emit, finish, GIVE_UP_S, near, playerSlot, still, stablePosture, stuckTime, travel, viewerPoint, type BowlPlaces, type Draft,
  type PlanEnv,
} from './plan';
import { clearLine, isFree, settlePoint } from './navigation';
import { randomRange } from './rng';
import type { Routine } from './state';
import { SIM_DT, type Vec2 } from './types';
import { easeWant } from './wants';

/** A full bowl lasts about seven seconds of eating. */
const EAT_RATE = 1 / 7;
const SNACK_EASE = 0.13;
const WATER_USE = 0.03;
const DRINK_EASE = 0.2;
const MEAL_BOOST = 0.15;
const DRINK_BOOST = 0.08;

type FoodRoutine = Extract<Routine, { kind: 'food' }>;
type WaterRoutine = Extract<Routine, { kind: 'water' }>;

/**
 * Where a dog sits hopefully after passing on the food, chosen once as it turns away: the place
 * nearest the player among those a full clearance from the bowl and a straight, clear walk away,
 * so a dog eating there is never crowded whatever stands between the bowl and the player.
 */
function hopefulPoint(env: PlanEnv, place: BowlPlaces): Vec2 {
  const { pack, layout, dog } = env;
  const slot = playerSlot(env);
  const base = headingTo(place.at, slot);
  let best: Vec2 | null = null;
  for (let turn = 0; turn < 16; turn++) {
    const p = settlePoint(ahead(place.at, base + (turn * Math.PI) / 8, place.clearance + 0.05), pack.radius, layout);
    const ok = distance(p, place.at) >= place.clearance && isFree(p, pack.radius, layout) && clearLine(dog.pos, p, pack.radius, layout);
    if (ok && (!best || distance(p, slot) < distance(best, slot))) best = p;
  }
  return best ?? place.wait;
}

export function planFood(env: PlanEnv, d: Draft, r: FoodRoutine): Desire {
  const { scratch, now, pack, dog } = env;
  const place = bowlPlaces(env, 'food-bowl');
  const bowls = scratch.bowls;
  const someoneElseEating = scratch.eater !== null && scratch.eater !== dog.id;
  // A dog with the begging habit waits its turn looking up at the player rather than at the bowl.
  const lookTo = activeHabit(pack, 'begging') ? 'player' : place.spot;
  const waitTurn = (): Desire => travel(place.wait, 'walk', lookTo, 'sit', lookTo);
  // A pack whose eat clip aims the head itself eats without the gaze layer on top.
  const eatLook = pack.meal?.clipAimsHead ? null : place.spot;

  if (r.stage === 'hopeful') {
    if (now >= r.stageUntil) finish(d, now);
    // Hopeful, toward the player and clear of the bowl, so a dog eating there is never crowded; sitting
    // there it faces out toward the viewer (viewerPoint), looking up at the player.
    return travel(r.hope ?? place.wait, 'walk', viewerPoint(env.layout), 'sit', 'player');
  }
  if (bowls.food === null || bowls.foodLeft <= 0) {
    if (scratch.eater === dog.id) scratch.eater = null;
    finish(d, now);
    return still(stablePosture(dog));
  }
  const food = bowls.food;
  const accepts = food === pack.preferences.favouriteFood || pack.personality.pickiness <= 0.5;

  switch (r.stage) {
    case 'go': {
      if (someoneElseEating) {
        d.routine = { ...r, stage: 'wait' };
        return waitTurn();
      }
      if (atBowl(dog, place)) {
        if (accepts) {
          d.routine = { ...r, stage: 'eat' };
          return atBowlStill(place, 'eat', eatLook);
        }
        d.routine = { ...r, stage: 'sniff', stageUntil: now + 1.6 };
        emit(env, { kind: 'cue', dog: dog.id, cue: 'snuffle' });
        return atBowlStill(place, 'sniff', place.spot);
      }
      if (stuckTime(dog, place.at) > GIVE_UP_S) finish(d, now);
      const eager = food === pack.preferences.favouriteFood || pack.personality.foodDrive > 0.6;
      return travel(place.at, eager ? 'trot' : 'walk', place.face, 'stand', near(dog.pos, place.at, 1) ? place.spot : null, 'idle', place.align);
    }
    case 'wait':
      if (!someoneElseEating) d.routine = { ...r, stage: 'go' };
      return waitTurn();
    case 'sniff':
      if (now >= r.stageUntil) {
        emit(env, { kind: 'snub', dog: dog.id, food });
        d.snubbedServing = true;
        d.moodHold = { mood: 'puzzled', until: now + 3 };
        d.routine = { ...r, stage: 'hopeful', hope: hopefulPoint(env, place), stageUntil: now + 8 + pack.personality.sociability * 6 };
      }
      return atBowlStill(place, 'sniff', place.spot);
    case 'eat': {
      if (someoneElseEating) {
        d.routine = { ...r, stage: 'wait' };
        return waitTurn();
      }
      scratch.eater = dog.id;
      // Only a dog already showing its eat loop at the bowl takes food from it.
      if (dog.action === resolveAction(pack, 'eat') && near(dog.pos, place.at, 0.12)) {
        if (!d.ateServing) {
          d.ateServing = true;
          d.attentive = Math.min(1, d.attentive + MEAL_BOOST);
          emit(env, { kind: 'eat', dog: dog.id, food });
          emit(env, { kind: 'care', dog: dog.id, what: 'meal' });
        }
        const left = Math.max(0, bowls.foodLeft - EAT_RATE * SIM_DT);
        scratch.bowls = left > 0 ? { ...bowls, foodLeft: left } : { ...bowls, food: null, foodLeft: 0 };
        d.wants = easeWant(d.wants, 'snack', SNACK_EASE * SIM_DT);
        if (left <= 0) {
          scratch.eater = null;
          finish(d, now);
        }
      }
      return travel(place.at, 'walk', place.face, 'stand', eatLook, 'eat', place.align);
    }
  }
}

export function planWater(env: PlanEnv, d: Draft, r: WaterRoutine): Desire {
  const { scratch, now, pack, dog } = env;
  const place = bowlPlaces(env, 'water-bowl');
  const someoneElseDrinking = scratch.drinker !== null && scratch.drinker !== dog.id;
  // A drink shown through the eat clip that aims the head itself is drunk without the gaze layer too.
  const drinkLook = pack.meal?.clipAimsHead && resolveAction(pack, 'drink') === resolveAction(pack, 'eat') ? null : place.spot;
  if (scratch.bowls.water <= 0.05) {
    if (scratch.drinker === dog.id) scratch.drinker = null;
    finish(d, now);
    return still(stablePosture(dog));
  }
  switch (r.stage) {
    case 'go':
    case 'wait': {
      if (someoneElseDrinking) {
        if (r.stage === 'go') d.routine = { ...r, stage: 'wait' };
        return travel(place.wait, 'walk', place.spot, 'sit', place.spot);
      }
      // Heading for the bowl again counts as a claim on it (see the world's claimant).
      if (r.stage === 'wait') d.routine = { ...r, stage: 'go' };
      if (atBowl(dog, place)) {
        const [seconds, rng] = randomRange(d.rng, 2.5, 4);
        d.rng = rng;
        d.routine = { ...r, stage: 'drink', stageUntil: now + seconds };
        return atBowlStill(place, 'drink', drinkLook);
      }
      if (stuckTime(dog, place.at) > GIVE_UP_S) finish(d, now);
      return travel(place.at, 'walk', place.face, 'stand', null, 'idle', place.align);
    }
    case 'drink': {
      scratch.drinker = dog.id;
      if (dog.action === resolveAction(pack, 'drink') && near(dog.pos, place.at, 0.12)) {
        if (!r.started) {
          d.routine = { ...r, started: true };
          d.attentive = Math.min(1, d.attentive + DRINK_BOOST);
          emit(env, { kind: 'drink', dog: dog.id });
          emit(env, { kind: 'care', dog: dog.id, what: 'drink' });
          emit(env, { kind: 'cue', dog: dog.id, cue: 'water' });
        }
        scratch.bowls = { ...scratch.bowls, water: Math.max(0, scratch.bowls.water - WATER_USE * SIM_DT) };
        d.wants = easeWant(d.wants, 'drink', DRINK_EASE * SIM_DT);
      }
      if (now >= r.stageUntil) {
        scratch.drinker = null;
        finish(d, now);
      }
      return travel(place.at, 'walk', place.face, 'stand', drinkLook, 'drink', place.align);
    }
  }
}
