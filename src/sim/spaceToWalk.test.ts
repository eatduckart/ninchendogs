import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { clearance, footprint, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, passingSpace, pointClearance } from './footprint';
import { mouthPoint } from './fetch';
import { angleDelta, distance, headingTo } from './math';
import { arrived, isFree, propExit } from './navigation';
import type { Routine, SimDog } from './state';
import { fakeContext, randomPlay } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_DT, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const pair = DOG_PACKS.slice(0, 2);
const roster = pair.map((p) => p.id);
const closer = fakeContext(pair, { features: { 'move.sideBySide': 'closer' } });

function placed(starts: Vec2[], goals: (Vec2 | null)[], idleHeading = 0): World {
  const w = createWorld(closer, { roster, seed: 11 });
  const dogs = Object.fromEntries(roster.map((id, i) => {
    const dog = w.dogs[id] as SimDog;
    const pos = starts[i]!, goal = goals[i];
    const routine: Routine = goal ? { kind: 'wander', goal, until: 30, then: 'sniff' } : { kind: 'idle', until: 30 };
    return [id, { ...dog, pos, heading: goal ? headingTo(pos, goal) : idleHeading, mind: { ...dog.mind, routine } }];
  }));
  return { ...w, dogs, toys: {} };
}

function gap(w: World, space = passingSpace): number {
  const at = (pack: DogPack) => {
    const d = w.dogs[pack.id]!;
    return { pos: d.pos, heading: d.heading, footprint: space(pack, d.holding !== null, HEAD_DOWN.has(d.action)) };
  };
  return clearance(at(pair[0]!), at(pair[1]!));
}

describe('sharing the room a little closer', () => {
  it.each([false, true])('meets head on in the middle lane and both arrive, reversed %s', (reverse) => {
    const starts = [{ x: 0.1, z: -0.62 }, { x: 0.1, z: 0.82 }];
    if (reverse) starts.reverse();
    const goals = starts.slice().reverse();
    let w = placed(starts, goals);
    const done = new Set<string>();
    let nearest = Infinity, longest = 0, least = Infinity;
    for (let i = 0; i < 6 / SIM_DT && done.size < 2; i++) {
      w = stepWorld(w, [], closer);
      least = Math.min(least, gap(w), gap(w, headSpace));
      const [a, b] = roster.map((id) => w.dogs[id] as SimDog);
      nearest = Math.min(nearest, distance(a!.pos, b!.pos));
      roster.forEach((id, k) => {
        if (done.has(id)) return;
        const dog = w.dogs[id] as SimDog;
        longest = Math.max(longest, dog.mind.stuck?.seconds ?? 0, dog.mind.onSpot?.seconds ?? 0);
        if (arrived(dog.pos, goals[k]!)) done.add(id);
      });
    }
    expect(least).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-9);
    expect(longest).toBeLessThanOrEqual(1);
    expect(done.size).toBe(2);
    expect(nearest).toBeLessThan(pair[0]!.radius + pair[1]!.radius);
  });

  it('walks alongside at the measured gap without a turn, pause or reaction', () => {
    const spacing = pair.reduce((sum, pack) => sum + Math.max(pack.body.halfWidthM, headSpace(pack, false, false).head!.halfWidth), FOOTPRINT_GAP_M);
    const lane = { ...closer, layout: { ...HOME, obstacles: [], perches: [] } };
    const starts = [-spacing / 2, spacing / 2].map((x) => ({ x, z: -0.45 }));
    let w = placed(starts, starts.map(({ x }) => ({ x, z: 0.8 })));
    for (let i = 0; i < 0.8 / SIM_DT; i++) {
      w = stepWorld(w, [], lane);
      for (const [k, pack] of pair.entries()) {
        const d = w.dogs[pack.id]!;
        expect(d.pos.x).toBeCloseTo(starts[k]!.x, 10);
        expect(d.heading).toBeCloseTo(0, 10);
        expect(d.speed).toBeCloseTo(pack.walkSpeed, 10);
        expect(d.action).toBe('walk');
      }
    }
  });

  it.each([-0.3, 0.53])('walks straight along the open side of the lane at x = %s', (x) => {
    // The bowls and bed have 1.05 m between their edges. At a shoulder
    // width of 11 cm either side, the two outer lines are 83 cm apart.
    for (const pack of pair) {
      const ctx = fakeContext([pack], { features: { 'move.sideBySide': 'closer' } });
      const start = createWorld(ctx, { seed: 1, roster: [pack.id] });
      const d = start.dogs[pack.id] as SimDog;
      const pos = { x, z: x < 0 ? -0.48 : -0.4 }, goal = { x, z: 0.72 };
      const routine: Routine = { kind: 'wander', goal, then: 'sniff', until: 30 };
      let w: World = { ...start, toys: {}, dogs: { [pack.id]: { ...d, pos, heading: 0, mind: { ...d.mind, routine } } } };
      let nearest = Infinity, crossed = false;
      for (let i = 0; i < 5 / SIM_DT && !arrived(w.dogs[pack.id]!.pos, goal); i++) {
        w = stepWorld(w, [], ctx);
        const dog = w.dogs[pack.id]!;
        expect(dog.pos.x).toBeCloseTo(x, 6);
        expect(dog.heading).toBeCloseTo(0, 6);
        expect(dog.speed).toBeCloseTo(pack.walkSpeed, 6);
        expect(perchHeightAt(HOME, dog.pos)).toBe(0);
        const flank = { pos: dog.pos, heading: dog.heading, footprint: footprint(pack, false) };
        for (const prop of HOME.obstacles) {
          nearest = Math.min(nearest, pointClearance(prop, flank) - prop.r);
          if (distance(dog.pos, prop) < pack.radius + prop.r - 0.06) crossed = true;
        }
      }
      expect(nearest).toBeGreaterThanOrEqual(-1e-9);
      expect(crossed).toBe(true);
      expect(arrived(w.dogs[pack.id]!.pos, goal)).toBe(true);
    }
  });

  it('finishes a step past the bed on level floor before turning for a call', () => {
    const start = { x: 0.53, z: -0.4 };
    const id = roster[0]!, pack = pair[0]!;
    let w = placed([start, { x: -0.67, z: 0.68 }], [{ x: start.x, z: 0.72 }, null]);
    let called = false, left = false;
    for (let i = 0; i < 7 / SIM_DT; i++) {
      const was = w.dogs[id]!;
      const call = !called && was.pos.z >= 0.1;
      if (call) expect(isFree(was.pos, pack.radius, HOME)).toBe(false);
      called ||= call;
      w = stepWorld(w, call ? [{ kind: 'call', dog: id }] : [], closer);
      const d = w.dogs[id]!;
      expect(distance(was.pos, d.pos)).toBeLessThanOrEqual(2 * pack.walkSpeed * SIM_DT + 1e-9);
      expect(perchHeightAt(HOME, d.pos)).toBe(0);
      if (called && isFree(d.pos, pack.radius, HOME)) left = true;
      if (called && !left) expect(d.heading).toBeCloseTo(0, 6);
      if (left && d.pos.x < 0.3) break;
    }
    expect(left).toBe(true);
    expect(w.dogs[id]!.pos.x).toBeLessThan(0.3);
  });

  it('makes room gently after the same time beside a neighbour that stays', () => {
    const starts = [{ x: -0.19, z: 0.42 }, { x: 0.19, z: 0.42 }];
    for (const ctx of [fakeContext(pair), closer]) {
      let w = placed(starts, [null, null]);
      for (let i = 0; i < 2 / SIM_DT; i++) w = stepWorld(w, [], ctx);
      const routine = () => (w.dogs[roster[1]!] as SimDog).mind.routine;
      expect(routine().kind).toBe('idle');
      w = stepWorld(w, [], ctx);
      expect(routine().kind).toBe('space');
      const before = distance(starts[0]!, starts[1]!);
      for (let i = 0; i < 1 / SIM_DT; i++) w = stepWorld(w, [], ctx);
      expect(distance(w.dogs[roster[0]!]!.pos, w.dogs[roster[1]!]!.pos)).toBeGreaterThan(before);
    }
  });

  it('starts round a neighbour within half a second on a loose goal', () => {
    const goal = { x: 0.2, z: 0.82 };
    let w = placed([{ x: 0.2, z: -0.6 }, { x: 0.2, z: 0.15 }], [goal, null]);
    let heldSince = 0;
    for (let i = 0; i < 3 / SIM_DT; i++) {
      w = stepWorld(w, [], closer);
      const dog = w.dogs[roster[0]!] as SimDog;
      const hold = dog.mind.stuck?.seconds ?? 0;
      if (hold > 0 && !heldSince) heldSince = w.t - hold;
      if (dog.mind.via && distance(dog.mind.via.at, goal) > 0.05) {
        expect(heldSince).toBeGreaterThan(0);
        expect(w.t - heldSince).toBeLessThanOrEqual(0.5);
        expect(dog.mind.via.goal).toEqual(goal);
        return;
      }
      if (!hold) heldSince = 0;
    }
    expect.fail('A clear route was expected at this step');
  });

  it('makes room for the straight step from a bowl with both dogs alongside', () => {
    // The pair side by side in a busy toss session. The room along the two
    // spines is the same one step forwards or backwards. The second dog
    // needs a little more room to walk straight from its bowl.
    const points = [{ x: -0.16958, z: 0.4404 }, { x: -0.28534, z: 0.1 }];
    let w = placed(points, [null, null]);
    const headings = [2.2795, -0.83568];
    w = { ...w, dogs: Object.fromEntries(roster.map((id, i) => [id, { ...w.dogs[id]!, heading: headings[i]! }])) };
    const exit = () => propExit(w.dogs[roster[1]!]!.pos, pair[1]!.radius, HOME);
    expect(exit()).not.toBeNull();
    let least = gap(w), held = 0;
    for (let step = 0; step < 2 / SIM_DT && exit(); step++) {
      w = stepWorld(w, [], closer);
      const leaving = w.dogs[roster[1]!] as SimDog;
      held = Math.max(held, leaving.mind.stuck?.seconds ?? 0);
      least = Math.min(least, gap(w), gap(w, headSpace));
    }
    expect(least).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-9);
    expect(held).toBeLessThanOrEqual(1.2);
    expect(exit()).toBeNull();
  });

  it('keeps room beside a long toy at the end of a game on the spot', () => {
    const pack = pair[1]!, pos = { x: 0.5, z: -0.36 }, heading = 74 * Math.PI / 180;
    const rope = { x: 0.85, z: -0.38 };
    const toy = 'purple-chicken';
    const start = placed([{ x: -0.45, z: 0.65 }, pos], [null, null]);
    const dog = start.dogs[pack.id] as SimDog;
    const routine: Routine = { kind: 'toy', toy, stage: 'play', toPlayer: false, detour: null, points: [], leg: 0, teased: false, stageUntil: SIM_DT, until: 30 };
    let w: World = { ...start,
      dogs: { ...start.dogs, [pack.id]: { ...dog, heading, holding: toy, mind: { ...dog.mind, routine } } },
      toys: { [toy]: { pos: mouthPoint(pos, heading, pack), heldBy: pack.id, inFlight: null }, rope: { pos: rope, heldBy: null, inFlight: null } },
    };
    let turn = 0;
    for (let step = 0; step < 3 / SIM_DT && w.toys[toy]?.heldBy; step++) {
      const prev = w.dogs[pack.id]!.heading;
      w = stepWorld(w, [], closer);
      const delta = angleDelta(prev, w.dogs[pack.id]!.heading);
      if (Math.abs(delta) <= 1e-8) continue;
      if (turn) expect(Math.sign(delta)).toBe(turn);
      turn = Math.sign(delta);
    }
    expect(turn).not.toBe(0);
    expect(w.toys[toy]?.heldBy).toBeNull();
    expect(w.toys.rope?.pos).toEqual(rope);
    expect(distance(w.toys[toy]!.pos, rope)).toBeGreaterThanOrEqual(TOY_SIZE_M[toy] + TOY_SIZE_M.rope);
  });

  it('keeps measured bodies and heads apart through seeded play with the home pair', () => {
    let least = Infinity, where = '';
    for (const seed of [1, 2, 5, 11]) {
      let w = createWorld(closer, { roster, seed });
      const play = randomPlay(seed * 131, roster);
      for (let i = 0; i < 90 / SIM_DT; i++) {
        w = stepWorld(w, play(w), closer);
        const room = Math.min(gap(w), gap(w, headSpace));
        if (room < least) { least = room; where = `seed ${seed}, step ${i + 1}`; }
      }
    }
    expect(least, where).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-9);
  }, 30_000);
});
