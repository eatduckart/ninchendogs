import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { createHomeScene } from './homeScene';
import { HOME } from './layout';
import { buildSideLamps, SIDE_LAMP_ID } from './sideLamps';
import { silentCanvas } from './silentCanvas';

let engine: NullEngine | undefined;
afterEach(() => { engine?.dispose(); engine = undefined; });

function study() {
  engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const wall = new Mesh('test wall', scene);
  const floor = new Mesh('test floor', scene);
  const lamps = buildSideLamps(scene, HOME, { plaster: [wall], floor: [floor], outside: [] });
  return { scene, wall, floor, lamps };
}

describe('wall-mounted side lamps', () => {
  it('keeps every shape against the wall, above the furniture and clear of the window', () => {
    const { scene, lamps } = study();
    const meshes = scene.meshes.filter((mesh) => mesh.name.startsWith(SIDE_LAMP_ID));
    expect(meshes).toEqual(lamps.meshes);
    expect(meshes.length).toBeLessThanOrEqual(8);
    expect(meshes.reduce((total, mesh) => total + mesh.getTotalIndices() / 3, 0)).toBeLessThan(1200);
    for (const mesh of meshes) {
      const bounds = mesh.getBoundingInfo().boundingBox;
      expect(bounds.minimumWorld.y).toBeGreaterThan(0.85);
      expect(bounds.maximumWorld.y).toBeLessThan(1.5);
      expect(bounds.minimumWorld.z).toBeGreaterThanOrEqual(HOME.wallZ - 0.001);
      expect(bounds.maximumWorld.z).toBeGreaterThan(HOME.floor.maxZ);
      expect(Math.abs(bounds.minimumWorld.x)).toBeLessThanOrEqual(HOME.roomHalfWidth + 0.001);
      expect(Math.abs(bounds.maximumWorld.x)).toBeLessThanOrEqual(HOME.roomHalfWidth + 0.001);
      // Check every vertex on the four mounts, including their depth from the wall.
      const positions = mesh.getVerticesData('position')!;
      for (let i = 0; i < positions.length; i += 3) {
        expect(Math.abs(positions[i])).toBeGreaterThan(HOME.window.halfWidth + 0.04);
        if (positions[i + 2] <= HOME.wallZ + 0.24) continue;
        expect(positions[i + 2]).toBeGreaterThan(HOME.floor.maxZ);
        expect(Math.abs(positions[i])).toBeGreaterThan(HOME.roomHalfWidth - 0.24);
      }
      expect(mesh.isPickable).toBe(false);
      expect(mesh.isWorldMatrixFrozen).toBe(true);
    }
  });

  it('puts one low pair at the arch and one toward the player, with warm falloff and no highlights', () => {
    const { lamps, wall, floor } = study();
    expect(lamps.lights).toHaveLength(4);
    expect(wall.lightSources).toHaveLength(2);
    expect(floor.lightSources).toHaveLength(4);
    for (const light of lamps.lights) {
      expect(light.canAffectMesh(wall)).toBe(light.position.z < HOME.floor.minZ);
      expect(light.canAffectMesh(floor)).toBe(true);
      expect(light.range).toBeLessThan(7);
      expect(light.position.y).toBeLessThan(1.4);
      expect(light.specular.asArray()).toEqual([0, 0, 0]);
      expect(light.diffuse.r).toBeGreaterThan(light.diffuse.b);
      expect(light.shadowEnabled).toBe(false);
      expect(light.intensity).toBe(0);
    }
    lamps.setAmount(0.5);
    const half = lamps.lights.map((light) => light.intensity);
    lamps.setAmount(1);
    lamps.lights.forEach((light, i) => {
      expect(light.intensity).toBeGreaterThan(half[i]);
      expect(light.intensity).toBeLessThan(1);
    });
    lamps.setAmount(0);
    expect(lamps.lights.every((light) => light.intensity === 0)).toBe(true);
  });

  it('lights forward-facing surfaces from the back of the play area to its front corners', () => {
    const { lamps, scene } = study();
    const subject = new Mesh('moving subject', scene);
    lamps.setAmount(1);
    const lights = lamps.lights.filter((light) => light.canAffectMesh(subject));
    // StandardMaterial point-light response before colour or coat shading. Sample
    // low and high, including the seat, the far corners and the centre of the rug.
    for (const x of [HOME.floor.minX, 0, HOME.floor.maxX]) {
      for (const z of [HOME.floor.minZ, 0, HOME.floor.maxZ]) {
        for (const y of [0.23, 0.55, 0.85]) {
          const level = lights.reduce((sum, light) => {
            const p = light.position;
            const distance = Math.hypot(p.x - x, p.y - y, p.z - z);
            return sum + light.intensity * Math.max(0, p.z - z) / distance * Math.max(0, 1 - distance / light.range);
          }, 0);
          expect(level).toBeGreaterThan(0.45);
          expect(level).toBeLessThan(0.85);
        }
      }
    }
  });

  it('centres the fixtures in the layout plaster strips when the wall dimensions change', () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const wall = new Mesh('test wall', scene);
    const wider = { ...HOME, roomHalfWidth: 2.05, wallZ: -1.65, window: { ...HOME.window, sill: 0.52 } };
    const lamps = buildSideLamps(scene, wider, { plaster: [wall], floor: [], outside: [] });
    for (const light of lamps.lights) {
      expect(light.position.y).toBeGreaterThan(wider.window.sill + 0.708);
      expect(light.position.y).toBeLessThan(wider.window.sill + 0.815);
      if (light.position.z < wider.floor.minZ) {
        expect(Math.abs(light.position.x)).toBeCloseTo((wider.roomHalfWidth + wider.window.halfWidth) / 2);
        expect(light.position.z).toBeCloseTo(wider.wallZ + 0.21);
      } else {
        expect(Math.abs(light.position.x)).toBeCloseTo(wider.roomHalfWidth - 0.21);
        expect(light.position.z).toBeGreaterThan(wider.floor.maxZ);
      }
    }
    for (const mesh of lamps.meshes) {
      const bounds = mesh.getBoundingInfo().boundingBox;
      expect(bounds.minimumWorld.z).toBeGreaterThanOrEqual(wider.wallZ - 0.001);
      expect(bounds.maximumWorld.z).toBeGreaterThan(wider.floor.maxZ);
      expect(Math.abs(bounds.maximumWorld.x)).toBeLessThanOrEqual(wider.roomHalfWidth + 0.001);
    }
  });

  it('builds lamps only for their separate choice and respects the daytime preference', () => {
    silentCanvas();
    engine = new NullEngine();
    let hour: Date | null = new Date(2026, 11, 21, 23);
    for (const choice of ['daytime', 'local-clock', 'local-clock-lamps'] as const) {
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      const home = createHomeScene(scene, HOME, 'balanced', { 'home.daylight': choice }, () => hour);
      const selected = choice === 'local-clock-lamps';
      const lamps = scene.lights.filter((light) => light.name.startsWith(SIDE_LAMP_ID));
      expect(scene.meshes.filter((mesh) => mesh.name.startsWith(SIDE_LAMP_ID))).toHaveLength(selected ? 3 : 0);
      expect(lamps).toHaveLength(selected ? 4 : 0);
      const sun = scene.getLightByName('window sun')!;
      expect(sun.shadowEnabled).toBe(true);
      expect(sun.intensity).toBe(selected ? 0 : choice === 'daytime' ? 0.6 : 0.47);
      if (selected) {
        expect(lamps.every((light) => light.intensity > 0)).toBe(true);
        const late = new Mesh('later arrival', scene);
        late.material = new StandardMaterial('usual surface', scene);
        expect(late.lightSources.filter((light) => light.intensity > 0)).toHaveLength(2);
        for (const mesh of scene.meshes) {
          if (!(mesh.material instanceof StandardMaterial) || mesh.material.disableLighting) continue;
          expect(mesh.lightSources.length).toBeLessThanOrEqual(mesh.material.maxSimultaneousLights);
        }
        hour = null;
        for (let i = 0; i < 30; i++) home.frameCamera([], 1, true);
        expect(lamps.every((light) => light.intensity === 0)).toBe(true);
        expect(sun.intensity).toBe(0.6);
        expect(sun.shadowEnabled).toBe(true);
      }
      scene.dispose();
    }
  });

  it('keeps the side lamps and each garden on separate light scopes', () => {
    silentCanvas();
    engine = new NullEngine();
    for (const look of ['pocket-park', 'cottage-garden', 'courtyard'] as const) {
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      createHomeScene(scene, HOME, 'balanced', { 'home.daylight': 'local-clock-lamps', 'home.outside': look },
        () => new Date(2026, 11, 21, 23));
      const garden = scene.getMeshByName(`garden-${look}`)!;
      const lamps = scene.lights.filter((light) => light.name.startsWith(SIDE_LAMP_ID));
      expect(lamps).toHaveLength(4);
      for (const light of lamps) expect(light.canAffectMesh(garden)).toBe(false);
      const gardenLight = scene.getLightByName('garden light')!;
      for (const mesh of scene.meshes.filter((candidate) => candidate.name.startsWith(SIDE_LAMP_ID))) {
        expect(gardenLight.canAffectMesh(mesh)).toBe(false);
      }
      scene.dispose();
    }
  });
});
