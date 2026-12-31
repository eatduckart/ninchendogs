import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ITEM_IDS } from '../game/ids';
import { MAX_PLACED } from '../game/items';
import { emptySave } from '../save/schema';
import { withWallet } from '../save/wallet';
import { arrange } from '../scenes/home/arrangement';
import { fitFarFraming } from '../scenes/home/camera';
import { centreOf } from '../scenes/home/grid';
import { createHomeScene, type HomeScene } from '../scenes/home/homeScene';
import { HOME } from '../scenes/home/layout';
import { silentCanvas } from '../scenes/home/silentCanvas';
import { draws } from '../sim/robot';
import { createArranging, savedRoom } from './arranging';
import { piece, room } from './arrangingFixtures';

const HERE = { x: 1.2, z: 0.8 };

/** The real room, asked as the view asks it: along the line from the camera on a phone to that point of the floor. */
let engine: NullEngine, home: HomeScene;
beforeAll(() => {
  silentCanvas();
  engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  home = createHomeScene(scene, HOME, 'low', { 'home.arrange': 'on' });
});
afterAll(() => engine.dispose());

/** A finger on this point of the floor, and what the room reports there. */
function touch(r: ReturnType<typeof room>, x: number, z: number) {
  home.setLayout(r.live.layout);
  const { position: origin } = fitFarFraming(390 / 844, HOME);
  const span = Math.hypot(x - origin.x, origin.y, z - origin.z);
  const under = home.pickPiece({ origin, direction: { x: (x - origin.x) / span, y: -origin.y / span, z: (z - origin.z) / span } });
  r.arranging.tap(under);
  return under;
}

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

  it('looks at nothing when it is closed without having been open, as every home does with arranging off', () => {
    const look = () => { throw new Error('No need to look at the room.'); };
    const arranging = createArranging({ base: HOME, company: look, put: look });
    arranging.close();
    expect([arranging.open, arranging.view(), arranging.marks()]).toEqual([false, null, null]);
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
    for (const [x, z, there] of [[0, 0.8, null], [0, -0.6, 'rug'], [0.3, 0.2, 'rug'], [0.95, -0.85, 'bed-1'], [1, 0.15, 'bed-2'], [-0.2, -1, 'toy-basket']] as const) {
      r.arranging.step({ kind: 'mark', by: 1 });
      expect(touch(r, x, z).piece?.piece ?? null).toBe(there);
      expect(r.view(), String(there)).toMatchObject({ held: { piece: 'low-shelf', inRoom: false }, note: 'elsewhere' });
    }
    expect(r.live.puts).toEqual([]);
  });

  it('takes an original in hand on a tap when nothing else is, or when it has somewhere to go', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open' });
    touch(r, 0, -0.6);
    expect(r.view()).toMatchObject({ held: { piece: 'rug', canPutAway: false }, note: 'noSpace' });
    const one = room({ 'linen-box': 1 }, [], [0.22]);
    one.arranging.step({ kind: 'open', bring: 'linen-box' });
    touch(one, 1, 0.15);
    expect(one.view().held).toMatchObject({ piece: 'bed-2', inRoom: true });
  });

  it('leaves a piece just set down where it is on a second tap, on it or beside it', () => {
    for (const [item, x, z] of [['linen-box', 1.2, 0.8], ['round-weave', 1.2, 0.8], ['low-shelf', 1.05, 0.8], ['striped-runner', 1.1, 0.75]] as const) {
      const r = room({ [item]: 1 });
      r.arranging.step({ kind: 'open', bring: item });
      touch(r, x, z);
      const set = r.inRoom();
      expect(set).toHaveLength(1);
      for (const [dx, dz] of [[0, 0], [0, 0], [0.04, 0.05], [0, -0.1], [0.12, 0.1]] as const) touch(r, x + dx, z + dz);
      expect(r.inRoom(), item).toEqual(set);
      expect(r.live.puts).toHaveLength(1);
      // Choosing it in the tray and then touching it is the same.
      r.arranging.step({ kind: 'let-be' });
      r.arranging.step({ kind: 'pick', piece: item, copy: 1 });
      touch(r, x, z);
      expect(r.live.puts, item).toHaveLength(1);
      // A square nearer the finger than the piece itself still means that square.
      touch(r, -1.2, 0.8);
      expect(r.live.puts, item).toHaveLength(2);
    }
  });

  it('takes the mat under the finger rather than a square beside it, with its neighbour in hand', () => {
    const r = room({ 'linen-box': 1, 'round-weave': 1 }, [piece('linen-box', 4, 3), piece('round-weave', 3, 3)]);
    r.arranging.step({ kind: 'open' });
    r.arranging.step({ kind: 'pick', piece: 'linen-box', copy: 1 });
    expect(touch(r, 0.9, 0.8).piece).toEqual({ piece: 'round-weave', copy: 1 });
    expect(r.view().held).toMatchObject({ piece: 'round-weave' });
    expect(r.live.puts).toEqual([]);
  });

  it('marks no place for a piece in the room until the player steps to one', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    r.arranging.step({ kind: 'mark', by: 1 });
    r.arranging.step({ kind: 'mark', by: 1 });
    r.arranging.step({ kind: 'mark', by: 1 });
    const { marked } = r.arranging.marks()!;
    // Pressed twice, or with the key held down.
    for (let i = 0; i < 4; i++) {
      r.arranging.step({ kind: 'place' });
      r.arranging.refresh();
      expect(r.inRoom()).toEqual([marked]);
      expect(r.view()).toMatchObject({ held: { inRoom: true, place: null }, note: 'placed' });
      expect(r.arranging.marks()).toMatchObject({ marked: null });
      expect(r.arranging.marks()!.places).toHaveLength(3);
    }
    r.arranging.step({ kind: 'turn' });
    expect(r.view()).toMatchObject({ held: { place: null }, note: 'turned' });
    r.arranging.step({ kind: 'let-be' });
    r.arranging.step({ kind: 'pick', piece: 'linen-box', copy: 1 });
    expect(r.view().held!.place).toBeNull();
    // The first step goes to the nearest, either way round.
    r.arranging.step({ kind: 'mark', by: -1 });
    expect(r.view().held!.place).toEqual({ number: 3, of: 3 });
    r.arranging.step({ kind: 'place' });
    expect(r.live.puts).toHaveLength(3);
  });

  it('says so when a step to another place finds none', () => {
    const r = room({ 'striped-runner': 1, 'low-shelf': 1 }, [piece('striped-runner', -4, 3), piece('low-shelf', 3, 3)]);
    r.arranging.step({ kind: 'open' });
    r.arranging.step({ kind: 'pick', piece: 'low-shelf', copy: 1 });
    r.arranging.step({ kind: 'turn' });
    expect(r.view().note).toBe('turned');
    r.arranging.step({ kind: 'mark', by: 1 });
    expect(r.view()).toMatchObject({ held: { place: null }, note: 'noSpace' });
  });

  it('keeps the piece in hand when the marked place has just been taken, and marks the nearest other', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    expect(r.arranging.marks()!.marked).toEqual(piece('linen-box', -4, 3));
    r.live.toys = { ball: { pos: { x: -1.2, z: 0.8 }, heldBy: null, inFlight: null } };
    r.arranging.step({ kind: 'place' });
    expect(r.live.puts).toEqual([]);
    expect(r.view()).toMatchObject({ held: { inRoom: false }, note: 'elsewhere' });
    // The square beside it would shut the toy in, so the nearest is across the room.
    expect(r.arranging.marks()!.marked).toEqual(piece('linen-box', 3, 3));
    r.arranging.step({ kind: 'place' });
    expect(r.inRoom()).toEqual([piece('linen-box', 3, 3)]);
  });

  it('says a piece was turned only when it was', () => {
    const at = piece('striped-runner', 3, 3);
    const r = room({ 'striped-runner': 1 }, [at]);
    r.arranging.step({ kind: 'open' });
    r.arranging.step({ kind: 'pick', piece: 'striped-runner', copy: 1 });
    r.live.dogs = [{ pos: { x: 1.05, z: 0.8 }, radius: 0.2 }];
    r.arranging.step({ kind: 'turn' });
    expect(r.view()).toMatchObject({ held: { inRoom: true }, note: 'inUse' });
    r.live.dogs = [];
    r.live.toys = { ball: { pos: { x: 1, z: 0.8 }, heldBy: null, inFlight: null } };
    r.arranging.refresh();
    r.arranging.step({ kind: 'turn' });
    expect(r.view().note).toBe('elsewhere');
    expect(r.inRoom()).toEqual([at]);
    r.live.toys = {};
    r.arranging.step({ kind: 'turn' });
    expect(r.view().note).toBe('turned');
    expect(r.inRoom()).toEqual([{ ...at, turns: 2 }]);
  });

  it('keeps the marked square while a piece from storage turns in hand', () => {
    const r = room({ 'low-shelf': 1 });
    r.arranging.step({ kind: 'open', bring: 'low-shelf' });
    r.arranging.step({ kind: 'mark', by: 1 });
    expect(r.arranging.marks()!.marked).toEqual(piece('low-shelf', 3, 3));
    r.arranging.step({ kind: 'turn' });
    expect(r.view()).toMatchObject({ held: { inRoom: false }, note: 'turned' });
    expect(r.arranging.marks()!.marked).toEqual(piece('low-shelf', 3, 3, 2));
  });

  it('lets the line about a toy on its way go when it lands, for a piece from storage too', () => {
    const r = room({ 'linen-box': 1 });
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    r.live.toys = { ball: { pos: { x: 0, z: 0 }, heldBy: null, inFlight: { from: { x: 0, z: 0 }, to: { x: 0, z: 0 }, startedAt: 0, duration: 1, height: 0, arc: 0 } } };
    r.arranging.step({ kind: 'place' });
    r.arranging.refresh();
    expect(r.view().note).toBe('inUse');
    r.live.toys = {};
    r.arranging.refresh();
    expect(r.view().note).toBeNull();
  });

  it('lets the line about a toy go once the toy is carried off, and says so if a dog is there instead', () => {
    const at = piece('striped-runner', 3, 3), toy = { ball: { pos: { x: 1.05, z: 0.8 }, heldBy: null, inFlight: null } };
    for (const kind of ['turn', 'put-away'] as const) {
      const r = room({ 'striped-runner': 1 }, [at]);
      r.arranging.step({ kind: 'open' });
      r.arranging.step({ kind: 'pick', piece: 'striped-runner', copy: 1 });
      r.live.toys = toy;
      r.arranging.step({ kind });
      r.arranging.refresh();
      expect(r.view().note, kind).toBe('elsewhere');
      r.live.dogs = [{ pos: { x: 1.05, z: 0.8 }, radius: 0.2 }];
      r.arranging.refresh();
      expect(r.view().note, kind).toBe('inUse');
      r.live.dogs = [];
      r.live.toys = {};
      r.arranging.refresh();
      expect(r.view(), kind).toMatchObject({ held: { inRoom: true, place: null }, note: null });
      expect(r.inRoom()).toEqual([at]);
    }
  });

  it('and for the square a tap or Place here was meant for', () => {
    const r = room({ 'linen-box': 1 });
    const toy = { ball: { pos: { x: -1.2, z: 0.8 }, heldBy: null, inFlight: null } };
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    for (const ask of [() => r.arranging.step({ kind: 'place' }), () => touch(r, -1.2, 0.8)]) {
      r.live.toys = {};
      r.arranging.refresh();
      while (r.arranging.marks()!.marked!.cell.x !== -4) r.arranging.step({ kind: 'mark', by: 1 });
      r.live.toys = toy;
      ask();
      r.arranging.refresh();
      expect(r.view()).toMatchObject({ held: { inRoom: false }, note: 'elsewhere' });
      r.live.toys = {};
      r.arranging.refresh();
      expect(r.view().note).toBeNull();
    }
    // A tap where no piece can go has no toy to wait for, so its line stays until the next step.
    touch(r, 0, -0.6);
    r.arranging.refresh();
    expect(r.view().note).toBe('elsewhere');
    expect(r.live.puts).toEqual([]);
  });

  it('goes on in a room that changed under it, with the same piece in hand', () => {
    const r = room({ 'linen-box': 1, 'low-shelf': 1 }, [piece('linen-box', 4, 3)]);
    r.arranging.step({ kind: 'open' });
    r.arranging.step({ kind: 'pick', piece: 'linen-box', copy: 1 });
    const other = arrange(HOME, [piece('linen-box', -4, 3), piece('low-shelf', 3, 3)], { owned: { 'linen-box': { count: 1 }, 'low-shelf': { count: 1 } }, radii: [0.22, 0.207] });
    if (!other.ok) throw new Error(other.reason);
    r.live.layout = other.layout;
    r.arranging.follow();
    expect(r.view()).toMatchObject({ held: { piece: 'linen-box', inRoom: true, place: null }, stored: [], note: null });
    r.arranging.step({ kind: 'put-away' });
    expect(r.inRoom()).toEqual([piece('low-shelf', 3, 3)]);
  });

  it('does not start over when it is opened again, and takes a new piece in hand', () => {
    const r = room({ 'linen-box': 1, 'low-shelf': 1 });
    r.arranging.step({ kind: 'open', bring: 'linen-box' });
    r.arranging.step({ kind: 'open' });
    expect(r.view().held).toMatchObject({ piece: 'linen-box' });
    r.arranging.step({ kind: 'open', bring: 'low-shelf' });
    expect(r.view().held).toMatchObject({ piece: 'low-shelf' });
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
    one.arranging.step({ kind: 'mark', by: 1 });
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
    expect(r.view()).toMatchObject({ held: { place: null }, note: null });
    expect(r.arranging.marks()!.places).toHaveLength(1);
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
    const seen = new Set<string>();
    for (let i = 0; i < 1600; i++) {
      // The dogs and a toy move about meanwhile, and now and then a toy flies.
      if (draw(4) === 0) {
        r.live.dogs = [0, 1].map(() => ({ pos: { x: (draw(270) - 135) / 100, z: (draw(210) - 115) / 100 }, radius: 0.2 }));
        const pos = { x: (draw(270) - 135) / 100, z: (draw(210) - 115) / 100 };
        r.live.toys = draw(3) === 0 ? {} : { ball: { pos, heldBy: null, inFlight: draw(4) === 0 ? { from: pos, to: pos, startedAt: 0, duration: 1, height: 0, arc: 0 } : null } };
        r.arranging.refresh();
      }
      const { room: here } = r.view();
      const kind = draw(9);
      if (kind === 0) r.arranging.step({ kind: 'bring-out', item: ITEM_IDS[draw(ITEM_IDS.length)]! });
      else if (kind === 1 && here.length > 0) r.arranging.step({ kind: 'pick', ...here[draw(here.length)]! });
      else if (kind === 2) r.arranging.step({ kind: 'turn' });
      else if (kind === 3) r.arranging.step({ kind: 'put-away' });
      else if (kind === 4) r.arranging.step({ kind: 'mark', by: draw(2) ? 1 : -1 });
      else if (kind === 5) r.arranging.tap({ piece: null, at: { x: (draw(270) - 135) / 100, z: (draw(210) - 115) / 100 } });
      else if (kind === 6) r.arranging.step({ kind: 'let-be' });
      else r.arranging.step({ kind: 'place' });
      r.arranging.refresh();
      // What the tray reads its buttons from holds in every state: see ArrangeTray.
      const { held, note, room: listed } = r.view(), { places, marked } = r.arranging.marks()!;
      expect(held?.place ?? null).toEqual(marked && { number: places.indexOf(marked) + 1, of: places.length });
      if (held && !held.inRoom) expect(marked === null).toBe(places.length === 0);
      if (held?.inRoom && !listed.some((p) => p.piece === held.piece && p.copy === held.copy)) expect(places).toEqual([]);
      if (held && note === null) expect(places.length).toBeGreaterThan(0);
      if (note === 'noSpace') expect(places).toEqual([]);
      if (!held) expect([null, 'limit', 'stored']).toContain(note);
      seen.add(`${held ? (held.inRoom ? 'in the room' : 'from storage') : 'choosing'}, ${places.length > 0 ? 'offered' : 'none'}, ${note}`);
      const { stored } = r.view(), placed = r.inRoom();
      expect(stored.reduce((n, s) => n + s.count, 0) + placed.length).toBe(7);
      expect(new Set(placed.map((p) => `${p.piece}:${p.copy}`)).size).toBe(placed.length);
    }
    expect(r.live.puts.length).toBeGreaterThan(50);
    for (const state of ['from storage, offered, elsewhere', 'from storage, none, elsewhere', 'in the room, offered, elsewhere', 'in the room, offered, inUse', 'in the room, none, inUse', 'in the room, none, noSpace']) expect(seen).toContain(state);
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
