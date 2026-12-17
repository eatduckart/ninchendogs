import { describe, expect, it } from 'vitest';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import type { Intent, SimContext, SimEvent, World } from './types';
import { WANT_CAP } from './types';
import { createWorld } from './world';

/**
 * Gate G4 (`care.boost`, src/config/gates.ts): "attentive" (the recommended option) lets good care
 * leave a visible boost; "none" (nothing extra) keeps care itself, wants still eased and care still
 * reported, but leaves no boost behind. The shell passes the option in as SimContext.careBoost.
 */
const withBoost = (packs: Parameters<typeof fakeContext>[0]): SimContext => fakeContext(packs);
const nothingExtra = (packs: Parameters<typeof fakeContext>[0]): SimContext => ({ ...fakeContext(packs), careBoost: false });

/** A gentle stroke for about three seconds, after a call and a tap to say hello. */
function strokes(): (w: World) => readonly Intent[] {
  let step = 0;
  return () => {
    step += 1;
    if (step === 1) return [{ kind: 'call', dog: 'a' }, { kind: 'tap-dog', dog: 'a' }, { kind: 'pet', dog: 'a', region: 'head', phase: 'start', strokeSpeed: 80 }];
    if (step < 200 && step % 10 === 0) return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'move', strokeSpeed: 90 }];
    if (step === 200) return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'end', strokeSpeed: 0 }];
    return [];
  };
}

/** A world where the dog would like some company, at the mildest "ready for" level. */
function readyForCompany(ctx: SimContext): World {
  const world = createWorld(ctx, { seed: 9, roster: ['a'] });
  const dog = world.dogs.a as SimDog;
  return { ...world, dogs: { ...world.dogs, a: { ...dog, wants: { ...dog.wants, attention: WANT_CAP } } } };
}

const moods = (events: readonly SimEvent[]): string[] =>
  events.flatMap((e) => (e.kind === 'mood' ? [e.mood] : []));

describe('gate G4: what good care gives', () => {
  it('with the attentive boost, petting leaves the dog visibly brighter for a while', () => {
    const ctx = withBoost([fakePack('a')]);
    const run = runFor(readyForCompany(ctx), ctx, 4, strokes());
    expect(ctx.careBoost).toBeUndefined();
    expect(run.world.dogs.a.attentive).toBeGreaterThan(0.1);
    expect(run.events).toContainEqual({ kind: 'care', dog: 'a', what: 'pet' });
  });

  it('with nothing extra, petting still eases the want for company but leaves no boost', () => {
    const ctx = nothingExtra([fakePack('a')]);
    const start = readyForCompany(ctx);
    let most = 0;
    const run = runFor(start, ctx, 4, strokes(), (_, next) => {
      most = Math.max(most, next.dogs.a.attentive);
    });
    expect(most).toBe(0);
    expect(run.world.dogs.a.wants.attention).toBeLessThan(start.dogs.a.wants.attention - 0.05);
    expect(run.events).toContainEqual({ kind: 'petted', dog: 'a', region: 'head' });
    expect(run.events).toContainEqual({ kind: 'care', dog: 'a', what: 'pet' });
  });

  it('with nothing extra, a meal still eases the want for a snack but leaves no boost', () => {
    const ctx = nothingExtra([fakePack('a', 'food-lover')]);
    const created = createWorld(ctx, { seed: 3, roster: ['a'] });
    const dog = created.dogs.a as SimDog;
    const start: World = { ...created, dogs: { a: { ...dog, wants: { ...dog.wants, snack: WANT_CAP } } } };
    let most = 0;
    let sent = false;
    const run = runFor(start, ctx, 16, () => {
      if (sent) return [];
      sent = true;
      return [{ kind: 'serve-food', food: 'kibble' }];
    }, (_, next) => {
      most = Math.max(most, next.dogs.a.attentive);
    });
    expect(run.events).toContainEqual({ kind: 'care', dog: 'a', what: 'meal' });
    expect(most).toBe(0);
    expect(run.world.dogs.a.wants.snack).toBeLessThan(WANT_CAP - 0.1);
  });

  it('the same care reads brighter with the boost than with nothing extra', () => {
    const boosted = withBoost([fakePack('a')]);
    const plain = nothingExtra([fakePack('a')]);
    const a = runFor(readyForCompany(boosted), boosted, 4, strokes());
    const b = runFor(readyForCompany(plain), plain, 4, strokes());
    expect(a.world.dogs.a.attentive).toBeGreaterThan(b.world.dogs.a.attentive);
    // Both moods stay inside the gentle set either way; the boosted run is at least as bright.
    expect(moods(a.events).filter((m) => m === 'happy').length).toBeGreaterThanOrEqual(moods(b.events).filter((m) => m === 'happy').length);
  });
});
