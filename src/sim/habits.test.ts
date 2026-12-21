import { describe, expect, it } from 'vitest';
import type { DogPack, Habit } from '../dogs/types';
import { perchHeightAt } from '../scenes/home/layout';
import { distance } from './math';
import { isFree } from './navigation';
import { ASK_MAX, askReady, SHY_MAX } from './habits';
import { besidePlayer, startToy } from './plan';
import type { Routine, SimDog } from './state';
import { fakeContext, fakePack, randomPlay, runFor, type FakeProfile } from './testing';
import { SIM_DT, type Intent, type SimEvent, type World } from './types';
import { createWorld } from './world';

const onFirstStep = (intents: readonly Intent[]) => {
  let sent = false;
  return (): readonly Intent[] => {
    if (sent) return [];
    sent = true;
    return intents;
  };
};
const atSteps = (plan: Readonly<Record<number, readonly Intent[]>>) => {
  let step = 0;
  return (): readonly Intent[] => plan[++step] ?? [];
};
const withDog = (world: World, id: string, patch: (dog: SimDog) => SimDog): World =>
  ({ ...world, dogs: { ...world.dogs, [id]: patch(world.dogs[id] as SimDog) } });
const routineOf = (dog: SimDog, routine: Routine, extra: Partial<SimDog['mind']> = {}): SimDog =>
  ({ ...dog, mind: { ...dog.mind, routine, ...extra } });
const idleForever: Routine = { kind: 'idle', until: 9999 };
const habitEvents = (events: readonly SimEvent[], habit: string) => events.filter((e) => e.kind === 'habit' && e.habit === habit);
const cues = (events: readonly SimEvent[], dog: string, cue: string) => events.filter((e) => e.kind === 'cue' && e.dog === dog && e.cue === cue);
const moodsOf = (events: readonly SimEvent[], dog: string) =>
  events.flatMap((e) => (e.kind === 'mood' && e.dog === dog ? [e.mood] : []));

function dogWith(profile: FakeProfile, habits: readonly Habit[], extra: Partial<DogPack> = {}): DogPack {
  return fakePack('a', profile, { habits, sounds: { greet: 'huff', bark: 'bark', grumble: 'huff' }, ...extra });
}

describe('attention-bark', () => {
  const asker = (extra: Partial<DogPack> = {}) => dogWith('picky', [{ kind: 'attention-bark', gesture: 'look_around' }], extra);
  /** Wanting attention, left alone for five minutes: the bark times. */
  function barks(pack: DogPack, seed = 4): number[] {
    const ctx = fakeContext([pack]);
    const world = withDog(createWorld(ctx, { seed, roster: ['a'] }), 'a', (dog) => ({ ...dog, wants: { ...dog.wants, attention: 0.7 } }));
    const times: number[] = [];
    runFor(world, ctx, 300, () => [], (_, next) => {
      if (cues(next.events, 'a', 'bark').length > 0) times.push(next.t);
    });
    return times;
  }

  it('gives one soft bark with its gesture after a while without attention, then waits hopefully', () => {
    const ctx = fakeContext([asker()]);
    const world = withDog(createWorld(ctx, { seed: 4, roster: ['a'] }), 'a', (dog) => ({ ...dog, wants: { ...dog.wants, attention: 0.7 } }));
    let barkAt = -1;
    let gestureSeen = false;
    let sat = false;
    const run = runFor(world, ctx, 70, () => [], (_, next) => {
      const dog = next.dogs.a as SimDog;
      if (barkAt < 0 && cues(next.events, 'a', 'bark').length > 0) barkAt = next.t;
      if (barkAt > 0 && dog.action === 'look_around') gestureSeen = true;
      if (barkAt > 0 && dog.mind.routine.kind === 'ask' && dog.posture === 'sit') sat = true;
    });
    expect(barkAt).toBeGreaterThanOrEqual(40);
    expect(habitEvents(run.events, 'attention-bark')).toHaveLength(1);
    expect(gestureSeen).toBe(true);
    expect(sat).toBe(true);
    expect(moodsOf(run.events, 'a')).toContain('playful');
  });

  it('never barks more than once a minute, and waits longer after each bark that goes unanswered', () => {
    for (const seed of [1, 4, 9]) {
      const times = barks(asker(), seed);
      expect(times.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(times.length, `seed ${seed}`).toBeLessThanOrEqual(3);
      times.slice(1).forEach((t, i) => expect(t - times[i]!, `seed ${seed}`).toBeGreaterThanOrEqual(60 * 2 ** (i + 1) - 1));
    }
  });

  it('stays quiet without the habit, without the sociability it needs, or without a bark sound', () => {
    expect(barks(fakePack('a', 'picky', { sounds: { greet: 'huff', bark: 'bark' } }))).toEqual([]);
    expect(barks(asker({ personality: { ...fakePack('x', 'picky').personality, sociability: 0.5 } }))).toEqual([]);
    expect(barks(asker({ sounds: { greet: 'huff' } }))).toEqual([]);
  });

  it('a call answers it: the next bark needs another while without attention', () => {
    const ctx = fakeContext([asker()]);
    const world = withDog(createWorld(ctx, { seed: 4, roster: ['a'] }), 'a', (dog) => ({ ...dog, wants: { ...dog.wants, attention: 0.7 } }));
    const first = runFor(world, ctx, 70);
    const barkAt = first.events.findIndex((e) => e.kind === 'cue' && e.cue === 'bark');
    expect(barkAt).toBeGreaterThanOrEqual(0);
    const answered = runFor(first.world, ctx, 35, onFirstStep([{ kind: 'call', dog: 'a' }]));
    expect(cues(answered.events, 'a', 'bark')).toHaveLength(0);
    expect((answered.world.dogs.a as SimDog).mind.asks).toBe(0);
  });
});

describe('keep-away', () => {
  /** Tosses the ball and runs until the dog is carrying it. */
  function carrying(pack: DogPack): { world: World; ctx: ReturnType<typeof fakeContext> } {
    const ctx = fakeContext([pack], { newMoods: true });
    for (let seed = 1; seed <= 12; seed++) {
      let held: World | null = null;
      runFor(createWorld(ctx, { seed, roster: ['a'] }), ctx, 12, onFirstStep([{ kind: 'toss-toy', toy: 'ball', to: { x: 0.5, z: -0.6 } }]), (_, next) => {
        const r = (next.dogs.a as SimDog).mind.routine;
        if (!held && next.dogs.a.holding === 'ball' && r.kind === 'toy' && (r.stage === 'carry' || r.stage === 'slip')) held = next;
      });
      if (held) return { world: held, ctx };
    }
    throw new Error('the dog never carried the ball');
  }

  it('called while carrying a toy, it trots off with it, circles, comes back to be caught and drops it', () => {
    const { world, ctx } = carrying(dogWith('picky', [{ kind: 'keep-away' }]));
    let teased = false;
    let heldThroughout = true;
    const run = runFor(world, ctx, 25, onFirstStep([{ kind: 'call', dog: 'a' }]), (_, next) => {
      const dog = next.dogs.a as SimDog;
      const r = dog.mind.routine;
      if (r.kind === 'toy' && r.stage === 'tease') {
        teased = true;
        if (dog.holding !== 'ball' || next.toys.ball?.heldBy !== 'a') heldThroughout = false;
      }
    });
    expect(habitEvents(run.events, 'keep-away')).toHaveLength(1);
    expect(teased).toBe(true);
    expect(heldThroughout).toBe(true);
    expect(moodsOf(run.events, 'a')).toContain('mischievous');
    expect(run.events).toContainEqual({ kind: 'drop', dog: 'a', toy: 'ball' });
    expect(run.events).toContainEqual({ kind: 'care', dog: 'a', what: 'play' });
    expect(distance(run.world.toys.ball!.pos, ctx.layout.player)).toBeLessThan(0.8);
  });

  it('without the habit, a call while carrying sets the toy down and comes over', () => {
    const { world, ctx } = carrying(fakePack('a', 'picky'));
    const run = runFor(world, ctx, 8, onFirstStep([{ kind: 'call', dog: 'a' }]));
    expect(habitEvents(run.events, 'keep-away')).toHaveLength(0);
    expect(run.events).toContainEqual({ kind: 'drop', dog: 'a', toy: 'ball' });
    expect(distance(run.world.dogs.a.pos, ctx.layout.player)).toBeLessThan(0.6);
  });
});

describe('paw-grumble', () => {
  const pet = (region: 'paws' | 'head', phase: 'start' | 'move' = 'start'): Intent => ({ kind: 'pet', dog: 'a', region, phase, strokeSpeed: 80 });

  it('a stroke on the back paws gets one soft grumble, the paw tucked away, and contentment at once', () => {
    const ctx = fakeContext([dogWith('steady', [{ kind: 'paw-grumble' }])]);
    const world = withDog(createWorld(ctx, { seed: 2, roster: ['a'] }), 'a', (dog) => routineOf(dog, idleForever));
    const shown = new Set<string>();
    const run = runFor(world, ctx, 3, atSteps({ 1: [pet('paws')], 30: [pet('paws', 'move')], 60: [pet('paws')] }), (_, next) => {
      shown.add(next.dogs.a.mood);
    });
    expect(cues(run.events, 'a', 'huff')).toHaveLength(1);
    expect(habitEvents(run.events, 'paw-grumble')).toHaveLength(1);
    // The rest of that stroke finds the paw tucked away; the next stroke there is a stroke along the back.
    expect(run.events.filter((e) => e.kind === 'petted')).toEqual([{ kind: 'petted', dog: 'a', region: 'back' }]);
    expect(run.world.dogs.a.posture).toBe('sit');
    expect([...shown][0]).toBe('content');
    for (const mood of shown) expect(['content', 'happy']).toContain(mood);
  });

  it('every other region is ordinary petting, and a dog without the habit enjoys its paws stroked', () => {
    const ctx = fakeContext([dogWith('steady', [{ kind: 'paw-grumble' }])]);
    const head = runFor(createWorld(ctx, { seed: 2, roster: ['a'] }), ctx, 1, onFirstStep([pet('head')]));
    expect(head.events).toContainEqual({ kind: 'petted', dog: 'a', region: 'head' });
    expect(habitEvents(head.events, 'paw-grumble')).toHaveLength(0);

    const plain = fakeContext([fakePack('a', 'steady', { sounds: { greet: 'huff', grumble: 'huff' } })]);
    const paws = runFor(createWorld(plain, { seed: 2, roster: ['a'] }), plain, 1, onFirstStep([pet('paws')]));
    expect(paws.events).toContainEqual({ kind: 'petted', dog: 'a', region: 'paws' });
    expect(habitEvents(paws.events, 'paw-grumble')).toHaveLength(0);
  });
});

describe('paws-up-greet and lap-rest', () => {
  /** How close the greeting happens, and the posture held while staying with the player (a sociable dog). */
  function greetDistance(habits: readonly Habit[]): { atGreet: number; posture: string } {
    const ctx = fakeContext([dogWith('picky', habits)]);
    let atGreet = -1;
    let posture = 'none';
    runFor(createWorld(ctx, { seed: 6, roster: ['a'] }), ctx, 9, onFirstStep([{ kind: 'call', dog: 'a' }]), (_, next) => {
      const dog = next.dogs.a as SimDog;
      if (atGreet < 0 && next.events.some((e) => e.kind === 'greet')) atGreet = distance(dog.pos, ctx.layout.player);
      if (dog.mind.routine.kind === 'player' && dog.mind.routine.stage === 'stay' && dog.posturePhase === 'hold') posture = dog.posture;
    });
    return { atGreet, posture };
  }

  it('greets right up close for a paws-up lean, and stays lying against the player', () => {
    const plain = greetDistance([]);
    const close = greetDistance([{ kind: 'paws-up-greet' }, { kind: 'lap-rest' }]);
    expect(plain.atGreet).toBeGreaterThan(0.3);
    expect(close.atGreet).toBeGreaterThan(0);
    expect(close.atGreet).toBeLessThan(plain.atGreet - 0.08);
    expect(plain.posture).toBe('sit');
    expect(close.posture).toBe('lie');
  });
});

describe('begging', () => {
  const beggar = () => dogWith('food-lover', [{ kind: 'begging' }]);

  it('comes to sit looking up when Care opens, and stays until fed', () => {
    const ctx = fakeContext([beggar()]);
    const run = runFor(createWorld(ctx, { seed: 3, roster: ['a'] }), ctx, 8, onFirstStep([{ kind: 'care-open' }]));
    const dog = run.world.dogs.a as SimDog;
    expect(habitEvents(run.events, 'begging')).toHaveLength(1);
    expect(dog.mind.routine.kind).toBe('beg');
    expect(dog.posture).toBe('sit');
    expect(dog.lookAt).toBe('player');
    expect(dog.mood).toBe('focused');
    expect(distance(dog.pos, ctx.layout.player)).toBeLessThan(0.6);

    const fed = runFor(run.world, ctx, 14, onFirstStep([{ kind: 'serve-food', food: 'kibble' }]));
    expect(fed.events).toContainEqual({ kind: 'eat', dog: 'a', food: 'kibble' });
    expect((fed.world.dogs.a as SimDog).mind.routine.kind).not.toBe('beg');
  });

  it('a dog without the habit, or napping, carries on', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover')]);
    const run = runFor(createWorld(ctx, { seed: 3, roster: ['a'] }), ctx, 2, onFirstStep([{ kind: 'care-open' }]));
    expect((run.world.dogs.a as SimDog).mind.routine.kind).not.toBe('beg');

    const napCtx = fakeContext([beggar()]);
    const bed = napCtx.layout.spots['bed-1'];
    const napping = withDog(createWorld(napCtx, { seed: 3, roster: ['a'] }), 'a', (dog) => routineOf({
      ...dog, pos: { x: bed.x, z: bed.z + 0.25 }, posture: 'nap', posturePhase: 'hold', action: 'lie',
    }, { kind: 'rest', posture: 'nap', goal: null, facing: null, hold: 60, settledAt: 0, until: 999 }));
    const asleep = runFor(napping, napCtx, 2, onFirstStep([{ kind: 'care-open' }]));
    expect(asleep.world.dogs.a.posture).toBe('nap');
    expect(habitEvents(asleep.events, 'begging')).toHaveLength(0);
  });
});

describe('play invitations and play-flee', () => {
  /** b stands idle 1.4 m from a, which sets off to invite it to play. */
  function invited(target: DogPack): { world: World; ctx: ReturnType<typeof fakeContext> } {
    const ctx = fakeContext([fakePack('a', 'picky'), target], { newMoods: true });
    let world = createWorld(ctx, { seed: 5, roster: ['a', 'b'] });
    world = withDog(world, 'a', (dog) => routineOf({ ...dog, pos: { x: -0.7, z: -0.2 } }, { kind: 'invite', target: 'b', stage: 'go', stageUntil: 0, until: 14 }));
    // Open floor, clear of the beds.
    world = withDog(world, 'b', (dog) => routineOf({ ...dog, pos: { x: 0.55, z: -0.25 } }, idleForever));
    return { world, ctx };
  }

  it('a dog that likes room skips off lightly, circles back and ends playful, a game, never a fright', () => {
    const { world, ctx } = invited(fakePack('b', 'food-lover', { habits: [{ kind: 'play-flee' }] }));
    let invitedAt: { x: number; z: number } | null = null;
    let after: { kind: string; gap: number } | null = null;
    let fastest = 0;
    const run = runFor(world, ctx, 16, () => [], (prev, next) => {
      const b = next.dogs.b as SimDog;
      const dodging = b.mind.routine.kind === 'dodge';
      if (dodging) {
        invitedAt ??= next.dogs.a.pos;
        fastest = Math.max(fastest, distance(prev.dogs.b.pos, b.pos) / SIM_DT);
      }
      if (invitedAt && !after && !dodging) after = { kind: b.mind.routine.kind, gap: distance(invitedAt, b.pos) };
    });
    expect(invitedAt).not.toBeNull();
    // It ends the game itself (never sent off by crowding), back round at a comfortable distance
    // from where the invitation happened.
    expect(after).toEqual({ kind: 'idle', gap: expect.any(Number) });
    expect(after!.gap).toBeGreaterThan(0.6);
    expect(habitEvents(run.events, 'play-flee')).toEqual([{ kind: 'habit', dog: 'b', habit: 'play-flee' }]);
    const moods = moodsOf(run.events, 'b');
    expect(moods).toContain('mischievous');
    expect(moods.indexOf('playful')).toBeGreaterThan(moods.indexOf('mischievous'));
    // A light trot, never a sprint.
    expect(fastest).toBeLessThanOrEqual(0.3 * 1.9 + 1e-6);
  });

  it('a playful dog without the habit bounces back; a calmer one simply watches', () => {
    const answers = (target: DogPack): string[] => {
      const { world, ctx } = invited(target);
      const kinds = new Set<string>();
      runFor(world, ctx, 8, () => [], (_, next) => kinds.add((next.dogs.b as SimDog).mind.routine.kind));
      return [...kinds];
    };
    expect(answers(fakePack('b', 'picky'))).toContain('romp');
    const calm = answers(fakePack('b', 'steady', { personality: { ...fakePack('x').personality, playfulness: 0.3 } }));
    expect(calm).toContain('watch');
    expect(calm).not.toContain('dodge');
  });
});

describe.each([undefined, 'walk-on'] as const)('touching-nap (floor toys %s)', (mode) => {
  /** A sleepy dog, petted (or not) just before; where its first nap happens. */
  function napPlace(habits: readonly Habit[], petted: boolean): { x: number; z: number } | null {
    const pack = dogWith('food-lover', habits, { preferences: { ...fakePack('x').preferences, sunbeamLover: false } });
    const ctx = fakeContext([pack], mode ? { features: { 'move.toys': mode } } : {});
    for (let seed = 1; seed <= 10; seed++) {
      const world = withDog(createWorld(ctx, { seed, roster: ['a'] }), 'a', (dog) => ({
        ...dog, wants: { ...dog.wants, rest: 0.65 }, mind: { ...dog.mind, petInputAt: petted ? 0.01 : 0 },
      }));
      let at: { x: number; z: number } | null = null;
      runFor(world, ctx, 60, () => [], (_, next) => {
        if (!at && next.dogs.a.posture === 'nap' && next.dogs.a.posturePhase === 'hold') at = next.dogs.a.pos;
      });
      if (at) return at;
    }
    return null;
  }

  it('just petted, a sleepy dog with the habit naps pressed up against the player', () => {
    const ctx = fakeContext([fakePack('a')]);
    const beside = besidePlayer(ctx.layout, fakePack('a'), 0, 1);
    const touching = napPlace([{ kind: 'touching-nap' }], true);
    expect(touching).not.toBeNull();
    expect(distance(touching!, beside)).toBeLessThan(0.1);
    expect(distance(touching!, ctx.layout.player)).toBeLessThan(0.3);
    // Not petted lately, or without the habit: its usual nap spot.
    const bed = ctx.layout.spots['bed-1'];
    expect(distance(napPlace([{ kind: 'touching-nap' }], false)!, bed)).toBeLessThan(0.5);
    expect(distance(napPlace([], true)!, bed)).toBeLessThan(0.5);
  });
});

describe('shy and mischievous moments', () => {
  it('a shy dog watches a tapped spot from where it is, comes closer at a walk, then sniffs', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover')], { newMoods: true });
    const world = withDog(createWorld(ctx, { seed: 8, roster: ['a'] }), 'a', (dog) => routineOf({ ...dog, pos: { x: -0.8, z: -0.6 } }, idleForever));
    // Clear of the beds, so the spot is where the player pointed.
    const spot = { x: 0.6, z: 0.1 };
    let trotted = false;
    let watchedStill = 0;
    const run = runFor(world, ctx, 14, onFirstStep([{ kind: 'tap-floor', at: spot }]), (prev, next) => {
      const r = (next.dogs.a as SimDog).mind.routine;
      if (r.kind === 'approach' && next.dogs.a.action === 'trot') trotted = true;
      if (r.kind === 'approach' && r.stage === 'watch' && distance(prev.dogs.a.pos, next.dogs.a.pos) === 0) watchedStill += 1;
    });
    const moods = moodsOf(run.events, 'a');
    expect(moods[0]).toBe('shy');
    expect(moods).toContain('curious');
    expect(trotted).toBe(false);
    expect(watchedStill).toBeGreaterThan(60);
    expect(distance(run.world.dogs.a.pos, spot)).toBeLessThan(0.7);
  });

  it('a shy dog answers a call and a tap as warmly after a long while as at once: time never makes it shy', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover')], { newMoods: true });
    const far = (w: World) => withDog(w, 'a', (dog) => routineOf({ ...dog, pos: { x: 0.2, z: -0.9 } }, idleForever));
    for (const wait of [0, 125, 600]) {
      const before = far(runFor(createWorld(ctx, { seed: 2, roster: ['a'] }), ctx, wait).world);
      let trotted = false;
      const called = runFor(before, ctx, 10, onFirstStep([{ kind: 'call', dog: 'a' }]), (_, next) => {
        if (next.dogs.a.action === 'trot') trotted = true;
      });
      expect(moodsOf(called.events, 'a'), `after ${wait} s`).not.toContain('shy');
      expect(trotted, `after ${wait} s`).toBe(true);
      expect(called.events.filter((e) => e.kind === 'greet'), `after ${wait} s`).toHaveLength(1);
      expect(moodsOf(called.events, 'a'), `after ${wait} s`).toContain('excited');

      const tapped = runFor(before, ctx, 3, onFirstStep([{ kind: 'tap-dog', dog: 'a' }]));
      expect(moodsOf(tapped.events, 'a')[0], `after ${wait} s`).toBe('happy');
      expect(moodsOf(tapped.events, 'a'), `after ${wait} s`).not.toContain('shy');
    }
  });

  it('a dog that keeps a toy for itself slips off a little way with it first', () => {
    const ctx = fakeContext([fakePack('a', 'steady')], { newMoods: true });
    let world = createWorld(ctx, { seed: 3, roster: ['a'] });
    world = { ...world, toys: { ...world.toys, ball: { pos: { x: 0.3, z: 0 }, heldBy: null, inFlight: null } } };
    world = withDog(world, 'a', (dog) => routineOf({ ...dog, pos: { x: 0, z: 0 } }, startToy(0, 'ball', false, null)));
    let slipped = false;
    const run = runFor(world, ctx, 16, () => [], (_, next) => {
      const r = (next.dogs.a as SimDog).mind.routine;
      if (r.kind === 'toy' && r.stage === 'slip') slipped = true;
    });
    expect(slipped).toBe(true);
    expect(moodsOf(run.events, 'a')).toContain('mischievous');
    expect(run.events).toContainEqual({ kind: 'drop', dog: 'a', toy: 'ball' });
  });

  it('a bold dog is never shy, however the day goes', () => {
    const ctx = fakeContext([fakePack('a', 'picky'), fakePack('b', 'steady')], { newMoods: true });
    let step = 0;
    const run = runFor(createWorld(ctx, { seed: 12, roster: ['a', 'b'] }), ctx, 200, () => {
      step += 1;
      if (step % 900 === 0) return [{ kind: 'tap-floor', at: { x: 0.6, z: -0.5 } }];
      if (step % 1300 === 0) return [{ kind: 'call', dog: 'a' }];
      if (step % 1700 === 0) return [{ kind: 'toss-toy', toy: 'rope', to: { x: -0.4, z: -0.3 } }];
      return [];
    });
    expect(moodsOf(run.events, 'a')).not.toContain('shy');
  });
});

describe('a raised nap spot (the sofa seat)', () => {
  const perch = fakeContext([fakePack('a')]).layout.perches?.find((p) => p.spot === 'sofa');

  it('is reached by a hop from just in front, napped on, and left the same way when called', () => {
    expect(perch, 'the home has a sofa seat to nap on').toBeDefined();
    const ctx = fakeContext([fakePack('a', 'steady', { preferences: { ...fakePack('x').preferences, napSpot: 'sofa' } })]);
    const spot = ctx.layout.spots.sofa;
    const world = withDog(createWorld(ctx, { seed: 4, roster: ['a'] }), 'a', (dog) => routineOf(dog, {
      kind: 'rest', posture: 'nap', goal: spot, facing: spot.facing ?? null, hold: 30, settledAt: null, until: 60,
    }));
    let fastest = 0;
    let napAt: { x: number; z: number } | null = null;
    const step = (prev: World, next: World) => {
      fastest = Math.max(fastest, distance(prev.dogs.a.pos, next.dogs.a.pos) / SIM_DT);
      if (!napAt && next.dogs.a.posture === 'nap' && next.dogs.a.posturePhase === 'hold') napAt = next.dogs.a.pos;
    };
    const up = runFor(world, ctx, 9, () => [], step);
    expect(napAt).not.toBeNull();
    expect(up.world.dogs.a.posture).toBe('nap');
    expect(distance(napAt!, spot)).toBeLessThan(0.06);
    expect(perchHeightAt(ctx.layout, napAt!)).toBeGreaterThan(0.3);

    let greetedAt: { x: number; z: number } | null = null;
    const down = runFor(up.world, ctx, 15, onFirstStep([{ kind: 'call', dog: 'a' }]), (prev, next) => {
      step(prev, next);
      if (!greetedAt && next.events.some((e) => e.kind === 'greet')) greetedAt = next.dogs.a.pos;
    });
    expect(down.events.filter((e) => e.kind === 'greet')).toHaveLength(1);
    expect(distance(greetedAt!, ctx.layout.player)).toBeLessThan(0.5);
    expect(isFree(greetedAt!, 0.2, ctx.layout)).toBe(true);
    // Never a jump across the room: no faster than a trot, on and off the seat included.
    expect(fastest).toBeLessThanOrEqual(0.3 * 1.9 + 1e-6);
  });

  it('wandering dogs never end up on it', () => {
    const ctx = fakeContext([fakePack('a', 'picky'), fakePack('b', 'steady')]);
    let onSeat = 0;
    runFor(createWorld(ctx, { seed: 21, roster: ['a', 'b'] }), ctx, 120, () => [], (_, next) => {
      for (const id of next.order) if (perchHeightAt(ctx.layout, next.dogs[id].pos) > 0) onSeat += 1;
    });
    expect(onSeat).toBe(0);
  });
});

describe('each habit moment is told once', () => {
  const called = (habits: readonly Habit[], seconds = 9) => {
    const ctx = fakeContext([dogWith('picky', habits)]);
    return { ctx, run: runFor(createWorld(ctx, { seed: 6, roster: ['a'] }), ctx, seconds, onFirstStep([{ kind: 'call', dog: 'a' }])) };
  };

  it('a paws-up greeting is told once, after the hello, so its own line is the one shown', () => {
    const { ctx, run } = called([{ kind: 'paws-up-greet' }]);
    expect(habitEvents(run.events, 'paws-up-greet')).toHaveLength(1);
    const hello = run.events.findIndex((e) => e.kind === 'greet');
    const lean = run.events.findIndex((e) => e.kind === 'habit' && e.habit === 'paws-up-greet');
    expect(hello).toBeGreaterThanOrEqual(0);
    expect(lean).toBeGreaterThan(hello);
    // Later calls in the session get a sit and a look, not another lean.
    const again = runFor(run.world, ctx, 9, onFirstStep([{ kind: 'call', dog: 'a' }]));
    expect(habitEvents(again.events, 'paws-up-greet')).toHaveLength(0);
    expect(habitEvents(called([]).run.events, 'paws-up-greet')).toHaveLength(0);
  });

  it('lap rest is told once a stay, as the dog settles against the player', () => {
    const { run } = called([{ kind: 'lap-rest' }]);
    expect(habitEvents(run.events, 'lap-rest')).toHaveLength(1);
    expect(habitEvents(called([]).run.events, 'lap-rest')).toHaveLength(0);
  });

  it.each([undefined, 'walk-on'] as const)('a touching nap is told once, as the dog settles against the player (floor toys %s)', (mode) => {
    const nap = (habits: readonly Habit[]): readonly SimEvent[] => {
      const pack = dogWith('food-lover', habits, { preferences: { ...fakePack('x').preferences, sunbeamLover: false } });
      const ctx = fakeContext([pack], mode ? { features: { 'move.toys': mode } } : {});
      for (let seed = 1; seed <= 10; seed++) {
        const world = withDog(createWorld(ctx, { seed, roster: ['a'] }), 'a', (dog) => ({
          ...dog, wants: { ...dog.wants, rest: 0.65 }, mind: { ...dog.mind, petInputAt: 0.01 },
        }));
        let napped = false;
        const run = runFor(world, ctx, 90, () => [], (_, next) => {
          if (next.dogs.a.posture === 'nap') napped = true;
        });
        if (napped) return run.events;
      }
      return [];
    };
    const touching = nap([{ kind: 'touching-nap' }]);
    expect(touching.length).toBeGreaterThan(0);
    expect(habitEvents(touching, 'touching-nap')).toHaveLength(1);
    expect(habitEvents(nap([]), 'touching-nap')).toHaveLength(0);
  });
});

describe('the attention bark has a natural end', () => {
  it(`stops after ${ASK_MAX} unanswered barks, however long the home stays open, until the player reaches out`, () => {
    const pack = dogWith('picky', [{ kind: 'attention-bark', gesture: 'look_around' }]);
    const ctx = fakeContext([pack]);
    const world = withDog(createWorld(ctx, { seed: 4, roster: ['a'] }), 'a', (dog) => ({ ...dog, wants: { ...dog.wants, attention: 0.7 } }));
    const quiet = runFor(world, ctx, 1800);
    expect(cues(quiet.events, 'a', 'bark').length).toBeGreaterThanOrEqual(1);
    expect(cues(quiet.events, 'a', 'bark').length).toBeLessThanOrEqual(ASK_MAX);
    // Wanting attention all the while: after one bark fewer it may still ask, after the last never,
    // an hour or a day later.
    const dog = quiet.world.dogs.a as SimDog;
    const wants = { ...dog.wants, attention: 0.6 };
    const asked = (asks: number): SimDog => ({ ...dog, petting: null, holding: null, posture: 'stand', posturePhase: null, mind: { ...dog.mind, asks, askedAt: 10, attendedAt: 0 } });
    expect(askReady(asked(ASK_MAX - 1), pack, wants, 1000)).toBe(true);
    for (const later of [1000, 3600, 86_400]) expect(askReady(asked(ASK_MAX), pack, wants, later)).toBe(false);
    // A call answers it; the dog may ask again some time later.
    const answered = runFor(quiet.world, ctx, 1, onFirstStep([{ kind: 'call', dog: 'a' }]));
    expect((answered.world.dogs.a as SimDog).mind.asks).toBe(0);
  });
});

describe('shy only about something new', () => {
  const shyDog = () => fakePack('a', 'food-lover');

  it('a spot the player already pointed to is nothing new: the second tap there gets the ordinary look', () => {
    const ctx = fakeContext([shyDog()], { newMoods: true });
    const world = withDog(createWorld(ctx, { seed: 8, roster: ['a'] }), 'a', (dog) => routineOf({ ...dog, pos: { x: -0.8, z: -0.6 } }, idleForever));
    const spot = { x: 0.6, z: 0.1 };
    const first = runFor(world, ctx, 16, onFirstStep([{ kind: 'tap-floor', at: spot }]));
    expect(moodsOf(first.events, 'a')).toContain('shy');
    const again = runFor(withDog(first.world, 'a', (dog) => routineOf(dog, idleForever)), ctx, 10, onFirstStep([{ kind: 'tap-floor', at: { x: 0.7, z: 0.2 } }]));
    expect(moodsOf(again.events, 'a')).not.toContain('shy');
    // Somewhere it has not been pointed to before is new again.
    const elsewhere = runFor(withDog(again.world, 'a', (dog) => routineOf(dog, idleForever)), ctx, 4, onFirstStep([{ kind: 'tap-floor', at: { x: -0.9, z: 0.3 } }]));
    expect(moodsOf(elsewhere.events, 'a')[0]).toBe('shy');
  });

  it('shy is only the brief look from where it is: coming closer, it is curious', () => {
    const ctx = fakeContext([shyDog()], { newMoods: true });
    const world = withDog(createWorld(ctx, { seed: 8, roster: ['a'] }), 'a', (dog) => routineOf({ ...dog, pos: { x: -0.8, z: -0.6 } }, idleForever));
    let shyFor = 0;
    let nearMoods = new Set<string>();
    runFor(world, ctx, 16, onFirstStep([{ kind: 'tap-floor', at: { x: 0.8, z: 0.1 } }]), (_, next) => {
      const dog = next.dogs.a as SimDog;
      if (dog.mood === 'shy') shyFor += SIM_DT;
      const r = dog.mind.routine;
      if (r.kind === 'approach' && r.stage !== 'watch') nearMoods = nearMoods.add(dog.mood);
    });
    expect(shyFor).toBeGreaterThan(1);
    expect(shyFor).toBeLessThanOrEqual(3.1);
    expect([...nearMoods]).toEqual(['curious']);
  });

  it('never shy of its own favourite toy or the toys lying out from the start; a new toy gets one brief shy look', () => {
    const ctx = fakeContext([shyDog()], { newMoods: true });
    const start = withDog(createWorld(ctx, { seed: 8, roster: ['a'] }), 'a', (dog) => routineOf(dog, idleForever));
    expect((start.dogs.a as SimDog).mind.seenToys).toEqual(Object.keys(start.toys));
    const own = runFor(start, ctx, 3, onFirstStep([{ kind: 'toss-toy', toy: 'ball', to: { x: 0.5, z: -0.4 } }]));
    expect(moodsOf(own.events, 'a')).not.toContain('shy');
    // Its favourite is never new, even if it had somehow not been seen.
    const forgot = withDog(start, 'a', (dog) => ({ ...dog, mind: { ...dog.mind, seenToys: [] } }));
    expect(moodsOf(runFor(forgot, ctx, 3, onFirstStep([{ kind: 'toss-toy', toy: 'ball', to: { x: 0.5, z: -0.4 } }])).events, 'a')).not.toContain('shy');
    const fresh = runFor(start, ctx, 3, onFirstStep([{ kind: 'toss-toy', toy: 'rope', to: { x: 0.5, z: -0.4 } }]));
    expect(moodsOf(fresh.events, 'a')[0]).toBe('shy');
    const second = runFor(withDog(fresh.world, 'a', (dog) => routineOf(dog, idleForever)), ctx, 3, onFirstStep([{ kind: 'toss-toy', toy: 'rope', to: { x: -0.5, z: -0.4 } }]));
    expect(moodsOf(second.events, 'a')).not.toContain('shy');
  });
});

describe('gate G1 holds the shy and mischievous reading until the owner confirms it', () => {
  it('held, as the game ships, nothing is ever shy or mischievous, however the day goes', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover'), dogWith('steady', [{ kind: 'keep-away' }, { kind: 'play-flee' }], { id: 'b', name: 'Test b' })]);
    for (const seed of [1, 2, 3]) {
      const run = runFor(createWorld(ctx, { seed, roster: ['a', 'b'] }), ctx, 240, randomPlay(seed * 7, ['a', 'b']));
      const moods = [...moodsOf(run.events, 'a'), ...moodsOf(run.events, 'b')];
      expect(moods, `seed ${seed}`).not.toContain('shy');
      expect(moods, `seed ${seed}`).not.toContain('mischievous');
    }
  });
});

describe('shy stays rare, and reaching out always ends it', () => {
  const shyDog = () => fakePack('a', 'food-lover');
  const ctx = fakeContext([shyDog()], { newMoods: true });
  const start = () => withDog(createWorld(ctx, { seed: 8, roster: ['a'] }), 'a', (dog) => routineOf(dog, idleForever));

  it(`is shy at most ${SHY_MAX} times a session, and a spot it was pointed to stays known all session`, () => {
    // A dozen spots well apart, tapped in turn every 12 s for 20 minutes (as a player tapping about the room might).
    const spots = Array.from({ length: 12 }, (_, i) => ({ x: -1.0 + (i % 4) * 0.65, z: -0.8 + Math.floor(i / 4) * 0.75 }));
    let step = 0;
    let shyStarts = 0;
    let watches = 0;
    runFor(start(), ctx, 1200, () => {
      step += 1;
      return step % 720 === 1 ? [{ kind: 'tap-floor', at: spots[Math.floor(step / 720) % spots.length]! }] : [];
    }, (prev, next) => {
      if (next.dogs.a.mood === 'shy' && prev.dogs.a.mood !== 'shy') shyStarts += 1;
      const r = (next.dogs.a as SimDog).mind.routine;
      const was = (prev.dogs.a as SimDog).mind.routine;
      if (r.kind === 'approach' && r.stage === 'watch' && !(was.kind === 'approach' && was.stage === 'watch')) watches += 1;
    });
    expect(shyStarts).toBeGreaterThan(0);
    expect(shyStarts).toBeLessThanOrEqual(SHY_MAX);
    expect(watches).toBeLessThanOrEqual(SHY_MAX);
  });

  it('a tap on the dog, a call or a stroke ends a shy look at a new toy at once', () => {
    const tossed = runFor(start(), ctx, 1 / 60 * 2, onFirstStep([{ kind: 'toss-toy', toy: 'rope', to: { x: 0.5, z: -0.4 } }]));
    expect(tossed.world.dogs.a.mood).toBe('shy');
    const reach: readonly Intent[][] = [
      [{ kind: 'tap-dog', dog: 'a' }],
      [{ kind: 'call', dog: 'a' }],
      [{ kind: 'pet', dog: 'a', region: 'back', phase: 'start', strokeSpeed: 80 }],
    ];
    for (const intents of reach) {
      const moods: string[] = [];
      runFor(tossed.world, ctx, 3, onFirstStep(intents), (_, next) => moods.push(next.dogs.a.mood));
      expect(moods, intents[0]!.kind).not.toContain('shy');
    }
  });

  it('a tap on the dog while it watches a new spot brings it closer, curious, with no shy look after', () => {
    const world = withDog(start(), 'a', (dog) => ({ ...dog, pos: { x: -0.8, z: -0.6 } }));
    const watching = runFor(world, ctx, 0.5, onFirstStep([{ kind: 'tap-floor', at: { x: 0.8, z: 0.1 } }]));
    expect(watching.world.dogs.a.mood).toBe('shy');
    const moods: string[] = [];
    const stages: string[] = [];
    runFor(watching.world, ctx, 5, onFirstStep([{ kind: 'tap-dog', dog: 'a' }]), (_, next) => {
      moods.push(next.dogs.a.mood);
      const r = (next.dogs.a as SimDog).mind.routine;
      stages.push(r.kind === 'approach' ? r.stage : r.kind);
    });
    expect(moods).not.toContain('shy');
    expect(stages[0]).toBe('near');
  });
});

describe('the paw grumble stays a rare moment', () => {
  const ctx = fakeContext([dogWith('steady', [{ kind: 'paw-grumble' }])]);
  /** A stroke on the back paws every 3 s, each a start, a few moves and an end. */
  const pawStrokes = () => {
    let step = 0;
    return (): readonly Intent[] => {
      step += 1;
      const phase = step % 180;
      const stroke = (p: 'start' | 'move' | 'end'): Intent[] => [{ kind: 'pet', dog: 'a', region: 'paws', phase: p, strokeSpeed: 80 }];
      return phase === 1 ? stroke('start') : phase > 1 && phase < 60 && phase % 6 === 0 ? stroke('move') : phase === 60 ? stroke('end') : [];
    };
  };

  it('a minute of strokes on the back paws gets one grumble; every stroke after it is answered warmly', () => {
    const world = withDog(createWorld(ctx, { seed: 2, roster: ['a'] }), 'a', (dog) => routineOf(dog, idleForever));
    let pettedSteps = 0;
    const run = runFor(world, ctx, 60, pawStrokes(), (_, next) => {
      if (next.dogs.a.petting) pettedSteps += 1;
    });
    expect(habitEvents(run.events, 'paw-grumble')).toHaveLength(1);
    expect(cues(run.events, 'a', 'huff')).toHaveLength(1);
    expect(run.events.filter((e) => e.kind === 'petted').length).toBeGreaterThanOrEqual(15);
    expect(pettedSteps).toBeGreaterThan(60 * 15);
  });

  it('a napping dog is never woken by a grumble: a stroke on its paws is a stroke like any other', () => {
    const world = withDog(createWorld(ctx, { seed: 2, roster: ['a'] }), 'a', (dog) => routineOf(
      { ...dog, posture: 'nap', posturePhase: 'hold', action: 'lie' },
      { kind: 'rest', posture: 'nap', goal: null, facing: null, hold: 120, settledAt: 0, until: 999 },
    ));
    const run = runFor(world, ctx, 3, onFirstStep([{ kind: 'pet', dog: 'a', region: 'paws', phase: 'start', strokeSpeed: 80 }]));
    expect(habitEvents(run.events, 'paw-grumble')).toHaveLength(0);
    expect(cues(run.events, 'a', 'huff')).toHaveLength(0);
    expect(run.events).toContainEqual({ kind: 'petted', dog: 'a', region: 'back' });
  });
});

describe('a hop onto a seat is always finished', () => {
  const ctx = fakeContext([fakePack('a', 'steady', { preferences: { ...fakePack('x').preferences, napSpot: 'sofa' } })]);
  const perch = ctx.layout.perches!.find((p) => p.spot === 'sofa')!;
  const spot = ctx.layout.spots.sofa;
  /** The dog on its way up to nap on the seat, part-way through the hop. */
  function midHop(): World {
    const world = withDog(createWorld(ctx, { seed: 4, roster: ['a'] }), 'a', (dog) => routineOf(dog, {
      kind: 'rest', posture: 'nap', goal: spot, facing: spot.facing ?? null, hold: 30, settledAt: null, until: 60,
    }));
    let found: World | null = null;
    runFor(world, ctx, 9, () => [], (_, next) => {
      const h = perchHeightAt(ctx.layout, next.dogs.a.pos);
      if (!found && h > 0.1 && h < perch.height - 0.05) found = next;
    });
    expect(found, 'the dog is caught part-way up').not.toBeNull();
    return found!;
  }
  const midAir = (w: World): boolean => {
    const h = perchHeightAt(ctx.layout, w.dogs.a.pos);
    return h > 0.01 && Math.abs(h - perch.height) > 0.01;
  };

  it.each([
    ['a stroke', (): Intent[] => [{ kind: 'pet', dog: 'a', region: 'back', phase: 'move', strokeSpeed: 80 }]],
    ['a tap on the floor', (): Intent[] => [{ kind: 'tap-floor', at: { x: 0.6, z: 0.3 } }]],
  ] as const)('%s part-way up never leaves the dog standing, sitting or lying in mid-air', (_, input) => {
    let step = 0;
    let stillInAir = 0;
    let restingInAir = 0;
    runFor(midHop(), ctx, 6, () => {
      step += 1;
      if (step === 1 && input()[0]!.kind === 'pet') return [{ kind: 'pet', dog: 'a', region: 'back', phase: 'start', strokeSpeed: 80 }];
      return step % 6 === 0 && input()[0]!.kind === 'pet' ? input() : step === 1 ? input() : [];
    }, (prev, next) => {
      if (midAir(next) && distance(prev.dogs.a.pos, next.dogs.a.pos) === 0) stillInAir += 1;
      if (midAir(next) && next.dogs.a.posture !== 'stand') restingInAir += 1;
    });
    // Turning on the spot to face the rest of the hop takes a moment; never longer.
    expect(stillInAir).toBeLessThan(30);
    expect(restingInAir).toBe(0);
  });

  it('a goal-less moment (watching the other dog) part-way up finishes the hop first', () => {
    const world = withDog(midHop(), 'a', (dog) => routineOf(dog, { kind: 'look', at: { x: 0.5, z: 0.5 }, until: (dog.mind.routine.until ?? 0) + 100 }));
    let inAir = 0;
    let restingInAir = 0;
    runFor(world, ctx, 4, () => [], (_, next) => {
      if (midAir(next)) inAir += 1;
      if (midAir(next) && next.dogs.a.posture !== 'stand') restingInAir += 1;
    });
    expect(inAir).toBeLessThan(90);
    expect(restingInAir).toBe(0);
  });
});
