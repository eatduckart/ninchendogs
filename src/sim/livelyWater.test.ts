import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { MOOD_IDS, resolveAction, type DogPack, type DrinkFit } from '../dogs/types';
import { WANT_IDS } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { distance, headingTo } from './math';
import { standOff } from './navigation';
import { startWater, WATCH_YAW_RAD } from './plan';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { SIM_HZ, WANT_CAP, type Intent, type World } from './types';
import { createWorld, stepWorld } from './world';

const drink: DrinkFit = { wantPerMinute: 0.12, visitSeconds: [3, 3], bowlPerSecond: 0.075 };
const a = fakePack('a', 'steady', { drink });
const b = fakePack('b', 'steady', { drink });
const lively = (packs: readonly DogPack[]) => fakeContext(packs, { features: { 'care.waterBowl': 'lively' } });
const bowl = HOME.spots['water-bowl'];
const at = standOff(HOME, bowl, a.radius, bowl);
const pour: Intent = { kind: 'serve-water' };
const dogOf = (w: World, id = 'a'): SimDog => w.dogs[id] as SimDog;
const dogIn = (w: World, d: SimDog): World => ({ ...w, dogs: { ...w.dogs, [d.id]: d } });

function ready(water = 1, packs: readonly DogPack[] = [a]): World {
  const w = createWorld(lively(packs), { seed: 12, roster: packs.map((p) => p.id) });
  const dogs = Object.fromEntries(w.order.map((id, i) => {
    const dog = dogOf(w, id);
    const pos = { x: 0.2, z: i ? 0.65 : -0.55 };
    return [id, { ...dog, pos, heading: headingTo(pos, bowl), wants: { ...dog.wants, drink: 0.6 },
      mind: { ...dog.mind, routine: { kind: 'idle', until: 400 } } }];
  }));
  return { ...w, dogs, toys: {}, bowls: { ...w.bowls, water } };
}

describe('active play at the water bowl', () => {
  it('keeps the ordinary pace with the switch off or no fit, and changes only the drink rate while idle', () => {
    const start = ready();
    const plain = fakeContext([a]), steady = fakeContext([a], { features: { 'care.waterBowl': 'steady' } });
    const unfitted = fakePack('a');
    const input = (w: World) => w.tick === 0 ? [pour] : [];
    const ordinary = runFor(start, plain, 15, input);
    expect(runFor(start, steady, 15, input)).toEqual(ordinary);
    expect(runFor(start, lively([unfitted]), 15, input)).toEqual(ordinary);
    const before = dogOf(start).wants;
    const active = runFor(start, lively([a]), 10).world;
    const current = runFor(start, plain, 10).world;
    expect(dogOf(active).wants.drink).toBeCloseTo(before.drink + drink.wantPerMinute / 6, 8);
    expect({ ...dogOf(active).wants, drink: 0 }).toEqual({ ...dogOf(current).wants, drink: 0 });
    expect(active.bowls.water).toBe(1);
  });

  it('times the full visit from the first sip after a greeting, with care once and only sips lowering the water', () => {
    const start = ready();
    const dog = dogOf(start);
    const first = dogIn(start, { ...dog, pos: at, heading: headingTo(at, bowl), action: 'greet',
      mind: { ...dog.mind, routine: startWater(0, 'pour'), body: { ...dog.mind.body, gesture: 'greet', until: 1.35 } } });
    let sips = 0, credit = 0, firstSip = 0;
    const result = runFor(first, lively([a]), 5.5, undefined, (was, next) => {
      if (next.bowls.water < was.bowls.water) {
        if (!firstSip) firstSip = next.t;
        if (dogOf(was).action !== resolveAction(a, 'drink')) throw Error('Water changed between sips');
        sips++;
      }
      credit += next.playerCare ?? 0;
    });
    expect(firstSip).toBeGreaterThan(1.35);
    expect(sips).toBe(3 * SIM_HZ);
    expect(result.world.bowls.water).toBeCloseTo(1 - 3 * drink.bowlPerSecond, 8);
    expect(result.events.filter((e) => e.kind === 'drink')).toHaveLength(1);
    expect(credit).toBe(1);
    expect(dogOf(result.world).wants.drink).toBeLessThan(dog.wants.drink);
  });

  it('keeps both turns when the first sip takes the bowl below the low mark and the second reaches its floor', () => {
    const start = ready(0.29, [a, b]);
    const first = dogOf(start), other = dogOf(start, 'b');
    const drinking = dogIn(start, { ...first, pos: at, heading: headingTo(at, bowl),
      mind: { ...first.mind, routine: startWater(0, 'pour') } });
    const pair = dogIn(drinking, { ...other, mind: { ...other.mind, routine: startWater(0, 'pour') } });
    let credit = 0, minimum = 1;
    const run = runFor(pair, lively([a, b]), 18, undefined, (_, next) => {
      minimum = Math.min(next.bowls.water, minimum);
      credit += next.playerCare ?? 0;
    });
    expect(run.events.filter((e) => e.kind === 'drink').map((e) => e.dog)).toEqual(['a', 'b']);
    expect(run.events.filter((e) => e.kind === 'care' && e.what === 'drink')).toHaveLength(2);
    expect(credit).toBe(1);
    expect(minimum).toBeCloseTo(0.14, 8);
    for (const d of Object.values(run.world.dogs)) {
      expect(d.wants.drink).toBeLessThan(0.1);
      expect(distance(d.pos, bowl)).toBeGreaterThan(0.42);
    }
    const again = stepWorld(run.world, [pour], lively([a, b]));
    expect(again.bowls.water).toBe(1);
    expect(again.playerCare ?? 0).toBe(0);
  });

  it('keeps a drink in progress through a top-up and starts each new visit to the game with a full bowl', () => {
    const ctx = lively([a]), start = ready(0.15);
    const run = runFor(start, ctx, 3, (w) => w.tick === 0 ? [pour] : []);
    expect(run.events.filter((e) => e.kind === 'drink')).toHaveLength(1);
    expect(run.world.bowls.water).toBeLessThan(1);
    const after = runFor(run.world, ctx, 4, (w) => w === run.world ? [pour] : []);
    expect(after.events.some((e) => e.kind === 'drink' || e.kind === 'care')).toBe(false);
    const usual = runFor(run.world, ctx, 4);
    expect(after.world.bowls.water).toBeCloseTo(1 - (run.world.bowls.water - usual.world.bowls.water), 8);
    expect(after.world.dogs).toEqual(usual.world.dogs);
    expect(createWorld(ctx, { seed: 12, roster: ['a'] }).bowls.water).toBe(1);
    expect(stepWorld(ready(), [pour], ctx).events).toContainEqual({ kind: 'water-served' });
  });
});

describe('a quiet glance at the water', () => {
  it('looks with the head only and shares the 90 s spacing and three-glance limit between both dogs', () => {
    const ctx = lively([a, b]);
    const start = ready(0.28, [a, b]);
    const looks: number[] = [];
    let longest = 0, held = 0;
    const run = runFor(start, ctx, 300, undefined, (was, next) => {
      const shown = Object.values(next.dogs).filter((d) => d.lookAt === bowl);
      if (shown.length > 1) throw Error('Expected one glance at a time');
      if (shown.length && !held) looks.push(next.t);
      held = shown.length ? held + 1 : 0;
      longest = Math.max(longest, held);
      for (const d of shown) {
        const prev = was.dogs[d.id];
        if (prev.heading !== d.heading || prev.pos.x !== d.pos.x || prev.pos.z !== d.pos.z) throw Error('Expected a head turn only');
      }
    });
    expect(looks).toHaveLength(3);
    expect(looks.slice(1).every((t, i) => t - looks[i] >= 90 - 1e-9)).toBe(true);
    expect(longest).toBeLessThanOrEqual(1.5 * SIM_HZ);
    expect(run.world.bowls.water).toBe(0.28);
    expect(run.events.some((e) => e.kind === 'drink' || e.kind === 'cue' || e.kind === 'water-served')).toBe(false);
  }, 30_000);

  it('stays quiet outside the watch angle and during a stroke, and a pour starts a fresh bowl', () => {
    const ctx = lively([a]), w = ready(0.2), dog = dogOf(w);
    const turned = dogIn(w, { ...dog, heading: dog.heading + WATCH_YAW_RAD + 0.01 });
    expect(stepWorld(turned, [], ctx).dogs.a.lookAt).not.toBe(bowl);
    const touched = stepWorld(w, [{ kind: 'pet', phase: 'start', dog: 'a', region: 'back', strokeSpeed: 60 }], ctx);
    expect(touched.dogs.a.lookAt).toBe('player');
    const seen = stepWorld(w, [], ctx);
    expect(seen.dogs.a.lookAt).toBe(bowl);
    expect(seen.dogs.a.mood).toBe(stepWorld(ready(1), [], ctx).dogs.a.mood);
    const poured = stepWorld(seen, [pour], ctx);
    expect(poured.bowls.water).toBe(1);
    expect(dogOf(poured).mind.routine.kind).toBe('water');
    expect(poured.dogs.a.lookAt).not.toBe(bowl);
  });
});

it('keeps a little water through twenty minutes of active play without a pour', () => {
  const ctx = lively(DOG_PACKS);
  const start = createWorld(ctx, { roster: DOG_PACKS.map((p) => p.id), seed: 5 });
  let lowAt = 0, newTrips = 0, down = 0, outside = 0;
  const run = runFor(start, ctx, 1200, undefined, (was, next) => {
    if (next.bowls.water <= 0.28 && !lowAt) lowAt = next.t;
    if (next.bowls.water < 0.14 || next.bowls.water > was.bowls.water) down++;
    for (const d of Object.values(next.dogs)) {
      if (was.bowls.water <= 0.28 && dogOf(was, d.id).mind.routine.kind !== 'water' && dogOf(next, d.id).mind.routine.kind === 'water') newTrips++;
      if (!MOOD_IDS.includes(d.mood) || WANT_IDS.some((k) => !(d.wants[k] >= 0 && d.wants[k] <= WANT_CAP))) outside++;
    }
  });
  expect({ newTrips, down, outside }).toEqual({ newTrips: 0, down: 0, outside: 0 });
  expect(lowAt).toBeGreaterThan(0);
  expect(run.world.bowls.water).toBeGreaterThanOrEqual(0.14);
  expect(run.world.t).toBeCloseTo(1200, 6);
}, 60_000);
