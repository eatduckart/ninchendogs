import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';
import { DOG_PACKS } from '../../../src/dogs/registry';
import { PIECES } from '../../../src/game/items';
import { destinations } from '../../../src/scenes/home/arrangement';
import { furniture } from '../../../src/scenes/home/furniture';
import { HOME } from '../../../src/scenes/home/layout';
import { settleStudy, openEyes, weaveSample } from './page/weave-study';

it('enlarges the woven bands on the study floor only and stays below the contact plane', () => {
  const engine = new NullEngine();
  try {
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const fibre = { sage: new StandardMaterial('sage', scene), linen: new StandardMaterial('linen', scene) };
    const piece = 'round-weave';
    const choices = () => destinations(HOME, { piece, turns: 0, copy: 1 }, {
      owned: { [piece]: { count: 1 } }, radii: DOG_PACKS.map(p => p.radius),
    });
    const before = choices();
    const regular = () => furniture(scene, { ...HOME, placed: [before[0]] }, fibre, 'floor');
    const widths = layers => layers.map(m => {
      m.computeWorldMatrix(true);
      return Math.round(2000 * m.getBoundingInfo().boundingBox.extendSizeWorld.x);
    });
    const original = widths(regular());
    const sample = weaveSample(scene, { x: 0.36, z: 0.53 }, fibre);
    expect(sample.map(m => m.material.name)).toEqual(['sage', 'linen', 'sage']);
    expect(widths(sample)).toEqual([580, 493, 406]);
    for (const [i, m] of sample.entries()) {
      const box = m.getBoundingInfo().boundingBox;
      expect(box.centerWorld.x).toBeCloseTo(0.36, 6);
      expect(box.centerWorld.z).toBeCloseTo(0.53, 6);
      expect(box.minimumWorld.y).toBeCloseTo(0, 6);
      expect(box.maximumWorld.y).toBeCloseTo(0.004 + i * 0.001, 6);
      expect(box.maximumWorld.y).toBeLessThan(0.008);
      expect(box.maximumWorld.y).toBeLessThanOrEqual(PIECES[piece].height + 1e-8);
      expect(m.receiveShadows).toBe(true);
      expect(m.isPickable).toBe(false);
    }
    expect(widths(regular())).toEqual(original);
    expect(choices()).toEqual(before);
    expect(HOME.placed).toBeUndefined();
  } finally {
    engine.dispose();
  }
});

it('keeps the study clock still while an outline is preparing', async () => {
  const face = { part: 1 }, coat = { part: 2 };
  let renders = 0;
  const requested = [];
  const scene = {
    meshes: [
      { isEnabled: () => false, renderOutline: true, subMeshes: [{}] },
      { isEnabled: () => true, renderOutline: false, subMeshes: [{}] },
      { isEnabled: () => true, renderOutline: true, subMeshes: [face, coat] },
    ],
    whenReadyAsync: async (checkTargets) => { expect(checkTargets).toBe(true); },
    getOutlineRenderer: () => ({
      isReady(part, instances) {
        expect(instances).toBe(false);
        requested.push(part);
        return part === face || (part === coat && renders === 3);
      },
    }),
  };
  await settleStudy(scene, () => { renders++; });
  expect(renders).toBe(3);
  expect(requested).toEqual([face, coat, face, coat, face, coat]);
});

it('checks the authored lids as well as the procedural blink at the still', () => {
  const shapes = { blink: ['a', 'b'], lids: ['c'] };
  const pose = { blink: null, morphs: { a: 0, b: 0, c: 0 } };
  expect(openEyes(pose, shapes)).toBe(true);
  expect(openEyes({ ...pose, blink: 0.5 }, shapes)).toBe(false);
  expect(openEyes({ ...pose, morphs: { ...pose.morphs, b: 1 } }, shapes)).toBe(false);
  expect(openEyes({ ...pose, morphs: { ...pose.morphs, c: 0.1 } }, shapes)).toBe(false);
  expect(openEyes({ ...pose, morphs: { a: 0, b: 0 } }, shapes)).toBe(false);
});
