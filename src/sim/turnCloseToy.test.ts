/**
 * A dog standing still with a toy lying close by turns round all the same (the owner, 2026-12-25): it no longer
 * stands with its back to the player because the turn would bring a paw over the toy. What it could do before
 * still comes first: another way round, a small step for room, or nosing the toy aside.
 */
import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { clearance, footprint, pawsOf } from './footprint';
import { angleDelta, forwardOf, headingTo } from './math';
import { viewerPoint } from './plan';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_HZ, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const roster = DOG_PACKS.map((p) => p.id);
const ctx = fakeContext(DOG_PACKS);
const DEG = Math.PI / 180;
const TOYS = Object.keys(TOY_SIZE_M) as readonly ToyId[];
const ELSEWHERE = [{ x: 0.7, z: 0.9 }, { x: 0, z: 0.95 }, { x: -0.7, z: 0.9 }];
/** The middle of the rug, and right by the bed, where the furniture leaves no step for room. */
const SPOTS = { rug: { x: 0.05, z: 0.1 }, bed: { x: 0.51, z: -0.14 } } as const;

const dogOf = (w: World, id: string): SimDog => w.dogs[id] as SimDog;
/** How far off facing the viewer a dog stands, either way. */
const offViewer = (d: SimDog): number => Math.abs(angleDelta(headingTo(d.pos, viewerPoint(ctx.layout)), d.heading)) / DEG;

/** `pack` standing `off` degrees from the viewer with nothing to do, toys lying at (ahead, to its left) of it, everyone else across the room. */
function standing(pack: DogPack, at: Vec2, off: number, toys: readonly (readonly [number, number])[], routine: object = { kind: 'idle', until: 30 }): World {
  const base = createWorld(ctx, { seed: 3, roster }), others = roster.filter((id) => id !== pack.id);
  const heading = angleDelta(0, headingTo(at, viewerPoint(ctx.layout)) + off * DEG), f = forwardOf(heading);
  const dogs = Object.fromEntries(roster.map((id) => {
    const d = dogOf(base, id), mind = { ...d.mind, greeted: true }, wants = { ...d.wants, snack: 0, drink: 0 };
    return [id, (id === pack.id ? { ...d, pos: at, heading, wants, mind: { ...mind, routine } } : { ...d, pos: ELSEWHERE[others.indexOf(id)]!, wants, mind }) as SimDog];
  }));
  const lying = Object.fromEntries(toys.map(([ahead, left], i) => [TOYS[i]!, { pos: { x: at.x + f.x * ahead + f.z * left, z: at.z + f.z * ahead - f.x * left }, heldBy: null, inFlight: null }]));
  return { ...base, dogs, toys: lying };
}

/** The longest unbroken time it stands still further than 110 degrees from the viewer, in `seconds`. */
function longestAway(start: World, id: string, seconds: number): number {
  let w = start, spell = 0, longest = 0;
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    w = stepWorld(w, [], ctx);
    const d = dogOf(w, id);
    spell = d.posture === 'stand' && d.speed < 0.02 && offViewer(d) > 110 ? spell + 1 / SIM_HZ : 0;
    longest = Math.max(longest, spell);
  }
  return longest;
}

describe('a turn on the spot with a toy close by', () => {
  const scenes = DOG_PACKS.flatMap((pack) => (['rug', 'bed'] as const).map((where) => [where, pack] as const));

  it.each(scenes)('never leaves it with its back to the viewer for more than 3.5 s (by the %s)', (where, pack) => {
    for (const off of [120, 141, 165, -120, -141, -165]) for (const side of [0.18, 0.22, 0.24]) {
      const one = longestAway(standing(pack, SPOTS[where], off, [[0, Math.sign(off) * side]]), pack.id, 12);
      expect(one, `one toy, ${off} degrees off, ${side} m aside`).toBeLessThanOrEqual(3.5);
      const two = longestAway(standing(pack, SPOTS[where], off, [[0, side], [-0.02, -side]]), pack.id, 12);
      expect(two, `a toy on each side, ${off} degrees off, ${side} m aside`).toBeLessThanOrEqual(3.5);
    }
  });

  it.each(DOG_PACKS.map((p) => [p] as const))('is not followed by a rest on top of a toy', (pack) => {
    for (const posture of ['sit', 'lie'] as const) for (const off of [141, -141]) for (const back of [0.12, 0.18]) {
      let w = standing(pack, SPOTS.rug, off, [[0, back], [0, -back]], { kind: 'rest', posture, goal: null, facing: null, hold: 8, settledAt: null, until: 40 });
      for (let i = 0; i < 12 * SIM_HZ; i++) {
        w = stepWorld(w, [], ctx);
        const d = dogOf(w, pack.id);
        if (d.posture === 'stand' || d.mind.routine.kind !== 'rest') continue;
        for (const key of TOYS) {
          const t = w.toys[key];
          if (!t || t.heldBy !== null || t.inFlight) continue;
          const room = clearance({ pos: d.pos, heading: d.heading, footprint: pawsOf(footprint(pack, false)) }, { pos: t.pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: TOY_SIZE_M[key] } });
          expect(room, `${posture}, ${off} degrees off, toys ${back} m aside, ${(i / SIM_HZ).toFixed(1)} s`).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it.runIf(roster.length > 1).each(DOG_PACKS.map((p) => [p] as const))('brings it no nearer to another dog than with no toy there', (pack) => {
    const other = roster.find((id) => id !== pack.id)!, body = (w: World, id: string) => ({ pos: dogOf(w, id).pos, heading: dogOf(w, id).heading, footprint: footprint(ctx.packs.get(id)!, false) });
    const nearest = (off: number, ahead: number, toys: readonly (readonly [number, number])[]): number => {
      const start = standing(pack, SPOTS.rug, off, toys), me = dogOf(start, pack.id), f = forwardOf(me.heading);
      let w: World = { ...start, dogs: { ...start.dogs, [other]: { ...dogOf(start, other), pos: { x: me.pos.x + f.x * ahead, z: me.pos.z + f.z * ahead }, heading: me.heading + Math.PI / 2 } as SimDog } }, least = Infinity;
      for (let i = 0; i < 8 * SIM_HZ; i++) {
        w = stepWorld(w, [], ctx);
        least = Math.min(least, clearance(body(w, pack.id), body(w, other)));
      }
      return least;
    };
    for (const off of [141, -141]) for (const ahead of [0.38, 0.44]) {
      expect(nearest(off, ahead, [[0, 0.2], [0, -0.2]]), `${off} degrees off, ${ahead} m ahead`).toBeGreaterThanOrEqual(Math.min(0, nearest(off, ahead, [])) - 0.005);
    }
  });
});
