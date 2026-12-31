import { describe, expect, it } from 'vitest';
import { devPacks } from '../../dogs/registry';
import { SPOT_IDS } from '../../game/ids';
import { distance } from '../../sim/math';
import { clearLine, isFree, perchEntry, perchRoute, reachablePoint, standOff } from '../../sim/navigation';
import { besidePlayer, playerSlot, type PlanEnv } from '../../sim/plan';
import { robotHome, robotPlayer, switchesFor, watchRules } from '../../sim/robot';
import type { SimWorld } from '../../sim/state';
import { fakeContext } from '../../sim/testing';
import { propVolumes } from '../../sim/tossPath';
import { SIM_HZ, type Vec2 } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { emptySave } from '../../save/schema';
import { buildLayout, destinations } from './arrangement';
import { createCameraDirector, fitNearFraming, projectToScreen } from './camera';
import { HOME, perchHeightAt, type HomeLayout } from './layout';
import { isWiderRoom } from './roomSize';

const packs = devPacks();
const room = (size: 'today' | 'wider') => fakeContext(packs, { features: { 'home.room': size } }).layout;

it('keeps the original home when absent or off, and shares one wider layout across visits', () => {
  expect(fakeContext(packs).layout).toBe(HOME);
  expect(room('today')).toBe(HOME);
  expect(room('wider')).not.toBe(HOME);
  expect(room('wider')).toBe(room('wider'));
  expect(isWiderRoom({ ...room('today') })).toBe(false);
  expect(isWiderRoom({ ...room('wider') })).toBe(true);
});

it('keeps a whole placement for the wider room while the two switches change', () => {
  const today = room('today'), wider = room('wider');
  const company = { radii: [0.22, 0.207] };
  const originals = ['bed-1', 'bed-2', 'rug', 'toy-basket'] as const;
  const choices = (base: HomeLayout) => originals.map((piece) => ([0, 1, 2, 3] as const).flatMap((turns) =>
    destinations(base, { piece, copy: 1, turns }, company)));
  const proposed = choices(wider);
  expect(choices(today).map((list) => list.length)).toEqual([0, 0, 0, 0]);
  expect(proposed.map((list) => list.length)).toEqual([0, 5, 0, 0]);
  expect(new Set(proposed[1].map(({ cell }) => JSON.stringify(cell))).size).toBe(2);
  const on = { 'home.arrange': 'on' } as const, off = { 'home.arrange': 'off' } as const;
  for (const bed of proposed[1]) {
    const plan = [bed];
    const before = structuredClone(plan);
    const placed = buildLayout(wider, plan, company, on);
    expect(placed.placed).toEqual(before);
    expect(isWiderRoom(placed)).toBe(true);
    expect(buildLayout(today, plan, company, on)).toBe(today);
    expect(buildLayout(wider, plan, company, off)).toBe(wider);
    expect(buildLayout(today, plan, company, off)).toBe(today);
    expect(buildLayout(wider, plan, company, on).placed).toEqual(before);
    expect(plan).toEqual(before);
  }
});

it('moves the two sides, sofa, seats and bed rims together, keeping the middle in place', () => {
  const wide = room('wider');
  expect(wide.roomHalfWidth).toBe(2);
  expect(wide.floor.minX).toBeCloseTo(HOME.floor.minX - 0.3, 12);
  expect(wide.floor.maxX).toBeCloseTo(HOME.floor.maxX + 0.3, 12);
  expect(wide.floor.minZ).toBe(HOME.floor.minZ);
  expect(wide.floor.maxZ).toBe(HOME.floor.maxZ);
  for (const key of ['window', 'wallZ', 'rug', 'player', 'bedReach'] as const) expect(wide[key]).toEqual(HOME[key]);
  for (const id of SPOT_IDS) {
    const shift = id === 'sofa' ? -0.3 : id.startsWith('bed-') ? 0.3 : 0;
    expect(wide.spots[id]).toEqual({ ...HOME.spots[id], x: HOME.spots[id].x + shift });
  }
  expect(wide.sofa.centre.x).toBeCloseTo(HOME.sofa.centre.x - 0.3, 12);
  const gap = wide.roomHalfWidth + wide.sofa.centre.x - wide.sofa.depth / 2;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(0.05);
  // Four more circles close the gap between the bowls and the sofa.
  expect(wide.obstacles).toHaveLength(HOME.obstacles.length + 4);
  for (const o of HOME.obstacles) {
    // The usual plan has the sofa and its corner at the left, two beds at the right.
    const shift = o.x < -0.8 ? -0.3 : o.x > 0.8 ? 0.3 : 0;
    expect(wide.obstacles).toContainEqual({ ...o, x: o.x + shift });
  }
  expect(propVolumes(wide).find((v) => v.kind === 'box')).toMatchObject({
    minX: wide.sofa.centre.x - wide.sofa.depth / 2, maxX: wide.sofa.centre.x + wide.sofa.depth / 2,
  });
  for (const aspect of [340 / 810, 390 / 844, 884 / 1104, 1280 / 800]) {
    expect(fitNearFraming(aspect, wide)).toEqual(fitNearFraming(aspect, HOME));
  }
});

it('keeps the head and feet in view at either front corner in the still wider view', () => {
  const layout = room('wider');
  for (const aspect of [340 / 810, 390 / 844, 884 / 1104, 1, 1280 / 800, 16 / 9, 2.2]) {
    const camera = createCameraDirector();
    const fit = camera.step({ layout, aspect, dt: 1 / 60, reducedMotion: true, subjects: [] });
    for (const pack of packs) {
      const { heightM } = pack.model;
      const reach = Math.max(pack.radius, heightM / 2);
      for (const x of [layout.floor.minX - reach, layout.floor.maxX + reach]) {
        for (const y of [0, 1.15 * heightM]) {
          const corner = projectToScreen(fit, aspect, { x, y, z: layout.floor.maxZ + reach });
          expect(corner.depth).toBeGreaterThan(0);
          expect(corner.x).toBeGreaterThan(0);
          expect(corner.x).toBeLessThan(1);
          expect(corner.y).toBeGreaterThan(0);
          expect(corner.y).toBeLessThan(1);
        }
      }
    }
  }
});

function expectApproach(layout: HomeLayout, radius: number, goal: Vec2, label: string): void {
  // A stand-off can be between the grid and the prop. Check the last leg in continuous space.
  const near = reachablePoint(goal, radius, layout);
  expect(isFree(near, radius, layout), label).toBe(true);
  expect(isFree(goal, radius, layout), label).toBe(true);
  expect(clearLine(near, goal, radius, layout), label).toBe(true);
}

describe.each(['today', 'wider'] as const)('the %s room', (size) => {
  const layout = room(size);

  // With the sofa 30 cm further out, a dog almost fits behind the bowls: pushed from both sides, it hurried
  // through or stood there for minutes. Like today, everyone goes round the front of them.
  it('has no way between the bowls and the sofa, for any size of dog', () => {
    const front = layout.sofa.centre.x + layout.sofa.depth / 2, bowl = layout.spots['food-bowl'];
    for (const radius of [0.18, ...packs.map((p) => p.radius)]) {
      for (let z = -0.4; z < 0.2; z += 0.01) for (let x = front; x < bowl.x - 0.1; x += 0.01) {
        const at = { x, z };
        expect(isFree(at, radius, layout), `${radius} at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(false);
      }
    }
  });

  it('is walked at an easy pace all over, with every trip to the water ending in a sip', () => {
    const values = { ...switchesFor('today', 0).values, 'home.room': size };
    for (const [seed, seconds] of [[2000, 120], [2130, 480]] as const) {
      const { ctx, roster } = robotHome(seed, values);
      const play = robotPlayer(seed, ctx, roster), watch = watchRules();
      expect(ctx.layout).toBe(layout);
      let world = createWorld(ctx, { seed, roster }) as SimWorld;
      const save = emptySave('robot', 'robot', 0);
      for (let i = 0; i < seconds * SIM_HZ; i++) {
        const sent = play(world), next = stepWorld(world, sent, ctx) as SimWorld;
        watch.see({ prev: world, next, events: next.events, sent, ctx, before: save, after: save });
        world = next;
      }
      expect(watch.findings.map((f) => f.rule), `seed ${seed}`).toEqual([]);
      expect(watch.worst.get('moves on before long')?.value ?? 0, `seed ${seed}`).toBeLessThan(80);
    }
  });

  it('leaves a continuous lane past both bowls for a 0.22 m radius', () => {
    const radius = 0.22;
    const edge = (at: Vec2, side: number) => at.x + side * (layout.obstacles.find((p) => distance(p, at) === 0)!.r + radius);
    const left = edge(layout.spots['food-bowl'], 1);
    const bed = layout.spots['bed-2'];
    if (!bed) throw new Error('the authored plan includes a second bed');
    const right = edge(bed, -1);
    expect(right - left).toBeCloseTo(size === 'wider' ? 0.91 : 0.61, 10);
    for (let x = left; x < right + 1e-9; x += 0.01) {
      expect(clearLine({ x, z: -0.2 }, { x, z: 0.15 }, radius, layout)).toBe(true);
    }
  });

  it('keeps each approach, perch and place by the player within reach for every pack', () => {
    for (const pack of packs) {
      const { radius } = pack;
      for (const key of SPOT_IDS) {
        const spot = layout.spots[key];
        if (!spot) throw new Error('the authored plan includes every named place');
        const approach = standOff(layout, spot, radius, layout.player);
        expectApproach(layout, radius, approach, key);
        // A named prop is approached, the floor itself can be walked on.
        if (isFree(spot, radius, layout)) expectApproach(layout, radius, spot, key);
        expect(approach.x, key).toBeGreaterThanOrEqual(layout.floor.minX);
        expect(approach.x, key).toBeLessThanOrEqual(layout.floor.maxX);
      }
      for (const perch of layout.perches ?? []) {
        const entry = perchEntry(layout, perch, radius);
        const goal = layout.spots[perch.spot];
        if (!entry || !goal) throw new Error('each perch needs an entry and place');
        expectApproach(layout, radius, entry, perch.spot);
        expect(perchRoute(entry, goal, radius, layout)).toEqual({ target: goal, hop: true });
        expect(perchHeightAt(layout, goal)).toBe(perch.height);
      }
      for (let count = 1; count <= packs.length; count++) for (let index = 0; index < count; index++) {
        const env = { pack, layout, count, index } as PlanEnv;
        expectApproach(layout, radius, playerSlot(env), 'in front');
        expectApproach(layout, radius, besidePlayer(layout, pack, index, count), 'beside');
      }
    }
  });
});
