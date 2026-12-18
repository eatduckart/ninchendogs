import { describe, expect, it } from 'vitest';
import { distance } from './math';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import type { Intent, SimEvent, Vec2, World } from './types';
import { createWorld } from './world';

const onFirstStep = (intents: readonly Intent[]) => {
  let sent = false;
  return (): readonly Intent[] => {
    if (sent) return [];
    sent = true;
    return intents;
  };
};
const count = (events: readonly SimEvent[], kind: SimEvent['kind'], dog?: string) =>
  events.filter((e) => e.kind === kind && (dog === undefined || ('dog' in e && e.dog === dog))).length;

function withDog(world: World, id: string, patch: (dog: SimDog) => SimDog): World {
  return { ...world, dogs: { ...world.dogs, [id]: patch(world.dogs[id] as SimDog) } };
}
const sittingAt = (at: Vec2) => (dog: SimDog): SimDog => ({
  ...dog,
  pos: at,
  mind: { ...dog.mind, routine: { kind: 'rest', posture: 'sit', goal: null, facing: null, hold: 120, settledAt: null, until: 999 } },
});

describe('food manners come from the pack', () => {
  it('a picky dog sniffs ordinary food, passes politely, then eats its favourite at once', () => {
    const ctx = fakeContext([fakePack('a', 'picky')]);
    const start = createWorld(ctx, { seed: 7, roster: ['a'] });
    const first = runFor(start, ctx, 14, onFirstStep([{ kind: 'serve-food', food: 'kibble' }]));
    expect(first.events).toContainEqual({ kind: 'snub', dog: 'a', food: 'kibble' });
    expect(count(first.events, 'eat')).toBe(0);
    expect(first.world.bowls).toMatchObject({ food: 'kibble', foodLeft: 1 });

    const second = runFor(first.world, ctx, 16, onFirstStep([{ kind: 'serve-food', food: 'salmon' }]));
    expect(second.events).toContainEqual({ kind: 'eat', dog: 'a', food: 'salmon' });
    expect(count(second.events, 'snub')).toBe(0);
    expect(second.world.bowls.food).toBeNull();
  });

  it('a food-loving dog eats ordinary food with total focus', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover')]);
    const start = createWorld(ctx, { seed: 3, roster: ['a'] });
    // A toy tossed mid-meal does not pull it away from the bowl.
    let step = 0;
    const run = runFor(start, ctx, 16, () => {
      step += 1;
      if (step === 1) return [{ kind: 'serve-food', food: 'kibble' }];
      if (step === 6 * 60) return [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.8, z: -0.6 } }];
      return [];
    });
    expect(run.events).toContainEqual({ kind: 'eat', dog: 'a', food: 'kibble' });
    expect(run.events).toContainEqual({ kind: 'care', dog: 'a', what: 'meal' });
    expect(count(run.events, 'snub')).toBe(0);
    expect(run.world.bowls.food).toBeNull();
  });

  it('only one dog eats at a time while the other waits nearby', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover'), fakePack('b', 'food-lover')]);
    const start = createWorld(ctx, { seed: 11, roster: ['a', 'b'] });
    let most = 0;
    const run = runFor(start, ctx, 14, onFirstStep([{ kind: 'serve-food', food: 'kibble' }]), (_, next) => {
      const eating = next.order.filter((id) => next.dogs[id].action === 'eat').length;
      most = Math.max(most, eating);
    });
    expect(count(run.events, 'eat')).toBeGreaterThanOrEqual(1);
    expect(most).toBe(1);
  });

  it.each([
    ['two food lovers', 'food-lover', 'food-lover'],
    ['a picky dog and a food lover', 'picky', 'food-lover'],
    ['a food lover and a picky dog', 'food-lover', 'picky'],
  ] as const)('%s: one dog at the bowl at a time, the other keeps a body length back', (_, first, second) => {
    const ctx = fakeContext([fakePack('a', first), fakePack('b', second)]);
    const bowl = ctx.layout.spots['food-bowl'];
    for (const seed of [3, 11, 29]) {
      const start = createWorld(ctx, { seed, roster: ['a', 'b'] });
      let closestWhileEating = Infinity;
      let bothNearBowl = 0;
      runFor(start, ctx, 20, onFirstStep([{ kind: 'serve-food', food: 'kibble' }]), (_, next) => {
        const [a, b] = next.order.map((id) => next.dogs[id] as SimDog);
        if (distance(a.pos, bowl) < 0.45 && distance(b.pos, bowl) < 0.45) bothNearBowl++;
        // While either is at the bowl (sniffing, eating, waiting or hopeful there; not just walking
        // past on its way in) and both are about the food, they keep clear of each other, handovers
        // included.
        const atBowl = [a, b].some((dog) => distance(dog.pos, bowl) < 0.4 && dog.mind.routine.kind === 'food' && dog.mind.routine.stage !== 'go');
        const both = a.mind.routine.kind === 'food' && b.mind.routine.kind === 'food';
        if (atBowl && both) closestWhileEating = Math.min(closestWhileEating, distance(a.pos, b.pos));
      });
      expect(bothNearBowl, `seed ${seed}`).toBe(0);
      expect(closestWhileEating, `seed ${seed}`).toBeGreaterThan(0.6);
    }
  });
});

describe('the brain responds to the player', () => {
  it('a called dog arrives within a few seconds, from a nap, and greets only once per session', () => {
    const ctx = fakeContext([fakePack('a')]);
    const bed = ctx.layout.spots['bed-1'];
    let world = withDog(createWorld(ctx, { seed: 5, roster: ['a'] }), 'a', (dog) => ({
      ...dog,
      pos: { x: bed.x, z: bed.z + 0.1 },
      posture: 'lie',
      posturePhase: 'hold',
      action: 'lie',
      mind: { ...dog.mind, routine: { kind: 'rest', posture: 'lie', goal: null, facing: null, hold: 120, settledAt: 0, until: 999 } },
    }));
    const phases: (string | null)[] = [];
    const first = runFor(world, ctx, 6, onFirstStep([{ kind: 'call', dog: 'a' }]), (prev, next) => {
      if (prev.dogs.a.posture === 'lie' && next.dogs.a.posture !== 'lie') phases.push(prev.dogs.a.posturePhase);
    });
    world = first.world;
    expect(phases).toEqual(['exit']);
    expect(distance(world.dogs.a.pos, ctx.layout.player)).toBeLessThan(0.5);
    expect(count(first.events, 'greet', 'a')).toBe(1);
    expect(first.events).toContainEqual({ kind: 'cue', dog: 'a', cue: 'huff' });

    const again = runFor(world, ctx, 5, onFirstStep([{ kind: 'call', dog: 'a' }]));
    expect(count(again.events, 'greet')).toBe(0);
    expect(again.world.dogs.a.posture).toBe('sit');
    expect(again.world.dogs.a.lookAt).toBe('player');
  });

  it('petting settles the dog, raises its care boost and is reported once', () => {
    const ctx = fakeContext([fakePack('a')]);
    const start = createWorld(ctx, { seed: 9, roster: ['a'] });
    let step = 0;
    const run = runFor(start, ctx, 4, () => {
      step += 1;
      if (step === 1) return [{ kind: 'pet', dog: 'a', region: 'head', phase: 'start', strokeSpeed: 80 }];
      if (step < 200 && step % 10 === 0) return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'move', strokeSpeed: 90 }];
      if (step === 200) return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'end', strokeSpeed: 0 }];
      return [];
    });
    expect(count(run.events, 'petted')).toBe(1);
    expect(run.events).toContainEqual({ kind: 'care', dog: 'a', what: 'pet' });
    expect(run.world.dogs.a.attentive).toBeGreaterThan(0.1);
    expect(run.world.dogs.a.petting).toBeNull();
    expect(run.events.filter((e) => e.kind === 'mood').map((e) => (e as { mood: string }).mood)).toContain('happy');
  });

  it('a playful dog fetches a tossed toy and drops it back by the player', () => {
    let fetched = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const ctx = fakeContext([fakePack('a', 'picky')]);
      const start = createWorld(ctx, { seed, roster: ['a'] });
      const run = runFor(start, ctx, 25, onFirstStep([{ kind: 'toss-toy', toy: 'ball', to: { x: 0.6, z: -0.7 } }]));
      if (count(run.events, 'pickup') > 0 && count(run.events, 'drop') > 0) fetched += 1;
      // A toy is only ever held during toy play; otherwise it lies on the floor within reach.
      const holder = run.world.toys.ball?.heldBy ?? null;
      if (holder !== null) expect((run.world.dogs[holder] as SimDog).mind.routine.kind).toBe('toy');
    }
    expect(fetched).toBeGreaterThanOrEqual(6);
  });
});

describe('give space', () => {
  it('a dog that likes room walks calmly away when another stays close for about two seconds', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover'), fakePack('b', 'steady', { personality: { ...fakePack('b').personality, crowdTolerance: 1 } })]);
    let world = createWorld(ctx, { seed: 2, roster: ['a', 'b'] });
    world = withDog(world, 'a', sittingAt({ x: 0, z: 0 }));
    world = withDog(world, 'b', sittingAt({ x: 0.45, z: 0 }));
    let leftAt = -1;
    const run = runFor(world, ctx, 9, () => [], (_, next) => {
      if (leftAt < 0 && (next.dogs.a as SimDog).mind.routine.kind === 'space') leftAt = next.t;
    });
    expect(leftAt).toBeGreaterThan(1.9);
    expect(leftAt).toBeLessThan(2.5);
    expect(distance(run.world.dogs.a.pos, run.world.dogs.b.pos)).toBeGreaterThan(0.65);
    expect(run.world.dogs.a.speed).toBeLessThanOrEqual(0.31);
  });
});

describe('focus and curiosity', () => {
  const sniffing = (dog: SimDog): SimDog => ({ ...dog, mind: { ...dog.mind, routine: { kind: 'sniff', until: 999 } } });

  it('a call to another dog pulls a distractible dog away far more often than a focused one', () => {
    const pulled = { low: 0, high: 0 };
    for (let seed = 1; seed <= 40; seed++) {
      const ctx = fakeContext([fakePack('low', 'picky'), fakePack('high', 'food-lover'), fakePack('called')]);
      let world = createWorld(ctx, { seed, roster: ['low', 'high', 'called'] });
      world = withDog(withDog(world, 'low', sniffing), 'high', sniffing);
      const next = runFor(world, ctx, 0.1, onFirstStep([{ kind: 'call', dog: 'called' }])).world;
      if ((next.dogs.low as SimDog).mind.routine.kind !== 'sniff') pulled.low += 1;
      if ((next.dogs.high as SimDog).mind.routine.kind !== 'sniff') pulled.high += 1;
    }
    expect(pulled.low).toBeGreaterThan(10);
    expect(pulled.high).toBeLessThan(3);
  });

  it('tapping the floor makes the nearest dog look or walk over to sniff', () => {
    const ctx = fakeContext([fakePack('a')]);
    // Open floor, clear of the beds and the props.
    const spot = { x: 0.35, z: -0.65 };
    for (let seed = 1; seed <= 6; seed++) {
      let noticed = false;
      runFor(createWorld(ctx, { seed, roster: ['a'] }), ctx, 8, onFirstStep([{ kind: 'tap-floor', at: spot }]), (_, next) => {
        const dog = next.dogs.a;
        const looking = typeof dog.lookAt === 'object' && dog.lookAt !== null && 'x' in dog.lookAt && distance(dog.lookAt, spot) < 0.05;
        if (looking || distance(dog.pos, spot) < 0.45) noticed = true;
      });
      expect(noticed).toBe(true);
    }
  });
});
