/**
 * The places dogs take beside the player (a sit or a beg in front, a paws-up lean, a lap, a nap
 * pressed against them) keep clear of the bowls' and the toys' places and of each other, for every
 * roster size the home is played with, so a dog resting by the player never stands in the way of
 * another's meal or toy, and two dogs there never crowd each other.
 */
import { describe, expect, it } from 'vitest';
import { devPacks } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { HOME } from '../scenes/home/layout';
import { comfortRadius } from './brain';
import { distance } from './math';
import { mealPoint, reachablePoint, standOff } from './navigation';
import { besidePlayer, playerSlot, type PlanEnv } from './plan';
import { fakeContext } from './testing';
import type { Vec2 } from './types';
import { createWorld } from './world';

/** A small gap between two bodies, so they never touch. */
const GAP = 0.02;
const PACKS = devPacks();
const rosters: readonly (readonly DogPack[])[] = [1, 2, 3].flatMap((n) => (PACKS.length >= n ? [PACKS.slice(0, n)] : []));

interface Place { readonly pack: DogPack; readonly kind: 'in front' | 'beside'; readonly at: Vec2 }

function placesFor(roster: readonly DogPack[]): Place[] {
  return roster.flatMap((pack, index) => {
    const env = { layout: HOME, pack, index, count: roster.length } as unknown as PlanEnv;
    return [
      { pack, kind: 'in front' as const, at: playerSlot(env) },
      { pack, kind: 'beside' as const, at: besidePlayer(HOME, pack, index, roster.length) },
    ];
  });
}

describe('the places beside the player', () => {
  it.each(rosters.map((r) => [r.length, r] as const))('with %i at home, every place can be walked to', (_, roster) => {
    for (const place of placesFor(roster)) {
      expect(distance(reachablePoint(place.at, place.pack.radius, HOME), place.at), `${place.kind}, dog ${roster.indexOf(place.pack) + 1}`).toBeLessThan(1e-6);
    }
  });

  it.each(rosters.map((r) => [r.length, r] as const))('with %i at home, two dogs beside the player never crowd each other', (_, roster) => {
    const beside = placesFor(roster).filter((p) => p.kind === 'beside');
    for (const a of beside) {
      for (const b of beside) {
        if (a === b) continue;
        const d = distance(a.at, b.at);
        expect(d, `dogs ${roster.indexOf(a.pack) + 1} and ${roster.indexOf(b.pack) + 1}`).toBeGreaterThanOrEqual(a.pack.radius + b.pack.radius + GAP);
        expect(d, `dogs ${roster.indexOf(a.pack) + 1} and ${roster.indexOf(b.pack) + 1}`).toBeGreaterThanOrEqual(Math.max(comfortRadius(a.pack), comfortRadius(b.pack)));
      }
    }
  });

  it.each(rosters.map((r) => [r.length, r] as const))('with %i at home, a dog by the player never stands where another eats or drinks', (_, roster) => {
    const places = placesFor(roster);
    for (const eater of roster) {
      for (const bowl of ['food-bowl', 'water-bowl'] as const) {
        // A pack with a meal fit eats from its meal pose, gliding in from the ordinary stand-off.
        const approach = standOff(HOME, HOME.spots[bowl], eater.radius, HOME.player);
        const stands = eater.meal ? [approach, mealPoint(HOME, HOME.spots[bowl], eater.meal.reachM, HOME.player)] : [approach];
        for (const stand of stands) {
          for (const place of places) {
            if (place.pack === eater) continue;
            expect(distance(stand, place.at), `dog ${roster.indexOf(eater) + 1} at the ${bowl}, dog ${roster.indexOf(place.pack) + 1} ${place.kind}`)
              .toBeGreaterThanOrEqual(eater.radius + place.pack.radius + GAP);
          }
        }
      }
    }
  });

  it.each(rosters.map((r) => [r.length, r] as const))('with %i at home, the toys lying out at the start are clear of every place by the player', (_, roster) => {
    const world = createWorld(fakeContext(roster), { seed: 1, roster: roster.map((p) => p.id) });
    for (const [toy, state] of Object.entries(world.toys)) {
      for (const place of placesFor(roster)) {
        expect(distance(state!.pos, place.at), `${toy}, dog ${roster.indexOf(place.pack) + 1} ${place.kind}`).toBeGreaterThanOrEqual(place.pack.radius + 0.06);
      }
    }
  });
});
