/**
 * Food and water visits. Pickiness, food drive and favourites come from the pack, so the
 * same rules give every dog its own manners: a favourite draws an eager trot, an immediate
 * tuck-in and a happy wag after, while a picky dog walks over to ordinary food, gives it a
 * curious sniff and then tucks in too. Every serving can be enjoyed.
 */
import { activeHabit, resolveAction } from '../dogs/types';
import type { Desire } from './body';
import {
  atBowl, atBowlStill, bowlPlaces, emit, finish, GIVE_UP_S, near, recordCare, still, stablePosture, stuckTime, travel, type Draft,
  type PlanEnv,
} from './plan';
import { randomRange } from './rng';
import type { Routine } from './state';
import { SIM_DT } from './types';
import { easeWant } from './wants';
import { LOW_WATER, WATER_FLOOR } from './water';

/** A full bowl lasts about seven seconds of eating. */
const EAT_RATE = 1 / 7;
const SNACK_EASE = 0.13;
const WATER_USE = 0.03;
const DRINK_EASE = 0.2;
const MEAL_BOOST = 0.15;
const FAVOURITE_MEAL_BOOST = 0.22;
const FAVOURITE_HAPPY_S = 3;
const FAVOURITE_WAG_S = 2;
const DRINK_BOOST = 0.08;

type FoodRoutine = Extract<Routine, { kind: 'food' }>;
type WaterRoutine = Extract<Routine, { kind: 'water' }>;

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

  if (bowls.food === null || bowls.foodLeft <= 0) {
    if (scratch.eater === dog.id) scratch.eater = null;
    finish(d, now);
    return still(stablePosture(dog));
  }
  // A fresh serving during a stroke waits for the hand to lift, even mid-meal.
  // The previous eat loop belongs to the earlier serving.
  if (dog.mind.pendingServing) return still(stablePosture(dog));
  const food = bowls.food;
  const favourite = food === pack.preferences.favouriteFood;
  const immediate = favourite || pack.personality.pickiness <= 0.5;

  switch (r.stage) {
    case 'go': {
      if (someoneElseEating) {
        d.routine = { ...r, stage: 'wait' };
        return waitTurn();
      }
      if (atBowl(dog, place)) {
        scratch.eater = dog.id;
        if (immediate) {
          d.routine = { ...r, stage: 'eat' };
          return atBowlStill(place, 'eat', eatLook);
        }
        // The last favourite's happy finish gives way to curiosity about this serving.
        // Keep a tap's warm answer for as long as the dog is looking at the player.
        if (d.moodHold?.mood === 'happy' && dog.mind.glance?.at !== 'player') d.moodHold = null;
        d.routine = { ...r, stage: 'sniff', stageUntil: now + 1.6 };
        emit(env, { kind: 'cue', dog: dog.id, cue: 'snuffle' });
        return atBowlStill(place, 'sniff', place.spot);
      }
      if (stuckTime(dog, place.at) > GIVE_UP_S) finish(d, now);
      const eager = favourite || (immediate && pack.personality.foodDrive > 0.6);
      return travel(place.at, eager ? 'trot' : 'walk', place.face, 'stand', near(dog.pos, place.at, 1) ? place.spot : null, 'idle', place.align);
    }
    case 'wait':
      if (!someoneElseEating) d.routine = { ...r, stage: 'go' };
      return waitTurn();
    case 'sniff':
      if (someoneElseEating) {
        d.routine = { ...r, stage: 'wait' };
        return waitTurn();
      }
      // Keep the 1.6 s sniff at exactly 96 steps, even when the sum rounds up a little.
      if (now + 1e-9 >= r.stageUntil) {
        d.routine = { ...r, stage: 'eat' };
        return atBowlStill(place, 'eat', eatLook);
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
          d.attentive = Math.min(1, d.attentive + (favourite ? FAVOURITE_MEAL_BOOST : MEAL_BOOST));
          emit(env, { kind: 'eat', dog: dog.id, food });
          // One serving, even if another dog takes a turn later.
          recordCare(scratch, dog.id, 'meal', bowls.foodLeft === 1);
        }
        const left = Math.max(0, bowls.foodLeft - EAT_RATE * SIM_DT);
        scratch.bowls = left > 0 ? { ...bowls, foodLeft: left } : { ...bowls, food: null, foodLeft: 0 };
        d.wants = easeWant(d.wants, 'snack', SNACK_EASE * SIM_DT);
        if (left <= 0) {
          if (favourite) {
            d.moodHold = { mood: 'happy', until: now + FAVOURITE_HAPPY_S };
            d.wagUntil = Math.max(d.wagUntil, now + FAVOURITE_WAG_S);
          }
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
  // The low mark stops new trips in chooseRoutine. A turn already under way still gets its sip.
  const fit = env.drink;
  if (!fit && scratch.bowls.water <= 0.05) {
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
        const [seconds, rng] = randomRange(d.rng, ...(fit?.visitSeconds ?? [2.5, 4] as const));
        d.rng = rng;
        d.routine = { ...r, stage: 'drink', stageUntil: now + seconds, ...(fit ? { sipRemaining: seconds } : {}) };
        return atBowlStill(place, 'drink', drinkLook);
      }
      if (stuckTime(dog, place.at) > GIVE_UP_S) finish(d, now);
      return travel(place.at, 'walk', place.face, 'stand', null, 'idle', place.align);
    }
    case 'drink': {
      scratch.drinker = dog.id;
      let remaining = r.sipRemaining;
      if (dog.action === resolveAction(pack, 'drink') && near(dog.pos, place.at, 0.12)) {
        if (!r.started) {
          d.routine = { ...r, started: true };
          d.attentive = Math.min(1, d.attentive + DRINK_BOOST);
          emit(env, { kind: 'drink', dog: dog.id });
          recordCare(scratch, dog.id, 'drink', r.pouredAt !== undefined);
          scratch.completedPour = r.pouredAt;
          emit(env, { kind: 'cue', dog: dog.id, cue: 'water' });
        }
        // A greeting or a turn to meet the bowl can precede the first sip. Count only the loop,
        // including a fractional final step so the longest visit keeps the pack's intake bound.
        const dt = remaining === undefined ? SIM_DT : Math.min(SIM_DT, remaining);
        const floor = fit ? Math.min(scratch.bowls.water, WATER_FLOOR) : 0;
        scratch.bowls = { ...scratch.bowls, water: Math.max(floor, scratch.bowls.water - (fit?.bowlPerSecond ?? WATER_USE) * dt) };
        d.wants = easeWant(d.wants, 'drink', DRINK_EASE * dt);
        if (remaining !== undefined) {
          remaining -= dt;
          d.routine = { ...r, started: true, sipRemaining: remaining, stageUntil: now + remaining };
        }
      }
      if (remaining === undefined ? now >= r.stageUntil : remaining <= 1e-9) {
        scratch.drinker = null;
        if (fit && scratch.bowls.water <= LOW_WATER) {
          d.routine = { kind: 'wander', goal: env.layout.spots.rug, then: 'look', until: now + 20 };
        } else finish(d, now);
      }
      return travel(place.at, 'walk', place.face, 'stand', drinkLook, 'drink', place.align);
    }
  }
}
