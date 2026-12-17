import { describe, expect, it } from 'vitest';
import { devPacks, DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { fitCloseCamera, projectToScreen } from '../scenes/home/camera';
import { HOME } from '../scenes/home/layout';
import { footprint, type Placed } from './footprint';
import { distance, headingTo } from './math';
import { reachablePoint } from './navigation';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import {
  clearToss, FLIGHT_HALF_WIDTH_M, flightBodies, inMiddleOfView, inView, landingSpots, MIN_TOSS_M, ON_SCREEN_SHIFT_M, PATH_CLEAR_M, pathClearance,
  tossPath, type TossPath,
} from './tossPath';
import type { Intent, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

const FAKE_PACKS: readonly DogPack[] = [fakePack('a', 'picky'), fakePack('b', 'food-lover', { radius: 0.24 })];
const PACK_SETS: Record<string, readonly DogPack[]> = { 'the real packs': DOG_PACKS, 'fake packs': FAKE_PACKS };
const widest = (packs: readonly DogPack[]): number => Math.max(...packs.map((p) => p.radius));

const bodiesOf = (w: World, packs: readonly DogPack[]): Placed[] => w.order.map((id) => {
  const dog = w.dogs[id] as SimDog;
  const pack = packs.find((p) => p.id === id) as DogPack;
  return { pos: dog.pos, heading: dog.heading, footprint: footprint(pack, dog.holding !== null) };
});

const placed = (w: World, id: string, pos: Vec2, heading: number): World =>
  ({ ...w, dogs: { ...w.dogs, [id]: { ...(w.dogs[id] as SimDog), pos, heading, speed: 0 } } });

const STANDING = { x: -0.1, z: -0.45 };

/**
 * The scene from the audit: one dog at the food bowl having its meal, the other (the larger one)
 * standing just behind it near the toy basket, facing the player, and the toss asked to land on the
 * far side of that standing dog.
 */
function bowlScene(packs: readonly DogPack[]): { w: World; requested: Vec2 } {
  const ctx = fakeContext(packs);
  const [small, large] = [...packs].sort((p, q) => p.radius - q.radius) as [DogPack, DogPack];
  let w = createWorld(ctx, { seed: 1, roster: packs.map((p) => p.id) });
  const bowl = HOME.spots['food-bowl'];
  w = placed(w, small.id, { x: bowl.x + 0.36, z: bowl.z }, -Math.PI / 2);
  w = placed(w, large.id, STANDING, headingTo(STANDING, HOME.player));
  return { w, requested: { x: -0.16, z: -0.78 } };
}

interface Wanted {
  /** Landing in plain view. */
  readonly view?: boolean;
  /** Leaving from within ON_SCREEN_SHIFT_M of the player's place and landing in the middle of the view (or on the asked-for spot). */
  readonly near?: boolean;
}

/**
 * A plain search, written apart from tossPath's own candidate lists, over every 10 cm along the front
 * of the room and every walkable point of a 10 cm grid over the floor at least MIN_TOSS_M in from the
 * front: whether any clear toss (with what is `wanted`) exists at all.
 */
function clearTossExists(requested: Vec2, radius: number, bodies: readonly Placed[], wanted: Wanted = {}): boolean {
  const { floor, player } = HOME;
  const asked = reachablePoint(requested, radius, HOME);
  const spots: Vec2[] = [asked];
  for (let z = floor.minZ; z <= floor.maxZ + 1e-9; z += 0.1) {
    for (let x = floor.minX; x <= floor.maxX + 1e-9; x += 0.1) {
      const p = reachablePoint({ x, z }, radius, HOME);
      if (p.z <= player.z - MIN_TOSS_M + 1e-9) spots.push(p);
    }
  }
  const origins: Vec2[] = [];
  for (let k = -30; k <= 30; k++) {
    const x = player.x + k * 0.1;
    if (x >= floor.minX - 1e-9 && x <= floor.maxX + 1e-9) origins.push({ x, z: player.z });
  }
  return origins.some((from) => spots.some((to) =>
    distance(from, to) >= Math.min(MIN_TOSS_M, distance(from, asked))
    && clearToss(from, to, bodies)
    && (!wanted.view || inView(to, HOME, bodies))
    && (!wanted.near || (distance(from, player) <= ON_SCREEN_SHIFT_M + 1e-9 && (to === asked || inMiddleOfView(to, HOME))))));
}

/** Checks one chosen toss against everything a toss promises, given the dogs' `bodies` and what was asked for. */
function expectFairToss(path: TossPath | null, requested: Vec2, radius: number, bodies: readonly Placed[]): void {
  if (!path) {
    expect(clearTossExists(requested, radius, bodies), 'a clear toss was passed over').toBe(false);
    return;
  }
  expect(pathClearance(path.from, path.to, bodies)).toBeGreaterThanOrEqual(PATH_CLEAR_M);
  // Never out of sight behind a dog while a clear spot in view exists.
  if (!inView(path.to, HOME, bodies)) expect(clearTossExists(requested, radius, bodies, { view: true }), 'a clear spot in view was passed over').toBe(false);
  // Never from far along the front, or aside, while a clear toss in view nearer the middle exists.
  const asked = reachablePoint(requested, radius, HOME);
  const near = distance(path.from, HOME.player) <= ON_SCREEN_SHIFT_M + 1e-9 && (path.to === asked || inMiddleOfView(path.to, HOME));
  if (!near) expect(clearTossExists(requested, radius, bodies, { view: true, near: true }), 'a clear toss nearer the middle was passed over').toBe(false);
}

describe('where a toss lands', () => {
  for (const [name, packs] of Object.entries(PACK_SETS)) {
    describe(name, () => {
      it('the scene from the audit puts a dog across the asked-for line', () => {
        const { w, requested } = bowlScene(packs);
        expect(pathClearance(HOME.player, reachablePoint(requested, widest(packs), HOME), bodiesOf(w, packs))).toBeLessThan(0);
      });

      it('moves a toss aimed past a standing dog to clear floor in view, in front of the dogs', () => {
        const { w, requested } = bowlScene(packs);
        const bodies = bodiesOf(w, packs);
        const next = stepWorld(w, [{ kind: 'toss-toy', toy: 'macaron', to: requested }], fakeContext(packs));
        const f = next.toys.macaron?.inFlight;
        expect(f).toBeTruthy();
        if (!f) return;
        expect(pathClearance(f.from, f.to, bodies)).toBeGreaterThanOrEqual(PATH_CLEAR_M);
        expect(inView(f.to, HOME, bodies)).toBe(true);
        expect(distance(f.to, HOME.player)).toBeLessThan(distance(STANDING, HOME.player));
        expect(next.events.some((e) => e.kind === 'cue' && e.cue === 'squeak')).toBe(true);
      });

      it('keeps the asked-for spot when the way there is already clear', () => {
        const { w } = bowlScene(packs);
        const asked = reachablePoint({ x: 0.8, z: 0.2 }, widest(packs), HOME);
        expect(clearToss(HOME.player, asked, bodiesOf(w, packs))).toBe(true);
        const next = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.8, z: 0.2 } }], fakeContext(packs));
        expect(next.toys.ball?.inFlight?.from).toEqual(HOME.player);
        expect(next.toys.ball?.inFlight?.to).toEqual(asked);
      });

      /** Every dog sitting at the player's feet, where it waits after bringing a toy back, facing the player. */
      const atFeet = (dogs: readonly DogPack[]): World => {
        const ctx = fakeContext(dogs);
        let w = createWorld(ctx, { seed: 4, roster: dogs.map((p) => p.id) });
        dogs.forEach((pack, i) => {
          const at = reachablePoint({ x: HOME.player.x + (i - (dogs.length - 1) / 2) * 0.5, z: HOME.player.z - 0.34 }, pack.radius, HOME);
          w = placed(w, pack.id, at, headingTo(at, HOME.player));
        });
        return w;
      };

      it('tosses again past a dog that brought the toy back and sits at the player\'s feet, landing in view', () => {
        for (const pack of packs) {
          const w = atFeet([pack]);
          const bodies = bodiesOf(w, [pack]);
          expect(clearToss(HOME.player, reachablePoint({ x: 0, z: -0.3 }, pack.radius, HOME), bodies)).toBe(false);
          const f = stepWorld(w, [{ kind: 'toss-toy', toy: 'rope', to: { x: 0, z: -0.3 } }], fakeContext([pack])).toys.rope?.inFlight;
          expect(f).toBeTruthy();
          if (!f) return;
          expect(pathClearance(f.from, f.to, bodies)).toBeGreaterThanOrEqual(PATH_CLEAR_M);
          expect(inView(f.to, HOME, bodies)).toBe(true);
          // A step aside is enough: the toss still starts on screen.
          expect(distance(f.from, HOME.player)).toBeLessThanOrEqual(ON_SCREEN_SHIFT_M + 1e-9);
        }
      });

      it('still tosses, from a little way along the front, when every dog sits at the player\'s feet', () => {
        const w = atFeet(packs);
        const bodies = bodiesOf(w, packs);
        const f = stepWorld(w, [{ kind: 'toss-toy', toy: 'rope', to: { x: 0, z: -0.3 } }], fakeContext(packs)).toys.rope?.inFlight;
        expect(f).toBeTruthy();
        if (!f) return;
        expect(f.from.x).not.toBe(HOME.player.x);
        expect(pathClearance(f.from, f.to, bodies)).toBeGreaterThanOrEqual(PATH_CLEAR_M);
        // Out of sight, or from far along the front, only when nothing better is clear.
        expectFairToss(f, { x: 0, z: -0.3 }, widest(packs), bodies);
      });

      it('keeps every toss line clear of every dog over many seeded scenes', () => {
        const radius = widest(packs);
        let s = 12345, tossed = 0, moved = 0, hidden = 0;
        const draw = (): number => {
          const [u, next] = nextRandom(s);
          s = next;
          return u;
        };
        const { floor } = HOME;
        for (let scene = 0; scene < 400; scene++) {
          const bodies: Placed[] = packs.map((pack) => ({
            pos: reachablePoint({ x: floor.minX + draw() * (floor.maxX - floor.minX), z: floor.minZ + draw() * (floor.maxZ - floor.minZ) }, pack.radius, HOME),
            heading: draw() * Math.PI * 2,
            footprint: footprint(pack, draw() < 0.2),
          }));
          // Where the shell aims the player's tosses: the middle of the room, in view.
          const requested = { x: floor.minX * 0.6 + (floor.maxX - floor.minX) * 0.6 * draw(), z: floor.minZ * 0.5 + (0.3 - floor.minZ * 0.5) * draw() };
          const path = tossPath(requested, radius, HOME, bodies);
          expectFairToss(path, requested, radius, bodies);
          if (!path) continue;
          tossed++;
          if (!inView(path.to, HOME, bodies)) hidden++;
          const asked = reachablePoint(requested, radius, HOME);
          if (path.to.x !== asked.x || path.to.z !== asked.z) moved++;
        }
        // Nearly every scene has a clear toss in view, and a good share needed a new landing spot.
        expect(tossed).toBeGreaterThan(390);
        expect(moved).toBeGreaterThan(40);
        expect(hidden).toBeLessThan(20);
      });

      it('tosses past two dogs lying side-on across the front of the room', () => {
        const [first, second] = packs as [DogPack, DogPack];
        for (const z of [0.3, 0.45]) {
          for (const facing of [1, -1]) {
            const bodies: Placed[] = [
              { pos: { x: -0.45, z }, heading: (facing * Math.PI) / 2, footprint: footprint(first, false) },
              { pos: { x: 0.45, z }, heading: (-facing * Math.PI) / 2, footprint: footprint(second, false) },
            ];
            const path = tossPath({ x: 0, z: -0.3 }, widest(packs), HOME, bodies);
            expect(path, `z ${z}, facing ${facing}`).not.toBeNull();
            expectFairToss(path, { x: 0, z: -0.3 }, widest(packs), bodies);
          }
        }
      });

      it('chooses the same toss every time for the same scene', () => {
        const { w, requested } = bowlScene(packs);
        const bodies = bodiesOf(w, packs);
        expect(tossPath(requested, widest(packs), HOME, bodies)).toEqual(tossPath(requested, widest(packs), HOME, bodies));
      });
    });
  }
});

describe('where a toss may leave from and land', () => {
  it('within ON_SCREEN_SHIFT_M of the player\'s place, a toss starts on screen in the close framing on a portrait phone', () => {
    for (const aspect of [0.42, 0.46, 0.5, 0.56]) {
      const fit = fitCloseCamera(aspect, HOME);
      for (const side of [-1, 1]) {
        const at = projectToScreen(fit, aspect, { x: HOME.player.x + side * ON_SCREEN_SHIFT_M, y: 0, z: HOME.player.z });
        expect(at.x, `aspect ${aspect}`).toBeGreaterThan(0);
        expect(at.x, `aspect ${aspect}`).toBeLessThan(1);
      }
    }
  });

  it('lands only on walkable floor at least MIN_TOSS_M into the room, each spot listed once and worked out once', () => {
    for (const radius of [0.18, 0.22]) {
      const spots = landingSpots(HOME, radius);
      expect(landingSpots(HOME, radius)).toBe(spots);
      expect(new Set(spots.map((p) => `${p.x},${p.z}`)).size).toBe(spots.length);
      for (const p of spots) {
        expect(reachablePoint(p, radius, HOME)).toEqual(p);
        expect(p.z).toBeLessThanOrEqual(HOME.player.z - MIN_TOSS_M + 1e-9);
      }
      expect(spots.length).toBeGreaterThan(40);
    }
  });
});

describe('three dogs at home', () => {
  const packs = devPacks();
  const radius = widest(packs);

  it('nearly every toss in busy play happens, each clear of every dog, and one that does not had no clear line at all', () => {
    const ctx = fakeContext(packs);
    const roster = packs.map((p) => p.id);
    let asked = 0, waited = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let w = createWorld(ctx, { seed, roster });
      let s = seed * 7919;
      const draw = (): number => {
        const [u, next] = nextRandom(s);
        s = next;
        return u;
      };
      const { floor } = HOME;
      for (let step = 0; step < 60 * 60; step++) {
        const u = draw();
        const intents: Intent[] = [];
        if (u < 0.008) {
          // Where the shell aims the player's tosses (game.ts tossTarget).
          const requested = { x: floor.minX * 0.6 + (floor.maxX - floor.minX) * 0.6 * draw(), z: floor.minZ * 0.5 + (0.3 - floor.minZ * 0.5) * draw() };
          const toy = TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId;
          intents.push({ kind: 'toss-toy', toy, to: requested });
          if (!w.toys[toy]?.heldBy) {
            asked++;
            const bodies = bodiesOf(w, packs);
            const path = tossPath(requested, radius, HOME, bodies);
            expectFairToss(path, requested, radius, bodies);
            const next = stepWorld(w, intents, ctx);
            const f = next.toys[toy]?.inFlight;
            if (path) expect(f && f.startedAt === next.t ? { from: f.from, to: f.to } : null).toEqual(path);
            else {
              waited++;
              expect(f?.startedAt === next.t).toBe(false);
            }
            w = next;
            continue;
          }
        } else if (u < 0.01) intents.push({ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string });
        else if (u < 0.0104) intents.push({ kind: 'serve-food', food: 'kibble' });
        w = stepWorld(w, intents, ctx);
      }
    }
    expect(asked).toBeGreaterThan(150);
    expect(waited / asked).toBeLessThan(0.05);
  });
});

/** The least free floor between a toy in the air and any dog's body at this step (Infinity when none flies). */
function flightGap(w: World, packs: readonly DogPack[]): number {
  let least = Infinity;
  for (const toy of TOY_IDS) {
    const t = w.toys[toy];
    if (t?.inFlight) least = Math.min(least, pathClearance(t.pos, t.pos, bodiesOf(w, packs)));
  }
  return least;
}

/** Busy play: a toss about every second and a half, with calls and meals between, so dogs cross the room during flights. */
function busyPlay(seed: number, roster: readonly string[]): (w: World) => readonly Intent[] {
  let s = seed >>> 0 || 1;
  const draw = (): number => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
  return () => {
    const u = draw();
    if (u < 0.011) return [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 3 - 1.5, z: draw() * 2.4 - 1.3 } }];
    if (u < 0.014) return [{ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string }];
    if (u < 0.0145) return [{ kind: 'serve-food', food: 'kibble' }];
    return [];
  };
}

describe('a toy in the air', () => {
  for (const [name, packs] of Object.entries(PACK_SETS)) {
    it(`keeps clear of every dog, even ones moving during the flight (${name})`, () => {
      const ctx = fakeContext(packs);
      const roster = packs.map((p) => p.id);
      let flightSteps = 0, launches = 0;
      for (let seed = 1; seed <= 8; seed++) {
        let w = createWorld(ctx, { seed, roster });
        const intents = busyPlay(seed * 977, roster);
        for (let step = 0; step < 40 * 60; step++) {
          const next = stepWorld(w, intents(w), ctx);
          for (const toy of TOY_IDS) {
            const f = next.toys[toy]?.inFlight;
            // At launch the whole line is clear of the dogs as they stood when it left.
            if (f && f.startedAt === next.t) {
              launches++;
              expect(pathClearance(f.from, f.to, bodiesOf(w, packs))).toBeGreaterThanOrEqual(PATH_CLEAR_M);
            }
          }
          const gap = flightGap(next, packs);
          if (gap < Infinity) {
            flightSteps++;
            expect(gap, `seed ${seed}, t ${next.t.toFixed(2)}`).toBeGreaterThanOrEqual(FLIGHT_HALF_WIDTH_M);
          }
          w = next;
        }
      }
      expect(launches).toBeGreaterThan(20);
      expect(flightSteps).toBeGreaterThan(500);
    });
  }

  it('is a body on the floor from where it is now to where it lands', () => {
    const [body] = flightBodies({ ball: { pos: { x: 0, z: 0.9 }, heldBy: null, inFlight: { from: { x: 0, z: 0.9 }, to: { x: 0, z: -0.1 }, startedAt: 0, duration: 0.7 } } });
    expect(body?.footprint.front).toBeCloseTo(1);
    expect(body?.footprint.halfWidth).toBe(FLIGHT_HALF_WIDTH_M);
    expect(flightBodies({ ball: { pos: { x: 0, z: 0 }, heldBy: null, inFlight: null } })).toEqual([]);
  });
});
