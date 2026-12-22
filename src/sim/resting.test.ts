import { assert, describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { facesBackWall } from './brain';
import { distance } from './math';
import { IN_BED_M } from './routines';
import type { Routine, SimDog, SimWorld } from './state';
import { fakeContext, fakePack, randomPlay, runFor } from './testing';
import { SIM_DT, type SimContext, type World } from './types';
import { createWorld } from './world';

/** Three dogs, one of whom naps in a bed, so beds are both used and walked past. */
const fakePacks = (): DogPack[] => [
  fakePack('a', 'picky'),
  fakePack('b', 'food-lover'),
  fakePack('c', 'steady', { preferences: { ...fakePack('c').preferences, napSpot: 'bed-2' } }),
];

/** The fake dogs, and the real dogs at home together. */
const homes = (bedsInTurn: boolean): { name: string; ctx: SimContext; roster: string[] }[] => [
  { name: 'fake dogs', ctx: fakeContext(fakePacks(), bedsInTurn ? { features: { 'rest.beds': 'beds-in-turn' } } : {}), roster: ['a', 'b', 'c'] },
  { name: 'the real dogs', ctx: fakeContext(DOG_PACKS, bedsInTurn ? { features: { 'rest.beds': 'beds-in-turn' } } : {}), roster: DOG_PACKS.map((p) => p.id) },
];

const BEDS = Object.entries(HOME.spots).filter(([id]) => id.startsWith('bed-')).map(([id, spot]) => ({ id, spot }));
/** How far past its middle a resting dog's body reaches: a lying dog stretches out, a sitting one is compact. */
const SIT_REACH_M = 0.12;

/** Every resting dog is either in a bed or clear of it: never across a bed's rim. */
function restingAcrossARim(world: World, radiusOf: (id: string) => number): string[] {
  const found: string[] = [];
  for (const id of world.order) {
    const dog = world.dogs[id];
    if (!dog || dog.posture === 'stand' || dog.posturePhase !== 'hold') continue;
    for (const { spot } of BEDS) {
      const d = distance(dog.pos, spot);
      const body = dog.posture === 'sit' ? SIT_REACH_M : radiusOf(id);
      if (d > IN_BED_M && d < HOME.bedReach + body - 0.02) found.push(`dog ${world.order.indexOf(id) + 1} ${dog.posture} ${d.toFixed(2)} m from a bed`);
    }
  }
  return found;
}

/**
 * Settled with its back to the room: within 90 degrees of facing the window wall. Whatever it is
 * doing (watching another dog included, which it does by turning its head), a sitting or lying
 * dog's body faces the room. A dog being petted stays as it is until the stroke ends.
 */
function backToTheRoom(world: World): string[] {
  return world.order.flatMap((id) => {
    const dog = (world as SimWorld).dogs[id];
    if (!dog || dog.posture === 'stand' || dog.posturePhase !== 'hold' || dog.petting) return [];
    const routine = dog.mind.routine;
    return facesBackWall(dog.heading) ? [`dog ${world.order.indexOf(id) + 1} ${dog.posture} in ${routine.kind} at ${dog.pos.x.toFixed(2)}, ${dog.pos.z.toFixed(2)}`] : [];
  });
}

/** Only an intentional rest on this pad permits stepping inside its rim. */
const restsIn = (routine: Routine, bed: { x: number; z: number }, bedsInTurn: boolean): boolean =>
  routine.kind === 'rest' && (routine.posture === 'nap' || (bedsInTurn && routine.posture === 'lie')) && routine.goal !== null && distance(routine.goal, bed) < 0.05;

describe.each([false, true])('where dogs rest with beds in turn set to %s', (bedsInTurn) => {
  it('never settles with its back to the room, the real dogs and the fake ones alike', () => {
    for (const { name, ctx, roster } of homes(bedsInTurn)) {
      const found = new Set<string>();
      let settled = 0;
      const runs: [number, boolean][] = [[11, false], [12, false], [13, false], [14, true], [15, true], [16, true]];
      for (const [seed, played] of runs) {
        const world = createWorld(ctx, { seed, roster });
        runFor(world, ctx, 300, played ? randomPlay(seed, roster) : () => [], (_prev, next) => {
          for (const line of backToTheRoom(next)) found.add(line);
          for (const id of next.order) if (next.dogs[id]?.posture !== 'stand') settled++;
        });
      }
      expect(settled, name).toBeGreaterThan(0);
      expect([...found], name).toEqual([]);
    }
  }, 60_000);

  it('a dog never sits or lies across a bed rim, with or without a player about', () => {
    expect(BEDS.length).toBeGreaterThan(0);
    for (const { name, ctx, roster } of homes(bedsInTurn)) {
      const radiusOf = (id: string): number => ctx.packs.get(id)?.radius ?? 0.2;
      const across = new Set<string>();
      let rested = 0;
      const runs: [number, number, boolean][] = [[1, 150, true], [2, 150, true], [3, 150, true], [4, 150, true], [5, 300, false], [6, 300, false]];
      for (const [seed, seconds, played] of runs) {
        const world = createWorld(ctx, { seed, roster });
        runFor(world, ctx, seconds, played ? randomPlay(seed, roster) : () => [], (_prev, next) => {
          for (const line of restingAcrossARim(next, radiusOf)) across.add(line);
          for (const id of next.order) if (next.dogs[id]?.posture !== 'stand') rested++;
        });
      }
      expect(rested, name).toBeGreaterThan(0);
      expect([...across], name).toEqual([]);
    }
  });

  it('steps inside a rim only on the way to rest on that pad', () => {
    for (const { name, ctx, roster } of homes(bedsInTurn)) {
      const radiusOf = (id: string): number => ctx.packs.get(id)?.radius ?? 0.2;
      const steppedIn = new Set<string>();
      let passedClose = 0;
      for (const [seed, played] of [[31, true], [32, true], [33, false], [34, false]] as const) {
        const inside = new Set<string>();
        runFor(createWorld(ctx, { seed, roster }), ctx, 240, played ? randomPlay(seed, roster) : () => [], (_prev, next) => {
          for (const id of next.order) {
            const dog = next.dogs[id] as SimDog;
            for (const { id: bed, spot } of BEDS) {
              const d = distance(dog.pos, spot);
              const key = `${id}@${bed}`;
              if (d < HOME.bedReach + radiusOf(id) + 0.1) passedClose++;
              if (d >= HOME.bedReach + radiusOf(id) - 0.01) {
                inside.delete(key);
                continue;
              }
              // Stepping in: allowed only on the way to rest in this very bed; once in, it may stay
              // and step out again the way it came.
              if (!inside.has(key) && !restsIn(dog.mind.routine, spot, bedsInTurn)) steppedIn.add(`${name}: dog ${next.order.indexOf(id) + 1} ${d.toFixed(2)} m from ${bed} in ${dog.mind.routine.kind}`);
              inside.add(key);
            }
          }
        });
      }
      expect(passedClose, `${name}: dogs pass near the beds`).toBeGreaterThan(0);
      expect([...steppedIn], name).toEqual([]);
    }
  });

  it('a dog whose nap spot is a bed steps in from the room, naps on its pad facing the room, and steps out when called', () => {
    for (const bed of ['bed-1', 'bed-2'] as const) {
      const pack = fakePack('a', 'steady', { preferences: { ...fakePack('a').preferences, napSpot: bed } });
      const ctx = fakeContext([pack], bedsInTurn ? { features: { 'rest.beds': 'beds-in-turn' } } : {});
      const spot = ctx.layout.spots[bed];
      assert.isDefined(spot);
      const start = createWorld(ctx, { seed: 4, roster: ['a'] });
      const sleepy = start.dogs.a as SimDog;
      const world: World = { ...start, dogs: { a: { ...sleepy, wants: { ...sleepy.wants, rest: 0.9 } } } };
      let napAt: SimDog | null = null;
      let fastest = 0;
      const step = (prev: World, next: World): void => {
        fastest = Math.max(fastest, distance((prev.dogs.a as SimDog).pos, (next.dogs.a as SimDog).pos) / SIM_DT);
        const dog = next.dogs.a as SimDog;
        if (!napAt && dog.posture === 'nap' && dog.posturePhase === 'hold') napAt = dog;
      };
      const up = runFor(world, ctx, 40, () => [], step);
      expect(napAt, bed).not.toBeNull();
      const napped = napAt as unknown as SimDog;
      expect(distance(napped.pos, spot), bed).toBeLessThan(0.06);
      expect(perchHeightAt(ctx.layout, napped.pos), bed).toBeGreaterThan(0.04);
      expect(facesBackWall(napped.heading), bed).toBe(false);

      let called = false;
      const down = runFor(up.world, ctx, 15, () => (called ? [] : ((called = true), [{ kind: 'call', dog: 'a' }])), step);
      expect(down.events.filter((e) => e.kind === 'greet'), bed).toHaveLength(1);
      expect(fastest, bed).toBeLessThanOrEqual(pack.walkSpeed * 1.9 + 1e-6);
    }
  });
});
