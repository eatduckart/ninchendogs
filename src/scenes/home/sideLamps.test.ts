import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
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
  const lamps = buildSideLamps(scene, HOME, [wall]);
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
      expect(bounds.maximumWorld.z).toBeLessThan(HOME.floor.minZ);
      expect(Math.abs(bounds.minimumWorld.x)).toBeLessThan(HOME.roomHalfWidth);
      expect(Math.abs(bounds.maximumWorld.x)).toBeLessThan(HOME.roomHalfWidth);
      // Each mesh is merged by finish across the two wall supports. Check real vertices.
      const positions = mesh.getVerticesData('position')!;
      for (let i = 0; i < positions.length; i += 3) {
        expect(Math.abs(positions[i])).toBeGreaterThan(HOME.window.halfWidth + 0.04);
      }
      expect(mesh.isPickable).toBe(false);
      expect(mesh.isWorldMatrixFrozen).toBe(true);
    }
  });

  it('uses two low soft wall lights with a warm tint, no shadow maps or dog-facing highlights', () => {
    const { lamps, wall, floor } = study();
    expect(lamps.lights).toHaveLength(2);
    for (const light of lamps.lights) {
      expect(light.includedOnlyMeshes).toHaveLength(1);
      expect(light.includedOnlyMeshes[0]).toBe(wall);
      expect(light.canAffectMesh(floor)).toBe(false);
      expect(light.position.y).toBeLessThan(1.4);
      expect(light.specular.asArray()).toEqual([0, 0, 0]);
      expect(light.diffuse.r).toBeGreaterThan(light.diffuse.b);
      expect(light.shadowEnabled).toBe(false);
      expect(light.intensity).toBe(0);
    }
    lamps.setAmount(0.5);
    expect(lamps.lights.every((light) => light.intensity > 0 && light.intensity <= 0.25)).toBe(true);
    const evening = lamps.lights[0].intensity;
    lamps.setAmount(0.85);
    expect(lamps.lights[0].intensity).toBeGreaterThan(evening);
    expect(lamps.lights[0].intensity).toBeLessThanOrEqual(0.35);
    lamps.setAmount(0);
    expect(lamps.lights.every((light) => light.intensity === 0)).toBe(true);
  });

  it('centres the fixtures in the layout plaster strips when the wall dimensions change', () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const wall = new Mesh('test wall', scene);
    const wider = { ...HOME, roomHalfWidth: 2.05, wallZ: -1.65, window: { ...HOME.window, sill: 0.52 } };
    const lamps = buildSideLamps(scene, wider, [wall]);
    for (const light of lamps.lights) {
      expect(Math.abs(light.position.x)).toBeCloseTo((wider.roomHalfWidth + wider.window.halfWidth) / 2);
      expect(light.position.y).toBeCloseTo(wider.window.sill + 0.62);
      expect(light.position.z).toBeCloseTo(wider.wallZ + 0.22);
    }
    for (const mesh of lamps.meshes) {
      const bounds = mesh.getBoundingInfo().boundingBox;
      expect(bounds.minimumWorld.z).toBeGreaterThanOrEqual(wider.wallZ - 0.001);
      expect(bounds.maximumWorld.z).toBeLessThan(wider.wallZ + 0.24);
      expect(Math.abs(bounds.maximumWorld.x)).toBeLessThan(wider.roomHalfWidth);
    }
  });

  it('builds lamps only for their separate choice, with the same room key and daytime preference', () => {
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
      expect(lamps).toHaveLength(selected ? 2 : 0);
      const sun = scene.getLightByName('window sun')!;
      expect(sun.shadowEnabled).toBe(true);
      expect(sun.intensity).toBe(choice === 'daytime' ? 0.6 : 0.47);
      if (selected) {
        expect(lamps.every((light) => light.intensity > 0 && light.intensity < 0.15)).toBe(true);
        for (const light of lamps) {
          expect(light.includedOnlyMeshes).toHaveLength(1);
          expect(light.includedOnlyMeshes[0].material?.name).toBe('plaster');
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
      expect(lamps).toHaveLength(2);
      for (const light of lamps) expect(light.canAffectMesh(garden)).toBe(false);
      const gardenLight = scene.getLightByName('garden light')!;
      for (const mesh of scene.meshes.filter((candidate) => candidate.name.startsWith(SIDE_LAMP_ID))) {
        expect(gardenLight.canAffectMesh(mesh)).toBe(false);
      }
      scene.dispose();
    }
  });
});
