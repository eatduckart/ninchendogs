import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { headingTo } from './math';
import { WATCH_YAW_RAD } from './plan';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { SIM_HZ, type Intent, type SimContext, type World } from './types';
import { createWorld, stepWorld } from './world';

const ctx = fakeContext([fakePack('a')]);
const proposed: SimContext = { ...ctx, waterRefill: 'glance-caption' };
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
  it('keeps the usual cue while held, with the option of a caption alone', () => {
    const w = ready();
    const held = stepWorld(w, [water], ctx);
    expect(held.events).toEqual([cue]);
    expect(stepWorld(w, [water], { ...ctx, waterRefill: 'held' })).toEqual(held);
    const caption = stepWorld(w, [water], { ...ctx, waterRefill: 'caption' });
    expect(caption).toEqual({ ...held, events: [cue, answer] });
    const partial = { ...w, bowls: { ...w.bowls, water: 0.45 } };
    expect(stepWorld(partial, [water], proposed)).toEqual(held);
  });

  it('looks for exactly a second and a half within a comfortable angle, without changing course or thirst', () => {
    let w = ready(WATCH_YAW_RAD - 0.02);
    let usual = w;
    for (let tick = 0; tick <= SIM_HZ * 1.5; tick++) {
      const input = tick === 0 ? [water] : [];
      w = stepWorld(w, input, proposed);
      usual = stepWorld(usual, input, ctx);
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
    const out = stepWorld(start, [water], proposed);
    expect(out.dogs).toEqual(stepWorld(start, [water], ctx).dogs);
    const began = stepWorld(ready(), [water], proposed);
    expect(began.dogs.a.lookAt).toEqual(bowl);
    const turned = { ...began, dogs: { a: { ...began.dogs.a, heading: start.dogs.a.heading } } };
    const next = stepWorld(turned, [], proposed);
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
      const poured = stepWorld(w, [water], proposed);
      expect(poured.events).toContainEqual(answer);
      expect(poured.dogs).toEqual(stepWorld(w, [water], ctx).dogs);
      expect(poured.dogs.a.lookAt).not.toEqual(bowl);
    };
    check({ ...start, dogs: { a: nap } });
    check(stepWorld(start, [{ kind: 'serve-food', food: 'kibble' }], ctx));
    check(stepWorld(start, [{ kind: 'tap-dog', dog: 'a' }], ctx));
    check(stepWorld(start, [{ kind: 'pet', dog: 'a', region: 'head', phase: 'start', strokeSpeed: 80 }], ctx));
  });

  it('keeps the usual voluntary drink and gives credit only at the bowl', () => {
    const start = ready();
    const dog = start.dogs.a;
    const thirsty = { ...start, dogs: { a: { ...dog, wants: { ...dog.wants, drink: 0.6 } } } };
    const pour = (w: World) => w.tick === 0 ? [water] : [];
    const run = runFor(thirsty, proposed, 12, pour);
    const usual = runFor(thirsty, ctx, 12, pour);
    expect(run.world).toEqual(usual.world);
    expect(run.events.filter((e) => e.kind !== 'water-served')).toEqual(usual.events);
    expect(run.events.filter((e) => e.kind === 'care')).toEqual([{ kind: 'care', dog: 'a', what: 'drink' }]);
  });

  it.each([[9, 24, 0], [2, 30, 1]])('keeps a full glance with both dogs home, seed %i', (seed, at, index) => {
    const home = { ...fakeContext(DOG_PACKS), waterRefill: 'glance-caption' as const };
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
});
