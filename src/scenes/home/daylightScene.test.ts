import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import type { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameFeatures } from '../../config/gates';
import { createHomeScene } from './homeScene';
import { HOME } from './layout';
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
    expect(view.patch?.material?.alpha).toBe(0.85);
    expect(sunbeam.material?.alpha).toBe(0);
    expect(view.key.direction.y).toBe(-0.3);
    expect(view.key.shadowEnabled).toBe(true);
  });

  it.each(['local-clock', 'local-clock-lamps'] as const)('returns to the usual daytime light gently with %s when the device setting asks', (choice) => {
    let time: Date | null = at(23);
    const view = build({ 'home.daylight': choice }, () => time);
    time = null;
    view.home.lighting.stepTime(0.5);
    expect(view.patch?.material?.alpha).toBeGreaterThan(0);
    expect(view.patch?.material?.alpha).toBeLessThan(0.85);
    for (let i = 0; i < 30; i++) view.home.lighting.stepTime(1);
    expect(view.patch?.material?.alpha).toBe(0);
    expect(view.scene.getMeshByName('sunbeam')?.material?.alpha).toBe(1);
    expect(view.key.intensity).toBe(0.6);
    expect(view.fill.intensity).toBe(0.74);
  });
});
