/**
 * Remy as the owner described him at gate G1 (2026-12-15), with his real pack in the real home:
 * he loves attention and barks for it, likes being chased with a toy in his mouth, grumbles when
 * his back paws are touched, leans in paws-up to say hello, likes a lap, and naps curled up on the
 * couch. Left out on purpose: shyness, and barking at strangers.
 */
import { describe, expect, it } from 'vitest';
import { perchHeightAt } from '../../scenes/home/layout';
import type { SimDog } from '../../sim/state';
import { fakeContext, randomPlay, runFor } from '../../sim/testing';
import type { Intent, SimEvent, World } from '../../sim/types';
import { createWorld } from '../../sim/world';
import { DOG_PACKS, packById } from '../registry';
import { pack } from './pack';

const ctx = fakeContext(DOG_PACKS);
/** Gate G1's proposed shy and mischievous moments, as the owner will see them when the switch is flipped. */
const proposed = fakeContext(DOG_PACKS, { newMoods: true });
const ROSTER = DOG_PACKS.map((p) => p.id);
const withRemy = (world: World, patch: (dog: SimDog) => SimDog): World =>
  ({ ...world, dogs: { ...world.dogs, remy: patch(world.dogs.remy as SimDog) } });
const once = (intents: readonly Intent[]) => {
  let sent = false;
  return (): readonly Intent[] => (sent ? [] : ((sent = true), intents));
};
const moodsOf = (events: readonly SimEvent[]) => events.flatMap((e) => (e.kind === 'mood' && e.dog === 'remy' ? [e.mood] : []));

describe('Remy, as the family knows him', () => {
  it('is in the roster with the macaron ball and the couch as his favourites', () => {
    expect(packById('remy')).toBe(pack);
    expect(pack.preferences).toMatchObject({ favouriteFood: 'salmon', ordinaryFood: 'kibble', favouriteToy: 'macaron', napSpot: 'sofa' });
    const world = createWorld(ctx, { seed: 1, roster: ROSTER });
    expect(world.toys.macaron).toBeDefined();
  });

  it('is never shy and never barks at anyone but for attention, whatever the day brings', () => {
    for (const seed of [1, 2, 3]) {
      const barks: number[] = [];
      const run = runFor(createWorld(proposed, { seed, roster: ROSTER }), proposed, 240, randomPlay(seed * 13, ROSTER), (_, next) => {
        for (const e of next.events) if (e.kind === 'cue' && e.dog === 'remy' && e.cue === 'bark') barks.push(next.t);
        expect(next.dogs.remy!.mood).not.toBe('shy');
      });
      const asks = run.events.filter((e) => e.kind === 'habit' && e.dog === 'remy' && e.habit === 'attention-bark').length;
      expect(barks.length, `seed ${seed}`).toBe(asks);
      barks.slice(1).forEach((t, i) => expect(t - barks[i]!, `seed ${seed}`).toBeGreaterThanOrEqual(60));
    }
  });

  it('grumbles softly when his back paws are stroked, tucks them away and is content at once', () => {
    const world = withRemy(createWorld(ctx, { seed: 2, roster: ROSTER }), (dog) => ({ ...dog, mind: { ...dog.mind, routine: { kind: 'idle', until: 999 } } }));
    const run = runFor(world, ctx, 2, once([{ kind: 'pet', dog: 'remy', region: 'paws', phase: 'start', strokeSpeed: 80 }]));
    expect(run.events).toContainEqual({ kind: 'habit', dog: 'remy', habit: 'paw-grumble' });
    expect(run.events).toContainEqual({ kind: 'cue', dog: 'remy', cue: 'huff' });
    expect(run.world.dogs.remy!.mood).toBe('content');
    const head = runFor(createWorld(ctx, { seed: 2, roster: ROSTER }), ctx, 1, once([{ kind: 'pet', dog: 'remy', region: 'head', phase: 'start', strokeSpeed: 80 }]));
    expect(head.events).toContainEqual({ kind: 'petted', dog: 'remy', region: 'head' });
  });

  it('carries his toy off when called, to be chased, then brings it back', () => {
    let world = createWorld(proposed, { seed: 3, roster: ['remy'] });
    let carrying: World | null = null;
    runFor(world, proposed, 15, once([{ kind: 'toss-toy', toy: 'macaron', to: { x: 0.6, z: -0.6 } }]), (_, next) => {
      if (!carrying && next.dogs.remy!.holding === 'macaron') carrying = next;
    });
    expect(carrying).not.toBeNull();
    world = carrying!;
    const run = runFor(world, proposed, 25, once([{ kind: 'call', dog: 'remy' }]));
    expect(run.events).toContainEqual({ kind: 'habit', dog: 'remy', habit: 'keep-away' });
    expect(moodsOf(run.events)).toContain('mischievous');
    expect(run.events).toContainEqual({ kind: 'drop', dog: 'remy', toy: 'macaron' });
  });

  it('naps curled up on the couch when he is sleepy', () => {
    const sleepy = withRemy(createWorld(ctx, { seed: 4, roster: ['remy'] }), (dog) => ({ ...dog, wants: { ...dog.wants, rest: 0.65 } }));
    let curled: SimDog | null = null;
    runFor(sleepy, ctx, 90, () => [], (_, next) => {
      const dog = next.dogs.remy as SimDog;
      if (!curled && dog.posture === 'nap' && dog.posturePhase === 'hold') curled = dog;
    });
    expect(curled).not.toBeNull();
    expect(curled!.action).toBe('nap');
    expect(perchHeightAt(ctx.layout, curled!.pos)).toBeGreaterThan(0.3);
  });
});
