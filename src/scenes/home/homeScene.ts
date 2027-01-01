/**
 * The home diorama (gate G2, decided: this room, framed by the follow camera): a portrait-first
 * view into a sunny room modelled on the cover art. Builds the room, furniture, bowls, toys, the
 * sofa, camera and lights; frames the room so every dog stays in view; draws what the sim says is
 * in the bowls and where the toys are; answers what is under a ray. Every position comes from the
 * layout.
 */
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import type { Material } from '@babylonjs/core/Materials/material';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { usesLocalClock, type GameFeatures } from '../../config/gates';
import type { DogId, DogPack } from '../../dogs/types';
import { TOY_IDS, type ToyId } from '../../game/ids';
import { isItemId, PIECES, type PieceCopy, type Placement } from '../../game/items';
import { lerpVec2, safeAlpha } from '../../engine/interpolate';
import { freshWorldMatrix } from '../../engine/nodes';
import { pointAt, rayBox, rayCylinder, rayPlaneY, type Ray } from '../../engine/pickGeometry';
import type { TossFrame } from '../../engine/tossFrame';
import type { ArrangeMarks, GameViewOptions, Quality } from '../../engine/types';
import { flightPoint } from '../../sim/tossArc';
import { TOY_SIZE_M } from '../../sim/tossPath';
import type { TossCamera, ToyFlight, Vec2, World } from '../../sim/types';
import { furniture } from './furniture';
import { createCameraDirector, shapeChanged, tossCameraOf, type CameraFit, type CameraHud, type Vec3 } from './camera';
import { BIRD_PERCH_Z, birdPerchVisible, clearForBird, createBirdSchedule } from './birdSchedule';
import type * as closeUpFile from './closeUp';
import type { CloseUpSubject } from './closeUp';
import { buildGardenBird } from './gardenBird';
import { standsAt } from './arrangement';
import { buildArrangeMarks } from './arrangeMarks';
import { perchHeightAt, type HomeLayout } from './layout';
import { createHomeLighting, type HomeLighting } from './lighting';
import { createHomeMaterials } from './materials';
import { buildOutside } from './outside';
import { HOME_PALETTE } from './palette';
import { buildFurniture, buildProps, PROP_SHAPES } from './props';
import { buildRoom, layRug, ROOM } from './room';
import { buildSideLamps } from './sideLamps';
import { placeSofa, type Sofa } from './sofa';
import { buildServePour, clearForPour, createPourSequence, pourReach } from './servePour';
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
  | { readonly kind: 'floor'; readonly t: number; readonly at: Vec2 }
  | { readonly kind: 'toy'; readonly toy: ToyId; readonly t: number; readonly at: Vec2 };


export interface HomeFrame {
  readonly prev: World;
  readonly curr: World;
  readonly alpha: number;
  /** Interpolated sim seconds. */
  readonly simTime: number;
  /** Where a toy held by this dog goes; null when the dog's rig has no carry socket. */
  readonly gripOf: (dog: DogId) => TransformNode | null;
  /** Read on every draw, even between sim steps. A dog taking the toy always shows it. */
  readonly toyInHand?: GameViewOptions['toyInHand'];
  /** The faces just drawn all look into the room, clear of the window. */
  readonly facesClearForBird?: boolean;
  /** The selected head in this frame's pose, after looking at the camera. */
  readonly closeHead?: Vec3;
}

/** How far from a side wall the close camera stays as drawn. */
const WALL_KEEP_M = 0.005;

/** The close view (G20), a small file of its own: loaded with the home only while its switch is on. */
export type CloseUpModule = Pick<typeof closeUpFile, 'closeUpFit' | 'createCloseUpCamera'>;

type HomeSubject = CloseUpSubject & { readonly id?: DogId };

export interface HomeScene {
  readonly features: GameFeatures;
  readonly camera: TargetCamera;
  readonly lighting: HomeLighting;
  /**
   * Refits the camera to the canvas shape (portrait phone, near-square fold, desktop): at once when
   * the shape really changed (rotation, fold), else smoothly.
   */
  fit(aspect: number): void;
  /**
   * Moves the camera for this frame. Call before the dogs are posed, so they look at where it is. The
   * toss flags (engine/tossFrame.ts): `hold` (a toss in the air, or waiting to go) holds the framing
   * the toss was judged in; `widen` eases out to the whole floor at its usual calm pace (while the
   * room is arranged, gate G15, and never for a toss); `still` comes to rest where it is. A hold comes first.
   */
  frameCamera(subjects: readonly HomeSubject[], dt: number, reducedMotion: boolean, toss?: TossFrame, hud?: CameraHud, closeUp?: DogId | null): void;
  /** The last room view drawn. It can be used for a toss only once tossViewReady is true. */
  tossCamera(): TossCamera;
  /**
   * Whether the camera stands still as last asked: in the whole-floor framing when asked to widen,
   * anywhere otherwise (see frameCamera).
   */
  tossViewReady(): boolean;
  /** The camera is the room's own: no close view is shown or on its way back. */
  closeViewDone(): boolean;
  /** Stands the sofa in the room from its model's bytes (part of getting ready). */
  furnish(sofaBytes: ArrayBufferView, signal: AbortSignal): Promise<void>;
  update(frame: HomeFrame): void;
  /** Dev tools only: each toy in the room where it was last drawn. */
  toyPoses(): Partial<Record<ToyId, { readonly x: number; readonly y: number; readonly z: number }>>;
  /** Props, open floor or a settled toy. The optional scale is metres per CSS pixel at one metre. */
  pick(ray: Ray, perPixel?: number): HomePick | null;
  setQuality(quality: Quality): void;
  /** G15. The furniture, what is under a ray, and the camera's room follow this plan from the next frame. */
  setLayout(next: HomeLayout): void;
  markPlaces(marks: ArrangeMarks | null): void;
  /** The movable piece a ray meets first, a rug or mat only where nothing stands on it, and the open floor there. */
  pickPiece(ray: Ray): { readonly piece: PieceCopy | null; readonly at: Vec2 | null };
}

/** A toy's soft shadow disc, at rest: this wide each side of its middle. */
export const TOY_SHADOW_R = 0.07;
/** It is fullest on the floor, and fades out by this height. */
const TOY_SHADOW_FADE_M = 1.4;

/**
 * How a toy's shadow disc shows when the toy is `lift` metres up: wider (half as wide again at a metre)
 * and fainter the higher it is, never quite gone while it flies, so its height reads at a glance.
 */
export function toyShadowAt(lift: number): { readonly scale: number; readonly opacity: number } {
  const h = Math.max(0, lift);
  return { scale: 1 + 0.5 * h, opacity: Math.max(0.15, 0.85 * (1 - h / TOY_SHADOW_FADE_M)) };
}

const rollAxis = new Vector3();
const rollTurn = new Quaternion();

/**
 * A ball rolling along the floor (ToyFlight.motion 'roll'): turned about the level axis across its way
 * by the distance it has rolled over its radius, rounded to whole turns over the roll, so it comes to
 * rest exactly as it lies (no jump as it stops). Applied on top of its resting turn in `rot`.
 */
export function rollToRef(f: ToyFlight, progress: number, radius: number, rot: Quaternion): void {
  const dx = f.to.x - f.from.x, dz = f.to.z - f.from.z, span = Math.hypot(dx, dz);
  if (span < 1e-6 || radius <= 0) return;
  const turns = Math.max(1, Math.round(span / (2 * Math.PI * radius)));
  rollAxis.set(dz / span, 0, -dx / span);
  Quaternion.RotationAxisToRef(rollAxis, turns * 2 * Math.PI * progress, rollTurn);
  rollTurn.multiplyToRef(rot, rot);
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

/** No toss under way and nothing asked: the camera follows the dogs. */
const NO_TOSS: TossFrame = { hold: false, widen: false, still: false };

export function createHomeScene(scene: Scene, opening: HomeLayout, quality: Quality, features: GameFeatures = {},
  lightingTime?: () => Date | null, packs: readonly DogPack[] = [], near?: CloseUpModule): HomeScene {
  let layout = opening;
  scene.clearColor = Color4.FromHexString(`${HOME_PALETTE.clear}FF`);
  const camera = new TargetCamera('home camera', new Vector3(0, 4, 8), scene);
  camera.minZ = 0.1;
  camera.maxZ = 60;

  const localClock = usesLocalClock(features['home.daylight']);
  const look = features['home.outside'];
  const outside = look && look !== 'painted' ? buildOutside(scene, layout.wallZ, look) : undefined;
  const materials = createHomeMaterials(scene, localClock, !outside);
  const room = buildRoom(scene, layout, materials);
  const visitingBird = features['home.outsideLife'] === 'bird' ? {
    drawing: buildGardenBird(scene, materials.blob),
    schedule: createBirdSchedule(Math.floor(Math.random() * 0x100000000), layout.window),
    perch: { y: layout.window.sill, z: layout.wallZ + BIRD_PERCH_Z },
  } : null;
  const props = buildProps(scene, layout, materials, features['care.foodLook']);
  const serving = features['care.pour'] === 'pour' ? {
    sequence: createPourSequence(),
    drawing: buildServePour(scene, layout.spots['food-bowl'], materials),
    reach: new Map(packs.map((pack) => [pack.id, pourReach(pack)])),
  } : null;
  const toys = buildToys(scene, materials);
  const floorToys = features['play.dragToss'] === 'drag' ? new Set<ToyId>() : null;
  const walls = mergeByMaterial(room.walls, 'walls', false);
  const floors = mergeByMaterial(room.floors, 'floor', true);
  const lamps = features['home.daylight'] === 'local-clock-lamps' ? buildSideLamps(scene, layout, {
    plaster: walls.filter((mesh) => mesh.material === materials.plaster),
    floor: floors.filter((mesh) => mesh.material === materials.floor || mesh.material === materials.rug),
    outside: outside ? [outside.garden, outside.sky] : [],
  }) : undefined;
  // Only these two surfaces catch both pairs of lamps as well as daylight.
  if (lamps) materials.floor.maxSimultaneousLights = materials.rug.maxSimultaneousLights = 6;
  const lighting = createHomeLighting(scene, materials, quality, localClock ? lightingTime ?? (() => new Date()) : undefined, outside, lamps);
  let standing = mergeByMaterial(props.casters, 'furniture', true);
  for (const mesh of standing) lighting.add(mesh);
  // The room's own floor meshes stay. Woven pieces share none of their materials.
  const roomFloor: readonly (Material | null)[] = [materials.floor, materials.baseboard, materials.rug];
  let marks: ReturnType<typeof buildArrangeMarks> | null = null;
  const rug = floors.find((mesh) => mesh.material === materials.rug);
  let woven = floors.filter((mesh) => !roomFloor.includes(mesh.material));
  for (const decal of room.decals) {
    decal.isPickable = false;
    // Let contact shadows sit over the light on the floor.
    if (lamps && decal.material === materials.lamplight) decal.alphaIndex = 0;
    decal.freezeWorldMatrix();
  }
  // A toy never casts into the sun's shadow map (high in a toss, its shadow would land far from it on the
  // floor, a shadow with nothing over it): a soft disc on the floor right under it shows where it is.
  const toyShadows = new Map([...toys.keys()].map((id) => {
    const disc = CreateGround(`soft shadow under toy ${id}`, { width: 2 * TOY_SHADOW_R, height: 2 * TOY_SHADOW_R }, scene);
    disc.material = materials.blob;
    disc.isPickable = false;
    disc.setEnabled(false);
    return [id, disc] as const;
  }));

  const toyYaw = new Map(TOY_IDS.map((id, i) => [id, 0.6 + i * 1.9]));
  /**
   * What each toy was last shown doing: who held it, and the handoff easing it between its resting
   * place and a grip (from the pose it was shown at when it changed hands), with the dog it passed to
   * or from.
   */
  const shownToys = new Map<ToyId, { heldBy: DogId | null; handoff: { readonly from: ToyPose; readonly startedAt: number; readonly by: DogId | null } | null }>();
  const target = { pos: new Vector3(), rot: new Quaternion() };
  const blended = { pos: new Vector3(), rot: new Quaternion() };
  const director = createCameraDirector();
  const mode = features['home.closeUp'];
  const closer = near && mode && mode !== 'room' ? near.createCloseUpCamera() : null;
  let selected: HomeSubject | undefined;
  let lastRoom: TossCamera | undefined;
  let aspect = 0.5;
  let fittedAspect: number | null = null;
  let reducedMotion = false;
  let wallDt = 0;
  let birdOrder: readonly DogId[] | null = null;
  let currentFit: CameraFit | null = null;
  let subjects: readonly HomeSubject[] = [];
  /** The last frame's toss flags (kept for a refit between frames: a fold while a toss flies cuts to the whole floor). */
  let toss: TossFrame = NO_TOSS;
  let hud: CameraHud | undefined;
  let shapePending = false;
  let sofa: Sofa | null = null;

  const apply = (fit: CameraFit): void => {
    currentFit = fit;
    camera.fov = fit.fov;
    // Easing past a companion by a side wall, the close camera can glide a few millimetres on: never into the wall.
    const inside = layout.roomHalfWidth - WALL_KEEP_M, x = closer?.busy ? Math.max(-inside, Math.min(inside, fit.position.x)) : fit.position.x;
    camera.position.set(x, fit.position.y, fit.position.z);
    camera.setTarget(new Vector3(fit.target.x, fit.target.y, fit.target.z));
  };
  const roomReady = () => toss.widen ? director.widened : director.resting;
  const step = (dt: number, reducedMotion: boolean): void => {
    if (selected && !closer?.busy) lastRoom = tossCameraOf(director, aspect);
    const follow = director.step({ aspect, layout, subjects, dt, reducedMotion, hud, ...toss });
    const goal = closer && selected ? closer.visit(selected, layout, hud, subjects, dt) : null;
    apply(closer ? closer.step(follow, goal, dt, reducedMotion, selected?.id) : follow);
    // Follow can take over while moving. If a toss asked for the return, keep
    // the previous room reference until its requested framing is ready too.
    if (!closer?.busy && ((!toss.widen && !toss.still) || roomReady())) lastRoom = undefined;
  };
  /** Toys rest on whatever is under them: the floor, or the sofa's seat. */
  const groundAt = (at: Vec2): number => perchHeightAt(layout, at);

  return {
    features,
    camera,
    lighting,
    fit(next) {
      if (shapeChanged(fittedAspect, next)) {
        director.snap();
        shapePending = true;
      }
      fittedAspect = next;
      aspect = next;
      step(0, reducedMotion);
    },
    frameCamera(next, dt, reduced, flags = NO_TOSS, nextHud, closeUp) {
      // A fold can arrive just before the HUD reports its new size. Finish the cut
      // with that measurement on the first draw, then hold the view through landing.
      if (shapePending && (flags.hold || flags.widen) && nextHud && (nextHud.heightPx !== hud?.heightPx
        || nextHud.topPx !== hud.topPx || nextHud.bottomPx !== hud.bottomPx)) director.snap();
      shapePending = false;
      hud = nextHud;
      subjects = next;
      selected = closer && closeUp && !flags.hold && !flags.widen && !flags.still
        ? next.find((dog) => dog.id === closeUp) : undefined;
      reducedMotion = reduced;
      wallDt = dt;
      toss = flags;
      lighting.stepTime(dt);
      step(dt, reduced);
    },
    tossViewReady: () => !closer?.busy && roomReady(),
    closeViewDone: () => !closer?.busy,
    tossCamera: () => lastRoom ?? tossCameraOf(director, aspect),
    async furnish(sofaBytes, signal) {
      sofa = await placeSofa(scene, sofaBytes, signal, lighting, layout.sofa);
    },
    update(frame) {
      const { prev, curr, simTime } = frame;
      const alpha = safeAlpha(frame.alpha);
      if (near && closer && selected && frame.closeHead) {
        const fit = closer.followHead(near.closeUpFit(selected, layout, hud, frame.closeHead, subjects, closer.sideStep));
        if (fit) apply(fit);
      }
      if (serving) {
        // Check the whole space swept between the two sim steps, including the widest reach
        // possible in any heading. As soon as this space is occupied, the bowl is drawn served.
        const clear = !reducedMotion && clearForPour(layout.spots['food-bowl'], Object.values(curr.dogs).map((dog) => ({
          from: prev.dogs[dog.id]?.pos ?? dog.pos,
          to: dog.pos,
          reach: serving.reach.get(dog.id) ?? Infinity,
        })));
        const drawn = serving.sequence.frame(curr.bowls, wallDt, clear);
        props.setBowls(drawn.bowls);
        serving.drawing.show(drawn.pour);
      } else props.setBowls(curr.bowls);
      if (visitingBird) {
        if (!birdOrder || birdOrder.length !== curr.order.length || birdOrder.some((id, index) => id !== curr.order[index])) {
          birdOrder = curr.order;
          visitingBird.schedule.settle();
        }
        const clear = !reducedMotion && !toss.hold && !toss.widen && !toss.still && !!frame.facesClearForBird
          && !!currentFit && birdPerchVisible(currentFit, aspect, layout, hud)
          && clearForBird(prev, layout.wallZ) && clearForBird(curr, layout.wallZ);
        visitingBird.drawing.show(visitingBird.schedule.step(wallDt, clear), visitingBird.perch);
      }
      floorToys?.clear();
      for (const id of TOY_IDS) {
        const toy = toys.get(id);
        if (!toy) continue;
        const now = curr.toys[id];
        // A nudge has no sight line. A throw or a dog taking the toy is always visible.
        const inHand = floorToys && now && !now.heldBy && !now.then && (!now.inFlight || !now.sight) && frame.toyInHand?.(id);
        toy.root.setEnabled(!!now && !inHand);
        if (!now || inHand) {
          toyShadows.get(id)?.setEnabled(false);
          // If a dog takes it now, show it at the grip, not easing from an earlier spot.
          if (inHand) shownToys.delete(id);
          continue;
        }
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
          // Along the floor the ball rolls (whole turns, so it comes to rest just as it lies); the others slide.
          if (inAir && flight && inAir.motion === 'roll') rollToRef(inAir, flight.progress, toy.restHeight, target.rot);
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
        // On the landing step the drawing can still be part way along the arc.
        if (floorToys && !heldBy && !shown.handoff && !now.inFlight && !prev.toys[id]?.inFlight &&
            !now.then && !now.asked && pose.pos.y === toy.restHeight) floorToys.add(id);
        // Its shadow: a soft disc on the floor (or seat) right under it, wider and fainter the higher it is.
        // In a dog's mouth it has none of its own (the dog's shadow is there); as a dog takes it up from the
        // floor, the disc fades out with the handoff rather than vanishing while the toy is still down.
        const disc = toyShadows.get(id);
        if (disc) {
          const p = toy.root.position;
          const ground = groundAt({ x: p.x, z: p.z });
          const lift = Math.max(0, p.y - toy.restHeight - ground);
          const { scale, opacity } = toyShadowAt(lift);
          const kept = grip ? (shown.handoff ? 1 - share : 0) : 1;
          disc.setEnabled(kept > 1e-3);
          disc.position.set(p.x, ground + 0.004, p.z);
          disc.scaling.set(scale, 1, scale);
          disc.visibility = opacity * kept;
        }
      }
      lighting.update();
    },
    toyPoses() {
      const poses: Partial<Record<ToyId, { x: number; y: number; z: number }>> = {};
      for (const [id, toy] of toys) {
        if (toy.root.isEnabled()) poses[id] = { x: toy.root.position.x, y: toy.root.position.y, z: toy.root.position.z };
      }
      return poses;
    },
    pick(ray, perPixel = 0) {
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
      const inside = Math.abs(point.x) < layout.roomHalfWidth && point.z > layout.wallZ && point.z < ROOM.front;
      if (!inside) return null;
      const at = { x: point.x, z: point.z };
      // Keep the original floor point for a tap. Where two finger targets overlap,
      // take the centre nearest the touch in the view, regardless of toy size.
      let nearest: ToyId | undefined;
      let gap = Infinity;
      if (floorToys) for (const id of floorToys) {
        const p = toys.get(id)!.root.position;
        const x = p.x - ray.origin.x, y = p.y - ray.origin.y, z = p.z - ray.origin.z;
        const d = ray.direction;
        const depth = x * d.x + y * d.y + z * d.z;
        if (depth <= 0) continue;
        const offset = Math.hypot(x - depth * d.x, y - depth * d.y, z - depth * d.z) / depth;
        if (offset <= Math.max(22 * perPixel, TOY_SIZE_M[id] / depth) && offset < gap) {
          nearest = id;
          gap = offset;
        }
      }
      return nearest ? { kind: 'toy', toy: nearest, t, at } : { kind: 'floor', t, at };
    },
    setQuality(next) {
      lighting.setQuality(next);
    },
    setLayout(next) {
      if (next === layout) return;
      layout = next;
      // The new pieces are in place before the earlier ones go, within one frame.
      const [before, flat] = [standing, woven];
      standing = mergeByMaterial(buildFurniture(scene, layout, materials), 'furniture', true);
      woven = mergeByMaterial(furniture(scene, layout, materials, 'floor'), 'floor', true);
      for (const mesh of standing) lighting.add(mesh);
      for (const mesh of before) lighting.remove(mesh);
      // A mesh first asked at the shadow map answers one draw late, and every shadow under the furniture would blink.
      for (const mesh of [...standing, ...woven]) mesh.isReady(true);
      // The materials are the room's own and stay.
      for (const mesh of [...before, ...flat]) mesh.dispose(false, false);
      if (rug) {
        rug.unfreezeWorldMatrix();
        layRug(rug, layout);
        rug.freezeWorldMatrix();
      }
    },
    markPlaces(next) {
      // Made the first time they are wanted, so a home that is never arranged has nothing more in it.
      if (next && !marks) {
        marks = buildArrangeMarks(scene);
        // The oak of a shelf first meets shadows as it is set down. Get that ready now, without holding a frame.
        const sample = CreateBox('arranging sample', { size: 0.01 }, scene);
        sample.receiveShadows = true;
        sample.setEnabled(false);
        const done = () => sample.dispose(false, false);
        void materials.frame.forceCompilationAsync(sample).then(done, done);
      }
      marks?.(next, layout);
    },
    pickPiece(ray) {
      const t = rayPlaneY(ray, 0);
      const point = t === null ? null : pointAt(ray, t);
      const at = point && Math.abs(point.x) < layout.roomHalfWidth && point.z > layout.wallZ && point.z < ROOM.front
        ? { x: point.x, z: point.z } : null;
      const originals = (Object.keys(PIECES) as Placement['piece'][]).filter((piece) => !PIECES[piece].fixed && !isItemId(piece));
      const refs = [...(layout.placed ?? []).filter(({ piece }) => isItemId(piece)), ...originals.map((piece) => ({ piece, copy: 1 }))];
      let best: { readonly piece: PieceCopy; readonly t: number } | null = null;
      for (const { piece, copy } of refs) {
        const b = standsAt(layout, { piece, copy });
        if (!b) continue;
        const hit = rayBox(ray, { x: b.minX, y: 0, z: b.minZ }, { x: b.maxX, y: Math.max(0.01, PIECES[piece].height), z: b.maxZ });
        if (hit === null) continue;
        // Flat pieces come after anything standing on them.
        const depth = PIECES[piece].blocksWalking ? hit : 1000 + hit;
        if (!best || depth < best.t) best = { piece: { piece, copy }, t: depth };
      }
      return { piece: best?.piece ?? null, at };
    },
  };
}
