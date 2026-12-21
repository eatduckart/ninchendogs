/** Code-built food portions. The bowl keeps one mesh for each food, with whole pieces drawn. */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { FoodId } from '../../game/ids';
import { seeded } from './paint';

export interface FoodPieces {
  readonly mesh: Mesh;
  readonly pieceCount: number;
  setFraction(fraction: number): void;
}

interface Layer {
  readonly count: number;
  readonly spread: number;
  readonly y: number;
}

/** Positions relative to the inside floor. Later layers are closer to the centre and on top. */
const LAYERS: Readonly<Record<FoodId, readonly Layer[]>> = {
  kibble: [{ count: 24, spread: 0.073, y: 0.011 }, { count: 12, spread: 0.048, y: 0.025 }, { count: 6, spread: 0.028, y: 0.041 }],
  salmon: [{ count: 13, spread: 0.065, y: 0.011 }, { count: 6, spread: 0.037, y: 0.026 }, { count: 3, spread: 0.018, y: 0.044 }],
  chicken: [{ count: 18, spread: 0.064, y: 0.006 }, { count: 12, spread: 0.051, y: 0.015 }, { count: 8, spread: 0.036, y: 0.024 }, { count: 5, spread: 0.024, y: 0.035 }],
  biscuit: [{ count: 8, spread: 0.067, y: 0.005 }, { count: 6, spread: 0.047, y: 0.013 }, { count: 4, spread: 0.032, y: 0.023 }, { count: 3, spread: 0.021, y: 0.032 }],
};

/** One portion in its own local frame, also suitable for the later serving preview. */
export function createFoodPiece(scene: Scene, id: FoodId): Mesh {
  const name = `${id} portion`;
  switch (id) {
    case 'kibble': {
      const pellet = CreateIcoSphere(name, { radius: 0.010, subdivisions: 2, flat: false }, scene);
      pellet.scaling.y = 0.88;
      return pellet;
    }
    case 'salmon':
      return CreateCylinder(name, { diameterTop: 0.030, diameterBottom: 0.034, height: 0.018, tessellation: 4 }, scene);
    case 'chicken': {
      const strip = CreateTube(name, {
        path: [new Vector3(-0.018, 0, 0), new Vector3(-0.007, 0.001, 0.002), new Vector3(0.008, 0, -0.002), new Vector3(0.018, 0, 0.001)],
        radiusFunction: (index) => index === 0 || index === 3 ? 0.003 : 0.005,
        tessellation: 5, cap: Mesh.CAP_ALL,
      }, scene);
      strip.scaling.y = 0.72;
      return strip;
    }
    case 'biscuit':
      return CreateCylinder(name, { diameterTop: 0.032, diameterBottom: 0.035, height: 0.008, tessellation: 20 }, scene);
  }
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function buildFoodPieces(scene: Scene, id: FoodId, material: Material): FoodPieces {
  const rand = seeded(71);
  const parts: Mesh[] = [];
  const ends: number[] = [];
  let totalIndices = 0;
  for (const layer of LAYERS[id]) {
    const start = rand() * Math.PI * 2;
    for (let i = 0; i < layer.count; i++) {
      const part = createFoodPiece(scene, id);
      const angle = start + i * GOLDEN_ANGLE;
      const radius = Math.sqrt((i + 0.5) / layer.count) * layer.spread;
      part.position.set(Math.cos(angle) * radius, layer.y, Math.sin(angle) * radius);
      part.rotation.y = rand() * Math.PI * 2;
      part.scaling.scaleInPlace(0.88 + rand() * 0.24);
      // A little natural variation within the food's existing soft-cel colour.
      const tone = 0.84 + rand() * 0.16;
      const colours = Array.from({ length: part.getTotalVertices() }, () => [tone, tone, tone, 1]).flat();
      part.setVerticesData(VertexBuffer.ColorKind, colours);
      totalIndices += part.getTotalIndices();
      ends.push(totalIndices);
      parts.push(part);
    }
  }
  const mesh = Mesh.MergeMeshes(parts, true, true);
  if (!mesh || mesh.subMeshes.length !== 1 || mesh.getTotalIndices() !== totalIndices) {
    throw new Error('The bowl portions are not ready as one mesh.');
  }
  mesh.name = `${id} food pieces`;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.setEnabled(false);
  const portion = mesh.subMeshes[0];
  return {
    mesh,
    pieceCount: parts.length,
    setFraction(fraction) {
      const left = Math.min(1, Math.max(0, fraction));
      if (!(left > 0.02)) {
        mesh.setEnabled(false);
        return;
      }
      // Merged indices keep their original order. Upper layers finish first and each portion
      // retains its size. The full mesh and material stay allocated for the next serving.
      portion.indexCount = ends[Math.ceil(left * ends.length) - 1];
      mesh.setEnabled(true);
    },
  };
}
