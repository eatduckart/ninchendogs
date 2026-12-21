import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { headingTo } from './math';
import { WATCH_YAW_RAD } from './plan';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { SIM_HZ, type Intent, type World } from './types';
import { createWorld, stepWorld } from './world';

const ctx = fakeContext([fakePack('a')]);
const bowl = ctx.layout.spots['water-bowl'];
const water: Intent = { kind: 'serve-water' };
const cue = { kind: 'cue', dog: null, cue: 'water' };
const answer = { kind: 'water-served' };

function ready(off = 0): World {
  const start = createWorld(ctx, { seed: 1, roster: ['a'] });
  const dog = start.dogs.a as SimDog;
  const pos = { x: 0.2, z: -0.5 };
  const a: SimDog = {
    ...dog, pos, heading: headingTo(pos, bowl) + off,
    mind: { ...dog.mind, routine: { kind: 'idle', until: 60 } },
  };
  return { ...start, dogs: { a } };
}

describe('a fresh pour into a full bowl', () => {
  it('adds a caption only when the bowl was already full', () => {
    const w = ready();
    const full = stepWorld(w, [water], ctx);
    expect(full.events).toEqual([cue, answer]);
    const partial = { ...w, bowls: { ...w.bowls, water: 0.45 } };
    const filled = stepWorld(partial, [water], ctx);
    expect(filled.events).toEqual([cue]);
    expect(filled.bowls.water).toBe(1);
    expect(filled.dogs).toEqual(stepWorld(w, [], ctx).dogs);
  });

  it('looks for exactly a second and a half within a comfortable angle, without changing course or thirst', () => {
    let w = ready(WATCH_YAW_RAD - 0.02);
    let usual = w;
    for (let tick = 0; tick <= SIM_HZ * 1.5; tick++) {
      const input = tick === 0 ? [water] : [];
      w = stepWorld(w, input, ctx);
      usual = stepWorld(usual, [], ctx);
      expect(w.events).toEqual(tick === 0 ? [cue, answer] : []);
      const dog = w.dogs.a;
      expect(dog.lookAt).toEqual(tick < SIM_HZ * 1.5 ? bowl : usual.dogs.a.lookAt);
      expect(dog.pos).toEqual(usual.dogs.a.pos);
      expect(dog.heading).toBe(usual.dogs.a.heading);
      expect(dog.wants).toEqual(usual.dogs.a.wants);
      expect(dog.attentive).toBe(usual.dogs.a.attentive);
      expect(w.bowls.water).toBe(1);
    }
    expect((w.dogs.a as SimDog).mind.glance).toBeNull();
  });

  it('lets the glance end early when the bowl moves out of view', () => {
    const start = ready(WATCH_YAW_RAD + 0.02);
    const out = stepWorld(start, [water], ctx);
    expect(out.dogs).toEqual(stepWorld(start, [], ctx).dogs);
    const began = stepWorld(ready(), [water], ctx);
    expect(began.dogs.a.lookAt).toEqual(bowl);
    const turned = { ...began, dogs: { a: { ...began.dogs.a, heading: start.dogs.a.heading } } };
    const next = stepWorld(turned, [], ctx);
    expect(next.dogs.a.lookAt).not.toEqual(bowl);
    expect((next.dogs.a as SimDog).mind.glance).toBeNull();
  });

  it('leaves naps, meals, a tap and a stroke alone', () => {
    const start = ready();
    const dog = start.dogs.a as SimDog;
    const nap: SimDog = {
      ...dog, posture: 'nap', posturePhase: 'hold',
      mind: { ...dog.mind, routine: { kind: 'rest', posture: 'nap', goal: null, facing: null, hold: 40, settledAt: 0, until: 60 } },
    };
    const check = (w: World) => {
      const poured = stepWorld(w, [water], ctx);
      expect(poured.events).toContainEqual(answer);
      expect(poured.dogs).toEqual(stepWorld(w, [], ctx).dogs);
      expect(poured.dogs.a.lookAt).not.toEqual(bowl);
    };
    check({ ...start, dogs: { a: nap } });
    for (const drink of [0.3, 0.6]) {
      const wants = { ...dog.wants, drink };
      check({ ...start, dogs: { a: { ...nap, wants } } });
      check({ ...start, dogs: { a: { ...dog, wants, mind: nap.mind } } });
    }
    check(stepWorld(start, [{ kind: 'serve-food', food: 'kibble' }], ctx));
    check(stepWorld(start, [{ kind: 'tap-dog', dog: 'a' }], ctx));
    check(stepWorld(start, [{ kind: 'pet', dog: 'a', region: 'head', phase: 'start', strokeSpeed: 80 }], ctx));
  });

  it('keeps the usual voluntary drink and gives credit only at the bowl', () => {
    const start = ready();
    const dog = start.dogs.a;
    const thirsty = { ...start, dogs: { a: { ...dog, wants: { ...dog.wants, drink: 0.6 } } } };
    const pour = (w: World) => w.tick === 0 ? [water] : [];
    const run = runFor(thirsty, ctx, 12, pour);
    const partial = { ...thirsty, bowls: { ...thirsty.bowls, water: 0.45 } };
    const usual = runFor(partial, ctx, 12, pour);
    expect(run.world).toEqual(usual.world);
    expect(run.events.filter((e) => e.kind !== 'water-served')).toEqual(usual.events);
    expect(run.events.filter((e) => e.kind === 'care')).toEqual([{ kind: 'care', dog: 'a', what: 'drink' }]);
  });

  it('keeps one continuous visit when the player tops up during a drink', () => {
    const w = createWorld(ctx, { seed: 1, roster: ['a'] });
    const dog = w.dogs.a;
    const start = { ...w, dogs: { a: { ...dog, wants: { ...dog.wants, drink: 0.6 } } } };
    const first = runFor(start, ctx, 1.5, ({ tick }) => tick === 0 ? [water] : []);
    expect(first.events.filter((e) => e.kind === 'drink')).toHaveLength(1);
    const usual = runFor(first.world, ctx, 6);
    const topUp = runFor(first.world, ctx, 6, ({ tick }) => tick === first.world.tick ? [water] : []);
    expect(topUp.events).toEqual([cue, ...usual.events]);
    expect(topUp.events.some((e) => e.kind === 'drink' || e.kind === 'care')).toBe(false);
    expect(topUp.world.dogs).toEqual(usual.world.dogs);
  });

  // The new paths change when each dog is free and facing the bowl.
  it.each([
    [9, 24, 0, 'walk-round'], [2, 30, 1, 'walk-round'],
    [9, 56, 0, 'walk-on'], [2, 71, 1, 'walk-on'],
  ] as const)('keeps a full glance with both dogs home, seed %i at %i s, slot %i, %s', (seed, at, index, mode) => {
    const home = fakeContext(DOG_PACKS, { features: { 'move.toys': mode } });
    const roster = DOG_PACKS.map((p) => p.id);
    const start = createWorld(home, { seed, roster });
    let steps = 0;
    const run = runFor(start, home, at + 2, ({ tick }) => {
      if (tick === 0) return roster.map((dog) => ({ kind: 'call', dog }));
      if (tick === (at - 1) * SIM_HZ) return [{ kind: 'care-open' }];
      return tick === at * SIM_HZ ? [water] : [];
    }, (_, next) => {
      if (next.tick > at * SIM_HZ && next.dogs[roster[index]].lookAt === bowl) steps++;
    });
    expect(run.events.filter((e) => e.kind === 'water-served')).toEqual([answer]);
    expect(run.events.some((e) => e.kind === 'drink')).toBe(false);
    expect(steps).toBe(1.5 * SIM_HZ);
  });

  it.each([[9, 24, 0], [2, 30, 1]])('leaves a toy chase or a rise alone on the new path, seed %i', (seed, at, index) => {
    const home = fakeContext(DOG_PACKS, { features: { 'move.toys': 'walk-on' } });
    const roster = DOG_PACKS.map((p) => p.id);
    const start = createWorld(home, { seed, roster });
    const { world } = runFor(start, home, at, ({ tick }) => {
      if (tick === 0) return roster.map((dog) => ({ kind: 'call', dog }));
      return tick === (at - 1) * SIM_HZ ? [{ kind: 'care-open' }] : [];
    });
    const dog = world.dogs[roster[index]] as SimDog;
    expect(dog.mind.routine.kind === 'toy' || dog.posturePhase === 'exit').toBe(true);
    const topped = stepWorld(world, [water], home);
    expect(topped.events).toContainEqual(answer);
    expect(topped.dogs[dog.id]).toEqual(stepWorld(world, [], home).dogs[dog.id]);
  });
});
