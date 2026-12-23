/**
 * Toys lying about never keep a dog from its food or its water (plan.ts goingToBowl): it takes the way round
 * them, and where there is none it steps past them in one walk. Before, it stood a second and a half beside
 * each toy, went on a few centimetres and stood again, and after four seconds let its meal be, which reads as
 * not wanting it (the portrayal checklist, 8.2).
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { clearance, withHead } from './footprint';
import { distance } from './math';
import { reachablePoint } from './navigation';
import { bowlPlaces, goingToBowl } from './plan';
import { streamSeed, nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_HZ, type Intent, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const roster = DOG_PACKS.map((p) => p.id);
const ctx = fakeContext(DOG_PACKS);
const TOYS = Object.keys(TOY_SIZE_M) as readonly ToyId[];
type Lying = Readonly<Partial<Record<ToyId, Vec2>>>;
interface Start { readonly pos: Vec2; readonly heading: number }

/** Everyone standing as in `starts` (roster order), ready for a snack and a drink, with `toys` lying about. */
function room(seed: number, starts: readonly Start[], toys: Lying): World {
  const base = createWorld(ctx, { seed, roster });
  const dogs = Object.fromEntries(roster.map((id, i) => {
    const d = base.dogs[id] as SimDog;
    return [id, { ...d, ...starts[i], wants: { ...d.wants, snack: 0.8, drink: 0.8 }, mind: { ...d.mind, greeted: true } } as SimDog];
  }));
  return { ...base, dogs: { ...base.dogs, ...dogs }, toys: Object.fromEntries(Object.entries(toys).map(([key, pos]) => [key, { pos, heldBy: null, inFlight: null }])) };
}

/** Seconds from `intent` until `done`, or `limit` when it does not come. */
function secondsTo(world: World, intent: Intent, done: (w: World) => boolean, limit: number): number {
  let w = world;
  for (let i = 0; i < limit * SIM_HZ; i++) {
    w = stepWorld(w, i === 0 ? [intent] : [], ctx);
    if (done(w)) return i / SIM_HZ;
  }
  return limit;
}

const serve: Intent = { kind: 'serve-food', food: 'chicken' };
const pour: Intent = { kind: 'serve-water' };
const bite = (w: World): boolean => w.events.some((e) => e.kind === 'eat');
const sip = (w: World): boolean => w.events.some((e) => e.kind === 'drink');

/** Where each dog stands at each bowl, as the game places it. */
const PLACES = DOG_PACKS.flatMap((pack) => (['food-bowl', 'water-bowl'] as const).map((id) => {
  const place = bowlPlaces({ layout: HOME, pack, dog: { pos: { x: 0, z: 0 } }, others: [], radiusOf: () => pack.radius } as unknown as Parameters<typeof bowlPlaces>[0], id);
  return { pos: place.at, heading: place.face, footprint: withHead(pack, false) };
}));

/** A room with all four toys within 1.1 m of `by`, none where a dog stands to eat or drink, and the dogs somewhere else. */
function scattered(seed: number, by: Vec2): World {
  let s = streamSeed(seed, 'past-toys');
  const draw = (): number => { const [u, next] = nextRandom(s); s = next; return u; };
  const radius = Math.max(...DOG_PACKS.map((p) => p.radius));
  const spot = (fits: (p: Vec2) => boolean): Vec2 => {
    for (let i = 0; i < 2000; i++) {
      const p = reachablePoint({ x: -1.35 + draw() * 2.7, z: -1.15 + draw() * 2.1 }, radius, HOME);
      if (fits(p)) return p;
    }
    throw new Error('no such spot');
  };
  const starts: Start[] = [];
  for (const _ of roster) starts.push({ pos: spot((p) => distance(p, by) > 0.7 && starts.every((q) => distance(p, q.pos) > 0.8)), heading: draw() * 6 - 3 });
  const toys: Partial<Record<ToyId, Vec2>> = {};
  for (const key of TOYS) {
    const lying = { front: 0, rear: 0, halfWidth: TOY_SIZE_M[key] };
    toys[key] = spot((p) => distance(p, by) < 1.1 && starts.every((q) => distance(p, q.pos) > 0.45) &&
      Object.values(toys).every((q) => distance(p, q) > 0.25) && PLACES.every((place) => clearance(place, { pos: p, heading: 0, footprint: lying }) >= 0.03));
  }
  return room(seed, starts, toys);
}

describe('on its way to its food or its water, with toys lying about', () => {
  it.each<[string, number, Lying, readonly [Vec2, number][]]>([
    ['one across its way', 105, { 'purple-chicken': { x: -0.54, z: 0.54 } }, [[{ x: 0.49, z: 0.55 }, 0.45], [{ x: -1.35, z: 0.75 }, -0.93]]],
    ['one beside the bowl', 111, { macaron: { x: -0.15, z: 0.25 } }, [[{ x: 0.01, z: 0.86 }, -1.31], [{ x: -1.35, z: 0.75 }, -2.11]]],
  ])('eats soon after a serving (%s)', (_name, seed, toys, at) => {
    expect(secondsTo(room(seed, at.map(([pos, heading]) => ({ pos, heading })), toys), serve, bite, 30)).toBeLessThan(9);
  });

  // (Room 1 is left out: there the other dog, waiting its turn, sits right behind the place at the bowl and neither
  // gives way. No toy is part of that, and it was so before.)
  const SEEDS = Array.from({ length: 24 }, (_, i) => i + 2);
  it('goes on in one walk once it steps past a toy, and only on its way', () => {
    let stepped = 0;
    for (const seed of SEEDS) {
      let w = scattered(seed, HOME.spots['food-bowl']);
      for (let i = 0; i < 20 * SIM_HZ; i++) {
        const next = stepWorld(w, i === 0 ? [serve] : [], ctx);
        for (const id of roster) {
          const was = (w.dogs[id] as SimDog).mind, d = next.dogs[id] as SimDog;
          const past = d.mind.past ?? [];
          if (past.length === 0) continue;
          expect(goingToBowl(was.routine)).toBe(true);
          stepped++;
          // Every toy it steps past lies on the floor near it: let be only until it is clear of it.
          for (const key of past) expect(distance(next.toys[key]!.pos, d.pos)).toBeLessThan(0.8);
        }
        w = next;
      }
    }
    expect(stepped).toBeGreaterThan(0);
  });

  it('eats soon with four toys round the bowls, wherever they lie', () => {
    const waits = SEEDS.map((seed) => secondsTo(scattered(seed, HOME.spots['food-bowl']), serve, bite, 40));
    expect(waits.filter((s) => s > 10).length).toBeLessThanOrEqual(2);
    expect(Math.max(...waits)).toBeLessThan(20);
  });

  it('drinks soon with four toys round the bowls, wherever they lie', () => {
    const waits = SEEDS.map((seed) => secondsTo(scattered(seed, HOME.spots['water-bowl']), pour, sip, 40));
    expect(waits.filter((s) => s > 10).length).toBeLessThanOrEqual(3);
  });
});
