import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { fakeContext } from '../../sim/testing';
import type { World } from '../../sim/types';
import { createWorld } from '../../sim/world';
import { BIRD_PERCH_Z, BIRD_VISIT_SECONDS, birdMomentAt } from './birdSchedule';
import { buildGardenBird } from './gardenBird';
import { createHomeScene } from './homeScene';
import { HOME } from './layout';
import { ROOM } from './room';
import { silentCanvas } from './silentCanvas';

let engine: NullEngine | null = null;
afterEach(() => { engine?.dispose(); engine = null; });

describe('the small code-built garden bird', () => {
  it('uses fewer than 500 triangles and is quietly hidden when there is no visit', () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const bird = buildGardenBird(scene);
    expect(scene.meshes.reduce((sum, mesh) => sum + mesh.getTotalIndices() / 3, 0)).toBeLessThan(500);
    expect(scene.meshes.every((mesh) => !mesh.isEnabled())).toBe(true);
    expect(scene.meshes.every((mesh) => !mesh.isPickable && !mesh.receiveShadows)).toBe(true);
    const at = { y: HOME.window.sill, z: HOME.wallZ + BIRD_PERCH_Z };
    const mullionBack = HOME.wallZ - ROOM.window.depth * 0.45 - ROOM.window.frame;
    for (const direction of [-1, 1] as const) {
      for (let i = 0; i <= Math.ceil(BIRD_VISIT_SECONDS * 24); i++) {
        const moment = birdMomentAt(i / 24, direction);
        bird.show(moment, at);
        expect(bird.root.position.y).toBe(at.y);
        expect(bird.root.position.z).toBeCloseTo(at.z - moment.depthOffset);
        for (const mesh of scene.meshes) {
          mesh.computeWorldMatrix(true);
          const { minimumWorld: min, maximumWorld: max } = mesh.getBoundingInfo().boundingBox;
          expect(min.y).toBeGreaterThanOrEqual(at.y - 0.002);
          for (const x of ROOM.mullions) if (min.x <= x + ROOM.window.frame && max.x >= x - ROOM.window.frame) {
            expect(max.z).toBeLessThan(mullionBack);
          }
          if (Math.max(Math.abs(max.x), Math.abs(min.x)) >= HOME.window.halfWidth - ROOM.window.frame) {
            expect(max.z).toBeLessThan(HOME.wallZ - ROOM.window.depth);
          }
        }
      }
    }
    bird.show(birdMomentAt(BIRD_VISIT_SECONDS / 2, 1), at);
    const body = scene.getMeshByName('garden bird feet')!;
    const xyz = body.getVerticesData(VertexBuffer.PositionKind)!;
    const world = body.computeWorldMatrix(true);
    let foot = 0;
    for (let i = 0; i < xyz.length; i += 3) if (xyz[i + 1] <= 0.01) {
      const point = Vector3.TransformCoordinates(Vector3.FromArray(xyz, i), world);
      expect(point.z).toBeGreaterThanOrEqual(HOME.wallZ - 0.16 - 0.001);
      expect(point.z).toBeLessThan(HOME.wallZ + 0.14);
      expect(Math.abs(point.x)).toBeLessThan(HOME.window.halfWidth);
      foot++;
    }
    expect(foot).toBeGreaterThan(0);
    bird.show(null, at);
    expect(scene.meshes.every((mesh) => !mesh.isEnabled())).toBe(true);
  });

  it.each(['painted', 'pocket-park', 'cottage-garden', 'courtyard'] as const)('draws only a permitted room visit with %s and clears it before drawing a back-facing look', (look) => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low', { 'home.outsideLife': 'bird', 'home.outside': look });
    const order = DOG_PACKS.map((p) => p.id);
    const start = createWorld(fakeContext(DOG_PACKS), { roster: order, seed: 42 });
    const world: World = { ...start, dogs: Object.fromEntries(order.map((id, i) => [id, {
      ...start.dogs[id], pos: { x: (i - 0.5) * 0.7, z: 0.65 }, heading: 0, lookAt: 'player' as const,
    }])) };
    const subjects = order.map((id) => ({ ...world.dogs[id].pos, y: 0, height: 0.5 }));
    const bird = scene.getTransformNodeByName('bird-garden')!;
    home.fit(390 / 844);
    const frame = (facesClearForBird: boolean, reduced = false) => {
      home.frameCamera(subjects, 1, reduced);
      home.update({ prev: world, curr: world, alpha: 1, simTime: world.t, gripOf: () => null, facesClearForBird });
    };
    for (let i = 0; i < 60; i++) { frame(true); expect(bird.isEnabled()).toBe(false); }
    let saw = false;
    for (let i = 60; i < 300; i++) {
      frame(true);
      if (bird.isEnabled()) { saw = true; break; }
    }
    expect(saw).toBe(true);
    frame(false);
    expect(bird.isEnabled()).toBe(false);
    for (let i = 0; i < 300; i++) { frame(true, true); expect(bird.isEnabled()).toBe(false); }
    const ordinary = new Scene(engine);
    createHomeScene(ordinary, HOME, 'low');
    expect(ordinary.getTransformNodeByName('bird-garden')).toBeNull();
  });
});
