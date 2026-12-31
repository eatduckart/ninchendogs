import { describe, expect, it } from 'vitest';
import { ITEM_IDS, type ItemId } from '../game/ids';
import { MAX_PLACED, type Arrangement, type Placement } from '../game/items';
import { emptySave } from '../save/schema';
import { withWallet } from '../save/wallet';
import { arrange, type Company, type Reason } from '../scenes/home/arrangement';
import { centreOf } from '../scenes/home/grid';
import { HOME, type HomeLayout } from '../scenes/home/layout';
import { draws } from '../sim/robot';
import { createArranging, savedRoom } from './arranging';

const piece = (id: Placement['piece'], x: number, z: number, turns: Placement['turns'] = 0, copy = 1): Placement => ({ piece: id, copy, cell: { x, z }, turns });

function room(owned: Partial<Record<ItemId, number>>, placed: Arrangement = [], radii = [0.22, 0.207]) {
  const has = Object.fromEntries(Object.entries(owned).map(([id, count]) => [id, { count }]));
  const live: { dogs: NonNullable<Company['dogs']>; toys: NonNullable<Company['toys']>; layout: HomeLayout; says: Reason | 'notReady' | null; puts: Arrangement[] } =
    { dogs: [], toys: {}, layout: HOME, says: null, puts: [] };
  const company = () => ({ owned: has, radii, current: live.layout, dogs: live.dogs, toys: live.toys });
  const put = (list: Arrangement) => {
    if (live.says) return live.says;
    const check = arrange(HOME, list, company());
    if (!check.ok) return check.reason;
    live.puts.push(list);
    live.layout = check.layout;
    return null;
  };
  if (placed.length > 0) expect(put(placed)).toBeNull();
  live.puts.length = 0;
  const arranging = createArranging({ base: HOME, company, put });
  return { live, arranging, view: () => arranging.view()!, inRoom: () => live.layout.placed ?? [] };
}

const HERE = { x: 1.2, z: 0.8 };

describe('arranging the room', () => {
  it('shows what is in storage and in the room, and nothing before it opens', () => {
    const r = room({ 'linen-box': 2, 'low-shelf': 1 }, [piece('linen-box', 4, 3)]);
    expect(r.arranging.view()).toBeNull();
    expect(r.arranging.marks()).toBeNull();
    r.arranging.step({ kind: 'bring-out', item: 'low-shelf' });
    expect(r.arranging.open).toBe(false);
    r.arranging.step({ kind: 'open' });
    expect(r.view()).toEqual({
      stored: [{ item: 'linen-box', count: 1 }, { item: 'low-shelf', count: 1 }],
      room: [{ piece: 'linen-box', copy: 1 }], held: null, note: null,
    });
    r.arranging.step({ kind: 'done' });
    expect(r.arranging.view()).toBeNull();
  });

  it('opens with a new piece in hand and sets it down with one tap on the floor', () => {
    const r = room({ 'low-shelf': 1 });
    r.arranging.step({ kind: 'open', bring: 'low-shelf' });
    expect(r.view().held).toEqual({ piece: 'low-shelf', copy: 1, inRoom: false, canPutAway: false, place: { number: 1, of: 2 } });
    expect(r.arranging.marks()).toMatchObject({ held: null, marked: piece('low-shelf', -4, 3) });
    // A finger lands beside the squares and still means the nearest one.
    r.arranging.tap({ piece: null, at: { x: 0.6, z: 0.45 } });
    expect(r.inRoom()).toEqual([piece('low-shelf', 3, 3)]);
    expect(r.view()).toMatchObject({ stored: [], held: { inRoom: true, canPutAway: true }, note: 'placed' });
    expect(r.arranging.marks()?.held).toEqual({ piece: 'low-shelf', copy: 1 });
  });

  it('leaves the piece in hand when the tap is well away from every square', () => {
    const r = room({ 'low-shelf': 1 });
    r.arranging.step({ kind: 'open', bring: 'low-shelf' });
    r.arranging.tap({ piece: null, at: { x: 0, z: -0.6 } });
    expect(r.live.puts).toEqual([]);
    expect(r.view()).toMatchObject({ held: { inRoom: false }, note: 'elsewhere' });
  });

  it('does the same with the step buttons alone', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open' });
    r.arranging.step({ kind: 'bring-out', item: 'linen-box' });
    const numbers = [];
    for (let i = 0; i < 5; i++) {
      numbers.push(r.view().held!.place!.number);
      r.arranging.step({ kind: 'mark', by: 1 });
    }
    expect(numbers).toEqual([1, 2, 3, 4, 1]);
    r.arranging.step({ kind: 'mark', by: -1 });
    const { marked } = r.arranging.marks()!;
    r.arranging.step({ kind: 'place' });
    expect(r.inRoom()).toEqual([marked]);
    r.arranging.step({ kind: 'mark', by: -1 });
    r.arranging.step({ kind: 'place' });
    expect(r.inRoom()).toHaveLength(1);
    expect(r.inRoom()).not.toEqual([marked]);
    r.arranging.step({ kind: 'put-away' });
    expect(r.inRoom()).toEqual([]);
    expect(r.view()).toEqual({ stored: [{ item: 'linen-box', count: 1 }], room: [], held: null, note: 'stored' });
  });

  it('offers only places that are allowed, whichever the piece and way round', () => {
    for (const item of ITEM_IDS) {
      const r = room({ [item]: 1 });
      r.arranging.step({ kind: 'open', bring: item });
      for (let i = 0; i < 4; i++) {
        const { places } = r.arranging.marks()!;
        expect(places.length).toBeGreaterThan(0);
        for (const at of places) expect(arrange(HOME, [at], { owned: { [item]: { count: 1 } }, radii: [0.22, 0.207] }).ok).toBe(true);
        r.arranging.step({ kind: 'turn' });
      }
    }
  });

  it('turns a piece where it stands, past a way round that has no room', () => {
    const r = room({ 'low-shelf': 1 }, [piece('low-shelf', 3, 3)]);
    r.arranging.step({ kind: 'open' });
    r.arranging.tap({ piece: { piece: 'low-shelf', copy: 1 }, at: HERE });
    r.arranging.step({ kind: 'turn' });
    expect(r.inRoom()).toEqual([piece('low-shelf', 3, 3, 2)]);
    expect(r.view().note).toBe('turned');
    r.arranging.step({ kind: 'turn' });
    expect(r.inRoom()).toEqual([piece('low-shelf', 3, 3, 0)]);
  });

  it('picks a standing piece before the square behind it, and a mat only when no square was meant', () => {
    const r = room({ 'linen-box': 1, 'round-weave': 1 }, [piece('linen-box', 4, 3), piece('round-weave', -4, 3)]);
    r.arranging.step({ kind: 'open' });
    const [box, mat] = [{ piece: 'linen-box', copy: 1 }, { piece: 'round-weave', copy: 1 }] as const;
    r.arranging.tap({ piece: mat, at: centreOf(HOME, piece('round-weave', -4, 3)) });
    expect(r.view().held).toMatchObject(mat);
    r.arranging.tap({ piece: box, at: centreOf(HOME, piece('linen-box', 3, 3)) });
    expect(r.view().held).toMatchObject(box);
    expect(r.live.puts).toEqual([]);
    r.arranging.tap({ piece: mat, at: centreOf(HOME, piece('linen-box', -3, 3)) });
    expect(r.inRoom()).toContainEqual(piece('linen-box', -3, 3));
  });

  it('keeps an original piece with nowhere else to stand where it is, with a calm line and no Put away', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open' });
    r.arranging.tap({ piece: { piece: 'bed-1', copy: 1 }, at: { x: 0.9, z: -0.8 } });
    expect(r.view()).toMatchObject({ held: { piece: 'bed-1', inRoom: true, canPutAway: false, place: null }, note: 'noSpace' });
    for (const kind of ['place', 'turn', 'put-away'] as const) r.arranging.step({ kind });
    expect(r.live.puts).toEqual([]);
    expect(r.inRoom()).toEqual([]);
    // With one dog at home a bed can move, so it can be chosen without a pointer too.
    const one = room({}, [], [0.22]);
    one.arranging.step({ kind: 'open' });
    expect(one.view().room).toEqual([{ piece: 'bed-2', copy: 1 }]);
    one.arranging.step({ kind: 'pick', piece: 'bed-2', copy: 1 });
    one.arranging.step({ kind: 'place' });
    expect(one.inRoom()).toMatchObject([{ piece: 'bed-2', copy: 1 }]);
    one.arranging.step({ kind: 'put-away' });
    expect(one.inRoom()).toHaveLength(1);
  });

  it('waits while a dog is on a piece, and offers it again once the dog steps off', () => {
    const at = piece('striped-runner', 3, 3);
    const r = room({ 'striped-runner': 1 }, [at]);
    r.arranging.step({ kind: 'open' });
    r.live.dogs = [{ pos: centreOf(HOME, at), radius: 0.2 }];
    r.arranging.step({ kind: 'pick', piece: 'striped-runner', copy: 1 });
    expect(r.view()).toMatchObject({ held: { place: null }, note: 'inUse' });
    r.arranging.step({ kind: 'put-away' });
    expect(r.view().note).toBe('inUse');
    expect(r.inRoom()).toEqual([at]);
    r.arranging.refresh();
    expect(r.view().note).toBe('inUse');
    // The line goes as the dog does, without another press. A toy still on its way counts too.
    r.live.dogs = [];
    r.live.toys = { ball: { pos: { x: 0, z: 0 }, heldBy: null, inFlight: { from: HERE, to: { x: 0, z: 0 }, startedAt: 0, duration: 1, height: 0, arc: 0 } } };
    r.arranging.refresh();
    expect(r.view().note).toBe('inUse');
    r.live.toys = {};
    r.arranging.refresh();
    expect(r.view()).toMatchObject({ held: { place: { number: 1 } }, note: null });
    r.arranging.step({ kind: 'pick', piece: 'striped-runner', copy: 1 });
    r.arranging.refresh();
    expect(r.view()).toMatchObject({ held: { place: { number: 1 } }, note: null });
  });

  it('takes a square away while a dog or a toy is there, and never sets a piece on either', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    const all = r.arranging.marks()!.places;
    expect(all).toHaveLength(4);
    r.live.toys = { ball: { pos: HERE, heldBy: null, inFlight: null } };
    r.arranging.refresh();
    expect(r.arranging.marks()!.places).toEqual([piece('linen-box', -4, 3), piece('linen-box', -3, 3)]);
    // Both squares on the other side go while a dog stands there, and the tap finds nowhere to set it.
    r.live.dogs = [{ pos: { x: -1.05, z: 0.7 }, radius: 0.2 }];
    r.arranging.tap({ piece: null, at: { x: -1.2, z: 0.8 } });
    expect(r.arranging.marks()).toMatchObject({ places: [], marked: null });
    expect(r.view().note).toBe('elsewhere');
    expect(r.inRoom()).toEqual([]);
    r.live.dogs = [];
    r.live.toys = {};
    r.arranging.refresh();
    expect(r.arranging.marks()!.places).toEqual(all);
  });

  it('says there is room for twelve, warmly, and changes nothing', () => {
    const r = room({ 'linen-box': 20 });
    const full = Array.from({ length: MAX_PLACED }, (_, i) => piece('linen-box', i, 0, 0, i + 1));
    r.live.layout = { ...HOME, placed: full };
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    expect(r.view()).toMatchObject({ held: null, note: 'limit' });
    expect(r.live.puts).toEqual([]);
  });

  it('keeps the piece in hand and says so when the room cannot be kept right now', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    r.live.says = 'notReady';
    r.arranging.step({ kind: 'place' });
    expect(r.view()).toMatchObject({ stored: [{ item: 'linen-box', count: 1 }], held: { inRoom: false }, note: 'notReady' });
    expect(r.inRoom()).toEqual([]);
  });

  it('never loses a piece over a long session of random steps', () => {
    const r = room({ 'linen-box': 2, 'book-stack': 1, 'low-shelf': 1, 'striped-runner': 1, 'round-weave': 2 });
    const { draw: next } = draws(7, 'arranging');
    const draw = (n: number) => Math.floor(next() * n);
    r.arranging.step({ kind: 'open' });
    for (let i = 0; i < 800; i++) {
      const { room: here } = r.view();
      const kind = draw(8);
      if (kind === 0) r.arranging.step({ kind: 'bring-out', item: ITEM_IDS[draw(ITEM_IDS.length)]! });
      else if (kind === 1 && here.length > 0) r.arranging.step({ kind: 'pick', ...here[draw(here.length)]! });
      else if (kind === 2) r.arranging.step({ kind: 'turn' });
      else if (kind === 3) r.arranging.step({ kind: 'put-away' });
      else if (kind === 4) r.arranging.step({ kind: 'mark', by: draw(2) ? 1 : -1 });
      else if (kind === 5) r.arranging.tap({ piece: null, at: { x: (draw(270) - 135) / 100, z: (draw(210) - 115) / 100 } });
      else r.arranging.step({ kind: 'place' });
      const { stored } = r.view(), placed = r.inRoom();
      expect(stored.reduce((n, s) => n + s.count, 0) + placed.length).toBe(7);
      expect(new Set(placed.map((p) => `${p.piece}:${p.copy}`)).size).toBe(placed.length);
    }
    expect(r.live.puts.length).toBeGreaterThan(50);
  });
});

describe('the saved room', () => {
  it('is the usual one for a save that never arranged it', () => {
    const save = emptySave('device-a', 'build-1', 0);
    expect(savedRoom(save)).toEqual({ placed: [], owned: {} });
    const mine = { ...withWallet(save), owned: { 'linen-box': { count: 1, paid: 4 } }, placement: { chosenAt: 5, placed: [piece('linen-box', 4, 3)] } };
    expect(savedRoom(mine)).toEqual({ placed: mine.placement.placed, owned: mine.owned });
  });
});
