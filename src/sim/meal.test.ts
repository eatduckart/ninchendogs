/**
 * A pack with a meal fit meets its bowls in the measured pose: it walks to just outside the bowl,
 * glides straight in, ends exactly on its meal point facing the bowl's centre, and only then starts
 * eating, with the gaze layer eased out while its eat clip aims the head. Nothing ever pops: every
 * step stays within a trot and a turn, through the glide, the meal and the step back out.
 */
import { describe, expect, it } from 'vitest';
import { resolveAction, type DogPack } from '../dogs/types';
import { HOME } from '../scenes/home/layout';
import { angleDelta, distance, forwardOf, headingTo } from './math';
import { mealPoint, standOff } from './navigation';
import { bowlPlaces, type PlanEnv } from './plan';
import type { SimDog } from './state';
import { fakeContext, fakePack, mealFitPack, runFor } from './testing';
import { SIM_DT, type Intent, type SimEvent, type Vec2, type World } from './types';
import { createWorld } from './world';

const FOOD = HOME.spots['food-bowl'];
const WATER = HOME.spots['water-bowl'];
/**
 * The drawn bowls' radii, restated from PROP_SHAPES in src/scenes/home/props.ts (that module brings
 * in Babylon, which the pure sim's tests stay clear of).
 */
const DRAWN_BOWL_RADIUS = { 'food-bowl': 0.15, 'water-bowl': 0.14 } as const;
const obstacleAt = (spot: Vec2) => HOME.obstacles.find((o) => distance(o, spot) < 0.05)!;
/** Steering's walking turn rate, the quickest any heading changes (rad/s). */
const MAX_TURN_RATE = 4.5;
/** Trotting is a little under twice the pack's ordinary stroll. */
const TROT_FACTOR = 1.9;

const insideCircle = (pos: Vec2, spot: Vec2, pack: DogPack): boolean => {
  const o = obstacleAt(spot);
  return distance(pos, o) < o.r + pack.radius - 1e-3;
};

/** A point one body radius behind the dog's centre: where its hind end is. */
const rearOf = (dog: SimDog, pack: DogPack): Vec2 => {
  const ahead = forwardOf(dog.heading);
  return { x: dog.pos.x - ahead.x * pack.radius, z: dog.pos.z - ahead.z * pack.radius };
};

/** Distance from `p` to the segment a..b. */
function offSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x, abz = b.z - a.z, len2 = abx * abx + abz * abz;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * abx + (p.z - a.z) * abz) / len2)) : 0;
  return distance(p, { x: a.x + abx * t, z: a.z + abz * t });
}

const serve = (food: 'salmon' | 'kibble' = 'salmon') => {
  let sent = false;
  return (): readonly Intent[] => {
    if (sent) return [];
    sent = true;
    return [{ kind: 'serve-food', food }];
  };
};

const eventsOf = (events: readonly SimEvent[], kind: SimEvent['kind'], dog: string) =>
  events.filter((e) => e.kind === kind && 'dog' in e && e.dog === dog);

describe('bowl places', () => {
  it('a pack without a meal fit stands where it always has, at the ordinary stand-off', () => {
    const pack = fakePack('a');
    for (const id of ['food-bowl', 'water-bowl'] as const) {
      const env = { layout: HOME, pack, dog: { pos: { x: 0.4, z: 0.3 } }, others: [], radiusOf: () => pack.radius } as unknown as PlanEnv;
      const place = bowlPlaces(env, id);
      expect(place.at).toEqual(standOff(HOME, HOME.spots[id], pack.radius, { x: 0.4, z: 0.3 }));
      expect(place.approach).toEqual(place.at);
      expect(place.align).toBe(false);
    }
  });

  it('a pack with a meal fit stands on its meal point, gliding in from the ordinary stand-off', () => {
    const pack = mealFitPack('a');
    for (const id of ['food-bowl', 'water-bowl'] as const) {
      const env = { layout: HOME, pack, dog: { pos: { x: 0.4, z: 0.3 } }, others: [], radiusOf: () => pack.radius } as unknown as PlanEnv;
      const place = bowlPlaces(env, id);
      expect(place.align).toBe(true);
      expect(place.at).toEqual(mealPoint(HOME, HOME.spots[id], 0.26, { x: 0.4, z: 0.3 }));
      expect(distance(place.approach, standOff(HOME, HOME.spots[id], pack.radius, { x: 0.4, z: 0.3 }))).toBeLessThan(1e-12);
      expect(Math.abs(angleDelta(place.face, headingTo(place.at, HOME.spots[id])))).toBeLessThan(1e-9);
    }
  });
});

describe('a meal-fit pack eats in its measured pose', () => {
  it.each([3, 11, 29])('seed %i: eats exactly at its meal point, square to the bowl, and holds still while it eats', (seed) => {
    const pack = mealFitPack('a', 'food-lover');
    const ctx = fakeContext([pack]);
    let firstEat: SimDog | null = null;
    let eatingSteps = 0;
    const moved: string[] = [];
    const run = runFor(createWorld(ctx, { seed, roster: ['a'] }), ctx, 16, serve(), (prev, next) => {
      const a = prev.dogs.a as SimDog, b = next.dogs.a as SimDog;
      if (!firstEat && next.events.some((e) => e.kind === 'eat')) firstEat = b;
      if (a.action === 'eat' && b.action === 'eat') {
        eatingSteps++;
        if (a.pos.x !== b.pos.x || a.pos.z !== b.pos.z || a.heading !== b.heading) moved.push(`t ${next.t.toFixed(3)}`);
      }
    });
    expect(eventsOf(run.events, 'eat', 'a')).toHaveLength(1);
    const at = firstEat as SimDog | null;
    expect(at).not.toBeNull();
    expect(Math.abs(distance(at!.pos, FOOD) - 0.26)).toBeLessThanOrEqual(1e-3);
    expect(Math.abs(angleDelta(at!.heading, headingTo(at!.pos, FOOD)))).toBeLessThanOrEqual(0.01);
    expect(eatingSteps).toBeGreaterThan(60);
    expect(moved).toEqual([]);
    expect(run.world.bowls.food).toBeNull();
  });

  it('drinks from its meal point at the water bowl too, through the eat clip', () => {
    const pack = mealFitPack('a');
    const ctx = fakeContext([pack]);
    let at: SimDog | null = null;
    const start = createWorld(ctx, { seed: 29, roster: ['a'] });
    const before = start.dogs.a as SimDog;
    // A little thirsty, so the fresh water draws it over.
    const thirsty = { ...start, dogs: { a: { ...before, wants: { ...before.wants, drink: 0.6 } } } };
    const run = runFor(thirsty, ctx, 14, (() => {
      let sent = false;
      return (): readonly Intent[] => (sent ? [] : ((sent = true), [{ kind: 'serve-water' }]));
    })(), (_, next) => {
      if (!at && next.events.some((e) => e.kind === 'drink')) at = next.dogs.a as SimDog;
    });
    expect(eventsOf(run.events, 'drink', 'a')).toHaveLength(1);
    const dog = at as SimDog | null;
    expect(dog!.action).toBe(resolveAction(pack, 'drink'));
    expect(Math.abs(distance(dog!.pos, WATER) - 0.26)).toBeLessThanOrEqual(1e-3);
    expect(Math.abs(angleDelta(dog!.heading, headingTo(dog!.pos, WATER)))).toBeLessThanOrEqual(0.01);
    expect(dog!.lookAt).toBeNull();
  });

  it('starts its eat loop only once still and square, after an idle turn at the meal point', () => {
    const ctx = fakeContext([mealFitPack('a', 'food-lover')]);
    const shown: string[] = [];
    runFor(createWorld(ctx, { seed: 3, roster: ['a'] }), ctx, 10, serve(), (prev, next) => {
      const a = prev.dogs.a as SimDog, b = next.dogs.a as SimDog;
      if (b.action === 'eat' && a.action !== 'eat') {
        shown.push(a.action);
        expect(a.speed).toBe(0);
        expect(b.pos).toEqual(a.pos);
        expect(Math.abs(angleDelta(b.heading, headingTo(b.pos, FOOD)))).toBeLessThanOrEqual(0.01);
      }
    });
    expect(shown).toEqual(['idle']);
  });

  it('eats with the gaze layer eased out, and a tap still draws a glance up to the player', () => {
    const ctx = fakeContext([mealFitPack('a', 'food-lover')]);
    let step = 0, tapAt = -1;
    const looks: (World['dogs'][string]['lookAt'])[] = [];
    const afterTap: (World['dogs'][string]['lookAt'])[] = [];
    runFor(createWorld(ctx, { seed: 11, roster: ['a'] }), ctx, 16, (w) => {
      step++;
      if (step === 1) return [{ kind: 'serve-food', food: 'salmon' }];
      const dog = w.dogs.a as SimDog;
      // Two seconds into the meal, the player taps the dog.
      if (tapAt < 0 && dog.action === 'eat' && w.t - dog.actionStartedAt > 2) {
        tapAt = w.t;
        return [{ kind: 'tap-dog', dog: 'a' }];
      }
      return [];
    }, (_, next) => {
      const b = next.dogs.a as SimDog;
      if (b.action !== 'eat') return;
      if (tapAt >= 0 && next.t > tapAt && next.t < tapAt + 1) afterTap.push(b.lookAt);
      else if (b.mind.glance === null || b.mind.glance.until <= next.t) looks.push(b.lookAt);
    });
    expect(tapAt).toBeGreaterThan(0);
    expect(looks.length).toBeGreaterThan(60);
    expect(new Set(looks)).toEqual(new Set([null]));
    expect(afterTap.length).toBeGreaterThan(0);
    expect(afterTap.every((l) => l === 'player')).toBe(true);
  });

  it('a pack without a meal fit still looks at the bowl while it eats', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover')]);
    const looks = new Set<string>();
    runFor(createWorld(ctx, { seed: 3, roster: ['a'] }), ctx, 16, serve(), (_, next) => {
      const b = next.dogs.a as SimDog;
      if (b.action === 'eat' && b.mind.glance === null) looks.add(JSON.stringify(b.lookAt));
    });
    expect([...looks]).toEqual([JSON.stringify({ x: FOOD.x, z: FOOD.z, facing: FOOD.facing })]);
  });
});

describe('a meal-fit pack never pops', () => {
  /**
   * Every step of a run: within a trot and a turn, inside a bowl's circle only on its glide line, and
   * its hind end never over a bowl (it backs out of a meal pose rather than turning round in it).
   */
  function watch(pack: DogPack, problems: Set<string>) {
    const lines = (['food-bowl', 'water-bowl'] as const).map((id) => {
      const spot = HOME.spots[id];
      return { id, spot, approach: standOff(HOME, spot, pack.radius, spot), meal: mealPoint(HOME, spot, pack.meal!.reachM, spot) };
    });
    return (prev: World, next: World) => {
      const a = prev.dogs[pack.id] as SimDog, b = next.dogs[pack.id] as SimDog;
      const at = `at t ${next.t.toFixed(3)}`;
      if (distance(a.pos, b.pos) > pack.walkSpeed * TROT_FACTOR * SIM_DT + 1e-9) problems.add(`moved ${distance(a.pos, b.pos).toFixed(4)} m ${at}`);
      if (Math.abs(angleDelta(a.heading, b.heading)) > MAX_TURN_RATE * SIM_DT + 1e-9) problems.add(`turned too quickly ${at}`);
      for (const { id, spot, approach, meal } of lines) {
        if (insideCircle(b.pos, spot, pack) && offSegment(b.pos, approach, meal) > 0.08) problems.add(`inside the ${id}'s circle off its glide line ${at}`);
        if (distance(rearOf(b, pack), spot) <= DRAWN_BOWL_RADIUS[id]) problems.add(`hind end over the ${id} ${at}`);
      }
    };
  }

  it.each([
    ['part-way through the glide in', 3, 'glide'],
    ['part-way through the glide in', 11, 'glide'],
    ['part-way through the glide in', 29, 'glide'],
    ['a second into the meal', 3, 'meal'],
    ['a second into the meal', 11, 'meal'],
    ['a second into the meal', 29, 'meal'],
  ] as const)('a call %s (seed %i) backs it straight out of the bowl and on to the player', (_, seed, when) => {
    const pack = mealFitPack('a', 'food-lover');
    const ctx = fakeContext([pack]);
    const problems = new Set<string>();
    const check = watch(pack, problems);
    let glideAt = -1, callAt = -1, step = 0;
    let steppedOut = false, closestToPlayer = Infinity;
    runFor(createWorld(ctx, { seed, roster: ['a'] }), ctx, 20, (w) => {
      step++;
      const dog = w.dogs.a as SimDog;
      if (step === 1) return [{ kind: 'serve-food', food: 'salmon' }];
      if (glideAt < 0 && insideCircle(dog.pos, FOOD, pack)) glideAt = w.t;
      const due = when === 'glide'
        ? glideAt >= 0 && w.t >= glideAt + 0.3
        : dog.action === 'eat' && w.t - dog.actionStartedAt > 1;
      if (callAt < 0 && due) {
        callAt = w.t;
        return [{ kind: 'call', dog: 'a' }];
      }
      return [];
    }, (prev, next) => {
      check(prev, next);
      const a = prev.dogs.a as SimDog, b = next.dogs.a as SimDog;
      // Inside the circle after the call, it keeps facing the bowl: it backs out, never turning round in it.
      if (callAt >= 0 && next.t > callAt && insideCircle(b.pos, FOOD, pack) && b.heading !== a.heading) problems.add(`turned inside the circle at t ${next.t.toFixed(3)}`);
      if (callAt >= 0 && next.t > callAt && !insideCircle(b.pos, FOOD, pack)) steppedOut = true;
      if (callAt >= 0 && next.t < callAt + 8) closestToPlayer = Math.min(closestToPlayer, distance(b.pos, HOME.player));
    });
    expect(glideAt).toBeGreaterThan(0);
    expect(callAt).toBeGreaterThan(0);
    expect(steppedOut).toBe(true);
    expect(closestToPlayer).toBeLessThan(0.6);
    expect([...problems]).toEqual([]);
  });

  it('backs straight out along its glide line when the bowl empties, leaving the circle by the ordinary stand-off', () => {
    const pack = mealFitPack('a', 'food-lover');
    const ctx = fakeContext([pack]);
    const problems = new Set<string>();
    const check = watch(pack, problems);
    const approach = standOff(HOME, FOOD, pack.radius, FOOD), meal = mealPoint(HOME, FOOD, 0.26, FOOD);
    let left: Vec2 | null = null;
    runFor(createWorld(ctx, { seed: 3, roster: ['a'] }), ctx, 20, serve(), (prev, next) => {
      check(prev, next);
      const a = prev.dogs.a as SimDog, b = next.dogs.a as SimDog;
      if (!left && insideCircle(a.pos, FOOD, pack) && !insideCircle(b.pos, FOOD, pack) && next.bowls.food === null) left = b.pos;
      // Never sits or lies down with its front in the bowl.
      if (b.posture !== 'stand') expect(insideCircle(b.pos, FOOD, pack)).toBe(false);
    });
    expect(left).not.toBeNull();
    expect([...problems]).toEqual([]);
    // It left on the glide line itself, within a step of the ordinary stand-off (the circle's edge is
    // 1 cm inside it).
    expect(offSegment(left!, approach, meal)).toBeLessThan(1e-3);
    expect(distance(left!, approach)).toBeLessThanOrEqual(0.011 + pack.walkSpeed * SIM_DT);
  });

  it('a stroke mid-meal never lets it sit or lie down with its front in the bowl', () => {
    const pack = mealFitPack('a', 'food-lover');
    const ctx = fakeContext([pack]);
    const problems = new Set<string>();
    const check = watch(pack, problems);
    let strokeAt = -1, step = 0, restedInside = 0, stroked = false;
    runFor(createWorld(ctx, { seed: 5, roster: ['a'] }), ctx, 30, (w) => {
      step++;
      if (step === 1) return [{ kind: 'serve-food', food: 'salmon' }];
      const dog = w.dogs.a as SimDog;
      if (strokeAt < 0 && dog.action === 'eat' && w.t - dog.actionStartedAt > 1) {
        strokeAt = w.t;
        return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'start', strokeSpeed: 90 }];
      }
      if (strokeAt >= 0 && w.t < strokeAt + 1) return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'move', strokeSpeed: 90 }];
      if (strokeAt >= 0 && !stroked) {
        stroked = true;
        return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'end', strokeSpeed: 0 }];
      }
      return [];
    }, (prev, next) => {
      check(prev, next);
      const b = next.dogs.a as SimDog;
      if (b.posture !== 'stand' && insideCircle(b.pos, FOOD, pack)) restedInside++;
    });
    expect(strokeAt).toBeGreaterThan(0);
    expect(stroked).toBe(true);
    expect(restedInside).toBe(0);
    expect([...problems]).toEqual([]);
  });

  it('from its water pose to its food pose, it backs out of one bowl before walking to the other', () => {
    const pack = mealFitPack('a', 'food-lover');
    const ctx = fakeContext([pack]);
    const problems = new Set<string>();
    const check = watch(pack, problems);
    const start = createWorld(ctx, { seed: 29, roster: ['a'] });
    const before = start.dogs.a as SimDog;
    const thirsty = { ...start, dogs: { a: { ...before, wants: { ...before.wants, drink: 0.6 } } } };
    let step = 0, foodAt = -1, wasAtWater = false, ateAtMealPoint = false;
    const run = runFor(thirsty, ctx, 30, (w) => {
      step++;
      if (step === 1) return [{ kind: 'serve-water' }];
      const dog = w.dogs.a as SimDog;
      // A second into its drink, its favourite is served.
      if (foodAt < 0 && insideCircle(dog.pos, WATER, pack) && dog.action === resolveAction(pack, 'drink') && w.t - dog.actionStartedAt > 1) {
        foodAt = w.t;
        return [{ kind: 'serve-food', food: 'salmon' }];
      }
      return [];
    }, (prev, next) => {
      check(prev, next);
      const b = next.dogs.a as SimDog;
      if (foodAt >= 0 && insideCircle(b.pos, WATER, pack)) wasAtWater = true;
      if (next.events.some((e) => e.kind === 'eat') && Math.abs(distance(b.pos, FOOD) - 0.26) <= 1e-3) ateAtMealPoint = true;
    });
    expect(foodAt).toBeGreaterThan(0);
    expect(wasAtWater).toBe(true);
    expect(eventsOf(run.events, 'eat', 'a')).toHaveLength(1);
    expect(ateAtMealPoint).toBe(true);
    expect([...problems]).toEqual([]);
  });
});

describe('two dogs at the bowl, one with a meal fit', () => {
  it.each([
    ['a meal-fit food lover first', true],
    ['an ordinary food lover first', false],
  ] as const)('%s: one dog at the bowl at a time, the other keeps a body length back', (_, mealFirst) => {
    const packs = mealFirst ? [mealFitPack('a', 'food-lover'), fakePack('b', 'food-lover')] : [fakePack('a', 'food-lover'), mealFitPack('b', 'food-lover')];
    const ctx = fakeContext(packs);
    for (const seed of [3, 11, 29]) {
      const start = createWorld(ctx, { seed, roster: ['a', 'b'] });
      let closestWhileEating = Infinity, bothNearBowl = 0, most = 0;
      const run = runFor(start, ctx, 24, serve('kibble'), (_, next) => {
        const [a, b] = next.order.map((id) => next.dogs[id] as SimDog);
        most = Math.max(most, [a, b].filter((dog) => dog.action === 'eat').length);
        if (distance(a.pos, FOOD) < 0.45 && distance(b.pos, FOOD) < 0.45) bothNearBowl++;
        const atBowl = [a, b].some((dog) => distance(dog.pos, FOOD) < 0.4 && dog.mind.routine.kind === 'food' && dog.mind.routine.stage !== 'go');
        const both = a.mind.routine.kind === 'food' && b.mind.routine.kind === 'food';
        if (atBowl && both) closestWhileEating = Math.min(closestWhileEating, distance(a.pos, b.pos));
      });
      expect(run.events.filter((e) => e.kind === 'eat').length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(most, `seed ${seed}`).toBe(1);
      expect(bothNearBowl, `seed ${seed}`).toBe(0);
      expect(closestWhileEating, `seed ${seed}`).toBeGreaterThan(0.6);
    }
  });
});
