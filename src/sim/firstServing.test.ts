import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import type { FoodId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { clearance, FOOTPRINT_GAP_M, footprint } from './footprint';
import { angleDelta, distance } from './math';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_HZ, type Intent, type SimEvent, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

/** A fresh home with the game's opening call, then Care and Food half a second apart. */
function home(packs: readonly DogPack[], seed = 1) {
  const ctx = { ...fakeContext(packs), newMoods: false };
  const roster = packs.map((p) => p.id);
  return { ctx, world: createWorld(ctx, { seed, roster }) };
}

function firstServing(at: number, food: FoodId) {
  return ({ tick, order }: World): readonly Intent[] => {
    if (tick === 0) return order.map((dog) => ({ kind: 'call', dog }));
    if (tick === at - 60 || tick === at - 30) return [{ kind: 'care-open' }];
    if (tick === at) return [{ kind: 'serve-food', food }];
    return [];
  };
}

function checkServing(events: readonly SimEvent[], food: FoodId) {
  const bites = events.filter((e) => e.kind === 'eat');
  expect(bites).toHaveLength(1);
  expect(bites[0].food).toBe(food);
  expect(events.filter((e) => e.kind === 'care' && e.what === 'meal')).toEqual([
    { kind: 'care', dog: bites[0].dog, what: 'meal' },
  ]);
}

describe('first servings', () => {
  it('each pack enjoys its everyday food, with a curious sniff for the pickier profile', () => {
    for (const pack of DOG_PACKS) {
      const { ctx, world } = home([pack]);
      const food = pack.preferences.ordinaryFood;
      let sniffSteps = 0;
      const run = runFor(world, ctx, 30, firstServing(180, food), (_, next) => {
        const r = (next.dogs[pack.id] as SimDog).mind.routine;
        if (r.kind === 'food' && r.stage === 'sniff') sniffSteps++;
      });
      checkServing(run.events, food);
      expect(sniffSteps).toBe(pack.personality.pickiness > 0.5 ? SIM_HZ * 1.6 : 0);
      expect(run.world.bowls).toMatchObject({ food: null, foodLeft: 0 });
    }
  });

  // Through the greeting, and as the dogs settle or get back up again. With both dogs,
  // seed 3 at five seconds also covers a dog seeing the other set off to wait its turn.
  it.each([
    [75, 2], [180, 2], [300, 2], [360, 2],
    [75, 1], [120, 1], [180, 1], [300, 1], [360, 1], [420, 1],
  ])('a favourite at tick %i with a roster of %i', (at, count) => {
    const packs = DOG_PACKS.slice(0, count);
    const food = packs[0].preferences.favouriteFood;
    for (let seed = 1; seed <= 8; seed++) {
      const { ctx, world } = home(packs, seed);
      let mostAtBowl = 0;
      let mostHeld = 0;
      const result = runFor(world, ctx, 30, firstServing(at, food), (_, next) => {
        let atBowl = 0;
        for (const id of next.order) {
          const dog = next.dogs[id] as SimDog;
          const r = dog.mind.routine;
          if (r.kind !== 'food') continue;
          if (r.stage === 'sniff' || r.stage === 'eat') atBowl++;
          if (r.stage === 'go' && (dog.posturePhase === 'enter' || dog.posturePhase === 'exit')) {
            mostHeld = Math.max(mostHeld, dog.mind.stuck?.seconds ?? 0, dog.mind.onSpot?.seconds ?? 0);
          }
        }
        mostAtBowl = Math.max(mostAtBowl, atBowl);
      });
      checkServing(result.events, food);
      expect(result.world.bowls.foodLeft, `seed ${seed}`).toBe(0);
      expect(mostAtBowl, `seed ${seed}`).toBe(1);
      expect(mostHeld, `seed ${seed}`).toBe(0);
    }
  });

  it('keeps only the latest serving while the opening greeting plays out', () => {
    const pack = DOG_PACKS[0];
    const { ctx, world } = home([pack]);
    const { ordinaryFood, favouriteFood } = pack.preferences;
    let greeted = false;
    let followed = false;
    const result = runFor(world, ctx, 30, ({ tick }) => {
      if (tick === 0) return [{ kind: 'call', dog: pack.id }];
      if (tick === 45) return [{ kind: 'serve-food', food: ordinaryFood }];
      if (tick === 75) return [{ kind: 'serve-food', food: favouriteFood }];
      return [];
    }, (_, next) => {
      const { body, routine } = (next.dogs[pack.id] as SimDog).mind;
      if (body.gesture === 'greet') greeted = true;
      if (!followed && routine.kind === 'food') {
        expect(greeted).toBe(true);
        expect(body.gesture).toBeNull();
        followed = true;
      }
    });
    expect(followed).toBe(true);
    checkServing(result.events, favouriteFood);
    expect(result.world.bowls.food).toBeNull();
  });

  it('gives each favourite to the dog waiting for it after the greeting', () => {
    for (const pack of DOG_PACKS) {
      const { ctx, world } = home(DOG_PACKS, 7);
      const food = pack.preferences.favouriteFood;
      const result = runFor(world, ctx, 25, firstServing(180, food));
      checkServing(result.events, food);
      expect(result.events).toContainEqual({ kind: 'eat', dog: pack.id, food });
      expect(result.world.bowls.food).toBeNull();
    }
  });

  it('finishes eating when the last turn beside the bowl has to wait for room', () => {
    const { ctx, world } = home(DOG_PACKS, 15);
    let bites = 0;
    let longestHold = 0;
    const result = runFor(world, ctx, 60, firstServing(2490, 'kibble'), (prev, next) => {
      if (next.bowls.foodLeft >= prev.bowls.foodLeft) return;
      bites++;
      const serving = next.dogs[DOG_PACKS[0].id] as SimDog;
      longestHold = Math.max(longestHold, serving.mind.turnHeldFor);
    });
    checkServing(result.events, 'kibble');
    expect(result.events).toContainEqual({ kind: 'eat', dog: DOG_PACKS[0].id, food: 'kibble' });
    expect(bites).toBeGreaterThanOrEqual(7 * SIM_HZ);
    expect(longestHold).toBe(0);
    expect(result.world.bowls.foodLeft).toBe(0);
  });

  it('turns in place for a favourite while keeping clear of the small toy behind the bowl', () => {
    // The dog has just come to the bowl, and the other sits out of the way. Until 2026-12-21 this was a whole
    // session, seed 15 with food at 42 s, which happened to bring the dog here; the scene is the same.
    const { ctx, world } = home(DOG_PACKS, 15);
    const pack = DOG_PACKS[1];
    const food = pack.preferences.favouriteFood;
    const place = (id: string, pos: Vec2, heading: number, extra: Partial<SimDog>, wait = false): SimDog => {
      const dog = world.dogs[id] as SimDog;
      const routine = { kind: 'food', stage: wait ? 'wait' : 'go', stageUntil: 0, until: 50 } as const;
      return { ...dog, pos, heading, ...extra, mind: { ...dog.mind, greeted: true, routine } };
    };
    const scene: World = {
      ...world,
      toys: { macaron: { pos: { x: -0.005, z: 0.103 }, heldBy: null, inFlight: null } },
      dogs: {
        [DOG_PACKS[0].id]: place(DOG_PACKS[0].id, { x: 0.333, z: -0.463 }, -0.98, { action: 'sit', posture: 'sit', posturePhase: 'hold' }, true),
        [pack.id]: place(pack.id, { x: -0.29, z: 0.1 }, -2.6, {}),
      },
    };
    const body = footprint(pack, false);
    const toy = { front: 0, rear: 0, halfWidth: TOY_SIZE_M.macaron };
    let at: Vec2 | null = null;
    let held = 0, nearest = Infinity, largestStep = 0;
    const result = runFor(scene, ctx, 25, ({ tick }) => tick === 0 ? [{ kind: 'serve-food', food }] : [], (prev, next) => {
      const dog = next.dogs[pack.id] as SimDog;
      if (dog.mind.routine.kind !== 'food') return;
      held = Math.max(held, dog.mind.turnHeldFor);
      if (held < 1) return;
      at ??= dog.pos;
      expect(dog.pos).toEqual(at);
      const macaron = next.toys.macaron!;
      expect(macaron.pos).toEqual(prev.toys.macaron?.pos);
      largestStep = Math.max(largestStep, Math.abs(angleDelta(prev.dogs[pack.id].heading, dog.heading)));
      nearest = Math.min(nearest, clearance(
        { pos: dog.pos, heading: dog.heading, footprint: body },
        { pos: macaron.pos, heading: 0, footprint: toy },
      ));
    });
    expect(held).toBeGreaterThanOrEqual(1.5);
    expect(largestStep).toBeGreaterThan(0);
    expect(largestStep).toBeLessThanOrEqual(3 / SIM_HZ + 1e-9);
    expect(nearest).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M);
    checkServing(result.events, food);
    expect(result.events).toContainEqual({ kind: 'eat', dog: pack.id, food });
    expect(result.world.bowls.food).toBeNull();
  });

  it('leaves the way clear if the dog waiting for its favourite is being stroked', () => {
    // The nearer dog waits by the player on the bowl side of the room.
    const [other, waiting] = DOG_PACKS;
    const { ctx, world } = home([waiting, other], 3);
    const food = waiting.preferences.favouriteFood;
    const served = firstServing(180, food);
    const stroke = (phase: 'start' | 'move' | 'end'): Intent => ({ kind: 'pet', dog: waiting.id, region: 'head', phase, strokeSpeed: 80 });
    const result = runFor(world, ctx, 25, (w) => {
      if (w.tick === 180) {
        expect((w.dogs[waiting.id] as SimDog).mind.routine.kind).toBe('beg');
        return [stroke('start'), ...served(w)];
      }
      if (w.tick === 300) return [stroke('end')];
      if (w.tick > 180 && w.tick < 300 && w.tick % 20 === 0) return [stroke('move')];
      return served(w);
    }, (_, next) => {
      if (next.tick !== 201) return;
      expect((next.dogs[waiting.id] as SimDog).mind).toMatchObject({ pendingServing: true, routine: { kind: 'beg' } });
      expect((next.dogs[other.id] as SimDog).mind.routine).toMatchObject({ kind: 'food', stage: 'go' });
    });
    checkServing(result.events, food);
    expect(result.events).toContainEqual({ kind: 'eat', dog: other.id, food });
    expect(result.world.bowls.food).toBeNull();
  });

  it.each([[120, 3], [435, 3], [600, 3], [462, 7]])('reconsiders the fresh bowl %i ticks after the first bite, seed %i', (delay, seed) => {
    // While eating, just after finishing, or while the dogs change places. Seed 7 checks
    // a sniff whose end rounds up by a fraction of a tick.
    const { ctx, world } = home(DOG_PACKS, seed);
    const { favouriteFood, ordinaryFood } = DOG_PACKS[0].preferences;
    const first = firstServing(180, favouriteFood);
    let serveAt = Infinity;
    let snuffles = 0;
    let curiousSniffSteps = 0;
    const run = runFor(world, ctx, 40, (w) => {
      if (w.tick === serveAt - 60 || w.tick === serveAt - 30) return [{ kind: 'care-open' }];
      if (w.tick === serveAt) return [{ kind: 'serve-food', food: ordinaryFood }];
      return first(w);
    }, (_, next) => {
      if (serveAt === Infinity && next.events.some((e) => e.kind === 'eat')) serveAt = next.tick + delay;
      if (next.tick <= serveAt) return;
      if (next.events.some((e) => e.kind === 'cue' && e.cue === 'snuffle')) snuffles++;
      for (const id of next.order) {
        const dog = next.dogs[id] as SimDog;
        const r = dog.mind.routine;
        if (r.kind === 'food' && r.stage === 'sniff' && dog.mood === 'curious') curiousSniffSteps++;
      }
    });
    const bites = run.events.filter((e) => e.kind === 'eat');
    expect(bites.map((e) => e.food)).toEqual([favouriteFood, ordinaryFood]);
    expect(run.events.filter((e) => e.kind === 'care' && e.what === 'meal')).toHaveLength(2);
    const secondPack = ctx.packs.get(bites[1].dog)!;
    const picky = secondPack.personality.pickiness > 0.5;
    expect(snuffles).toBe(picky ? 1 : 0);
    expect(curiousSniffSteps).toBe(picky ? SIM_HZ * 1.6 : 0);
    expect(run.world.bowls.foodLeft).toBe(0);
  });

  it('waits to sniff a new serving if a stroke begins at the same instant', () => {
    const pack = fakePack('a', 'picky');
    const { ctx, world } = home([pack]);
    const { favouriteFood, ordinaryFood } = pack.preferences;
    const stroke = (phase: 'start' | 'end'): Intent => ({ kind: 'pet', dog: 'a', region: 'head', phase, strokeSpeed: 80 });
    const first = stepWorld(world, [{ kind: 'serve-food', food: favouriteFood }], ctx);
    const during = runFor(first, ctx, 4, () => []).world;
    expect(during.dogs.a.action).toBe('eat');
    const fresh = stepWorld(during, [stroke('start'), { kind: 'serve-food', food: ordinaryFood }], ctx);
    expect(fresh.bowls.foodLeft).toBe(1);
    expect(fresh.events.some((e) => e.kind === 'eat')).toBe(false);
    const released = stepWorld(fresh, [stroke('end')], ctx);
    const result = runFor(released, ctx, 12, () => []);
    const events = [...released.events, ...result.events];
    expect(events.filter((e) => e.kind === 'cue' && e.cue === 'snuffle')).toHaveLength(1);
    checkServing(events, ordinaryFood);
    expect(result.world.bowls.food).toBeNull();
  });

  it.each(['during', 'after'])('gives another dog room when a stroke ends %s its meal', (when) => {
    const { ctx, world } = home([fakePack('a', 'picky'), fakePack('b', 'food-lover')], 3);
    const bowl = HOME.spots['food-bowl'];
    const start = {
      ...world,
      dogs: {
        a: { ...world.dogs.a, pos: { x: 1, z: -0.9 } },
        b: { ...world.dogs.b, pos: { x: bowl.x + 0.45, z: bowl.z } },
      },
    };
    const stroke = (phase: 'start' | 'move' | 'end'): Intent => ({ kind: 'pet', dog: 'a', region: 'head', phase, strokeSpeed: 80 });
    let released = false;
    let pending = false;
    let cameOver = false;
    const result = runFor(start, ctx, 20, (w) => {
      if (w.tick === 0) return [stroke('start'), { kind: 'serve-food', food: 'kibble' }];
      if (!released && (when === 'during' ? w.bowls.foodLeft < 0.9 : w.bowls.food === null)) {
        released = true;
        return [stroke('end')];
      }
      return !released && w.tick % 30 === 0 ? [stroke('move')] : [];
    }, (_, next) => {
      const { mind } = next.dogs.a as SimDog;
      if (mind.pendingServing) pending = true;
      if (released && mind.routine.kind === 'food') cameOver = true;
    });
    expect(pending && released).toBe(true);
    checkServing(result.events, 'kibble');
    expect(result.events).toContainEqual({ kind: 'eat', dog: 'b', food: 'kibble' });
    expect(cameOver).toBe(false);
    expect((result.world.dogs.a as SimDog).mind.pendingServing).toBe(false);
  });
});

describe('a little company at the bowl', () => {
  const dog = DOG_PACKS[0].id;
  const served = firstServing(180, 'kibble');
  const input: readonly Intent[] = [
    { kind: 'tap-floor', at: HOME.spots['food-bowl'] },
    { kind: 'toss-toy', toy: 'ball', to: { x: -1, z: 0.5 } },
    { kind: 'tap-dog', dog },
    { kind: 'pet', dog, phase: 'start', region: 'head', strokeSpeed: 80 },
    { kind: 'care-open' },
    { kind: 'serve-water' },
  ];

  for (const count of [1, 2]) {
    it.each(input)(`keeps the first bite after $kind during a sniff, roster of ${count}`, (intent) => {
      const { ctx, world } = home(DOG_PACKS.slice(0, count), 3);
      const at = count === 1 ? 426 : 419;
      let sniffSteps = 0;
      let fetch = false;
      const result = runFor(world, ctx, 30, (w) => {
        if (w.tick !== at) return served(w);
        expect((w.dogs[dog] as SimDog).mind.routine).toMatchObject({ kind: 'food', stage: 'sniff' });
        return [intent];
      }, (_, next) => {
        const r = (next.dogs[dog] as SimDog).mind.routine;
        if (r.kind === 'food' && r.stage === 'sniff') sniffSteps++;
        if (next.tick > at && r.kind === 'toy' && r.toy === 'ball') fetch = true;
      });
      expect(sniffSteps).toBe(SIM_HZ * 1.6);
      checkServing(result.events, 'kibble');
      expect(result.events).toContainEqual({ kind: 'eat', dog, food: 'kibble' });
      expect(result.world.bowls.food).toBeNull();
      if (intent.kind === 'toss-toy' && count === 1) expect(fetch).toBe(true);
    });
  }

  it('answers a direct call straight away and returns to the serving afterwards', () => {
    const { ctx, world } = home([DOG_PACKS[0]], 3);
    const result = runFor(world, ctx, 30, (w) => w.tick === 426 ? [{ kind: 'call', dog }] : served(w), (prev, next) => {
      if (prev.tick !== 426) return;
      expect((prev.dogs[dog] as SimDog).mind.routine).toMatchObject({ kind: 'food', stage: 'sniff' });
      expect(next.dogs[dog].lookAt).toBe('player');
      expect((next.dogs[dog] as SimDog).mind.routine).toMatchObject({ kind: 'player', called: true });
    });
    checkServing(result.events, 'kibble');
    expect(result.world.bowls.food).toBeNull();
  });
});

describe('a quiet tap', () => {
  function nap(pack: DogPack, phase: 'enter' | 'hold') {
    const { ctx, world } = home([pack], 7);
    const spot = HOME.spots[pack.preferences.napSpot];
    const initial = world.dogs[pack.id] as SimDog;
    const dog: SimDog = {
      ...initial, pos: spot,
      wants: { ...initial.wants, rest: 0.55 },
      mind: { ...initial.mind, routine: { kind: 'rest', posture: 'nap', goal: spot, facing: null, hold: 35, settledAt: null, until: 60 } },
    };
    let w: World = { ...world, dogs: { [pack.id]: dog } };
    while (w.dogs[pack.id].posturePhase !== phase && w.t < 10) w = stepWorld(w, [], ctx);
    expect(w.dogs[pack.id]).toMatchObject({ posture: 'nap', posturePhase: phase });
    return { ctx, w, spot };
  }

  it('keeps the bowl visit when the tap comes just after serving during nap entry', () => {
    const pack = DOG_PACKS[0];
    const { ctx, w } = nap(pack, 'enter');
    const food = pack.preferences.favouriteFood;
    const served = stepWorld(w, [{ kind: 'serve-food', food }], ctx);
    const tapped = stepWorld(served, [{ kind: 'tap-dog', dog: pack.id }], ctx);
    const result = runFor(tapped, ctx, 25, () => []);
    checkServing(result.events, food);
    expect(result.world.bowls.food).toBeNull();
  });

  for (const [index, pack] of DOG_PACKS.entries()) {
    it.each(['enter', 'hold'] as const)(`wakes pack ${index + 1} in place during nap %s`, (phase) => {
      const { ctx, w, spot } = nap(pack, phase);
      const tapped = stepWorld(w, [{ kind: 'tap-dog', dog: pack.id }], ctx);
      expect(tapped.dogs[pack.id]).toMatchObject({ mood: 'happy', posturePhase: phase === 'hold' ? 'exit' : 'enter' });
      const phases: (string | null)[] = [tapped.dogs[pack.id].posturePhase];
      let looks = 0;
      let moved = 0;
      const result = runFor(tapped, ctx, 9, () => [], (_, next) => {
        const d = next.dogs[pack.id];
        if (looks >= SIM_HZ) return;
        if (phases.at(-1) !== d.posturePhase) phases.push(d.posturePhase);
        moved = Math.max(moved, distance(spot, d.pos));
        if (d.posture === 'stand' && d.lookAt === 'player' && d.mood === 'happy') looks++;
      });
      expect(phases).toEqual(phase === 'enter' ? ['enter', 'exit', null] : ['exit', null]);
      expect(looks).toBe(SIM_HZ);
      expect(moved).toBeLessThan(0.01);
      expect(result.events.some((e) => e.kind === 'greet' || e.kind === 'cue' || e.kind === 'care')).toBe(false);
    });
  }

  it('lets an awake dog keep resting while looking happily at the player', () => {
    const { ctx, world } = home([fakePack('a')], 4);
    const before = world.dogs.a as SimDog;
    const resting: SimDog = {
      ...before, posture: 'lie', posturePhase: 'hold', action: 'lie',
      mind: { ...before.mind, routine: { kind: 'rest', posture: 'lie', goal: null, facing: null, hold: 30, settledAt: 0, until: 60 } },
    };
    const start = { ...world, dogs: { a: resting } };
    const result = runFor(start, ctx, 2, ({ tick }) => tick === 0 ? [{ kind: 'tap-dog', dog: 'a' }] : []);
    expect(result.world.dogs.a).toMatchObject({ posture: 'lie', posturePhase: 'hold', mood: 'happy', lookAt: 'player' });
  });
});
