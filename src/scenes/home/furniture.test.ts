import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { ITEM_IDS, PIECES, type Placement } from '../../game/items';
import { buildLayout } from './arrangement';
import { boundsOf, centreOf } from './grid';
import { HOME } from './layout';
import { createHomeLighting } from './lighting';
import { createHomeMaterials } from './materials';
import { buildProps } from './props';
import { buildRoom } from './room';
import { silentCanvas } from './silentCanvas';

describe('room pieces on the floor', () => {
  it.each(ITEM_IDS)('keeps %s inside every turn of its footprint and on the shared material and triangle budget', (piece) => {
    silentCanvas();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const materials = createHomeMaterials(scene);
    const lighting = createHomeLighting(scene, materials, 'low');
    const visitor = new TransformNode('visitor', scene);
    lighting.addBlob(visitor, 0.22);
    const shadow = scene.meshes.find((m) => m.material === materials.blob)!;
    const count = scene.materials.length;
    try {
      for (const turns of [0, 1, 2, 3] as const) {
        const p = { piece, copy: 1, cell: { x: -4, z: 2 }, turns };
        const layout = { ...HOME, placed: [p] };
        const { casters } = buildProps(scene, layout, materials);
        const { floors } = buildRoom(scene, layout, materials);
        const meshes = [...casters, ...floors].filter((m) => m.name.startsWith('piece-'));
        expect(meshes.length).toBeGreaterThan(0);
        expect(meshes.reduce((sum, m) => sum + m.getTotalIndices() / 3, 0)).toBeLessThanOrEqual(600);
        const b = boundsOf(HOME, p);
        let highest = 0;
        for (const mesh of meshes) {
          expect(Object.values(materials)).toContain(mesh.material);
          mesh.computeWorldMatrix(true);
          const box = mesh.getBoundingInfo().boundingBox;
          const min = box.minimumWorld, max = box.maximumWorld;
          expect(min.x).toBeGreaterThanOrEqual(b.minX - 1e-5);
          expect(min.y).toBeGreaterThanOrEqual(-1e-5);
          expect(min.z).toBeGreaterThanOrEqual(b.minZ - 1e-5);
          expect(max.x).toBeLessThanOrEqual(b.maxX + 1e-5);
          expect(max.z).toBeLessThanOrEqual(b.maxZ + 1e-5);
          highest = Math.max(highest, max.y);
        }
        expect(highest).toBeCloseTo(PIECES[piece].height, 7);
        if (!PIECES[piece].blocksWalking) {
          const at = centreOf(HOME, p);
          visitor.position.set(at.x, 0, at.z);
          visitor.computeWorldMatrix(true);
          lighting.update();
          expect(shadow.isEnabled()).toBe(true);
          expect(shadow.position.y).toBe(0.008);
          expect(PIECES[piece].height).toBeLessThanOrEqual(0.006);
          const rug = floors.find((m) => m.material === materials.rug)!;
          rug.computeWorldMatrix(true);
          expect(highest).toBeLessThanOrEqual(rug.getBoundingInfo().boundingBox.maximumWorld.y);
          expect(highest).toBeLessThan(shadow.position.y);
        }
        for (const mesh of meshes) {
          expect(casters.includes(mesh)).toBe(PIECES[piece].blocksWalking);
          expect(floors.includes(mesh)).toBe(!PIECES[piece].blocksWalking);
        }
      }
      expect(scene.materials.length).toBe(count);
    } finally {
      engine.dispose();
    }
  });

  it('turns a placed bed with its approach', () => {
    silentCanvas();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const p: Placement = { piece: 'bed-2', copy: 1, cell: { x: 2, z: 1 }, turns: 1 };
    const at = centreOf(HOME, p);
    try {
      const layout = buildLayout(HOME, [p], { radii: [0.22] }, { 'home.arrange': 'on' });
      expect(HOME.spots['bed-2'].facing).toBeCloseTo(Math.PI / 2);
      expect(layout.spots['bed-2']?.facing).toBeCloseTo(Math.PI);
      const props = buildProps(scene, layout, createHomeMaterials(scene));
      const pad = props.casters.find((m) => m.name === 'bed 2 cushion')!;
      expect(pad.position.x).toBeCloseTo(at.x);
      expect(pad.position.z).toBeCloseTo(at.z);
      expect(pad.rotation.y).toBeCloseTo(1.25 + Math.PI / 2);
    } finally {
      engine.dispose();
    }
  });
});
