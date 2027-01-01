import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { startToy } from './plan';
import { report, robotRun, switchesFor } from './robot';
import type { SimDog } from './state';
import { fakeContext, runFor } from './testing';
import type { Intent, SimContext, World } from './types';
import { createWorld, stepWorld } from './world';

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

  // Sessions of the robot player in the home from before January, where a toy was still marked as with the dog after 21.6 and 42.8 s.
  it.each([[1381, 30], [1749, 50]])('keeps every toy within reach in a played session (seed %i)', (seed, seconds) => {
    expect(report(robotRun({ seed, switches: 'december', seconds }))).toEqual([]);
  });

  // A close-up visit, then the ball: the toss is answered after the visit, and another toy takes the dog's fancy 11 s later.
  it.each(['close-up', 'close-up-expressions'])('sets the ball down after a close-up visit too (%s)', (option) => {
    const close = { ...ctx, features: { ...switchesFor('december', 139).values, 'home.closeUp': option } as SimContext['features'] };
    const roster = DOG_PACKS.map((p) => p.id), dog = roster[0]!;
    const stroke = { kind: 'pet', dog, region: 'head', strokeSpeed: 0 } as const;
    const at: Readonly<Record<number, readonly Intent[]>> = {
      1: roster.map((id) => ({ kind: 'call', dog: id })),
      300: [{ kind: 'serve-food', food: 'kibble' }],
      594: [{ kind: 'attend', dog }, { ...stroke, phase: 'start' }],
      595: [{ ...stroke, phase: 'end' }],
      597: [{ kind: 'toss-toy', toy: 'ball', to: { x: 0, z: -0.1375 }, camera: { aspect: 0.5, zoom: 1, pan: 0, goal: null } }],
    };
    let w = createWorld(close, { seed: 139, roster });
    let most = 0;
    const order: string[] = [];
    for (let tick = 1; tick <= 595 + 2600; tick++) {
      w = stepWorld(w, at[tick] ?? [], close);
      most = Math.max(most, heldBy(w, dog).length);
      for (const e of w.events) if ((e.kind === 'drop' || e.kind === 'pickup') && e.dog === dog) order.push(`${e.kind} ${e.toy}`);
    }
    expect(most).toBe(1);
    // Each toy it picks up is set down before the next one.
    expect(order.slice(0, 2)).toEqual(['pickup ball', 'drop ball']);
    order.forEach((e, i) => expect(e.startsWith(i % 2 ? 'drop' : 'pickup')).toBe(true));
  });
});
