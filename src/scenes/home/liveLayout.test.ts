import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { PointLight } from '@babylonjs/core/Lights/pointLight';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameFeatures } from '../../config/gates';
import type { Placement } from '../../game/items';
import { buildLayout } from './arrangement';
import { createHomeScene } from './homeScene';
import { HOME, type HomeLayout } from './layout';
import { silentCanvas } from './silentCanvas';

const on = { 'home.arrange': 'on' } as const;
const place = (piece: Placement['piece'], x: number, z: number, turns: Placement['turns'] = 0): Placement => ({ piece, copy: 1, cell: { x, z }, turns });
const company = { owned: { 'low-shelf': { count: 1 }, 'striped-runner': { count: 1 }, 'linen-box': { count: 1 } }, radii: [0.2] };
const shelf = buildLayout(HOME, [place('low-shelf', 3, 3), place('striped-runner', -4, 3)], company, on);
const box = buildLayout(HOME, [place('linen-box', -4, 3), place('bed-2', 2, 1)], company, on);
/** Room for one: nothing here can move the rug or the basket yet, so their turn is checked on a plan made by hand. */
const turned: HomeLayout = { ...HOME, placed: [place('rug', 0, 0, 1)], spots: { ...HOME.spots, rug: { x: 0.1, z: 0.1 }, 'toy-basket': { x: 0.4, z: -0.9 } } };

describe('a room that changes while it is on screen', () => {
  const engines: NullEngine[] = [];
  afterEach(() => {
    for (const engine of engines.splice(0)) engine.dispose();
  });

  function build(layout: HomeLayout, features: GameFeatures = on) {
    silentCanvas();
    const engine = new NullEngine();
    engines.push(engine);
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, layout, 'balanced', features);
    const drawn = () => scene.meshes.filter((m) => !m.name.startsWith('soft shadow')).map((m) => {
      m.computeWorldMatrix(true);
      const { minimumWorld: a, maximumWorld: b } = m.getBoundingInfo().boundingBox;
      return [m.name, m.material?.name, m.receiveShadows, m.isPickable, ...[a, b].flatMap((v) => [v.x, v.y, v.z].map((n) => n.toFixed(4)))].join(' ');
    }).sort();
    const casters = () => (scene.lights.flatMap((l) => l.getShadowGenerator()?.getShadowMap()?.renderList ?? [])).map((m) => m.name).sort();
    return { scene, home, drawn, casters };
  }

  it('draws the same room as one opened with that plan, with nothing kept from before', () => {
    expect([shelf.placed?.length, box.placed?.length]).toEqual([2, 2]);
    const live = build(HOME);
    const counts = [live.scene.materials.length, live.scene.textures.length, live.scene.lights.length];
    for (const next of [shelf, box, turned, HOME, box, shelf, HOME, turned, shelf, box]) {
      live.home.setLayout(next);
      const opened = build(next);
      expect(live.drawn()).toEqual(opened.drawn());
      expect(live.casters()).toEqual(opened.casters());
    }
    expect([live.scene.materials.length, live.scene.textures.length, live.scene.lights.length]).toEqual(counts);
  });

  it('has every new piece ready for the shadow map before the next draw', () => {
    const { scene, home } = build(HOME);
    const before = new Set(scene.meshes);
    const asked = vi.spyOn(Mesh.prototype, 'isReady');
    for (const next of [shelf, box, HOME]) {
      asked.mockClear();
      home.setLayout(next);
      const made = scene.meshes.filter((m) => !before.has(m));
      expect(made.length).toBeGreaterThan(0);
      for (const mesh of made) {
        expect(asked.mock.contexts).toContain(mesh);
        before.add(mesh);
      }
    }
    asked.mockRestore();
  });

  it('keeps the light of the lamps on the same rug', () => {
    const { scene, home } = build(HOME, { ...on, 'home.daylight': 'local-clock-lamps' });
    const lit = () => scene.lights.flatMap((l) => (l as PointLight).includedOnlyMeshes ?? []);
    const before = lit();
    expect(before.length).toBeGreaterThan(0);
    home.setLayout(turned);
    expect(lit()).toEqual(before);
    expect(before.every((m) => !m.isDisposed())).toBe(true);
  });

  it('answers a tap where things stand now', () => {
    const { home } = build(HOME);
    const down = (x: number, z: number) => home.pick({ origin: { x, y: 3, z }, direction: { x: 0, y: -1, z: 0 } });
    expect(down(-0.2, -1)).toMatchObject({ kind: 'prop', prop: 'toy-basket' });
    home.setLayout(turned);
    expect(down(-0.2, -1)?.kind).toBe('floor');
    expect(down(0.4, -0.9)).toMatchObject({ kind: 'prop', prop: 'toy-basket', at: { x: 0.4, z: -0.9 } });
  });

  it('keeps the view steady as a piece is set down', () => {
    const { home } = build(HOME);
    const dogs = [{ x: -0.3, y: 0, z: 0.4, height: 0.5 }, { x: 0.35, y: 0, z: 0.4, height: 0.4 }];
    const frame = () => {
      home.frameCamera(dogs, 1 / 60, false);
      return home.camera.position.clone();
    };
    home.fit(0.46);
    for (let i = 0; i < 300; i++) frame();
    let at = frame();
    for (const next of [shelf, box, shelf, HOME]) {
      home.setLayout(next);
      for (let i = 0; i < 90; i++) {
        const now = frame();
        expect(now.subtract(at).length()).toBeLessThan(0.002);
        at = now;
      }
    }
  });

  it('marks the places on the floor only while arranging, in flat shapes that take no taps', async () => {
    const { scene, home } = build(shelf);
    const marks = () => scene.meshes.filter((m) => m.name.startsWith('arranging') && m.isEnabled());
    const before = scene.meshes.length;
    home.markPlaces(null);
    expect(scene.meshes).toHaveLength(before);
    const places = [place('linen-box', 4, 3), place('linen-box', -4, 3)];
    home.markPlaces({ places, marked: places[0]!, held: { piece: 'low-shelf', copy: 1 } });
    expect(marks().map((m) => m.name).sort()).toEqual(['arranging frame ink', 'arranging frame paper', 'arranging lines', 'arranging squares']);
    for (const mesh of marks()) {
      mesh.computeWorldMatrix(true);
      const { minimumWorld: a, maximumWorld: b } = mesh.getBoundingInfo().boundingBox;
      expect(b.y - a.y).toBeCloseTo(0);
      expect(a.y).toBeGreaterThan(0.012);
      expect(b.y).toBeLessThan(0.02);
      expect(mesh.isPickable).toBe(false);
    }
    // Two squares, each on its own cell.
    expect(scene.getMeshByName('arranging squares')!.getTotalVertices()).toBe(8);
    const made = scene.meshes.length;
    await vi.waitFor(() => expect(scene.getMeshByName('arranging sample')).toBeNull());
    home.markPlaces({ places: [], marked: null, held: { piece: 'bed-1', copy: 1 } });
    expect(marks().map((m) => m.name).sort()).toEqual(['arranging frame ink', 'arranging frame paper']);
    home.markPlaces(null);
    expect(marks()).toEqual([]);
    expect(scene.meshes).toHaveLength(made - 1);
  });

  it('finds the piece under a finger, a standing one before a mat and the floor behind either', () => {
    const { home } = build(shelf);
    const down = (x: number, z: number) => home.pickPiece({ origin: { x, y: 3, z }, direction: { x: 0, y: -1, z: 0 } });
    expect(down(1.05, 0.8)).toMatchObject({ piece: { piece: 'low-shelf', copy: 1 }, at: { x: 1.05, z: 0.8 } });
    expect(down(-1.05, 0.8).piece).toEqual({ piece: 'striped-runner', copy: 1 });
    expect(down(0.95, -0.85).piece).toEqual({ piece: 'bed-1', copy: 1 });
    expect(down(-0.55, 0.1).piece).toEqual({ piece: 'rug', copy: 1 });
    // Most of the open floor is the rug (the shell's tests take this answer from here).
    expect(down(0, -0.6)).toEqual({ piece: { piece: 'rug', copy: 1 }, at: { x: 0, z: -0.6 } });
    expect(down(0, 0.8)).toEqual({ piece: null, at: { x: 0, z: 0.8 } });
    expect(down(-1.2, -0.5).piece).toBeNull();
    expect(down(9, 0)).toEqual({ piece: null, at: null });
    home.setLayout(HOME);
    expect(down(1.05, 0.8).piece).toBeNull();
  });

  it('stays as it is for the same plan', () => {
    const { scene, home } = build(shelf);
    const before = [...scene.meshes];
    home.setLayout(shelf);
    expect(scene.meshes).toEqual(before);
  });
});
