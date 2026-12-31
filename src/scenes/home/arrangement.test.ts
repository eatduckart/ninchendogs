import { describe, expect, it } from 'vitest';
import { ITEM_IDS, PIECES, type PieceId, type Placement } from '../../game/items';
import { SPOT_IDS } from '../../game/ids';
import { en } from '../../strings/en';
import { distance, headingTo } from '../../sim/math';
import { devPacks, DOG_PACKS } from '../../dogs/registry';
import { FOOTPRINT_GAP_M, headSpace } from '../../sim/footprint';
import { clearLine, isFree, perchEntry, standOff } from '../../sim/navigation';
import { bowlPlaces, type PlanEnv } from '../../sim/plan';
import { fakeContext } from '../../sim/testing';
import type { Vec2 } from '../../sim/types';
import { createWorld } from '../../sim/world';
import { propVolumes } from '../../sim/tossPath';
import { buildLayout, destinations, offers, validate, WALK_BY_M, type Company } from './arrangement';
import { boundsOf, centreOf, gridCell } from './grid';
import { HOME, perchHeightAt, type HomeLayout } from './layout';

const on = { 'home.arrange': 'on' } as const;
const owned = Object.fromEntries(ITEM_IDS.map((piece) => [piece, { count: 20 }]));
const room: Company = { owned, radii: [0.2, 0.16] };
const single: Company = { radii: [0.22] };
const place = (piece: PieceId, x: number, z: number, turns: Placement['turns'] = 0, copy = 1): Placement =>
  ({ piece, copy, cell: { x, z }, turns });

function candidates(layout: HomeLayout, piece: PieceId, company = room) {
  const found: Placement[] = [];
  for (const turns of [0, 1] as const) for (let z = -3; z <= 3; z++) for (let x = -4; x <= 4; x++) {
    const p = place(piece, x, z, turns);
    if (validate(layout, [p], company).ok) found.push(p);
  }
  return found;
}

describe('room to walk by behind a dog at its bowl (G15)', () => {
  const both: Company = { owned: Object.fromEntries(ITEM_IDS.map((piece) => [piece, { count: 20 }])), radii: [0.22, 0.207] };
  /** The usual room with its second bed put away, which opens the floor on that side. */
  const open: HomeLayout = {
    ...HOME, spots: { ...HOME.spots, 'bed-2': undefined }, perches: HOME.perches?.filter((p) => p.spot !== 'bed-2'),
    obstacles: HOME.obstacles.filter((o) => distance(o, HOME.spots['bed-2']) > 0),
  };
  const plans = [HOME, open].map((base) => [base, ...ITEM_IDS.flatMap((piece) => ([0, 1] as const).flatMap((turns) =>
    offers(base, { piece, copy: 1, turns }, both).map((offer) => offer.layout)))]);

  // With a box a few centimetres too near, a dog on its way past an eating one was held between the two, its back
  // to the room, for up to a minute and a half (2026-12-31). The width is measured from every pack, so a dog added
  // later that needs more shows up here.
  it('asks for enough of it for every pair of packs', () => {
    // The rule sets its line for a dog of this radius. A wider one would stand further out.
    for (const { radius } of devPacks()) expect(radius).toBeLessThanOrEqual(0.22);
    for (const eats of devPacks()) for (const by of devPacks()) {
      if (eats === by) continue;
      const body = headSpace(eats, false, true), passing = headSpace(by, true, false);
      const needs = body.rear + body.halfWidth + FOOTPRINT_GAP_M + Math.max(passing.halfWidth, passing.head!.halfWidth);
      expect(needs).toBeLessThanOrEqual(WALK_BY_M + 1e-9);
    }
  });

  /** WALK_BY_M behind the middle of a dog at each bowl, straight back from the bowl, and 25 cm on past both. */
  function wayBehind(plan: HomeLayout): readonly [Vec2, Vec2] {
    const [a, b] = (['food-bowl', 'water-bowl'] as const).map((id) => {
      const bowl = plan.spots[id], at = standOff(plan, bowl, 0.22, plan.player), way = headingTo(bowl, at);
      return { x: at.x + Math.sin(way) * WALK_BY_M, z: at.z + Math.cos(way) * WALK_BY_M };
    }) as [Vec2, Vec2];
    const on = headingTo(a, b), x = Math.sin(on) * 0.25, z = Math.cos(on) * 0.25;
    return [{ x: a.x - x, z: a.z - z }, { x: b.x + x, z: b.z + z }];
  }

  // With two dogs, the one waiting its turn is the one that would walk by. A third would have to go round it.
  it('keeps it with a piece on any square on offer, and a dog waits its turn further than that from the one at the bowl', () => {
    const world = createWorld(fakeContext(DOG_PACKS), { seed: 1, roster: DOG_PACKS.map((p) => p.id) });
    for (const plan of plans.flat()) {
      expect(clearLine(...wayBehind(plan), 0.22, plan)).toBe(true);
      for (const pack of DOG_PACKS) {
        const env = { pack, layout: plan, dog: world.dogs[pack.id], others: [pack], radiusOf: () => 0.22 } as unknown as PlanEnv;
        // A piece on its place pushes it aside, never that near.
        for (const id of ['food-bowl', 'water-bowl'] as const) {
          expect(distance(standOff(plan, plan.spots[id], 0.22, plan.player), bowlPlaces(env, id).wait)).toBeGreaterThan(WALK_BY_M);
        }
      }
    }
  });

  it('offers no square that takes it, and changes nothing about the squares of the usual room', () => {
    expect(validate(open, [place('linen-box', 2, 1)], both)).toMatchObject({ ok: false, reason: 'reach' });
    expect(validate(open, [place('linen-box', 3, 1)], both).ok).toBe(true);
    expect(buildLayout(open, [place('linen-box', 2, 1)], both, on)).toBe(open);
    expect(plans[0]!.length - 1).toBe(4 + 4 + 2 + 2 + 4 + 4 + 4 + 4);
  });
});

describe('the furniture list and 30 cm grid', () => {
  it('keeps the room and shop on one catalogue, with the fixtures in place', () => {
    expect(Object.keys(PIECES).sort()).toEqual([...SPOT_IDS, ...ITEM_IDS].sort());
    for (const id of [...SPOT_IDS, ...ITEM_IDS]) {
      const p = PIECES[id];
      expect(p.id).toBe(id);
      expect(p.fixed).toBe(['food-bowl', 'water-bowl', 'sunbeam', 'window', 'sofa'].includes(id));
      expect(p.footprint.x).toBeGreaterThan(0);
      expect(p.footprint.z).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThanOrEqual(0);
    }
    for (const id of ITEM_IDS) {
      const p = PIECES[id];
      expect(p.price).toBeGreaterThan(0);
      expect(en.items[p.labelKey]).toBeTruthy();
      expect(p.spot).toBeNull();
      expect(p.perch).toBe(false);
    }
    expect(en.arrange.limit).toContain('12');
  });

  it('keeps cell centres tied to the middle of the room, and swaps dimensions on a turn', () => {
    const shelf = place('low-shelf', -3, 1);
    const turned = { ...shelf, turns: 1 } as const;
    const a = boundsOf(HOME, shelf), b = boundsOf(HOME, turned);
    expect(a.maxX - a.minX).toBeCloseTo(0.6);
    expect(b.maxX - b.minX).toBeCloseTo(0.3);
    expect(a.maxZ - a.minZ).toBeCloseTo(0.3);
    expect(b.maxZ - b.minZ).toBeCloseTo(0.6);
    expect(b.minX).toBeCloseTo(a.minX);
    expect(b.minZ).toBeCloseTo(a.minZ);
    expect(centreOf(HOME, shelf).x).toBeCloseTo(-0.75);
    expect(centreOf(HOME, turned).x).toBeCloseTo(-0.9);
    for (let x = -4; x <= 4; x++) for (let z = -3; z <= 3; z++) {
      const p = place('linen-box', x, z);
      expect(gridCell(HOME, centreOf(HOME, p))).toEqual({ x, z });
    }
  });
});

describe('a proposed arrangement', () => {
  it('offers only whole-cell destinations that fit, including on a quarter turn', () => {
    const company = { owned, radii: [0.22, 0.207] };
    const counts = (piece: PieceId, roster: Company = company) => ([0, 1, 2, 3] as const).flatMap((turns) =>
      destinations(HOME, { piece, copy: 1, turns }, roster)).length;
    const original = ['bed-1', 'bed-2', 'rug', 'toy-basket'] as const;
    expect(original.map((piece) => counts(piece))).toEqual([0, 0, 0, 0]);
    expect(original.map((piece) => counts(piece, single))).toEqual([0, 6, 0, 0]);
    expect(ITEM_IDS.map((piece) => counts(piece))).toEqual([16, 16, 4, 4, 16]);
    expect(en.arrange.noSpace).toBeTruthy();
  });

  it('offers a move for one copy without disturbing other pieces or the current occupants', () => {
    const box = place('linen-box', -4, 3);
    const book = place('book-stack', 4, 3);
    const current = buildLayout(HOME, [box, book], room, on);
    expect(current.placed).toHaveLength(2);
    const pick = { piece: box.piece, copy: 1, turns: box.turns };
    const company = { ...room, current };
    const available = destinations(HOME, pick, company);
    expect(available.length).toBeGreaterThan(0);
    expect(available).not.toContainEqual(box);
    for (const p of available) expect(validate(HOME, [p, book], company).ok).toBe(true);
    const dogs = [{ pos: centreOf(HOME, box), radius: 0.22 }];
    expect(destinations(HOME, pick, { ...company, dogs })).toEqual([]);
    expect(destinations(HOME, { ...pick, copy: 2 }, { ...company, owned: { 'linen-box': { count: 1 } } })).toEqual([]);
  });

  it('keeps every authored detail when empty and leaves off or absent visits alone', () => {
    const original = buildLayout(HOME, [], room, on);
    expect(original).toEqual(HOME);
    expect(Object.isFrozen(original)).toBe(true);
    expect(Object.isFrozen(original.spots.sofa)).toBe(true);
    const box = candidates(HOME, 'linen-box')[0]!;
    expect(box).toBeDefined();
    expect(buildLayout(HOME, [box], room)).toBe(HOME);
    expect(buildLayout(HOME, [box], room, { 'home.arrange': 'off' })).toBe(HOME);
    expect(buildLayout(HOME, [place('linen-box', 25, 0)], room, on)).toBe(HOME);
  });

  it('accepts only owned copies, checks the whole shape and keeps the placed list short', () => {
    const box = place('linen-box', -4, 3);
    expect(validate(HOME, [box], {})).toMatchObject({ ok: false, reason: 'owned' });
    expect(validate(HOME, [{ ...box, copy: 21 }], room)).toMatchObject({ ok: false, reason: 'owned' });
    expect(validate(HOME, [{ ...box, turns: 4 }], room).ok).toBe(false);
    expect(validate(HOME, [{ ...box, piece: 'sofa' }], room).ok).toBe(false);
    expect(validate(HOME, Array(13).fill(box), room)).toMatchObject({ ok: false, reason: 'limit' });
    expect(validate(HOME, [place('low-shelf', 4, 3)], room)).toMatchObject({ ok: false, reason: 'floor' });
    expect(validate(HOME, [place('low-shelf', -4, 3, 1)], room)).toMatchObject({ ok: false, reason: 'floor' });
    expect(validate(HOME, [box, { ...box, copy: 2 }], room)).toMatchObject({ ok: false, reason: 'overlap' });
  });

  it('keeps clear of the fixtures, bowl approaches, sunbeam, window and every place by the player', () => {
    for (const [x, z] of [[-4, -2], [-2, 1], [-1, 1], [-1, 0], [1, -2], [0, -3], [3, 1]] as const) {
      expect(validate(HOME, [place('linen-box', x, z)], room).ok, `${x}, ${z}`).toBe(false);
    }
    for (const count of [1, 2, 3]) for (let i = 0; i < count; i++) {
      const company = { ...room, radii: Array(count).fill(0.22) };
      for (const [spread, z] of [[0.5, 0.56], [0.7, 0.669]] as const) {
        const { x, z: row } = gridCell(HOME, { x: (i - (count - 1) / 2) * spread, z });
        expect(validate(HOME, [place('linen-box', x, row)], company).ok).toBe(false);
      }
    }
  });

  it('keeps the active plan while considering cells and turns', () => {
    const base = { ...HOME };
    const active = buildLayout(base, [], room, on);
    let choices = 0;
    for (const piece of ITEM_IDS) for (const turns of [0, 1, 2, 3] as const) {
      choices += destinations(base, { piece, copy: 1, turns }, room).length;
    }
    expect(choices).toBeGreaterThan(24);
    expect(buildLayout(base, [], room, on)).toBe(active);
  });

  it('keeps the same plan for equal arrangements, without retaining mutable input', () => {
    const p = candidates(HOME, 'linen-box')[0]!;
    const list = [{ ...p, cell: { ...p.cell } }];
    const a = buildLayout(HOME, list, room, on);
    const b = buildLayout(HOME, [p], room, on);
    expect(a).toBe(b);
    expect(a).not.toBe(HOME);
    expect(a.placed).toEqual([p]);
    expect(Object.isFrozen(a.placed![0]!.cell)).toBe(true);
    expect(Object.isFrozen(a.obstacles)).toBe(true);
    list[0]!.cell.x += 100;
    expect(a.placed).toEqual([p]);
    expect(buildLayout(HOME, list, room, on)).toBe(HOME);
    expect(HOME.placed).toBeUndefined();
  });

  it('asks for clear floor near a toy or a dog, even after a previous visit to the same cell', () => {
    const p = candidates(HOME, 'linen-box')[0]!;
    const pos = centreOf(HOME, p);
    const current = buildLayout(HOME, [p], room, on);
    expect(validate(HOME, [p], { ...room, toys: { ball: { pos, heldBy: null, inFlight: null } } }))
      .toMatchObject({ ok: false, reason: 'toy' });
    const dogs = [{ pos, radius: 0.22 }];
    expect(validate(HOME, [p], { ...room, dogs })).toMatchObject({ ok: false, reason: 'company' });
    expect(validate(HOME, [], { ...room, current, dogs })).toMatchObject({ ok: false, reason: 'in-use' });
    expect(validate(HOME, [], { ...room, current, dogs: [] }).ok).toBe(true);
  });

  it('leaves a piece in place while a toy rests on it', () => {
    const runner = place('striped-runner', -4, 3);
    const current = buildLayout(HOME, [runner], room, on);
    const ball = { pos: centreOf(HOME, runner), heldBy: null, inFlight: null };
    const company = { ...room, current, toys: { ball } };
    expect(current.placed).toEqual([runner]);
    expect(validate(HOME, [runner], company).ok).toBe(true);
    expect(validate(HOME, [], company)).toEqual({ ok: false, reason: 'toy' });
    expect(buildLayout(HOME, [], company, on)).toBe(current);
    expect(validate(HOME, [], { ...company, toys: { ball: { ...ball, heldBy: 'dog-a' } } }).ok).toBe(true);
  });

  it('checks the original spot for a toy before moving a bed to another cell', () => {
    const bed = place('bed-2', 2, 1);
    const ball = { pos: { x: 1, z: -0.16 }, heldBy: null, inFlight: null };
    expect(distance(ball.pos, HOME.spots['bed-2'])).toBeLessThan(HOME.bedReach);
    expect(ball.pos.z + 0.2).toBeLessThan(boundsOf(HOME, bed).minZ);
    expect(validate(HOME, [bed], single).ok).toBe(true);
    expect(validate(HOME, [bed], { ...single, toys: { ball } })).toEqual({ ok: false, reason: 'toy' });
  });

  it('finds a place for each shop piece and keeps its walking and toss footprints together', () => {
    for (const id of ITEM_IDS) {
      const found = candidates(HOME, id);
      expect(found.length, id).toBeGreaterThan(0);
      for (const p of found) {
        const layout = buildLayout(HOME, [p], room, on);
        const item = PIECES[id];
        expect(isFree(centreOf(HOME, p), 0.01, layout), id).toBe(!item.blocksWalking);
        const furniture = propVolumes(layout);
        expect(furniture.length).toBe(propVolumes(HOME).length + (item.blocksWalking ? 1 : 0));
        if (item.blocksWalking) expect(furniture).toContainEqual({ kind: 'box', ...boundsOf(HOME, p), height: item.height });
        for (const shelf of layout.perches ?? []) {
          const entry = perchEntry(layout, shelf, 0.22);
          expect(entry).not.toBeNull();
          expect(isFree(entry!, 0.22, layout)).toBe(true);
        }
      }
    }
  });

  it('keeps a floor textile clear of the authored rug and the approach at the wall', () => {
    expect(validate(HOME, [place('round-weave', 1, 0)], room).ok).toBe(false);
    expect(validate(HOME, [place('round-weave', 1, -3)], room).ok).toBe(false);
  });

  it('keeps the last plan while a new proposal waits for room', () => {
    const p = place('linen-box', -4, 3);
    const current = buildLayout(HOME, [p], room, on);
    const dogs = [{ pos: centreOf(HOME, p), radius: 0.22 }];
    expect(buildLayout(HOME, [], { ...room, dogs, current }, on)).toBe(current);
    expect(validate(HOME, [p], { ...room, owned: { 'linen-box': { count: 100 } } }).ok).toBe(false);
  });

  it('checks only the perches on the floor when a previous list is supplied', () => {
    const { 'bed-1': at, ...spots } = HOME.spots;
    const base = { ...HOME, spots, obstacles: HOME.obstacles.filter((o) => distance(o, at) > 0) };
    const p = place('linen-box', -4, 3);
    const plan = { ...base, perches: base.perches?.filter((perch) => perch.spot !== 'bed-1') };
    expect(validate(plan, [p], room).ok).toBe(true);
    expect(validate(base, [p], room).ok).toBe(true);
    expect(perchHeightAt(buildLayout(base, [p], room, on), at)).toBe(0);
  });

  it('keeps a bed at the same height until its occupant has stepped off', () => {
    const base = HOME;
    const p = place('bed-2', 2, 1);
    const moved = buildLayout(base, [p], single, on);
    for (const [current, proposal] of [[base, [p]], [moved, []]] as const) {
      const pos = current.spots['bed-2']!;
      const company = { ...single, current, dogs: [{ pos, radius: 0.22 }] };
      expect(validate(base, proposal, company)).toMatchObject({ ok: false, reason: 'in-use' });
      const waiting = buildLayout(base, proposal, company, on);
      expect(waiting).toBe(current);
      expect(perchHeightAt(waiting, pos)).toBeCloseTo(0.06);
      expect(validate(base, proposal, { ...company, dogs: [{ pos: base.player, radius: 0.22 }] }).ok).toBe(true);
    }
  });

  it('checks the original footprint too when a piece goes back to its authored place', () => {
    const base = HOME;
    const p = place('bed-2', 2, 1);
    const current = buildLayout(base, [p], single, on);
    const pos = { x: 1, z: -0.2 };
    expect(pos.z + 0.22).toBeLessThan(boundsOf(base, p).minZ);
    const toys = { ball: { pos, heldBy: null, inFlight: null } };
    expect(validate(base, [], { ...single, current, toys })).toMatchObject({ ok: false, reason: 'toy' });
    const dogs = [{ pos, radius: 0.22 }];
    expect(validate(base, [], { ...single, current, dogs })).toMatchObject({ ok: false, reason: 'company' });
  });

  it('keeps a moved bed, rim, perch and approach together', () => {
    const base = HOME;
    const p = place('bed-2', 2, 1);
    expect(validate(base, [p], single).ok).toBe(true);
    expect(buildLayout(base, [p], room, on)).toBe(HOME);
    const layout = buildLayout(base, [p], single, on);
    const spot = layout.spots['bed-2']!;
    expect(spot).toMatchObject(centreOf(base, p));
    expect(distance(spot, HOME.spots['bed-2'])).toBeGreaterThan(0.01);
    expect(layout.obstacles.some((o) => distance(o, spot) === 0 && o.r === layout.bedReach)).toBe(true);
    expect(perchHeightAt(layout, spot)).toBeCloseTo(0.06);
    const seat = layout.perches!.find((seat) => seat.spot === p.piece)!;
    const before = base.perches!.find((seat) => seat.spot === p.piece)!;
    expect(layout.perches!.filter((seat) => seat.spot === p.piece)).toHaveLength(1);
    // The old centre may be in the new approach. Only the translated perch can give it height.
    const dx = spot.x - HOME.spots['bed-2'].x, dz = spot.z - HOME.spots['bed-2'].z;
    expect(seat.minX).toBeCloseTo(before.minX + dx);
    expect(seat.minZ).toBeCloseTo(before.minZ + dz);
    const original = { ...base, perches: [before] };
    for (let x = 0.35; x < 1.5; x += 0.05) for (let z = -0.2; z < 0.92; z += 0.05) {
      expect(perchHeightAt(layout, { x, z })).toBeCloseTo(perchHeightAt(original, { x: x - dx, z: z - dz }), 9);
    }
  });
});
