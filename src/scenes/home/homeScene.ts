/**
 * The home diorama, provisional for gate G2: a fixed portrait-first view into a sunny room
 * modelled on the cover art. Builds the room, furniture, bowls, toys, camera and lights;
 * draws what the sim says is in the bowls and where the toys are; answers what is under a
 * ray. Every position comes from the layout.
 */
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import type { Material } from '@babylonjs/core/Materials/material';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { DogId } from '../../dogs/types';
import { TOY_IDS } from '../../game/ids';
import { lerp, lerpVec2, safeAlpha } from '../../engine/interpolate';
import { followNode } from '../../engine/nodes';
import { pointAt, rayCylinder, rayPlaneY, type Ray } from '../../engine/pickGeometry';
import type { Quality } from '../../engine/types';
import type { ToyState, Vec2, World } from '../../sim/types';
import { fitHomeCamera } from './camera';
import type { HomeLayout } from './layout';
import { createHomeLighting, type HomeLighting } from './lighting';
import { createHomeMaterials } from './materials';
import { HOME_PALETTE } from './palette';
import { buildProps, PROP_SHAPES } from './props';
import { buildRoom, ROOM } from './room';
import { buildToys } from './toys';

export type HomeProp = keyof typeof PROP_SHAPES;

export type HomePick =
  | { readonly kind: 'prop'; readonly prop: HomeProp; readonly t: number; readonly at: Vec2 }
  | { readonly kind: 'floor'; readonly t: number; readonly at: Vec2 };

export interface HomeFrame {
  readonly prev: World;
  readonly curr: World;
  readonly alpha: number;
  /** Interpolated sim seconds. */
  readonly simTime: number;
  /** Where a toy held by this dog goes; null when the dog's rig has no carry socket. */
  readonly gripOf: (dog: DogId) => TransformNode | null;
}

export interface HomeScene {
  readonly camera: TargetCamera;
  readonly lighting: HomeLighting;
  /** Refits the fixed camera to the canvas shape: portrait phone, near-square fold, desktop. */
  fit(aspect: number): void;
  update(frame: HomeFrame): void;
  /** Bowls, basket or floor under a ray (dogs are tested by their actors). */
  pick(ray: Ray): HomePick | null;
  setQuality(quality: Quality): void;
}

/** Fewer draw calls: one mesh per material, world matrices frozen (nothing here moves). */
function mergeByMaterial(meshes: readonly Mesh[], role: string, receive: boolean): Mesh[] {
  const groups = new Map<Material | null, Mesh[]>();
  for (const mesh of meshes) groups.set(mesh.material, [...(groups.get(mesh.material) ?? []), mesh]);
  const merged: Mesh[] = [];
  for (const [material, group] of groups) {
    const mesh = group.length > 1 ? Mesh.MergeMeshes(group, true, true) ?? group[0] : group[0];
    mesh.name = `${role}: ${material?.name ?? 'plain'}`;
    mesh.material = material;
    mesh.isPickable = false;
    mesh.receiveShadows = receive;
    mesh.freezeWorldMatrix();
    merged.push(mesh);
  }
  return merged;
}

/** A thrown toy arcs from where it left to where it lands, higher for longer throws. */
function flightPoint(flight: ToyState['inFlight'], simTime: number): { x: number; z: number; lift: number; progress: number } | null {
  if (!flight) return null;
  const progress = flight.duration > 0 ? Math.min(1, Math.max(0, (simTime - flight.startedAt) / flight.duration)) : 1;
  const span = Math.hypot(flight.to.x - flight.from.x, flight.to.z - flight.from.z);
  return {
    x: lerp(flight.from.x, flight.to.x, progress),
    z: lerp(flight.from.z, flight.to.z, progress),
    lift: 4 * (0.22 + 0.12 * span) * progress * (1 - progress),
    progress,
  };
}

export function createHomeScene(scene: Scene, layout: HomeLayout, quality: Quality): HomeScene {
  scene.clearColor = Color4.FromHexString(`${HOME_PALETTE.clear}FF`);
  const camera = new TargetCamera('home camera', new Vector3(0, 4, 8), scene);
  camera.minZ = 0.1;
  camera.maxZ = 60;

  const materials = createHomeMaterials(scene);
  const lighting = createHomeLighting(scene, materials, quality);
  const room = buildRoom(scene, layout, materials);
  const props = buildProps(scene, layout, materials);
  const toys = buildToys(scene, materials);
  mergeByMaterial(room.walls, 'walls', false);
  mergeByMaterial(room.floors, 'floor', true);
  for (const mesh of mergeByMaterial(props.casters, 'furniture', true)) lighting.add(mesh);
  for (const decal of room.decals) {
    decal.isPickable = false;
    decal.freezeWorldMatrix();
  }
  for (const toy of toys.values()) for (const mesh of toy.meshes) lighting.add(mesh);

  const toyYaw = new Map(TOY_IDS.map((id, i) => [id, 0.6 + i * 1.9]));
  const spin = new Quaternion();

  return {
    camera,
    lighting,
    fit(aspect) {
      const fit = fitHomeCamera(aspect, layout);
      camera.fov = fit.fov;
      camera.position.set(fit.position.x, fit.position.y, fit.position.z);
      camera.setTarget(new Vector3(fit.target.x, fit.target.y, fit.target.z));
    },
    update(frame) {
      const { prev, curr, simTime } = frame;
      const alpha = safeAlpha(frame.alpha);
      props.setBowls(curr.bowls);
      for (const id of TOY_IDS) {
        const toy = toys.get(id);
        if (!toy) continue;
        const now = curr.toys[id];
        toy.root.setEnabled(!!now);
        if (!now) continue;
        const grip = now.heldBy ? frame.gripOf(now.heldBy) : null;
        if (grip) {
          followNode(toy.root, grip);
          continue;
        }
        const before = prev.toys[id];
        const flight = flightPoint(now.inFlight, simTime);
        const at = flight ?? (before && !before.heldBy && !before.inFlight ? lerpVec2(before.pos, now.pos, alpha) : now.pos);
        toy.root.position.set(at.x, toy.restHeight + (flight?.lift ?? 0), at.z);
        Quaternion.RotationYawPitchRollToRef(toyYaw.get(id) ?? 0, 0, flight ? flight.progress * Math.PI * 2 : 0, spin);
        (toy.root.rotationQuaternion ??= Quaternion.Identity()).copyFrom(spin);
        toy.root.scaling.setAll(1);
      }
      lighting.update();
    },
    pick(ray) {
      let best: HomePick | null = null;
      for (const prop of Object.keys(PROP_SHAPES) as HomeProp[]) {
        const spot = layout.spots[prop];
        const shape = PROP_SHAPES[prop];
        const t = rayCylinder(ray, { x: spot.x, y: 0, z: spot.z }, shape.radius, shape.height);
        if (t !== null && (!best || t < best.t)) best = { kind: 'prop', prop, t, at: { x: spot.x, z: spot.z } };
      }
      if (best) return best;
      const t = rayPlaneY(ray, 0);
      if (t === null) return null;
      const point = pointAt(ray, t);
      const inside = Math.abs(point.x) < ROOM.halfWidth && point.z > layout.wallZ && point.z < ROOM.front;
      return inside ? { kind: 'floor', t, at: { x: point.x, z: point.z } } : null;
    },
    setQuality(next) {
      lighting.setQuality(next);
    },
  };
}
