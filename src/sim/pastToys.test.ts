/**
 * With toys lying about, a dog still gets to its food and its water (plan.ts goingToBowl): it takes the way round
 * them, and where there is none it steps past them in one walk. Before, it stood a second and a half beside
 * each toy, went on a few centimetres and stood again, and after four seconds let its meal be, which reads as
 * not wanting it (the portrayal checklist, 8.2).
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { clearance, footprint, FOOTPRINT_GAP_M, withHead } from './footprint';
import { distance } from './math';
import { reachablePoint } from './navigation';
import { bowlPlaces, goingToBowl, waitsAtBowl } from './plan';
import { streamSeed, nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { RESTING_TOY } from './toyBodies';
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
    expect(secondsTo(room(seed, at.map(([pos, heading]) => ({ pos, heading })), toys), serve, bite, 30)).toBeLessThan(11);
  });

  const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
  // Every trip to a bowl in those rooms: `each` sees every dog before and after every step.
  const trips = (each: (was: SimDog, is: SimDog, w: World, at: string) => void): void => {
    for (const [seed, bowl, intent] of SEEDS.flatMap((n) => [[n, 'food-bowl', serve], [n, 'water-bowl', pour]] as const)) {
      let w = scattered(seed, HOME.spots[bowl]);
      for (let i = 0; i < 20 * SIM_HZ; i++) {
        const next = stepWorld(w, i === 0 ? [intent] : [], ctx);
        for (const id of roster) each(w.dogs[id] as SimDog, next.dogs[id] as SimDog, next, `room ${seed}, ${bowl}, ${id === roster[0] ? 'first' : 'second'} dog, ${next.t.toFixed(2)} s`);
        w = next;
      }
    }
  };
  /** Slower than this over HELD_S, a dog has been held up. */
  const HELD_S = 1.5, slow = (id: string): number => (ctx.packs.get(id)!.walkSpeed / 2) * HELD_S + 0.06;

  it('steps past a toy only once it has been held up on this way for a second and a half, for each toy it comes to', () => {
    const trail = new Map<string, Vec2[]>();
    let stepped = 0;
    trips((was, is, _w, at) => {
      const key = at.split(',').slice(0, 3).join();
      if (!goingToBowl(is.mind.routine)) { trail.delete(key); return; }
      const way = trail.get(key) ?? [];
      trail.set(key, [...way, was.pos].slice(-HELD_S * SIM_HZ));
      if (!(is.mind.past ?? []).some((toy) => !(was.mind.past ?? []).includes(toy))) return;
      stepped++;
      expect(way.length, at).toBeGreaterThanOrEqual(HELD_S * SIM_HZ - 2);
      expect(distance(way[0]!, was.pos), at).toBeLessThan(slow(is.id));
    });
    expect(stepped).toBeGreaterThan(5);
  });

  it('goes on in one walk while it steps past, without standing again', () => {
    const still = new Map<string, number>();
    let longest = 0, steps = 0;
    trips((_was, is, w, at) => {
      const key = at.split(',').slice(0, 3).join();
      const past = (is.mind.past ?? []).length > 0;
      if (past) steps++;
      // (Standing for the other dog, close by, is another matter, and so is nosing the next toy aside.)
      const alone = roster.every((id) => id === is.id || distance((w.dogs[id] as SimDog).pos, is.pos) > 0.6);
      const s = past && alone && is.mind.body.gesture === null && is.speed < 0.02 ? (still.get(key) ?? 0) + 1 / SIM_HZ : 0;
      still.set(key, s);
      longest = Math.max(longest, s);
    });
    expect(steps).toBeGreaterThan(0);
    expect(longest).toBeLessThan(0.75);
  });

  it('starts every hold afresh once it has walked on, and keeps its space from every toy it is not stepping past', () => {
    let on = 0, near = 0;
    trips((was, is, w, at) => {
      if (!goingToBowl(was.mind.routine) || !goingToBowl(is.mind.routine)) return;
      if ((was.mind.bowlTrip?.seconds ?? 0) >= 0.5 && is.mind.bowlTrip?.seconds === 0 && is.mind.stuck && is.mind.via) {
        on++;
        expect(is.mind.stuck.seconds, at).toBeLessThan(0.05);
      }
      // (Its nose at a toy it noses aside is meant to be there, the step the toy moves off included.)
      const nosed = [was, is].map((d) => (d.mind.nudge && d.mind.nudge.stage !== 'done' ? d.mind.nudge.toy : null));
      for (const [key, toy] of Object.entries(w.toys)) {
        if (!toy || toy.heldBy !== null || toy.inFlight || nosed.includes(key as ToyId) || (is.mind.past ?? []).includes(key as ToyId) || (was.mind.past ?? []).includes(key as ToyId)) continue;
        const room = (d: SimDog): number => clearance({ pos: d.pos, heading: d.heading, footprint: withHead(ctx.packs.get(d.id)!, false) }, { pos: toy.pos, heading: 0, footprint: RESTING_TOY });
        const now = room(is);
        if (now < 0.06) near++;
        if (now < room(was) - 1e-6) expect(now, `${at}, ${key}`).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-6);
      }
    });
    expect(on).toBeGreaterThan(5);
    expect(near).toBeGreaterThan(100);
  });

  it('counts no time under a hand', () => {
    let strokes = 0;
    for (const seed of SEEDS) for (const id of roster) {
      let w = scattered(seed, HOME.spots['food-bowl']), since = -1;
      for (let i = 0; i < 6 * SIM_HZ && since < 3.4 * SIM_HZ; i++) {
        const d = w.dogs[id] as SimDog;
        if (since < 0 && goingToBowl(d.mind.routine) && d.speed > 0.1 && (d.mind.past ?? []).length === 0 && (d.mind.bowlTrip?.seconds ?? 1) < 0.1) { since = 0; strokes++; }
        const hand: Intent[] = since < 0 || since > 2 * SIM_HZ ? [] : [{ kind: 'pet', dog: id, region: 'back', phase: since === 0 ? 'start' : since === 2 * SIM_HZ ? 'end' : 'move', strokeSpeed: 60 }];
        w = stepWorld(w, i === 0 ? [serve, ...hand] : hand, ctx);
        if (since >= 0) {
          since++;
          // (Two seconds of strokes, then a second and a third: less than it takes to be held up.)
          expect((w.dogs[id] as SimDog).mind.past ?? [], `room ${seed}`).toEqual([]);
        }
      }
    }
    expect(strokes).toBeGreaterThan(20);
  });

  it('never waits its turn right by the bowl because of toys, in the way of the one that eats', () => {
    // Room 166: toys held the second dog up there, it sat down, and the first got no bite in 40 s.
    expect(secondsTo(scattered(166, HOME.spots['food-bowl']), serve, bite, 40)).toBeLessThan(12);
    expect(secondsTo(scattered(127, HOME.spots['food-bowl']), serve, bite, 40)).toBeLessThan(12);
  });

  it('is held up no longer than usual when the other dog stands close on ahead as it sets off, a toy by its way', () => {
    // The trip's count waits then (world.ts tripOn); its hold still counts, so it nudges, goes round or lets the trip be in time.
    let w = room(279, [{ pos: { x: -0.179, z: -0.334 }, heading: 1.71 }, { pos: { x: 0.55, z: -0.35 }, heading: -1.435 }], { ball: { x: 0.244, z: -0.031 } });
    const still = roster.map(() => 0);
    let longest = 0;
    for (let i = 0; i < 40 * SIM_HZ; i++) {
      w = stepWorld(w, i === 0 ? [pour] : [], ctx);
      roster.forEach((id, n) => {
        const d = w.dogs[id] as SimDog;
        still[n] = goingToBowl(d.mind.routine) && d.posture === 'stand' && d.speed < 0.02 && d.mind.body.gesture === null ? still[n]! + 1 / SIM_HZ : 0;
        longest = Math.max(longest, still[n]!);
      });
    }
    expect(longest).toBeLessThan(5);
  });

  it.each<[string, Intent, number, Start, Start, Vec2]>([
    ['water', pour, 1, { pos: { x: -0.089, z: 0.208 }, heading: 1.198 }, { pos: { x: 0.026, z: -0.2 }, heading: -1.571 }, { x: 0.189, z: 0.503 }],
    ['food', serve, 0, { pos: { x: -0.259, z: 0.482 }, heading: 0.917 }, { pos: { x: -0.134, z: 0.1 }, heading: -1.571 }, { x: 0.09, z: 0.777 }],
    ['food, from the other side', serve, 0, { pos: { x: -0.322, z: 0.516 }, heading: 0.062 }, { pos: { x: -0.134, z: 0.1 }, heading: -1.571 }, { x: -0.059, z: 0.807 }],
    ['food, a toy right on its place', serve, 0, { pos: { x: 0.032, z: -0.312 }, heading: 2.187 }, { pos: { x: -0.134, z: 0.1 }, heading: -1.571 }, { x: 0.342, z: -0.593 }],
  ])('never stops over a toy on its way to wait its turn (%s)', (_name, intent, slot, waiting, eating, toy) => {
    let w = room(1, slot === 0 ? [waiting, eating] : [eating, waiting], { ball: toy, rope: { x: -toy.x, z: -toy.z } });
    let over = 0, longest = 0, waited = 0;
    for (let i = 0; i < 15 * SIM_HZ; i++) {
      w = stepWorld(w, i === 0 ? [intent] : [], ctx);
      const d = w.dogs[roster[slot]!] as SimDog;
      if (!waitsAtBowl(d.mind.routine)) { over = 0; continue; }
      waited += 1 / SIM_HZ;
      // (One it noses aside is meant to be at its nose.)
      const on = Object.entries(w.toys).some(([key, t]) => t && t.heldBy === null && !t.inFlight && d.mind.nudge?.toy !== key &&
        clearance({ pos: d.pos, heading: d.heading, footprint: footprint(DOG_PACKS[slot]!, false) }, { pos: t.pos, heading: 0, footprint: RESTING_TOY }) < FOOTPRINT_GAP_M - 0.002);
      if (on) expect(d.posture).toBe('stand');
      over = on && d.speed < 0.02 ? over + 1 / SIM_HZ : 0;
      longest = Math.max(longest, over);
    }
    expect(waited).toBeGreaterThan(1);
    expect(longest).toBeLessThan(0.75);
  });

  it.each(DOG_PACKS.flatMap((pack, i) => [0, -2.1].map((heading) => [i + 1, heading, pack] as const)))('counts nothing that held it up before the serving (pack %i, facing %f)', (slot, heading, pack) => {
    // It settled short of its place by the player because a toy lies there, and has sat there for a while.
    const at = { x: 0.35, z: 0.35 }, goal = { x: 0.25, z: 0.56 };
    const base = room(5, roster.map((_, i) => (i === slot - 1 ? { pos: at, heading } : { pos: { x: 0.6, z: -0.3 }, heading: 0 })), { macaron: { x: 0.12, z: 0.3 }, ball: { x: 0.3, z: 0.6 } });
    const d = base.dogs[pack.id] as SimDog;
    const sat = { ...d, action: 'sit', posture: 'sit', posturePhase: 'hold', mind: {
      ...d.mind, routine: { kind: 'player', stage: 'stay', called: true, stageUntil: 60, until: 60 },
      stuck: { goal, from: at, seconds: 6, best: distance(at, goal) }, onSpot: { at, seconds: 6 },
    } } as SimDog;
    let w: World = { ...base, dogs: { ...base.dogs, [pack.id]: sat } }, going = 0;
    for (let i = 0; i < 6 * SIM_HZ && going < HELD_S; i++) {
      w = stepWorld(w, i === 0 ? [serve] : [], ctx);
      const is = w.dogs[pack.id] as SimDog;
      if (goingToBowl(is.mind.routine)) going += 1 / SIM_HZ;
      if (going < HELD_S - 0.05) expect(is.mind.past ?? []).toEqual([]);
      if (going > 0.5 && goingToBowl(is.mind.routine) && is.posture === 'stand') expect(is.mind.stuck?.seconds ?? 0).toBeLessThan(HELD_S + 0.1);
    }
    expect(going).toBeGreaterThan(0);
  });

  it('eats soon with four toys round the bowls, none right on its place', () => {
    const waits = SEEDS.map((seed) => secondsTo(scattered(seed, HOME.spots['food-bowl']), serve, bite, 40));
    expect(waits.filter((s) => s > 10).length).toBeLessThanOrEqual(2);
    expect(Math.max(...waits)).toBeLessThan(20);
  });

  it('drinks soon with four toys round the bowls, none right on its place', () => {
    const waits = SEEDS.map((seed) => secondsTo(scattered(seed, HOME.spots['water-bowl']), pour, sip, 40));
    expect(waits.filter((s) => s > 10).length).toBeLessThanOrEqual(3);
    expect(Math.max(...waits)).toBeLessThan(25);
  });
});
