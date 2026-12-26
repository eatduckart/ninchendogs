/**
 * A dog a step from the edge of a bowl's circle, with a toy lying behind it: it comes out all the same.
 * Its goal just outside counts as reached from 5 cm away, while its body still has to back out, so nothing
 * used to notice that it was held up there (robot player, seed 530541: two minutes on one spot).
 */
import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { distance, forwardOf } from './math';
import { arrived, propExit } from './navigation';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_HZ, type World } from './types';
import { createWorld, stepWorld } from './world';

const roster = DOG_PACKS.map((p) => p.id);
const ctx = fakeContext(DOG_PACKS);
const TOYS = Object.keys(TOY_SIZE_M) as readonly ToyId[];
const MEAL = DOG_PACKS.filter((p) => p.meal);

/** `pack` facing a bowl from `inside` metres within its circle, about to sit down there, with a toy `behind` metres back. */
function facingBowl(pack: DogPack, bowl: 'food-bowl' | 'water-bowl', inside: number, toy: ToyId, behind: number): World {
  const base = createWorld(ctx, { seed: 3, roster }), spot = ctx.layout.spots[bowl];
  const heading = spot.facing ?? 0, f = forwardOf(heading);
  const prop = ctx.layout.obstacles.find((o) => distance(o, spot) < 0.05)!;
  const back = prop.r + pack.radius - inside;
  const pos = { x: spot.x - f.x * back, z: spot.z - f.z * back };
  const dogs = Object.fromEntries(roster.map((id) => {
    const d = base.dogs[id] as SimDog, mind = { ...d.mind, greeted: true }, wants = { ...d.wants, snack: 0, drink: 0 };
    return [id, id === pack.id
      ? { ...d, pos, heading, wants, mind: { ...mind, routine: { kind: 'rest', posture: 'sit', goal: null, facing: null, hold: 8, settledAt: null, until: 60 } } } as SimDog
      : { ...d, pos: { x: 0.7, z: 0.9 }, wants, mind } as SimDog];
  }));
  return { ...base, dogs, toys: { [toy]: { pos: { x: pos.x - f.x * behind, z: pos.z - f.z * behind }, heldBy: null, inFlight: null } } };
}

/** Seconds until the dog is clear of the bowl's circle, `most` at the longest. */
function secondsInside(start: World, pack: DogPack, most: number): number {
  let w = start;
  for (let t = 1; t <= most * SIM_HZ; t++) {
    w = stepWorld(w, [], ctx);
    if (propExit((w.dogs[pack.id] as SimDog).pos, pack.radius, ctx.layout) === null) return t / SIM_HZ;
  }
  return most;
}

describe('backing out from a bowl with a toy behind', () => {
  it('there is a dog that eats inside a bowl\'s circle', () => expect(MEAL.length).toBeGreaterThan(0));

  it.each(MEAL.flatMap((pack) => (['food-bowl', 'water-bowl'] as const).map((bowl) => [bowl, pack] as const)))('it is out of the circle at the %s within 4 s, whichever toy lies there', (bowl, pack) => {
    let near = 0, slowest = { s: 0, what: '' };
    for (const toy of TOYS) for (const inside of [0.01, 0.02, 0.03, 0.038]) for (const behind of [0.2, 0.22, 0.24, 0.26, 0.28]) {
      const w = facingBowl(pack, bowl, inside, toy, behind), at = (w.dogs[pack.id] as SimDog).pos;
      const out = propExit(at, pack.radius, ctx.layout);
      if (out && arrived(at, out)) near++;
      const s = secondsInside(w, pack, 20);
      if (s > slowest.s) slowest = { s, what: `${toy} ${behind} m behind, ${inside} m inside` };
    }
    expect(near).toBeGreaterThan(20);
    expect(slowest.s, slowest.what).toBeLessThan(4);
  });
});
