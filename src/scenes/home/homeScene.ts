/**
 * The home diorama, provisional for gate G2: a portrait-first view into a sunny room modelled on
 * the cover art. Builds the room, furniture, bowls, toys, the sofa, camera and lights; frames the
 * room as gate G2's camera switch says (wide, close or follow); draws what the sim says is in the
 * bowls and where the toys are; answers what is under a ray. Every position comes from the layout.
 */
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import type { Material } from '@babylonjs/core/Materials/material';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { DogId } from '../../dogs/types';
import { TOY_IDS, type ToyId } from '../../game/ids';
import { lerpVec2, safeAlpha } from '../../engine/interpolate';
import { freshWorldMatrix } from '../../engine/nodes';
import { pointAt, rayBox, rayCylinder, rayPlaneY, type Ray } from '../../engine/pickGeometry';
import type { CameraMode, Quality } from '../../engine/types';
import { flightPoint } from '../../sim/tossArc';
import type { TossCamera, Vec2, World } from '../../sim/types';
import { createCameraDirector, shapeChanged, type CameraFit, type FramingSubject } from './camera';
import { perchHeightAt, type HomeLayout } from './layout';
import { createHomeLighting, type HomeLighting } from './lighting';
import { createHomeMaterials } from './materials';
import { HOME_PALETTE } from './palette';
import { buildProps, PROP_SHAPES } from './props';
import { buildRoom, ROOM } from './room';
import { placeSofa, type Sofa } from './sofa';
import { blendPose, floorLift, handoffShare, toyGround, yawOf, type ToyPose } from './toyHandoff';
import { buildToys } from './toys';

export type HomeProp = keyof typeof PROP_SHAPES | 'sofa';

export type HomePick =
  | {
      readonly kind: 'prop';
      readonly prop: HomeProp;
      readonly t: number;
      readonly at: Vec2;
      /**
       * A dog may rest on it (the sofa): it is tested as its whole box, which wraps a dog curled on
       * its seat, so a dog hit always wins over it.
       */
      readonly holdsDogs: boolean;
    }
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
  /**
   * Refits the camera to the canvas shape (portrait phone, near-square fold, desktop): at once when
   * the shape really changed (rotation, fold), else smoothly.
   */
  fit(aspect: number): void;
  /** Changes the framing (gate G2); the camera eases over to it. */
  setCameraMode(mode: CameraMode): void;
  /** Moves the camera for this frame. Call before the dogs are posed, so they look at where it is. */
  frameCamera(subjects: readonly FramingSubject[], dt: number, reducedMotion: boolean): void;
  /** How the player sees the room now, for a toss (sim TossCamera): the screen's shape and the framing. */
  tossCamera(): TossCamera;
  /** Stands the sofa in the room from its model's bytes (part of getting ready). */
  furnish(sofaBytes: ArrayBufferView, signal: AbortSignal): Promise<void>;
  update(frame: HomeFrame): void;
  /** Bowls, basket, sofa or floor under a ray (dogs are tested by their actors). */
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

export function createHomeScene(scene: Scene, layout: HomeLayout, quality: Quality, cameraMode: CameraMode = 'wide'): HomeScene {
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
  /**
   * What each toy was last shown doing: who held it, and the handoff easing it between its resting
   * place and a grip (from the pose it was shown at when it changed hands), with the dog it passed to
   * or from.
   */
  const shownToys = new Map<ToyId, { heldBy: DogId | null; handoff: { readonly from: ToyPose; readonly startedAt: number; readonly by: DogId | null } | null }>();
  const target = { pos: new Vector3(), rot: new Quaternion() };
  const blended = { pos: new Vector3(), rot: new Quaternion() };
  const director = createCameraDirector(cameraMode);
  let aspect = 0.5;
  let fittedAspect: number | null = null;
  let reducedMotion = false;
  let subjects: readonly FramingSubject[] = [];
  let sofa: Sofa | null = null;

  const apply = (fit: CameraFit): void => {
    camera.fov = fit.fov;
    camera.position.set(fit.position.x, fit.position.y, fit.position.z);
    camera.setTarget(new Vector3(fit.target.x, fit.target.y, fit.target.z));
  };
  const step = (dt: number, reducedMotion: boolean): void => {
    apply(director.step({ aspect, layout, subjects, dt, reducedMotion }));
  };
  /** Toys rest on whatever is under them: the floor, or the sofa's seat. */
  const groundAt = (at: Vec2): number => perchHeightAt(layout, at);

  return {
    camera,
    lighting,
    fit(next) {
      if (shapeChanged(fittedAspect, next)) director.snap();
      fittedAspect = next;
      aspect = next;
      step(0, reducedMotion);
    },
    setCameraMode(mode) {
      director.setMode(mode);
    },
    frameCamera(next, dt, reduced) {
      subjects = next;
      reducedMotion = reduced;
      step(dt, reduced);
    },
    tossCamera() {
      const { zoom, pan } = director.framing;
      const goal = director.goal;
      // It may move by itself while it follows the dogs (never under reduced motion), or while it is
      // still easing to a framing it was just given.
      const easing = goal !== null && (Math.abs(goal.zoom - zoom) > 1e-3 || Math.abs(goal.pan - pan) > 1e-3);
      const moves = (director.mode === 'follow' && !reducedMotion) || easing;
      return { aspect, zoom, pan, goal: moves ? { ...(goal ?? { zoom, pan }) } : null };
    },
    async furnish(sofaBytes, signal) {
      sofa = await placeSofa(scene, sofaBytes, signal, lighting);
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
        const rot = (toy.root.rotationQuaternion ??= Quaternion.Identity());
        const heldBy = now.heldBy ?? null;
        let shown = shownToys.get(id);
        if (!shown) shownToys.set(id, (shown = { heldBy, handoff: null }));
        if (shown.heldBy !== heldBy) {
          // It changed hands: ease from where it was just shown. Set down, it keeps the heading it was carried at.
          if (shown.heldBy !== null && heldBy === null) toyYaw.set(id, yawOf(rot));
          shown.handoff = { from: { pos: toy.root.position.clone(), rot: rot.clone() }, startedAt: simTime, by: heldBy ?? shown.heldBy };
          shown.heldBy = heldBy;
        }
        const grip = heldBy ? frame.gripOf(heldBy) : null;
        if (grip) {
          freshWorldMatrix(grip).decompose(undefined, target.rot, target.pos);
        } else {
          const before = prev.toys[id];
          // In the air it follows the one arc the sim checked (tossArc.ts), its lift measured from where
          // it will rest; on the step it lands, the end of that same arc (it reaches the spot at the
          // moment it lands, never a step early). A toy tossed from where it lies starts on its spot.
          const inAir = now.inFlight ?? (before?.inFlight && !before.heldBy ? before.inFlight : null);
          const flight = inAir ? flightPoint(inAir, simTime) : null;
          const at = flight ?? (before && !before.heldBy && !before.inFlight ? lerpVec2(before.pos, now.pos, alpha) : now.pos);
          const ground = groundAt(inAir ? inAir.to : at);
          target.pos.set(at.x, toy.restHeight + ground + (flight?.lift ?? 0), at.z);
          Quaternion.RotationYawPitchRollToRef(toyYaw.get(id) ?? 0, 0, flight?.spin ?? 0, target.rot);
        }
        const share = shown.handoff ? handoffShare(simTime - shown.handoff.startedAt) : 1;
        if (shown.handoff && share >= 1) shown.handoff = null;
        if (shown.handoff) blendPose(shown.handoff.from, target, share, blended);
        const pose = shown.handoff ? blended : target;
        toy.root.position.copyFrom(pose.pos);
        rot.copyFrom(pose.rot);
        // Held or easing, its lowest point stays just above where the dog with it stands, or else
        // the floor or seat beneath it.
        if (grip || shown.handoff) {
          const p = toy.root.position;
          const holder = heldBy ?? shown.handoff?.by ?? null;
          const was = holder ? prev.dogs[holder]?.pos : undefined, is = holder ? curr.dogs[holder]?.pos : undefined;
          const holderAt = is ? (was ? lerpVec2(was, is, alpha) : is) : null;
          p.y += floorLift(toy.support, rot, p.y, toyGround(layout, { x: p.x, z: p.z }, holderAt));
        }
        toy.root.scaling.setAll(1);
      }
      lighting.update();
    },
    pick(ray) {
      let best: HomePick | null = null;
      for (const prop of Object.keys(PROP_SHAPES) as (keyof typeof PROP_SHAPES)[]) {
        const spot = layout.spots[prop];
        const shape = PROP_SHAPES[prop];
        const t = rayCylinder(ray, { x: spot.x, y: 0, z: spot.z }, shape.radius, shape.height);
        if (t !== null && (!best || t < best.t)) best = { kind: 'prop', prop, t, at: { x: spot.x, z: spot.z }, holdsDogs: false };
      }
      if (sofa) {
        const t = rayBox(ray, sofa.min, sofa.max);
        const seat = layout.spots.sofa;
        if (t !== null && (!best || t < best.t)) best = { kind: 'prop', prop: 'sofa', t, at: { x: seat.x, z: seat.z }, holdsDogs: true };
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
