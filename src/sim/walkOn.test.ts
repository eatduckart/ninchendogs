import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction, type DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { footprint, FOOTPRINT_GAP_M, pointClearance } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { arrived, mealPoint } from './navigation';
import type { Routine, SimDog } from './state';
import { fakeContext, runFor } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_HZ, type ToyState, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const options = { features: { 'move.toys': 'walk-on' } } as const;
const onFloor = (pos: Vec2): ToyState => ({ pos, heldBy: null, inFlight: null });
const gap = (dog: SimDog, pack: DogPack, toy: ToyId, pos: Vec2): number =>
  pointClearance(pos, { pos: dog.pos, heading: dog.heading, footprint: footprint(pack, false) }) - TOY_SIZE_M[toy];

function start(pack: DogPack, pos: Vec2, heading: number, routine: Routine, toys: World['toys']): World {
  const world = createWorld(fakeContext([pack], options), { seed: 3, roster: [pack.id] });
  const dog = world.dogs[pack.id] as SimDog;
  return { ...world, toys, dogs: { [pack.id]: { ...dog, pos, heading, mind: { ...dog.mind, routine } } } };
}

function walk(pack: DogPack, toy: ToyId, lane: boolean) {
  const ctx = fakeContext([pack], options);
  // In the lane, turning aside would take the dog up against the bowls or the second bed.
  // On open floor there is room for the entire body to pass clear on either side.
  const from = { x: 0.1, z: -0.62 }, goal = { x: 0.1, z: 0.82 }, at = { x: 0.1, z: 0.1 };
  const layout = lane ? HOME : { ...HOME, obstacles: [], perches: [] };
  const toys = { [toy]: onFloor(at) };
  let w = start(pack, from, headingTo(from, goal), { kind: 'wander', goal, then: 'sniff', until: 30 }, toys);
  let least = Infinity, across = 0, holds = 0, nudges = 0, smallestGain = Infinity;
  for (let step = 0; step < 7 * SIM_HZ; step++) {
    const before = distance(w.dogs[pack.id].pos, goal);
    w = stepWorld(w, [], { ...ctx, layout });
    const d = w.dogs[pack.id] as SimDog;
    if (d.mind.stuck) holds++;
    if (d.mind.nudge || w.toys[toy]?.inFlight) nudges++;
    least = Math.min(least, gap(d, pack, toy, at));
    across = Math.max(across, Math.abs(d.pos.x - at.x));
    smallestGain = Math.min(smallestGain, before - distance(d.pos, goal));
    if (arrived(d.pos, goal) || d.mind.routine.kind !== 'wander') break;
  }
  expect(arrived(w.dogs[pack.id].pos, goal)).toBe(true);
  expect(w.t).toBeLessThan(lane ? 5.6 : 6.5);
  expect(holds).toBe(0);
  expect(nudges).toBe(0);
  expect(w.toys).toEqual(toys);
  expect(smallestGain).toBeGreaterThan(0);
  return { least, across };
}

for (const [index, pack] of DOG_PACKS.entries()) {
  const ctx = fakeContext([pack], options);
  describe(`stepping past toys, pack ${index + 1}`, () => {
    it.each(TOY_IDS)('keeps moving between the bowls and the second bed, over the %s', (toy) => {
      const { least, across } = walk(pack, toy, true);
      expect(least).toBeLessThan(0);
      expect(across).toBeLessThan(0.12);
    });

    it.each(TOY_IDS)('curves clear of the %s on open floor', (toy) => {
      const { least, across } = walk(pack, toy, false);
      expect(least).toBeGreaterThanOrEqual(0);
      expect(across).toBeGreaterThanOrEqual(pack.radius / 2 + TOY_SIZE_M[toy]);
    });

    it('comes all the way to the player through three toys and settles clear', () => {
      const toys = { ball: onFloor({ x: 0, z: 0.56 }), rope: onFloor({ x: 0.22, z: 0.62 }), macaron: onFloor({ x: -0.18, z: 0.61 }) };
      const w = start(pack, { x: 0, z: -0.5 }, 0, { kind: 'idle', until: 30 }, toys);
      let greeted = Infinity, settled = 0;
      // Observe the entire greeting clip and the following posture, timing arrival separately.
      const result = runFor(w, ctx, 10, (prev) => prev.tick === 0 ? [{ kind: 'call', dog: pack.id }] : [], (_, next) => {
        const dog = next.dogs[pack.id] as SimDog;
        if (next.events.some((e) => e.kind === 'greet')) {
          greeted = next.t;
          expect(distance(dog.pos, HOME.player)).toBeLessThan(0.4);
        }
        if (dog.posture !== 'stand') {
          for (const [id, t] of Object.entries(toys)) expect(gap(dog, pack, id as ToyId, t.pos)).toBeGreaterThanOrEqual(0);
          if (dog.posturePhase === 'hold') settled++;
        }
      });
      expect(greeted).toBeLessThan(3);
      expect(settled).toBeGreaterThan(SIM_HZ / 2);
      expect(result.events.some((e) => e.kind === 'habit' && e.habit === 'lap-rest')).toBe(false);
      expect(result.world.toys).toEqual(toys);
    });

    it.each(['sit', 'lie', 'nap'] as const)('chooses a clear step before a %s, here or at a goal', (posture) => {
      for (const toy of TOY_IDS) {
        for (const goal of [null, HOME.spots.rug]) {
          const routine: Routine = { kind: 'rest', posture, goal, facing: 0, hold: 10, settledAt: null, until: 25 };
          const at = HOME.spots.rug;
          const w = start(pack, goal ? { x: 0.1, z: -0.56 } : at, 0, routine, { [toy]: onFloor(at) });
          let settled = 0;
          runFor(w, ctx, 8, undefined, (_, next) => {
            const dog = next.dogs[pack.id] as SimDog;
            if (dog.posture === 'stand') return;
            expect(dog.posture).toBe(posture);
            const t = next.toys[toy]!;
            expect(gap(dog, pack, toy, t.pos), toy).toBeGreaterThanOrEqual(0);
            if (dog.posturePhase === 'hold') settled++;
          });
          expect(settled, toy).toBeGreaterThan(SIM_HZ);
        }
      }
    });

    it.each(TOY_IDS)('makes room for a meal before tucking in beside the %s', (toy) => {
      const at = { x: -0.1, z: 0.1 };
      const w = start(pack, { x: 0, z: -0.3 }, 0, { kind: 'idle', until: 30 }, { [toy]: onFloor(at) });
      const bowl = HOME.spots['food-bowl'];
      const food = pack.preferences.favouriteFood;
      let steps = 0, pushed = 0;
      const result = runFor(w, ctx, 23, (prev) => prev.tick === 0 ? [{ kind: 'serve-food', food }] : [], (prev, next) => {
        const dog = next.dogs[pack.id] as SimDog;
        const t = next.toys[toy]!;
        if (t.inFlight && !prev.toys[toy]?.inFlight) {
          expect(dog.action).toBe(resolveAction(pack, 'pickup'));
          pushed++;
        }
        if (dog.action !== resolveAction(pack, 'eat')) return;
        steps++;
        expect(gap(dog, pack, toy, t.pos)).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-9);
        if (pack.meal) {
          expect(distance(dog.pos, mealPoint(HOME, bowl, pack.meal.reachM, dog.pos))).toBeLessThanOrEqual(0.001);
          expect(Math.abs(angleDelta(dog.heading, headingTo(dog.pos, bowl)))).toBeLessThanOrEqual(0.01);
        }
      });
      expect(pushed).toBe(1);
      expect(steps).toBeGreaterThanOrEqual(7 * SIM_HZ);
      expect(result.events.filter((e) => e.kind === 'eat')).toHaveLength(1);
      expect(result.world.bowls.food).toBeNull();
    });
  });
}

describe('turning to the bowls with toys nearby', () => {
  const pack = DOG_PACKS.find((p) => !p.meal)!;
  const other = DOG_PACKS.find((p) => p !== pack)!;

  it.each([
    ['food', 'ball', -0.15, 0.325],
    ['water', 'macaron', -0.15, -0.45],
    ['food', 'rope', 0.075, -0.05],
    ['food', 'rope', 0.15, 0.1],
    ['food', 'ball', 0.15, 0.1],
    ['water', 'ball', 0.075, -0.2],
    ['water', 'rope', -0.075, -0.425],
  ] as const)('finishes a %s visit with the %s at %s, %s', (kind, id, x, z) => {
    const packs = kind === 'water' && id === 'rope' ? [other, pack] : [pack, other];
    const first = packs[0];
    const ctx = fakeContext(packs, options);
    const base = createWorld(ctx, { seed: 5, roster: packs.map((p) => p.id) });
    const d = base.dogs[first.id] as SimDog;
    const w = {
      ...base, toys: { [id]: onFloor({ x, z }) },
      dogs: { ...base.dogs, [first.id]: { ...d, wants: { ...d.wants, snack: 0.95, drink: 0.85 } } },
    };
    const result = runFor(w, ctx, 20, (prev) => prev.tick > 0 ? [] : kind === 'food'
      ? [{ kind: 'serve-food', food: pack.preferences.favouriteFood }] : [{ kind: 'serve-water' }], (_, next) => {
      for (const p of packs) {
        const dog = next.dogs[p.id] as SimDog;
        if (dog.action === resolveAction(p, 'eat') || dog.action === resolveAction(p, 'drink') || dog.posture !== 'stand') {
          expect(gap(dog, p, id, next.toys[id]!.pos), `at ${next.t}`).toBeGreaterThanOrEqual(0);
        }
      }
    });
    expect(result.events.some((e) => e.kind === (kind === 'food' ? 'eat' : 'drink'))).toBe(true);
    if (kind === 'food') expect(result.world.bowls.foodLeft).toBe(0);
  });
});
