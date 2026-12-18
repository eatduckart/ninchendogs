import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { closestPair, footprint, gripReach, noseTip, spine } from './footprint';
import { distance, forwardOf, headingTo } from './math';
import { nextRandom } from './rng';
import type { Routine, SimDog } from './state';
import { fakeContext, randomPlay } from './testing';
import type { Intent, LookTarget, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * Two dogs never pass into each other as they are drawn. The footprints (footprint.ts) end at the
 * nose, but the head as drawn reaches past that (measured on the shipped models in the toss audit's
 * frames: about 3 cm standing, walking or trotting, up to 6 cm mid-stride; about 5 cm setting a toy
 * down, picking one up or looking round; up to 10 cm sniffing) and is wider than the muzzle there.
 * Here each dog's head is that: a capsule HEAD_R round, from behind the carry grip out to the nose as
 * drawn, and it must keep clear of the other dog's head and body.
 */
const HEAD_R = 0.05;
/** How far the drawn nose reaches past the footprint's nose, by what the dog is showing. */
const REACH: Readonly<Record<string, number>> = { sniff: 0.1, drop: 0.05, pickup: 0.05, look_around: 0.05, eat: 0.05, drink: 0.05, chew: 0.05 };
const DEFAULT_REACH = 0.06;

interface Capsule { readonly a: Vec2; readonly b: Vec2; readonly r: number }

/** The dog's head as drawn: from just behind its carry grip to its nose, HEAD_R round. */
function headOf(dog: SimDog, pack: DogPack): Capsule {
  const f = forwardOf(dog.heading);
  const nose = noseTip(dog.pos, dog.heading, footprint(pack, dog.holding !== null));
  const reach = REACH[dog.action] ?? DEFAULT_REACH;
  const tip = { x: nose.x + f.x * (reach - HEAD_R), z: nose.z + f.z * (reach - HEAD_R) };
  const back = gripReach(pack) - 0.08;
  return { a: { x: dog.pos.x + f.x * back, z: dog.pos.z + f.z * back }, b: tip, r: HEAD_R };
}

/** Its body: the footprint capsule. */
function bodyOf(dog: SimDog, pack: DogPack): Capsule {
  const fp = footprint(pack, dog.holding !== null);
  const [a, b] = spine(dog.pos, dog.heading, fp);
  return { a, b, r: fp.halfWidth };
}

const gap = (p: Capsule, q: Capsule): number => closestPair(p.a, p.b, q.a, q.b).distance - p.r - q.r;

/** The least free room between one dog's head and the other dog's head or body. */
function headGap(x: SimDog, px: DogPack, y: SimDog, py: DogPack): number {
  const hx = headOf(x, px), hy = headOf(y, py);
  return Math.min(gap(hx, hy), gap(hx, bodyOf(y, py)), gap(hy, bodyOf(x, px)));
}

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

/** Busy toss play: a toss about every second and a half, calls and meals between, so dogs meet over toys. */
function tossPlay(seed: number, roster: readonly string[]): (w: World) => readonly Intent[] {
  const draw = seeded(seed);
  return () => {
    const u = draw();
    if (u < 0.011) return [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 3 - 1.5, z: draw() * 2.4 - 1.3 } }];
    if (u < 0.014) return [{ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string }];
    if (u < 0.0145) return [{ kind: 'serve-food', food: 'kibble' }];
    return [];
  };
}

const packOf = (id: string): DogPack => DOG_PACKS.find((p) => p.id === id) as DogPack;

describe('two dogs as they are drawn', () => {
  it('never put a head into the other dog, in busy toss play and in random play, and never stand nose to nose for long', () => {
    const roster = DOG_PACKS.map((p) => p.id);
    const ctx = fakeContext(DOG_PACKS);
    let least = Infinity, steps = 0, longestNoses = 0;
    for (const [mode, play] of [['toss', tossPlay], ['random', randomPlay]] as const) {
      for (let seed = 1; seed <= 8; seed++) {
        let w = createWorld(ctx, { seed, roster });
        const intents = play(seed * 131, roster);
        let noses = 0;
        for (let step = 0; step < 60 * 90; step++) {
          w = stepWorld(w, intents(w), ctx);
          const [x, y] = roster.map((id) => w.dogs[id] as SimDog) as [SimDog, SimDog];
          const g = headGap(x, packOf(x.id), y, packOf(y.id));
          steps++;
          if (g < least) least = g;
          expect(g, `${mode}, seed ${seed}, t ${w.t.toFixed(2)}`).toBeGreaterThan(0.005);
          // Noses (the footprints' tips) within 12 cm of each other: a meeting at most, never a stand-off.
          const nx = noseTip(x.pos, x.heading, footprint(packOf(x.id), x.holding !== null));
          const ny = noseTip(y.pos, y.heading, footprint(packOf(y.id), y.holding !== null));
          noses = distance(nx, ny) < 0.12 ? noses + 1 : 0;
          longestNoses = Math.max(longestNoses, noses / 60);
        }
      }
    }
    console.info(`least room between a head and the other dog: ${(least * 100).toFixed(1)} cm over ${steps} steps; longest nose to nose ${longestNoses.toFixed(2)} s`);
    expect(steps).toBeGreaterThan(80_000);
    expect(longestNoses).toBeLessThanOrEqual(1);
  }, 60_000);

  /** Two dogs placed as in a scene from the audit, with routines given; the rest of the world as it starts. */
  const scene = (o: {
    readonly a: { readonly id: string; readonly pos: Vec2; readonly heading: number; readonly routine: Routine; readonly holding?: ToyId };
    readonly b: { readonly id: string; readonly pos: Vec2; readonly heading: number; readonly routine: Routine };
    readonly toys: World['toys'];
  }): World => {
    const ctx = fakeContext(DOG_PACKS);
    const w = createWorld(ctx, { seed: 5, roster: DOG_PACKS.map((p) => p.id) });
    const put = (d: typeof o.a | typeof o.b): SimDog => {
      const dog = w.dogs[d.id] as SimDog;
      const holding = 'holding' in d ? d.holding ?? null : null;
      return { ...dog, pos: d.pos, heading: d.heading, speed: 0, holding, mind: { ...dog.mind, routine: d.routine } };
    };
    return { ...w, dogs: { [o.a.id]: put(o.a), [o.b.id]: put(o.b) }, toys: o.toys };
  };

  it('a dog going for a toy lying just past the other dog\'s head never turns its head across that dog\'s face: it tries the toy from the other sides, and lets it be in time', () => {
    // The scene from the audit: one dog has turned to watch the other, which goes for a toy lying past its head.
    for (const [watcher, fetcher] of [[DOG_PACKS[0], DOG_PACKS[1]], [DOG_PACKS[1], DOG_PACKS[0]]] as [DogPack, DogPack][]) {
      const ctx = fakeContext(DOG_PACKS);
      let w = scene({
        a: { id: watcher.id, pos: { x: 0.0, z: 0.25 }, heading: 2.4, routine: { kind: 'watch', target: fetcher.id, until: 30 } },
        b: { id: fetcher.id, pos: { x: 0.45, z: 0.75 }, heading: -2.8, routine: { kind: 'toy', toy: 'purple-chicken', stage: 'chase', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 40 } },
        toys: { 'purple-chicken': { pos: { x: -0.05, z: -0.12 }, heldBy: null, inFlight: null } },
      });
      let least = Infinity, across = 0, leftAt = -1;
      for (let step = 0; step < 60 * 10; step++) {
        w = stepWorld(w, [], ctx);
        const a = w.dogs[watcher.id] as SimDog, b = w.dogs[fetcher.id] as SimDog;
        least = Math.min(least, headGap(a, watcher, b, fetcher));
        // Its head never aims at the toy through the other dog's face (looking at the toy past the other's head while close).
        const look: LookTarget | null = b.lookAt;
        if (look !== null && typeof look === 'object' && 'toy' in look && distance(headOf(a, watcher).b, headOf(b, fetcher).b) < 0.35) {
          const toy = w.toys[look.toy];
          if (toy && Math.abs(headingTo(b.pos, toy.pos) - headingTo(b.pos, a.pos)) < 0.3) across++;
        }
        const r = b.mind.routine;
        if (leftAt < 0 && (r.kind !== 'toy' || r.stage !== 'chase')) leftAt = w.t;
      }
      expect(least, fetcher.id).toBeGreaterThan(0.005);
      expect(across, fetcher.id).toBe(0);
      // It tries the toy from each other side in turn (fetch.ts pickupStand; here the bed's rim, the bowls
      // and the other dog close every way round), then lets it be: picked up, or let be, within the scene.
      expect(leftAt, fetcher.id).toBeGreaterThan(0);
      expect(leftAt, fetcher.id).toBeLessThan(10);
    }
  });

  it('a dog carrying a toy home past another standing in its way sets it down with its head clear of the other dog', () => {
    // The scene from the audit (on main): one dog carries the ball toward its place by the player; the
    // other stands in its way, going for the rope that lies behind the carrier.
    for (const [carrier, other] of [[DOG_PACKS[0], DOG_PACKS[1]], [DOG_PACKS[1], DOG_PACKS[0]]] as [DogPack, DogPack][]) {
      const ctx = fakeContext(DOG_PACKS);
      let w = scene({
        a: { id: carrier.id, pos: { x: 0.1, z: -0.35 }, heading: 0.1, holding: 'ball', routine: { kind: 'toy', toy: 'ball', stage: 'carry', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 40 } },
        b: { id: other.id, pos: { x: 0.18, z: 0.3 }, heading: Math.PI - 0.1, routine: { kind: 'toy', toy: 'rope', stage: 'chase', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 40 } },
        toys: { ball: { pos: { x: 0.1, z: -0.1 }, heldBy: carrier.id, inFlight: null }, rope: { pos: { x: 0.0, z: -0.9 }, heldBy: null, inFlight: null } },
      });
      let least = Infinity;
      for (let step = 0; step < 60 * 12; step++) {
        w = stepWorld(w, [], ctx);
        const a = w.dogs[carrier.id] as SimDog, b = w.dogs[other.id] as SimDog;
        least = Math.min(least, headGap(a, carrier, b, other));
      }
      expect(least, carrier.id).toBeGreaterThan(0.005);
      // The ball is set down somewhere (on the way, or at the player's feet), never inside either dog.
      expect(w.toys.ball?.heldBy ?? null).toBeNull();
    }
  });
});
