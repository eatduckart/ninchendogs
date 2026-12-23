import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import type { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameFeatures } from '../../config/gates';
import { createHomeScene } from './homeScene';
import { HOME } from './layout';
import { SIDE_LAMP_ID } from './sideLamps';
import { silentCanvas } from './silentCanvas';

const at = (hour: number) => new Date(2026, 11, 21, hour);
let engine: NullEngine | null = null;
afterEach(() => { engine?.dispose(); engine = null; });

function build(features: GameFeatures, clock: () => Date | null) {
  silentCanvas();
  engine ??= new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const home = createHomeScene(scene, HOME, 'balanced', features, clock);
  const fill = scene.getLightByName('room fill') as HemisphericLight;
  const key = scene.getLightByName('window sun') as DirectionalLight;
  const patch = scene.getMeshByName('lamplight patch');
  return { scene, home, fill, key, patch };
}

describe('room daylight', () => {
  it.each([17, 19, 21, 23, 0, 4])('uses only wall lamps in the room at %i:00, even on a new mesh', (hour) => {
    const { scene, key, fill } = build({ 'home.daylight': 'local-clock-lamps', 'home.outside': 'pocket-park' }, () => at(hour));
    expect(key.intensity).toBe(0);
    expect(fill.intensity).toBe(0);
    expect(scene.getMeshByName('sunbeam')?.material?.alpha).toBe(0);
    for (const surface of [new Mesh('later arrival', scene), scene.getMeshByName('floor: honey oak floor')!,
      scene.getMeshByName('floor: dusty blue rug')!, scene.getMeshByName('walls: plaster')!]) {
      const active = surface.lightSources.filter((light) => light.intensity > 0);
      expect(active.length).toBeGreaterThanOrEqual(2);
      expect(active.every((light) => light.name.startsWith(SIDE_LAMP_ID))).toBe(true);
    }
  });

  it('keeps a contact shadow under each subject as the window light eases away and back', () => {
    let time: Date | null = at(13);
    const { scene, home, key, fill } = build({ 'home.daylight': 'local-clock-lamps' }, () => time);
    const shadowMap = key.getShadowGenerator()!.getShadowMap()!;
    expect(shadowMap.refreshRate).toBe(1);
    const subjects = ['one', 'two'].map((name, i) => {
      const root = new TransformNode(name, scene);
      root.position.set(i * 0.7, i * 0.35, -0.2);
      root.computeWorldMatrix(true);
      home.lighting.addBlob(root, 0.3);
      return root;
    });
    const shadows = subjects.map((root) => scene.getMeshByName(`soft shadow under ${root.name}`)!);
    const step = (seconds: number) => {
      home.lighting.stepTime(seconds);
      home.lighting.update();
    };
    const lamp = scene.lights.find((light) => light.name.startsWith(SIDE_LAMP_ID))!;
    step(0);
    expect(lamp.intensity).toBe(0);
    expect(shadows.every((shadow) => !shadow.isEnabled())).toBe(true);
    time = at(19);
    step(0.5);
    expect(lamp.intensity).toBeGreaterThan(0);
    expect(key.intensity).toBeGreaterThan(0);
    expect(key.intensity).toBeLessThan(0.6);
    expect(shadows[0].visibility).toBeGreaterThan(0);
    expect(shadows[0].visibility).toBeLessThan(1);
    step(30);
    expect(key.intensity).toBe(0);
    expect(fill.intensity).toBe(0);
    expect(shadowMap.refreshRate).toBe(0);
    for (const quality of ['low', 'balanced', 'high'] as const) {
      home.setQuality(quality);
      step(0);
      shadows.forEach((shadow, i) => {
        expect(shadow.isEnabled()).toBe(true);
        expect(shadow.visibility).toBe(1);
        expect(shadow.position.x).toBeCloseTo(subjects[i].position.x);
        expect(shadow.position.z).toBeCloseTo(subjects[i].position.z);
        expect(shadow.position.y).toBeGreaterThan(subjects[i].position.y);
      });
    }
    subjects[1].setEnabled(false);
    step(0);
    expect(shadows.map((mesh) => mesh.isEnabled())).toEqual([true, false]);
    time = null;
    step(30);
    expect(key.intensity).toBe(0.6);
    expect(shadowMap.refreshRate).toBe(1);
    expect(fill.intensity).toBe(0.74);
    expect(lamp.intensity).toBe(0);
    expect(shadows.every((shadow) => !shadow.isEnabled())).toBe(true);
  });

  it('keeps the current light and geometry when the local-clock gate is off', () => {
    const usual = build({}, () => { throw new Error('The visual clock should stay off.'); });
    const daytime = build({ 'home.daylight': 'daytime' }, () => at(23));
    for (const scene of [usual, daytime]) {
      expect(scene.fill.intensity).toBe(0.74);
      expect(scene.fill.diffuse.toHexString()).toBe('#FFF8EC');
      expect(scene.key.intensity).toBe(0.6);
      expect(scene.key.direction.asArray()).toEqual([0.35, -0.78, 0.52]);
      expect(scene.key.shadowEnabled).toBe(true);
      expect(scene.patch).toBeNull();
    }
  });

  it.each(['local-clock', 'local-clock-lamps'] as const)('keeps a side-lit floor patch with %s, with shadows still enabled', (choice) => {
    const view = build({ 'home.daylight': choice }, () => at(23));
    const sunbeam = view.scene.getMeshByName('sunbeam')!;
    expect(view.patch?.position.x).toBe(sunbeam.position.x);
    expect(view.patch?.position.z).toBe(sunbeam.position.z);
    expect(view.patch?.position.y).toBeGreaterThan(sunbeam.position.y);
    expect(view.patch?.material?.alpha).toBeCloseTo(choice === 'local-clock-lamps' ? 0.85 * 0.35 : 0.85);
    expect(sunbeam.material?.alpha).toBe(0);
    expect(view.key.direction.y).toBe(-0.3);
    expect(view.key.shadowEnabled).toBe(true);
  });

  it.each(['local-clock', 'local-clock-lamps'] as const)('returns to the usual daytime light gently with %s when the device setting asks', (choice) => {
    let time: Date | null = at(23);
    const view = build({ 'home.daylight': choice }, () => time);
    const initial = view.patch!.material!.alpha;
    time = null;
    view.home.lighting.stepTime(0.5);
    expect(view.patch?.material?.alpha).toBeGreaterThan(0);
    expect(view.patch?.material?.alpha).toBeLessThan(initial);
    for (let i = 0; i < 30; i++) view.home.lighting.stepTime(1);
    expect(view.patch?.material?.alpha).toBe(0);
    expect(view.scene.getMeshByName('sunbeam')?.material?.alpha).toBe(1);
    expect(view.key.intensity).toBe(0.6);
    expect(view.fill.intensity).toBe(0.74);
  });
});
