import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { startToy } from './plan';
import type { SimDog } from './state';
import { fakeContext, runFor } from './testing';
import type { World } from './types';
import { createWorld } from './world';

/** A dog carries one toy at a time: it sets down what it has before it goes after another. */
const ctx = fakeContext(DOG_PACKS);
const heldBy = (w: World, id: string): string[] => Object.entries(w.toys).filter(([, t]) => t?.heldBy === id).map(([toy]) => toy);

/** One dog at home with the ball in its mouth, on its way to a second toy across the rug. */
function carrying(id: string, seed: number): World {
  const w = createWorld(ctx, { seed, roster: [id] });
  const dog = w.dogs[id] as SimDog;
  const pos = { x: 0.1, z: 0.4 };
  const other: ToyId = 'macaron';
  return {
    ...w,
    toys: { ...w.toys, ball: { ...w.toys.ball!, pos, heldBy: id, inFlight: null }, [other]: { ...w.toys[other]!, pos: { x: 0.1, z: -0.45 }, heldBy: null, inFlight: null } },
    dogs: { [id]: { ...dog, pos, heading: 0, holding: 'ball', mind: { ...dog.mind, routine: startToy(0, other, true, null) } } },
  };
}

describe('a dog that goes after another toy with one still in its mouth', () => {
  it.each(DOG_PACKS.map((p, i) => [i + 1, p.id] as const))('sets the first one down, then plays with the second (pack %i)', (_slot, id) => {
    let most = 0;
    const { world, events } = runFor(carrying(id, 5), ctx, 20, undefined, (_, next) => { most = Math.max(most, heldBy(next, id).length); });
    expect(most).toBe(1);
    const order = events.flatMap((e) => (e.kind === 'drop' || e.kind === 'pickup' ? [`${e.kind} ${e.toy}`] : []));
    expect(order.slice(0, 2)).toEqual(['drop ball', 'pickup macaron']);
    // The first toy lies on the floor again, for anyone to toss or pick up.
    expect(world.toys.ball?.heldBy === null || (world.dogs[id] as SimDog).holding === 'ball').toBe(true);
  });
});
