/** A room-only serving study. The bowl in the simulation is served immediately. */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { DogPack } from '../../dogs/types';
import { createSoftCelMaterial } from '../../engine/softCel';
import { FOOD_IDS, type FoodId } from '../../game/ids';
import { CARRY_M, FOOTPRINT_GAP_M, gripReach, headReach } from '../../sim/footprint';
import { clamp } from '../../sim/math';
import type { BowlState, Vec2 } from '../../sim/types';
import { createFoodPiece } from './foodPieces';
import type { HomeMaterials } from './materials';
import { BOWL_INSIDE } from './props';

export const POUR_SECONDS = 1;
/** Horizontal swept bounds, checked against every container and falling portion in the geometry test. */
export const POUR_SWEEP = { minX: -0.10, maxX: 0.33, halfZ: 0.09 } as const;
const PORTIONS = 6;
const TIP_SECONDS = 0.22;
const RETURN_SECONDS = 0.76;
const MOUTH_Y = 0.34;

export interface PourMoment {
  readonly food: FoodId;
  readonly seconds: number;
}

function ease(t: number): number {
  const a = clamp(t, 0, 1);
  return a * a * (3 - 2 * a);
}

/** A fresh serving is observed once, even if the sim is drawn several times in this step. */
export function createPourSequence() {
  let before: BowlState | null = null;
  let active: (PourMoment & { readonly start: number }) | null = null;
  let drawnFraction = 0;
  return {
    frame(bowls: BowlState, dt: number, allowed: boolean): { readonly bowls: BowlState; readonly pour: PourMoment | null } {
      const changed = before && bowls.food !== before.food;
      const rose = before && bowls.foodLeft > before.foodLeft;
      const enjoyed = before && !changed && bowls.foodLeft < before.foodLeft;
      if (!allowed || !bowls.food || bowls.foodLeft <= 0.02 || enjoyed) {
        active = null;
      } else if (changed || rose) {
        active = { food: bowls.food, seconds: 0, start: changed ? 0 : drawnFraction };
      } else if (active) {
        const seconds = active.seconds + Math.max(0, dt);
        active = seconds >= POUR_SECONDS - 1e-6 ? null : { ...active, seconds };
      }
      before = bowls;
      if (!active) {
        drawnFraction = bowls.foodLeft;
        return { bowls, pour: null };
      }
      const filled = ease((active.seconds - TIP_SECONDS) / (RETURN_SECONDS - TIP_SECONDS));
      drawnFraction = active.start + (bowls.foodLeft - active.start) * filled;
      return { bowls: { ...bowls, foodLeft: drawnFraction }, pour: { food: active.food, seconds: active.seconds } };
    },
  };
}

export interface PourSubject {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly reach: number;
}

/** A conservative radial reach covers head, body, a carried toy and the coat in any heading. */
export function pourReach(pack: DogPack): number {
  const head = headReach(pack);
  // headSpace's capsule reaches this far in any direction from its middle. Allow extra
  // reach for the coat and the tail, and keep the familiar footprint gap beyond it.
  return Math.max(head.reachM, head.lowReachM, head.halfWidthM,
    gripReach(pack) + CARRY_M, pack.radius, pack.model.heightM * 0.8) + FOOTPRINT_GAP_M;
}

export function clearForPour(at: Vec2, subjects: readonly PourSubject[]): boolean {
  return subjects.every(({ from, to, reach }) => {
    // The swept subject circle stays clear of the full rectangular serving route. A
    // separate circle around the bowl also keeps the route off whenever a muzzle can reach it.
    const pastRoute = Math.max(from.x, to.x) + reach < at.x + POUR_SWEEP.minX
      || Math.min(from.x, to.x) - reach > at.x + POUR_SWEEP.maxX
      || Math.max(from.z, to.z) + reach < at.z - POUR_SWEEP.halfZ
      || Math.min(from.z, to.z) - reach > at.z + POUR_SWEEP.halfZ;
    const dx = to.x - from.x, dz = to.z - from.z;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq > 0 ? clamp(((at.x - from.x) * dx + (at.z - from.z) * dz) / lengthSq, 0, 1) : 0;
    return pastRoute && Math.hypot(at.x - from.x - t * dx, at.z - from.z - t * dz) > BOWL_INSIDE.rimR + reach;
  });
}

interface ContainerRecipe {
  readonly label: string;
  readonly colour: string;
  readonly sides: number;
  readonly depth: number;
  /** Outer base, outer lip and inner lip radii. */
  readonly radii: readonly [number, number, number];
}

const CONTAINERS: Readonly<Record<FoodId, ContainerRecipe>> = {
  kibble: { label: 'plain paper bag', colour: '#BC9369', sides: 4, depth: 0.19, radii: [0.071, 0.060, 0.049] },
  salmon: { label: 'sage prep bowl', colour: '#92A68C', sides: 28, depth: 0.066, radii: [0.036, 0.075, 0.066] },
  chicken: { label: 'linen prep bowl', colour: '#D6BB95', sides: 28, depth: 0.058, radii: [0.040, 0.072, 0.063] },
  biscuit: { label: 'blue biscuit tin', colour: '#7995A4', sides: 28, depth: 0.098, radii: [0.064, 0.068, 0.062] },
};

/** The origin is at the open mouth, so tipping the vessel keeps the food over the bowl. */
function buildContainer(scene: Scene, recipe: ContainerRecipe): TransformNode {
  const [base, lip, inside] = recipe.radii;
  const depth = recipe.depth;
  const ring = (r: number, y: number): Vector3 => new Vector3(r, y, 0);
  const root = new TransformNode(recipe.label, scene);
  const outside = recipe.sides === 4
    ? [ring(0, -depth), ring(base * 0.90, -depth), ring(base, -depth + 0.014), ring(lip * 1.10, -0.038), ring(lip, -0.012)]
    : [ring(0, -depth), ring(base, -depth), ring(lip, -0.012)];
  const mesh = CreateLathe(recipe.label, {
    shape: [...outside, ring(lip, 0),
      ring(inside, 0), ring(inside, -0.010), ring(base * 0.83, -depth + 0.006), ring(0, -depth + 0.006)],
    tessellation: recipe.sides, sideOrientation: Mesh.DOUBLESIDE,
  }, scene);
  mesh.material = createSoftCelMaterial(scene, recipe.label, recipe.colour);
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.parent = root;
  if (recipe.sides === 4) {
    mesh.rotation.y = Math.PI / 4;
    mesh.scaling.z = 0.68;
    mesh.convertToFlatShadedMesh();
  }
  root.setEnabled(false);
  return root;
}

/** The shadow is independent of the shadow map, including the lightest quality tier. */
export function buildServePour(scene: Scene, at: Vec2, materials: HomeMaterials) {
  const vessels = new Map(FOOD_IDS.map((food) => [food, buildContainer(scene, CONTAINERS[food])]));
  const portions = new Map(FOOD_IDS.map((food) => [food, Array.from({ length: PORTIONS }, (_, i) => {
    const mesh = createFoodPiece(scene, food);
    mesh.name = `${food} serving portion ${i + 1}`;
    mesh.material = materials.food;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.setEnabled(false);
    return mesh;
  })]));
  const shadow = CreateGround('serving shadow', { width: 0.34, height: 0.28 }, scene);
  shadow.material = materials.blob;
  shadow.isPickable = false;
  shadow.setEnabled(false);
  let showing: FoodId | null = null;

  return {
    show(moment: PourMoment | null): void {
      const next = moment?.food ?? null;
      if (showing !== next) {
        if (showing) {
          vessels.get(showing)!.setEnabled(false);
          for (const mesh of portions.get(showing)!) mesh.setEnabled(false);
        }
        if (next) vessels.get(next)!.setEnabled(true);
        shadow.setEnabled(next !== null);
        showing = next;
      }
      if (!moment) return;
      const { food, seconds } = moment;
      const vessel = vessels.get(food)!;
      const tip = ease(seconds / TIP_SECONDS) * ease((POUR_SECONDS - seconds) / (POUR_SECONDS - RETURN_SECONDS));
      vessel.position.set(at.x + 0.105 - 0.087 * tip, MOUTH_Y, at.z);
      vessel.rotation.z = tip * 2.52;
      const middleX = vessel.position.x + 0.5 * CONTAINERS[food].depth * Math.sin(vessel.rotation.z);
      shadow.position.set(middleX, 0.010, at.z);
      shadow.visibility = 0.74;

      // Each portion travels only down, from the mouth into the inside of the bowl.
      for (const [i, mesh] of portions.get(food)!.entries()) {
        const starts = TIP_SECONDS + 0.052 * i;
        const t = (seconds - starts) / 0.24;
        mesh.setEnabled(t >= 0 && t < 1);
        if (t < 0 || t >= 1) continue;
        const angle = i * 2.4;
        const toX = Math.cos(angle) * 0.042;
        const toZ = Math.sin(angle) * 0.042;
        mesh.position.set(at.x + 0.018 * (1 - t) + toX * t,
          MOUTH_Y - (MOUTH_Y - (BOWL_INSIDE.floorY + 0.026)) * t * t, at.z + toZ * t);
        mesh.rotation.set(0.4 * t, angle + 1.4 * t, 0.6 * t);
      }
    },
  };
}
