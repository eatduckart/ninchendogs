import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { FOOD_IDS } from '../../game/ids';
import { buildFoodPieces, createFoodPiece } from './foodPieces';
import { HOME } from './layout';
import { createHomeMaterials } from './materials';
import { BOWL_INSIDE, buildProps } from './props';
import { silentCanvas } from './silentCanvas';

let engine: NullEngine | null = null;
afterEach(() => { engine?.dispose(); engine = null; });
function makeScene(): Scene {
  silentCanvas();
  engine ??= new NullEngine();
  return new Scene(engine);
}

describe('food pieces in the bowl', () => {
  it('builds one distinct merged mesh per food, within the inside of a full bowl', () => {
    const counts = new Set<number>();
    const shapes = new Set<number>();
    for (const id of FOOD_IDS) {
      const scene = makeScene();
      const food = buildFoodPieces(scene, id, new StandardMaterial('food', scene));
      expect(scene.meshes).toEqual([food.mesh]);
      expect(food.mesh.getTotalIndices()).toBeGreaterThan(0);
      expect(food.mesh.getTotalIndices() / 3).toBeLessThanOrEqual(3500);
      counts.add(food.pieceCount);
      shapes.add(food.mesh.getTotalVertices());
      const vertices = food.mesh.getVerticesData('position')!;
      for (let i = 0; i < vertices.length; i += 3) {
        expect(Math.hypot(vertices[i], vertices[i + 2])).toBeLessThan(BOWL_INSIDE.floorR);
        expect(vertices[i + 1]).toBeGreaterThanOrEqual(-0.001);
        expect(vertices[i + 1] + BOWL_INSIDE.floorY).toBeLessThan(0.085);
      }
    }
    expect(counts.size).toBe(4);
    expect(shapes.size).toBe(4);
  });

  it('gives the four individual pieces their everyday shapes', () => {
    const scene = makeScene();
    const dimensions = (id: (typeof FOOD_IDS)[number]) => {
      const piece = createFoodPiece(scene, id);
      piece.computeWorldMatrix(true);
      return piece.getBoundingInfo().boundingBox.extendSizeWorld.scale(2);
    };
    const pellet = dimensions('kibble');
    expect(pellet.x).toBeCloseTo(pellet.z, 3);
    expect(pellet.y).toBeGreaterThan(pellet.x * 0.7);
    const salmon = dimensions('salmon');
    expect(salmon.x).toBeGreaterThan(pellet.x);
    expect(salmon.y).toBeGreaterThan(0.014);
    const shred = dimensions('chicken');
    expect(shred.x).toBeGreaterThan(shred.z * 1.8);
    const biscuit = dimensions('biscuit');
    expect(biscuit.x).toBeCloseTo(biscuit.z, 3);
    expect(biscuit.y).toBeLessThan(biscuit.x / 3);
  });

  it('shows fewer full-size pieces during a meal and can serve the whole bowl again', () => {
    const scene = makeScene();
    const food = buildFoodPieces(scene, 'kibble', new StandardMaterial('food', scene));
    food.setFraction(1);
    const full = food.mesh.subMeshes[0].indexCount;
    food.setFraction(0.4);
    expect(food.mesh.isEnabled()).toBe(true);
    expect(food.mesh.subMeshes[0].indexCount).toBeGreaterThan(0);
    expect(food.mesh.subMeshes[0].indexCount).toBeLessThan(full);
    expect(food.mesh.scaling.asArray()).toEqual([1, 1, 1]);
    food.setFraction(0);
    expect(food.mesh.isEnabled()).toBe(false);
    food.setFraction(1);
    expect(food.mesh.isEnabled()).toBe(true);
    expect(food.mesh.subMeshes[0].indexCount).toBe(full);
  });

  it('shows only the served shape and keeps the usual heap behind the default option', () => {
    const scene = makeScene();
    const props = buildProps(scene, HOME, createHomeMaterials(scene), 'pieces');
    for (const id of FOOD_IDS) {
      props.setBowls({ food: id, foodLeft: 1, water: 1 });
      expect(scene.meshes.filter((mesh) => mesh.name.endsWith(' food pieces') && mesh.isEnabled()).map((mesh) => mesh.name)).toEqual([`${id} food pieces`]);
    }
    props.setBowls({ food: null, foodLeft: 0, water: 1 });
    expect(scene.meshes.some((mesh) => mesh.name.endsWith(' food pieces') && mesh.isEnabled())).toBe(false);
    const original = makeScene();
    buildProps(original, HOME, createHomeMaterials(original));
    expect(original.meshes.some((mesh) => mesh.name.endsWith(' food pieces'))).toBe(false);
  });
});
