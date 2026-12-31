import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction, type DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { clearance, footprint, FOOTPRINT_GAP_M, type Placed } from './footprint';
import { mouthPoint } from './fetch';
import { angleDelta, distance, headingTo } from './math';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import { footprintsAllow } from './navigation';
import { PATH_CLEAR_M, pathClearance, TOY_REACH_M } from './tossPath';
import { besideToy, NUDGE_AHEAD_RAD, NUDGE_MEET_M, NUDGE_S, nudgeFlight, nudgeNoseGap, RESTING_TOY, restingToyBodies } from './toyBodies';
import type { Intent, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

const placedOf = (pack: DogPack, dog: SimDog): Placed => ({ pos: dog.pos, heading: dog.heading, footprint: footprint(pack, dog.holding !== null) });
const toyBody = (pos: Vec2): Placed => ({ pos, heading: 0, footprint: RESTING_TOY });

/** One dog walking from `from` to `goal`, with the ball lying at `ball` and every other toy put away. */
function walkPast(pack: DogPack, from: Vec2, goal: Vec2, ball: Vec2): World {
  const ctx = fakeContext([pack]);
  const w = createWorld(ctx, { seed: 2, roster: [pack.id] });
  const dog = w.dogs[pack.id] as SimDog;
  return {
    ...w,
    toys: { ball: { pos: ball, heldBy: null, inFlight: null } },
    dogs: { [pack.id]: { ...dog, pos: from, heading: Math.PI, mind: { ...dog.mind, routine: { kind: 'wander', goal, then: 'sniff', until: 30 } } } },
  };
}

describe('a toy lying on the floor', () => {
  it.each(DOG_PACKS.map((p, i) => [i + 1, p] as const))('is walked round, never over, by a dog on its way past it (pack %i)', (_slot, pack) => {
    const ctx = fakeContext([pack]);
    const from = { x: 0.05, z: 0.25 }, goal = { x: 0.05, z: -0.75 }, ball = { x: 0.05, z: -0.25 };
    let w = walkPast(pack, from, goal, ball);
    let least = Infinity, arrived = false, sideways = 0;
    for (let step = 0; step < 60 * 12 && !arrived; step++) {
      w = stepWorld(w, [], ctx);
      const dog = w.dogs[pack.id] as SimDog;
      least = Math.min(least, clearance(placedOf(pack, dog), toyBody(ball)));
      sideways = Math.max(sideways, Math.abs(dog.pos.x - ball.x));
      arrived = distance(dog.pos, goal) < 0.1 || dog.mind.routine.kind !== 'wander';
    }
    expect(arrived).toBe(true);
    // It went round the toy (stepping aside), keeping its body clear of it all the way.
    expect(least).toBeGreaterThanOrEqual(0);
    expect(sideways).toBeGreaterThan(0.1);
    expect(w.toys.ball?.pos).toEqual(ball);
  });

  it('is still reached and picked up by the dog fetching it, at the contact cue as before', () => {
    const pack = fakePack('a', 'picky');
    const ctx = fakeContext([pack]);
    let fetches = 0, picks = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let w = createWorld(ctx, { seed, roster: ['a'] });
      w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.2, z: -0.6 } }], ctx);
      const r = (w.dogs.a as SimDog).mind.routine;
      if (r.kind !== 'toy' || r.toy !== 'ball') continue;
      fetches++;
      for (let step = 0; step < 60 * 15; step++) {
        w = stepWorld(w, [], ctx);
        if (w.events.some((e) => e.kind === 'pickup' && e.toy === 'ball')) {
          picks++;
          break;
        }
      }
    }
    expect(fetches).toBeGreaterThan(3);
    expect(picks).toBe(fetches);
  });

  it('counts for every dog but the one fetching it, the one a dog has just set down at its chin included', () => {
    const toys = { ball: { pos: { x: 0, z: 0 }, heldBy: null, inFlight: null }, rope: { pos: { x: 1, z: 0 }, heldBy: 'a', inFlight: null } };
    expect(restingToyBodies(toys, null)).toEqual([{ pos: { x: 0, z: 0 }, radius: 0, heading: 0, footprint: RESTING_TOY, toy: true }]);
    expect(restingToyBodies(toys, 'ball')).toHaveLength(0);
    // A dog touching it (it has just set it down at its chin) may step back or turn away, never further over it.
    const pack = fakePack('a');
    const self = footprint(pack, false);
    const touching: Placed = { pos: { x: 0, z: -0.15 }, heading: 0, footprint: self };
    const bodies = restingToyBodies(toys, null);
    expect(clearance(touching, toyBody({ x: 0, z: 0 }))).toBeLessThan(0);
    expect(footprintsAllow(touching, { pos: { x: 0, z: -0.1 }, heading: 0 }, self, bodies)).toBe(false);
    expect(footprintsAllow(touching, { pos: { x: 0, z: -0.2 }, heading: 0 }, self, bodies)).toBe(true);
    expect(footprintsAllow(touching, { pos: { x: 0, z: -0.15 }, heading: 0.6 }, self, bodies)).toBe(true);
  });

  /**
   * How far a dog's body is over a toy lying on the floor (0 when it is clear of it), and whether the
   * toy is behind the middle of it: under its belly or hind legs.
   */
  const over = (pack: DogPack, dog: SimDog, at: Vec2): { readonly depth: number; readonly underBody: boolean } => {
    const gap = clearance(placedOf(pack, dog), toyBody(at));
    const along = (at.x - dog.pos.x) * Math.sin(dog.heading) + (at.z - dog.pos.z) * Math.cos(dog.heading);
    return { depth: Math.max(0, -gap), underBody: along < 0 };
  };

  it('is never stood or walked over in busy play by a dog that is not fetching it: at most it lies at the chin of one that set it down', () => {
    // A dog that went after a toy (and carried it, or reached for it) may still be over it when it
    // turns to something else: from then on it only ever steps off it, never further on.
    const packs = DOG_PACKS;
    const ctx = fakeContext(packs);
    const roster = packs.map((p) => p.id);
    let resting = 0, nudged = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const wentAfter = new Set<string>();
      let s = seed * 31337;
      const draw = (): number => {
        const [u, next] = nextRandom(s);
        s = next;
        return u;
      };
      for (let step = 0; step < 60 * 90; step++) {
        const u = draw();
        const intents: Intent[] = u < 0.01
          ? [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 1.6 - 0.8, z: draw() * 0.9 - 0.6 } }]
          : u < 0.013 ? [{ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string }]
            : u < 0.0135 ? [{ kind: 'serve-food', food: 'kibble' }] : [];
        const next = stepWorld(w, intents, ctx);
        for (const toy of TOY_IDS) {
          const before = w.toys[toy], after = next.toys[toy];
          if (before && !before.inFlight && !before.heldBy && after?.inFlight && after.inFlight.startedAt === next.t && !intents.length) nudged++;
          if (!before || !after || before.heldBy || before.inFlight || after.heldBy || after.inFlight) continue;
          resting++;
          for (const pack of packs) {
            const a = w.dogs[pack.id] as SimDog, b = next.dogs[pack.id] as SimDog;
            const fetching = (d: SimDog): boolean => d.mind.routine.kind === 'toy' && d.mind.routine.toy === toy;
            // Stepping up to it to nose it aside: its nose comes to the toy (never its body over it, below).
            const nosing = (d: SimDog): boolean => d.mind.nudge?.toy === toy && d.mind.nudge.stage !== 'done';
            const key = `${pack.id} ${toy}`;
            // (A dog in a game with a toy of its own walks round the others with its paws and body only, so as its
            // game ends it may stand with its head or chest over one: like a dog that went after a toy, from
            // then on it only ever steps off it, never further on.)
            const playing = (d: SimDog): boolean => d.mind.routine.kind === 'toy';
            if (fetching(a) || fetching(b) || playing(a) || playing(b)) {
              wentAfter.add(key);
              continue;
            }
            const was = over(pack, a, before.pos), is = over(pack, b, after.pos);
            if (is.depth === 0) wentAfter.delete(key);
            const where = `seed ${seed}, t ${next.t.toFixed(2)}, ${toy}`;
            // Never further onto it than it already was (a dog walks round a toy, never over it)... unless,
            // held up a while with it right by it or under it, it steps past, off or over it (body.ts
            // TOY_UNDER_ESCAPE_S) rather than standing there for good.
            // (Going to a bowl it does so in one walk, until it is clear of the toy: Mind.past, world.ts stepsPast.)
            const escaping = Math.max(a.mind.stuck?.seconds ?? 0, a.mind.onSpot?.seconds ?? 0) >= 1.5 || (b.mind.past ?? []).includes(toy);
            // (Or it turns round past it and steps off it again: brain.ts turnPastToys, bounded in turnCloseToy.test.ts. That gives it no leave to stay.)
            const passing = a.mind.turnStep?.over === true || b.mind.turnStep?.over === true;
            // (From then on, as with a toy it went after, it only steps off it.)
            if (escaping && is.depth > 0) wentAfter.add(key);
            if (!nosing(a) && !nosing(b) && !escaping && !passing) expect(is.depth, where).toBeLessThanOrEqual(was.depth + 0.005);
            // ...and, unless it went after this toy itself, never with it under its belly or hind legs.
            if (is.depth > 0.02 && !wentAfter.has(key) && !passing) expect(is.underBody, where).toBe(false);
          }
        }
        w = next;
      }
    }
    expect(resting).toBeGreaterThan(10000);
    // Now and then a dog held up beside a toy noses it aside.
    expect(nudged).toBeGreaterThan(0);
  }, 60_000);

  it('is nosed aside by a dog held up beside it on its way to its meal, which it then eats with the toy clear of it', () => {
    for (const pack of DOG_PACKS) {
      const ctx = fakeContext([pack]);
      let w = createWorld(ctx, { seed: 3, roster: [pack.id] });
      // A toss landed just behind where a dog stands to eat at the food bowl (the scene from the review).
      const ball: Vec2 = { x: -0.05, z: 0.05 };
      w = { ...w, toys: { ...w.toys, ball: { pos: ball, heldBy: null, inFlight: null } } };
      const d = w.dogs[pack.id] as SimDog;
      w = { ...w, dogs: { [pack.id]: { ...d, wants: { ...d.wants, snack: 0.9 } } } };
      let ate = false, deepest = 0, moved = false, pushed = 0;
      for (let step = 0; step < 60 * 30; step++) {
        const was = w.toys.ball;
        w = stepWorld(w, step === 0 ? [{ kind: 'serve-food', food: pack.preferences.favouriteFood }] : [], ctx);
        if (w.events.some((e) => e.kind === 'eat' && e.dog === pack.id)) ate = true;
        // The moment it moves: the dog's own nose meets it (the review of the toss fixes found the toy
        // rolling off 17 to 34 cm from the mouth, the nose coming down to empty floor), as it reaches down.
        const f = w.toys.ball?.inFlight;
        if (f && was && !was.inFlight && !w.toys.ball?.sight) {
          pushed++;
          const dog = w.dogs[pack.id] as SimDog;
          const mouth = mouthPoint(dog.pos, dog.heading, pack);
          expect(f.startedAt, 'the dog at the bowl').toBeCloseTo(w.t, 9);
          expect(dog.action, 'the dog at the bowl').toBe(resolveAction(pack, 'pickup'));
          expect(distance(mouth, was.pos), 'the dog at the bowl').toBeLessThanOrEqual(nudgeNoseGap('ball') + NUDGE_MEET_M);
          expect(Math.abs(angleDelta(dog.heading, headingTo(mouth, was.pos))), 'the dog at the bowl').toBeLessThanOrEqual(NUDGE_AHEAD_RAD);
        }
        const toy = w.toys.ball;
        if (!toy || toy.heldBy || toy.inFlight) continue;
        if (distance(toy.pos, ball) > 0.1) moved = true;
        const dog = w.dogs[pack.id] as SimDog;
        if (dog.mind.routine.kind === 'toy') continue;
        const o = over(pack, dog, toy.pos);
        if (o.underBody) deepest = Math.max(deepest, o.depth);
      }
      expect(ate, 'the dog at the bowl').toBe(true);
      expect(deepest, 'the dog at the bowl').toBeLessThanOrEqual(0.02);
      expect(moved || deepest === 0, 'the dog at the bowl').toBe(true);
      // (In this scene the toy lies right in its way: it is nosed aside, once.)
      expect(pushed, 'the dog at the bowl').toBe(1);
    }
  });

  // A scene from a played session (2026-12-21): two toys side by side, and its nose comes down short of the nearer one.
  it.each([
    ['only once when it does not move', [], 1],
    // The owner's answer (S1, 2026-12-21): it lets the toy be until it does something else, such as when it is called again.
    ['once more when it is called again', [4], 2],
  ] as const)('has a dog on its way to the player lower its nose to it %s', (_, calls, times) => {
    const lying = { macaron: { x: 0.026, z: 0.497 }, ball: { x: 0.05, z: 0.65 }, rope: { x: -0.288, z: 0.257 } };
    const [pack, other] = DOG_PACKS;
    const ctx = fakeContext(DOG_PACKS);
    const start = createWorld(ctx, { seed: 9, roster: DOG_PACKS.map((p) => p.id) });
    const dog = start.dogs[pack!.id] as SimDog, second = start.dogs[other!.id] as SimDog;
    const routine = { kind: 'player', stage: 'go', called: true, stageUntil: 0, until: 32 } as const;
    let w: World = {
      ...start,
      toys: Object.fromEntries(Object.entries(lying).map(([toy, at]) => [toy, { pos: at, heldBy: null, inFlight: null }])),
      dogs: {
        [pack!.id]: { ...dog, pos: { x: -0.174, z: 0.473 }, heading: 1.283, mind: { ...dog.mind, greeted: true, routine } },
        [other!.id]: { ...second, pos: { x: 0.526, z: 0.595 }, heading: 1.34, mind: { ...second.mind, greeted: true, routine: { kind: 'idle', until: 60 } } },
      },
    };
    const lowered: Partial<Record<ToyId, number>> = {};
    for (let step = 0; step < 60 * 25; step++) {
      const was = (w.dogs[pack!.id] as SimDog).mind.nudge;
      w = stepWorld(w, calls.some((s) => step === 60 * s) ? [{ kind: 'call', dog: pack!.id }] : [], ctx);
      const { nudge, routine: r } = (w.dogs[pack!.id] as SimDog).mind;
      if (r.kind !== 'player') break;
      if (nudge?.stage === 'push' && was?.stage !== 'push' && w.toys[nudge.toy]?.pos.x === lying[nudge.toy as keyof typeof lying].x) {
        lowered[nudge.toy] = (lowered[nudge.toy] ?? 0) + 1;
      }
    }
    expect(lowered).toEqual({ macaron: times });
  });
});

describe('a dog noses a toy aside', () => {
  const pack = fakePack('a');
  const self: Placed = { pos: { x: 0, z: 0 }, heading: Math.PI, footprint: footprint(pack, false) };
  // Right at its nose, on its way toward the back wall.
  const toy: Vec2 = { x: 0.03, z: -(footprint(pack, false).front + footprint(pack, false).halfWidth + TOY_REACH_M + FOOTPRINT_GAP_M) };

  it('to clear floor off its way, along a way that never comes nearer it, as a short low roll', () => {
    expect(besideToy(self, toy)).toBe(true);
    const f = nudgeFlight(toy, self, Math.PI, [], 0.2, HOME, 5);
    expect(f).not.toBeNull();
    if (!f) return;
    expect(f).toMatchObject({ from: toy, startedAt: 5, duration: NUDGE_S });
    expect(f.arc).toBeLessThan(0.05);
    expect(f.height).toBe(0);
    // To the side it already lay on (+x), out of the lane the dog walks along.
    expect(f.to.x).toBeGreaterThan(toy.x);
    expect(Math.abs(f.to.x)).toBeGreaterThan(self.footprint.halfWidth + TOY_REACH_M);
    expect(pathClearance(f.to, f.to, [self])).toBeGreaterThanOrEqual(PATH_CLEAR_M);
    expect(pathClearance(f.from, f.to, [self])).toBeGreaterThanOrEqual(pathClearance(toy, toy, [self]) - 1e-6);
  });

  it('never toward another dog, and not at all when no floor beside it is clear', () => {
    const blocker: Placed = { pos: { x: 0.45, z: toy.z }, heading: 0, footprint: footprint(pack, false) };
    const f = nudgeFlight(toy, self, Math.PI, [blocker], 0.2, HOME, 5);
    if (f) expect(pathClearance(f.from, f.to, [blocker])).toBeGreaterThanOrEqual(PATH_CLEAR_M);
    const crowd: Placed[] = [-0.6, -0.3, 0.3, 0.6].flatMap((x) => [-0.9, -0.5, 0.2].map((z) => ({ pos: { x, z: toy.z + z }, heading: 0, footprint: footprint(pack, false) })));
    expect(nudgeFlight(toy, self, Math.PI, crowd, 0.2, HOME, 5)).toBeNull();
  });
});

describe('a toy already under a dog', () => {
  it('never holds it there: called, a dog standing with a toy under its hind end is on its way within two seconds', () => {
    // The review of the toss fixes (2026-12-18): every way out took the dog's middle nearer a toy already
    // under it, so it stood there for good, through one routine after another.
    const pack = fakePack('a', 'food-lover');
    const ctx = fakeContext([pack]);
    const w0 = createWorld(ctx, { seed: 2, roster: ['a'] });
    const dog = w0.dogs.a as SimDog;
    let w: World = {
      ...w0,
      toys: { ball: { pos: { x: 0.24, z: -0.79 }, heldBy: null, inFlight: null } },
      dogs: { a: { ...dog, pos: { x: 0.15, z: -0.9 }, heading: -1.24, speed: 0, action: 'idle', posture: 'stand', posturePhase: null, mind: { ...dog.mind, routine: { kind: 'idle', until: 9999 } } } },
    };
    let left = Infinity;
    for (let step = 0; step < 60 * 4; step++) {
      w = stepWorld(w, step === 0 ? [{ kind: 'call', dog: 'a' }] : [], ctx);
      if (left === Infinity && distance((w.dogs.a as SimDog).pos, { x: 0.15, z: -0.9 }) > 0.2) left = w.t - w0.t;
    }
    expect(left, 'seconds until it is 20 cm on its way').toBeLessThanOrEqual(2.2);
  });
});
