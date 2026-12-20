import { describe, expect, it } from 'vitest';
import { deriveMood } from './mood';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import type { Intent, SimContext, World } from './types';
import { WANT_CAP } from './types';
import { createWorld } from './world';

/** A gentle stroke, by default about three seconds, after a call and a tap to say hello. */
function strokes(until = 200): (w: World) => readonly Intent[] {
  let step = 0;
  return () => {
    step += 1;
    if (step === 1) return [{ kind: 'call', dog: 'a' }, { kind: 'tap-dog', dog: 'a' }, { kind: 'pet', dog: 'a', region: 'head', phase: 'start', strokeSpeed: 80 }];
    if (step < until && step % 10 === 0) return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'move', strokeSpeed: 90 }];
    if (step === until) return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'end', strokeSpeed: 0 }];
    return [];
  };
}

/** A world where the dog would like some company, at the mildest "ready for" level. */
function readyForCompany(ctx: SimContext): World {
  const world = createWorld(ctx, { seed: 9, roster: ['a'] });
  const dog = world.dogs.a as SimDog;
  return { ...world, dogs: { ...world.dogs, a: { ...dog, wants: { ...dog.wants, attention: WANT_CAP } } } };
}

describe('a brighter look after care', () => {
  it('keeps a little attention after a gentle stroke and eases the want for company', () => {
    const ctx = fakeContext([fakePack('a')]);
    const start = readyForCompany(ctx);
    const run = runFor(start, ctx, 4, strokes());
    expect(run.world.dogs.a.attentive).toBeGreaterThan(0.1);
    expect(run.world.dogs.a.wants.attention).toBeLessThan(start.dogs.a.wants.attention - 0.05);
    expect(run.events).toContainEqual({ kind: 'petted', dog: 'a', region: 'head' });
    expect(run.events.filter((e) => e.kind === 'care')).toEqual([{ kind: 'care', dog: 'a', what: 'pet' }]);
  });

  it('a meal gives a little attention and eases the want for a snack', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover')]);
    const created = createWorld(ctx, { seed: 3, roster: ['a'] });
    const dog = created.dogs.a as SimDog;
    const start: World = { ...created, dogs: { a: { ...dog, wants: { ...dog.wants, snack: WANT_CAP } } } };
    const run = runFor(start, ctx, 16, ({ tick }) => tick === 0 ? [{ kind: 'serve-food', food: 'kibble' }] : []);
    expect(run.events).toContainEqual({ kind: 'care', dog: 'a', what: 'meal' });
    expect(run.world.dogs.a.attentive).toBeGreaterThan(0.1);
    expect(run.world.dogs.a.wants.snack).toBeLessThan(WANT_CAP - 0.1);
  });

  it('a long stroke leaves a happy look in a quiet moment after the hand lifts', () => {
    const ctx = fakeContext([fakePack('a')]);
    const { world } = runFor(readyForCompany(ctx), ctx, 8, strokes(450));
    const dog = world.dogs.a as SimDog;
    expect(dog.petting).toBeNull();
    const quiet = { ...dog.mind, routine: { kind: 'idle' as const, until: 60 }, moodHold: null };
    expect(deriveMood({ ...dog, attentive: 0 }, quiet, world.t)).toBe('content');
    expect(deriveMood(dog, quiet, world.t)).toBe('happy');
  });
});
