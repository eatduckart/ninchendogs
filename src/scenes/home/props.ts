/**
 * Furniture and things the dogs use: two beds (numbered, never named after a dog), the food
 * and water bowls with what is in them, and the toy basket. Placed from the layout's spots.
 * The sofa is a model of its own (sofa.ts).
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { FOOD_IDS, type FoodId } from '../../game/ids';
import type { BowlState } from '../../sim/types';
import type { HomeLayout } from './layout';
import { furniture, turnOf } from './furniture';
import type { HomeMaterials } from './materials';
import { FOOD_COLOURS } from './palette';
import { seeded } from './paint';
import { buildFoodPieces } from './foodPieces';

/** Upright cylinders used for picking the props, metres. */
export const PROP_SHAPES = {
  'food-bowl': { radius: 0.15, height: 0.09 },
  'water-bowl': { radius: 0.14, height: 0.09 },
  'toy-basket': { radius: 0.18, height: 0.22 },
} as const;

/** The bowl's inside, where water and food sit (metres; radii from the bowl's centre). */
export const BOWL_INSIDE = { floorY: 0.024, rimY: 0.07, floorR: 0.098, rimR: 0.118 } as const;

const v = (x: number, y: number): Vector3 => new Vector3(x, y, 0);

export interface PropMeshes {
  /** Static meshes that cast shadows (merged later by material). */
  readonly casters: readonly Mesh[];
  /** Shows what is in the bowls this frame. */
  setBowls(bowls: BowlState): void;
}

function bowl(scene: Scene, name: string, at: { x: number; z: number }, scale: number, glaze: HomeMaterials['foodBowl'], inside: HomeMaterials['bowlInside']): Mesh[] {
  const outer = CreateLathe(`${name} glaze`, {
    shape: [v(0, 0.002), v(0.1, 0.002), v(0.106, 0), v(0.123, 0.012), v(0.135, 0.05), v(0.141, 0.074), v(0.137, 0.083), v(0.128, 0.085)],
    tessellation: 40,
    sideOrientation: Mesh.DOUBLESIDE,
  }, scene);
  outer.material = glaze;
  const inner = CreateLathe(`${name} inside`, {
    shape: [v(0.128, 0.085), v(0.12, 0.079), v(0.116, 0.07), v(0.108, 0.045), v(0.1, 0.03), v(0.07, 0.024), v(0, 0.024)],
    tessellation: 40,
    sideOrientation: Mesh.DOUBLESIDE,
  }, scene);
  inner.material = inside;
  for (const mesh of [outer, inner]) {
    mesh.position.set(at.x, 0, at.z);
    mesh.scaling.setAll(scale);
  }
  return [outer, inner];
}

function bed(scene: Scene, name: string, at: { x: number; z: number }, yaw: number, rim: HomeMaterials['linen'], cushion: HomeMaterials['linen'], base: HomeMaterials['linen'], bedsInTurn: boolean): Mesh[] {
  // The same oval base and pad height. On a bed turn the cushion reaches the
  // low piping, leaving the full length of the oval for stretching and curling.
  const edge = bedsInTurn ? { diameter: 0.634, thickness: 0.026 } : { diameter: 0.52, thickness: 0.13 };
  const ring = CreateTorus(`${name} rim`, { ...edge, tessellation: 32 }, scene);
  ring.position.set(0, bedsInTurn ? 0.064 : 0.07, 0);
  ring.material = rim;
  const pad = CreateCylinder(`${name} cushion`, { diameter: bedsInTurn ? 0.634 : 0.5, height: 0.05, tessellation: 32 }, scene);
  pad.position.set(0, 0.035, 0);
  pad.material = cushion;
  const foot = CreateCylinder(`${name} base`, { diameter: 0.66, height: 0.024, tessellation: 32 }, scene);
  foot.position.set(0, 0.012, 0);
  foot.material = base;
  const parts = [ring, pad, foot];
  for (const part of parts) {
    // An oval bed, turned a little toward the middle of the room.
    const local = part.position.clone();
    part.scaling.set(1.2, 1, 1);
    part.rotation.y = yaw;
    part.position.set(at.x + local.x, local.y, at.z + local.z);
  }
  return parts;
}

function basket(scene: Scene, at: { x: number; z: number }, m: HomeMaterials): Mesh[] {
  const body = CreateLathe('toy basket', {
    shape: [v(0, 0.012), v(0.12, 0.012), v(0.125, 0), v(0.152, 0.02), v(0.166, 0.12), v(0.173, 0.2)],
    tessellation: 36,
    sideOrientation: Mesh.DOUBLESIDE,
  }, scene);
  body.material = m.wicker;
  const rim = CreateTorus('toy basket rim', { diameter: 0.346, thickness: 0.028, tessellation: 36 }, scene);
  rim.position.y = 0.2;
  rim.material = m.wickerDark;
  for (const mesh of [body, rim]) mesh.position.set(at.x, mesh.position.y, at.z);
  return [body, rim];
}

/** A small heap of food with a few loose pieces on top, origin at the bowl's inside floor. */
function foodHeap(scene: Scene, m: HomeMaterials): Mesh {
  const rand = seeded(7);
  const parts = [CreateSphere('food heap', { diameter: 1, segments: 12 }, scene)];
  parts[0].scaling.set(0.19, 0.05, 0.19);
  for (let i = 0; i < 16; i++) {
    const piece = CreateSphere(`food piece ${i}`, { diameter: 0.026, segments: 6 }, scene);
    const angle = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 0.075;
    piece.position.set(Math.cos(angle) * r, 0.012 + (0.075 - r) * 0.25 + rand() * 0.006, Math.sin(angle) * r);
    parts.push(piece);
  }
  const heap = Mesh.MergeMeshes(parts, true, true) ?? parts[0];
  heap.material = m.food;
  return heap;
}

export function buildProps(scene: Scene, layout: HomeLayout, m: HomeMaterials, foodLook: 'heap' | 'pieces' = 'heap', bedsInTurn = false): PropMeshes {
  const spots = layout.spots;
  const water = CreateCylinder('water', { diameter: 1, height: 0.003, tessellation: 36 }, scene);
  water.material = m.water;
  const heap = foodLook === 'heap' ? foodHeap(scene, m) : null;
  const portions = foodLook === 'pieces' ? FOOD_IDS.map((id) => ({ id, pieces: buildFoodPieces(scene, id, m.food) })) : [];
  for (const mesh of [water, ...(heap ? [heap] : portions.map(({ pieces }) => pieces.mesh))]) {
    mesh.isPickable = false;
    mesh.receiveShadows = true;
  }
  const foodAt = spots['food-bowl'];
  for (const { pieces } of portions) pieces.mesh.position.set(foodAt.x, BOWL_INSIDE.floorY, foodAt.z);
  const casters = [
    ...bowl(scene, 'food bowl', spots['food-bowl'], 1, m.foodBowl, m.bowlInside),
    ...bowl(scene, 'water bowl', spots['water-bowl'], 0.93, m.waterBowl, m.bowlInside),
    ...(spots['bed-1'] ? bed(scene, 'bed 1', spots['bed-1'], (bedsInTurn ? Math.PI / 2 : -0.35) + turnOf(layout, 'bed-1'), m.linen, m.chambray, m.cushion, bedsInTurn) : []),
    // Along the right wall, turned a little toward the room.
    ...(spots['bed-2'] ? bed(scene, 'bed 2', spots['bed-2'], (bedsInTurn ? Math.PI / 2 : 1.25) + turnOf(layout, 'bed-2'), m.sage, m.cushion, m.sageDark, bedsInTurn) : []),
    ...basket(scene, spots['toy-basket'], m),
    ...furniture(scene, layout, m, 'caster'),
  ];
  const lastFood: { food: FoodId | null } = { food: null };
  return {
    casters,
    setBowls(bowls) {
      const level = Math.min(1, Math.max(0, bowls.water));
      water.setEnabled(level > 0.02);
      const waterAt = spots['water-bowl'];
      const r = (BOWL_INSIDE.floorR + (BOWL_INSIDE.rimR - BOWL_INSIDE.floorR) * level) * 0.93;
      water.position.set(waterAt.x, (BOWL_INSIDE.floorY + 0.006 + (BOWL_INSIDE.rimY - BOWL_INSIDE.floorY - 0.008) * level) * 0.93, waterAt.z);
      water.scaling.set(r * 2, 1, r * 2);

      const left = Math.min(1, Math.max(0, bowls.foodLeft));
      if (bowls.food !== null && bowls.food !== lastFood.food) {
        m.food.diffuseColor = Color3.FromHexString(FOOD_COLOURS[bowls.food]);
        m.food.emissiveColor = m.food.diffuseColor.scale(0.08);
        lastFood.food = bowls.food;
      }
      if (heap) {
        heap.setEnabled(bowls.food !== null && left > 0.02);
        heap.position.set(foodAt.x, BOWL_INSIDE.floorY, foodAt.z);
        heap.scaling.set(0.6 + 0.4 * left, Math.max(0.05, left), 0.6 + 0.4 * left);
      }
      for (const { id, pieces } of portions) pieces.setFraction(bowls.food === id ? left : 0);
    },
  };
}
