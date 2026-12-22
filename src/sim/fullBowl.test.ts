/**
 * A dog on its place at its food, held only in its last turn to the bowl by a toy lying beside it: it makes
 * that turn nearer to the toy than it goes otherwise, never over it, and eats (the owner, 2026-12-22).
 * Standing by its food for long reads as not wanting it (the portrayal checklist, 8.2).
 */
import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { clearance, FOOTPRINT_GAP_M, withHead } from './footprint';
import { distance } from './math';
import { bowlPlaces } from './plan';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_HZ, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const roster = DOG_PACKS.map((p) => p.id);
const ctx = fakeContext(DOG_PACKS);
const DEG = Math.PI / 180;
type Bowl = 'food' | 'water';
const SPOT = { food: 'food-bowl', water: 'water-bowl' } as const;

const dogOf = (w: World, pack: DogPack): SimDog => w.dogs[pack.id] as SimDog;
/** Where `pack` stands at a bowl, as the game places it, the other dog well away. */
function placeAt(w: World, pack: DogPack, bowl: Bowl) {
  const others = roster.filter((id) => id !== pack.id).map((id) => w.dogs[id] as SimDog);
  return bowlPlaces({ layout: ctx.layout, pack, dog: dogOf(w, pack), others, radiusOf: (id: string) => ctx.packs.get(id)!.radius } as unknown as Parameters<typeof bowlPlaces>[0], SPOT[bowl]);
}

/** `pack` on its place at a bowl, turned `off` degrees from it, with one toy lying at `toyAt`, and the other dogs across the room. */
function atItsPlace(pack: DogPack, bowl: Bowl, off: number, toy: ToyId, toyAt: (place: Vec2) => Vec2): { w: World; at: Vec2 } {
  const base = createWorld(ctx, { seed: 3, roster });
  const away = Object.fromEntries(roster.filter((id) => id !== pack.id).map((id) => {
    const d = base.dogs[id] as SimDog;
    return [id, { ...d, pos: { x: 0.7, z: 0.9 }, wants: { ...d.wants, snack: 0, drink: 0 }, mind: { ...d.mind, greeted: true } } as SimDog];
  }));
  const w: World = { ...base, dogs: { ...base.dogs, ...away }, bowls: { ...base.bowls, food: 'chicken', foodLeft: 1, water: 1 } };
  const place = placeAt(w, pack, bowl), d = dogOf(w, pack);
  const mine = {
    ...d, pos: place.at, heading: place.face + off * DEG, wants: { ...d.wants, snack: 0.8, drink: 0.8 },
    mind: { ...d.mind, greeted: true, routine: { kind: bowl, stage: 'go', stageUntil: 0, until: 40 } },
  } as SimDog;
  return { at: place.at, w: { ...w, dogs: { ...w.dogs, [pack.id]: mine }, toys: { [toy]: { pos: toyAt(place.at), heldBy: null, inFlight: null } } } };
}

/** Free floor between a dog's body and a lying toy, at the toy's own size. */
function toToy(w: World, pack: DogPack, toy: ToyId): number {
  const d = dogOf(w, pack), t = w.toys[toy]!;
  return clearance({ pos: d.pos, heading: d.heading, footprint: withHead(pack, d.holding !== null) }, { pos: t.pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: TOY_SIZE_M[toy] } });
}

/** The turn from there: whether it eats or drinks within `seconds`, and the nearest its body comes to the toy while on its place. */
function turnFrom(scene: { w: World; at: Vec2 }, pack: DogPack, toy: ToyId, seconds: number) {
  let { w } = scene, begun = false;
  const start = toToy(w, pack, toy);
  let nearest = start;
  for (let t = 1; t <= seconds * SIM_HZ && !begun; t++) {
    w = stepWorld(w, [], ctx);
    const d = dogOf(w, pack);
    // (Setting off, or nosing the toy aside, it is no longer making this turn.)
    const lying = w.toys[toy];
    if (distance(d.pos, scene.at) > 0.005 || d.mind.nudge || !lying || lying.heldBy !== null || lying.inFlight) break;
    nearest = Math.min(nearest, toToy(w, pack, toy));
    begun = d.action === 'eat' || d.action === 'drink';
  }
  return { start, nearest, begun };
}

/** Toys lying all round the place, from under it to well away. */
const AROUND = [0.14, 0.18, 0.22, 0.26, 0.3].flatMap((r) => Array.from({ length: 12 }, (_, i) => ({ r, a: i * 30 * DEG })));
const TOYS: readonly ToyId[] = ['macaron', 'rope'];

describe('the last turn to a full bowl, with a toy beside the dog', () => {
  it('is made and the dog eats, where a played session stood 18.7 s', () => {
    // (Session 105 at 194 s: nine degrees short of its food, a macaron 1.7 cm from its side, 0.7 cm once it faces the bowl.)
    const pack = DOG_PACKS.find((p) => p.meal)!;
    const { nearest, begun } = turnFrom(atItsPlace(pack, 'food', 9, 'macaron', () => ({ x: -0.21, z: 0.26 })), pack, 'macaron', 3);
    expect(begun).toBe(true);
    expect(nearest).toBeGreaterThan(0);
    expect(nearest).toBeLessThan(FOOTPRINT_GAP_M);
  });

  it('never goes over a toy, for every dog, wherever the toy lies', () => {
    let closer = 0;
    for (const pack of DOG_PACKS) for (const toy of TOYS) for (const off of [-40, 40]) for (const { r, a } of AROUND) {
      const seen = turnFrom(atItsPlace(pack, 'food', off, toy, (p) => ({ x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r })), pack, toy, 3);
      if (seen.start < 0) continue;
      expect(seen.nearest).toBeGreaterThanOrEqual(0);
      if (seen.begun && seen.nearest < FOOTPRINT_GAP_M && seen.nearest < seen.start) closer++;
    }
    expect(closer).toBeGreaterThan(0);
  });

  it('keeps the usual gap at the water', () => {
    for (const pack of DOG_PACKS) for (const off of [-40, 40]) for (const { r, a } of AROUND) {
      const { start, nearest } = turnFrom(atItsPlace(pack, 'water', off, 'macaron', (p) => ({ x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r })), pack, 'macaron', 3);
      expect(nearest).toBeGreaterThanOrEqual(Math.min(start, FOOTPRINT_GAP_M) - 0.001);
    }
  });
});
