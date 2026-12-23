/**
 * A dog on its place at its food, held only in its turn onto the food by a toy lying beside it: it makes
 * that turn nearer to the toy than it goes otherwise, never over it, and eats (the owner, 2026-12-22).
 * Standing by its food for long reads as not wanting it (the portrayal checklist, 8.2).
 */
import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { DOG_PACKS } from '../dogs/registry';
import type { FoodId, ToyId } from '../game/ids';
import { clearance, FOOTPRINT_GAP_M, withHead } from './footprint';
import { angleDelta, distance, forwardOf } from './math';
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
function atItsPlace(pack: DogPack, bowl: Bowl, off: number, toy: ToyId, toyAt: (place: Vec2) => Vec2, food: FoodId = 'chicken'): { w: World; at: Vec2; face: number } {
  const base = createWorld(ctx, { seed: 3, roster });
  const away = Object.fromEntries(roster.filter((id) => id !== pack.id).map((id) => {
    const d = base.dogs[id] as SimDog;
    return [id, { ...d, pos: { x: 0.7, z: 0.9 }, wants: { ...d.wants, snack: 0, drink: 0 }, mind: { ...d.mind, greeted: true } } as SimDog];
  }));
  const w: World = { ...base, dogs: { ...base.dogs, ...away }, bowls: { ...base.bowls, food, foodLeft: 1, water: 1 } };
  const place = placeAt(w, pack, bowl), d = dogOf(w, pack);
  const mine = {
    ...d, pos: place.at, heading: place.face + off * DEG, wants: { ...d.wants, snack: 0.8, drink: 0.8 },
    mind: { ...d.mind, greeted: true, routine: { kind: bowl, stage: 'go', stageUntil: 0, until: 40 } },
  } as SimDog;
  return { at: place.at, face: place.face, w: { ...w, dogs: { ...w.dogs, [pack.id]: mine }, toys: { [toy]: { pos: toyAt(place.at), heldBy: null, inFlight: null } } } };
}

/** Free floor between a dog's body and a lying toy, at the toy's own size. */
function toToy(w: World, pack: DogPack, toy: ToyId): number {
  const d = dogOf(w, pack), t = w.toys[toy]!;
  return clearance({ pos: d.pos, heading: d.heading, footprint: withHead(pack, d.holding !== null) }, { pos: t.pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: TOY_SIZE_M[toy] } });
}

/** The turn from there: whether it eats or drinks within `seconds`, and the nearest its body comes to the toy while on its place, until it has faced the bowl too. */
function turnFrom(scene: { w: World; at: Vec2; face: number }, pack: DogPack, toy: ToyId, seconds: number) {
  let { w } = scene, begun = false, faced = false;
  const start = toToy(w, pack, toy);
  let nearest = start;
  for (let t = 1; t <= seconds * SIM_HZ && !(begun && faced); t++) {
    w = stepWorld(w, [], ctx);
    const d = dogOf(w, pack);
    // (Setting off, or nosing the toy aside, it is no longer making this turn.)
    const lying = w.toys[toy];
    if (distance(d.pos, scene.at) > 0.005 || d.mind.nudge || !lying || lying.heldBy !== null || lying.inFlight) break;
    nearest = Math.min(nearest, toToy(w, pack, toy));
    begun ||= d.action === 'eat' || d.action === 'drink';
    faced ||= Math.abs(angleDelta(d.heading, scene.face)) < 0.02;
  }
  return { start, nearest, begun };
}

/** Toys lying all round the place, from under it to well away. */
const AROUND = [0.14, 0.18, 0.22, 0.26, 0.3, 0.34, 0.38].flatMap((r) => Array.from({ length: 12 }, (_, i) => ({ r, a: i * 30 * DEG })));
const TOYS = Object.keys(TOY_SIZE_M) as readonly ToyId[];

describe('the turn onto its food, with a toy beside the dog', () => {
  it('is made and the dog eats, where a played session stood 18.7 s', () => {
    // (Session 105 at 194 s: nine degrees short of its food, a macaron 1.7 cm from its side, 0.7 cm once it faces the bowl.)
    const pack = DOG_PACKS.find((p) => p.meal)!;
    const { nearest, begun } = turnFrom(atItsPlace(pack, 'food', 9, 'macaron', () => ({ x: -0.21, z: 0.26 })), pack, 'macaron', 3);
    expect(begun).toBe(true);
    expect(nearest).toBeGreaterThan(0);
    expect(nearest).toBeLessThan(FOOTPRINT_GAP_M);
  });

  it.each(DOG_PACKS.flatMap((pack, i) => TOYS.map((toy) => [i + 1, toy, pack] as const)))('never goes over a toy, wherever it lies (pack %i, %s)', (_slot, toy, pack) => {
    let closer = 0;
    // One in three with its favourite, which it eats at once, whichever way it faces.
    const starts = [-150, -90, -40, 40, 90, 150].flatMap((off) => AROUND.map((at, i) => ({ off, ...at, food: i % 3 ? 'chicken' as const : pack.preferences.favouriteFood })));
    for (const { off, r, a, food } of starts) {
      const seen = turnFrom(atItsPlace(pack, 'food', off, toy, (p) => ({ x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r }), food), pack, toy, 3);
      if (seen.start < 0) continue;
      expect(seen.nearest).toBeGreaterThanOrEqual(0);
      if (seen.begun && seen.nearest < FOOTPRINT_GAP_M && seen.nearest < seen.start) closer++;
    }
    expect(closer).toBeGreaterThan(0);
  });

  // It has stepped back for the other dog, still close in front of it, and turns where it stands: not on its place, so
  // the usual gap stays. (Metres short of the place; degrees off the bowl; the other dog and the toy as degrees and metres from its nose.)
  it.each([
    [1, 'eat', 0.15, -40, [-30, 0.44], [-70, 0.18]],
    [2, 'go', 0.25, 90, [30, 0.44], [150, 0.25]],
    [2, 'eat', 0.25, -40, [0, 0.4], [-110, 0.22]],
  ] as const)('keeps the usual gap while it is short of its place (pack %i, %s)', (slot, stage, short, off, [otherAt, otherM], [toyAt, toyM]) => {
    const pack = DOG_PACKS[slot - 1]!, other = roster.find((id) => id !== pack.id)!;
    const { w: base, at: place } = atItsPlace(pack, 'food', 0, 'macaron', (p) => p);
    const d = dogOf(base, pack), o = base.dogs[other] as SimDog, back = forwardOf(d.heading), heading = d.heading + off * DEG;
    const pos = { x: place.x - back.x * short, z: place.z - back.z * short };
    const from = (deg: number, m: number): Vec2 => { const v = forwardOf(heading + deg * DEG); return { x: pos.x + v.x * m, z: pos.z + v.z * m }; };
    const mine = {
      ...d, pos, heading, mind: {
        ...d.mind, routine: { kind: 'food', stage, stageUntil: stage === 'eat' ? 5 : 0, until: 40, started: stage === 'eat' },
        stuck: { goal: place, best: short, seconds: 1, from: pos }, onSpot: { at: pos, seconds: 1 },
        giveWay: { goal: place, to: pos, since: -1, until: -0.1, keep: 3, turn: false, from: pos },
      },
    } as SimDog;
    const theirs = { ...o, pos: from(otherAt, otherM), heading: heading + 90 * DEG, mind: { ...o.mind, routine: { kind: 'idle', until: 30 } } } as SimDog;
    let w: World = { ...base, dogs: { ...base.dogs, [pack.id]: mine, [other]: theirs }, toys: { macaron: { pos: from(toyAt, toyM), heldBy: null, inFlight: null } } };
    let gap = toToy(w, pack, 'macaron'), turned = 0;
    for (let t = 1; t <= 1.5 * SIM_HZ; t++) {
      const was = dogOf(w, pack);
      w = stepWorld(w, [], ctx);
      const is = dogOf(w, pack), now = toToy(w, pack, 'macaron');
      if (distance(is.pos, place) <= 0.05 || is.mind.nudge) break;
      const turn = distance(is.pos, was.pos) < 1e-9 ? Math.abs(angleDelta(was.heading, is.heading)) : 0;
      if (turn > 0) turned++;
      if (turn > 0 && now < gap - 1e-6) expect(now).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-6);
      gap = now;
    }
    expect(turned).toBeGreaterThan(0);
  });

  // On its place, but it has let that turn be for the other dog; its back to the viewer a while, it turns side-on instead.
  it.each([[1, 0, 0.4], [2, 0, 0.44]] as const)('keeps the usual gap when it turns side-on to the viewer instead (pack %i)', (slot, otherAt, otherM) => {
    const pack = DOG_PACKS[slot - 1]!, other = roster.find((id) => id !== pack.id)!;
    const base = createWorld(ctx, { seed: 3, roster }), d = { ...dogOf(base, pack), pos: { x: -0.1, z: 0.5 } };
    const place = placeAt({ ...base, dogs: { ...base.dogs, [pack.id]: d } }, pack, 'food'), pos = place.at, heading = place.face - 100 * DEG;
    const from = (deg: number, m: number): Vec2 => { const v = forwardOf(heading + deg * DEG); return { x: pos.x + v.x * m, z: pos.z + v.z * m }; };
    const o = base.dogs[other] as SimDog;
    const mine = {
      ...d, pos, heading, wants: { ...d.wants, snack: 0.8 }, mind: {
        ...d.mind, greeted: true, backTurnedFor: 2, turnHeldFor: 1, routine: { kind: 'food', stage: 'go', stageUntil: 0, until: 40, started: false },
        onSpot: { at: pos, seconds: 2 }, giveWay: { goal: pos, to: pos, since: -1, until: -0.1, keep: 3, turn: true, from: pos },
      },
    } as SimDog;
    const theirs = { ...o, pos: from(otherAt, otherM), heading: heading + 90 * DEG, mind: { ...o.mind, greeted: true, routine: { kind: 'idle', until: 30 } } } as SimDog;
    let w: World = { ...base, dogs: { ...base.dogs, [pack.id]: mine, [other]: theirs }, bowls: { ...base.bowls, food: 'chicken', foodLeft: 1 }, toys: { macaron: { pos: from(150, 0.28), heldBy: null, inFlight: null } } };
    let away = 0;
    for (let t = 1; t <= SIM_HZ; t++) {
      const was = dogOf(w, pack), gap = toToy(w, pack, 'macaron');
      w = stepWorld(w, [], ctx);
      const is = dogOf(w, pack), now = toToy(w, pack, 'macaron');
      if (Math.abs(angleDelta(is.heading, place.face)) <= Math.abs(angleDelta(was.heading, place.face)) + 1e-9) continue;
      away++;
      if (now < gap - 1e-6) expect(now).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-6);
    }
    expect(away).toBeGreaterThan(0);
  });

  it('keeps the usual gap at the water', () => {
    for (const pack of DOG_PACKS) for (const off of [-40, 40]) for (const { r, a } of AROUND) {
      const { start, nearest } = turnFrom(atItsPlace(pack, 'water', off, 'macaron', (p) => ({ x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r })), pack, 'macaron', 3);
      expect(nearest).toBeGreaterThanOrEqual(Math.min(start, FOOTPRINT_GAP_M) - 0.001);
    }
  });
});
