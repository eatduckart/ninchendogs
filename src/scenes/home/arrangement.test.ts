import { describe, expect, it } from 'vitest';
import { ITEM_IDS, PIECES, type PieceId, type Placement } from '../../game/items';
import { SPOT_IDS } from '../../game/ids';
import { en } from '../../strings/en';
import { distance } from '../../sim/math';
import { isFree, perchEntry } from '../../sim/navigation';
import { propVolumes } from '../../sim/tossPath';
import { buildLayout, destinations, validate, type Company } from './arrangement';
import { boundsOf, centreOf, gridCell } from './grid';
import { HOME, perchHeightAt, type HomeLayout } from './layout';

const on = { 'home.arrange': 'on' } as const;
const owned = Object.fromEntries(ITEM_IDS.map((piece) => [piece, { count: 20 }]));
const room: Company = { owned, radii: [0.2, 0.16] };
const widerFloor = { ...HOME, floor: { ...HOME.floor, minX: -1.65, maxX: 1.65 }, roomHalfWidth: 2 };
const place = (piece: PieceId, x: number, z: number, turns: Placement['turns'] = 0, copy = 1): Placement =>
  ({ piece, copy, cell: { x, z }, turns });

function candidates(layout: HomeLayout, piece: PieceId, company = room) {
  const found: Placement[] = [];
  for (const turns of [0, 1] as const) for (let z = -3; z <= 3; z++) for (let x = -5; x <= 5; x++) {
    const p = place(piece, x, z, turns);
    if (validate(layout, [p], company).ok) found.push(p);
  }
  return found;
}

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
    const wide = { ...HOME, floor: { ...HOME.floor, minX: -1.65, maxX: 1.65 } };
    expect(centreOf(wide, shelf)).toEqual(centreOf(HOME, shelf));
    for (let x = -4; x <= 4; x++) for (let z = -3; z <= 3; z++) {
      const p = place('linen-box', x, z);
      expect(gridCell(HOME, centreOf(HOME, p))).toEqual({ x, z });
    }
  });
});

describe('a proposed arrangement', () => {
  it('offers only whole-cell destinations that fit, including on a quarter turn', () => {
    const company = { owned, radii: [0.22, 0.207] };
    const counts = (base: HomeLayout, piece: PieceId) => ([0, 1, 2, 3] as const).flatMap((turns) =>
      destinations(base, { piece, copy: 1, turns }, company)).length;
    const original = ['bed-1', 'bed-2', 'rug', 'toy-basket'] as const;
    expect(original.map((piece) => counts(HOME, piece))).toEqual([0, 0, 0, 0]);
    expect(original.map((piece) => counts(widerFloor, piece))).toEqual([0, 5, 0, 0]);
    for (const piece of ITEM_IDS) {
      expect(counts(HOME, piece)).toBeGreaterThan(0);
      expect(counts(widerFloor, piece)).toBeGreaterThan(0);
    }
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
    const base = widerFloor;
    const p = candidates(base, 'bed-2')[0]!;
    const moved = buildLayout(base, [p], room, on);
    for (const [current, proposal] of [[base, [p]], [moved, []]] as const) {
      const pos = current.spots['bed-2']!;
      const company = { ...room, current, dogs: [{ pos, radius: 0.22 }] };
      expect(validate(base, proposal, company)).toMatchObject({ ok: false, reason: 'in-use' });
      const waiting = buildLayout(base, proposal, company, on);
      expect(waiting).toBe(current);
      expect(perchHeightAt(waiting, pos)).toBeCloseTo(0.06);
      expect(validate(base, proposal, { ...company, dogs: [{ pos: base.player, radius: 0.22 }] }).ok).toBe(true);
    }
  });

  it('checks the original footprint too when a piece goes back to its authored place', () => {
    const base = widerFloor;
    const p = candidates(base, 'bed-2')[0]!;
    const current = buildLayout(base, [p], room, on);
    const pos = { x: 0.66, z: 0.15 };
    const toys = { ball: { pos, heldBy: null, inFlight: null } };
    expect(validate(base, [], { ...room, current, toys })).toMatchObject({ ok: false, reason: 'toy' });
    const dogs = [{ pos, radius: 0.08 }];
    expect(validate(base, [], { ...room, current, dogs }).ok).toBe(false);
  });

  it('keeps a moved bed, rim, perch and approach together', () => {
    const base = widerFloor;
    const p = candidates(base, 'bed-2')[0]!;
    expect(p).toBeDefined();
    const layout = buildLayout(base, [p], room, on);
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
