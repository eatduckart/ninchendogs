/**
 * The motion capture page. Draws one dog at a time with the game's own engine: the dog actor
 * (soft cel, outline, pose sampler, clip mixer, mood layer, breathing and blinking), the home
 * room's materials and lighting, and the game's WebGL2 engine options. capture.mjs drives it
 * with Playwright and steps every frame itself, so no wall clock is involved.
 *
 * Nothing here names a dog: a model arrives as a setup object, optionally starting from a pack
 * in the registry (its bones, morphs, look and moods). Each clip of a shot is bound the way the
 * game plays it: a loop, or a one-shot (as a 'once' action or a posture's enter or exit phase is
 * played), which holds its last frame while the next clip blends in instead of wrapping round.
 *
 * A shot may also carry props for context: the home's food bowl (built by the home's own
 * buildProps) and a soft ledge in a bed fabric. Without props nothing about a shot changes.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import '@babylonjs/core/Rendering/outlineRenderer';
import { Scene } from '@babylonjs/core/scene';
import { devPacks, packById } from '../../../../src/dogs/registry';
import {
  ACTION_IDS, MOOD_IDS, REQUIRED_ACTIONS,
  type ActionBinding, type ActionId, type DogPack, type MoodId, type MoodPose, type RigBones,
} from '../../../../src/dogs/types';
import { BLEND_SECONDS } from '../../../../src/engine/clipMixer';
import { createDogActor, type DogActor } from '../../../../src/engine/dogActor';
import { createEngine } from '../../../../src/engine/gameView';
import { fetchModelBytes } from '../../../../src/engine/loadModel';
import { hardwareScalingLevel, QUALITY_PROFILES } from '../../../../src/engine/quality';
import type { Quality } from '../../../../src/engine/types';
import { followNode, freshPosition } from '../../../../src/engine/nodes';
import { buildToys } from '../../../../src/scenes/home/toys';
import { isToyId, FOOD_IDS, SPOT_IDS, WANT_IDS, isFoodId, type FoodId } from '../../../../src/game/ids';
import type { HomeLayout } from '../../../../src/scenes/home/layout';
import { createHomeLighting, type HomeLighting } from '../../../../src/scenes/home/lighting';
import { createHomeMaterials, type HomeMaterials } from '../../../../src/scenes/home/materials';
import { HOME_PALETTE } from '../../../../src/scenes/home/palette';
import { buildProps } from '../../../../src/scenes/home/props';
import type { DogState, Posture } from '../../../../src/sim/types';
import { bowAnchor, buildBow, buildKerchief, type CoatTriangle, type OutfitPreview } from './outfitPreview';

type Triple = [number, number, number];

/** A model as capture.mjs resolved it. Dog-frame vectors are [right, up, forward] in metres. */
export interface ModelSetup {
  readonly name: string;
  readonly url: string;
  /** The blink and breath rhythm is seeded from this (a pack id keeps the game's rhythm). */
  readonly seed: string;
  readonly base?: string;
  readonly visualYaw: number;
  readonly heightM: number;
  readonly coatGrade: boolean;
  readonly bones: RigBones;
  readonly blink: readonly string[];
  readonly breath?: string;
  readonly lids: readonly string[];
  readonly blinkClip?: string;
  readonly idleClip: string;
  readonly outfit: string;
  readonly showOnly?: readonly string[];
  readonly hide?: readonly string[];
}

export interface Measure {
  /** Visible bounds in the first idle frame, in the dog's own frame. */
  readonly min: Triple;
  readonly max: Triple;
  /** Centre of the vertices the blink shapes move, or null when none could be found. */
  readonly eyes: Triple | null;
}

export type CameraKind = 'three-quarter' | 'side' | 'portrait';
export interface CameraSpec {
  readonly kind: CameraKind;
  readonly azimuthDeg: number;
  readonly elevationDeg: number;
  readonly lensMm: number;
  /** Share of the half frame the bounds may reach (fitted cameras). */
  readonly fill: number;
  /** Portrait: distance in dog heights, aim above the eyes in dog heights. */
  readonly distanceHeights: number;
  readonly aimAboveEyesHeights: number;
}

/**
 * One clip of a shot, bound to its own action slot. `loop` false binds it as the engine plays a
 * 'once' action or a posture's enter or exit: seeked to min(elapsed, seconds), so it rests on its
 * last frame, and a fading one-shot holds that pose while the next clip blends in.
 */
export interface ShotSlot {
  readonly action: ActionId;
  readonly clip: string;
  readonly loop: boolean;
  readonly seconds: number;
}

export interface ShotPlan {
  readonly model: ModelSetup;
  readonly slots: readonly ShotSlot[];
  /** Sequence starts, in shot seconds, sorted; the first starts at 0. */
  readonly segments: readonly { readonly action: ActionId; readonly start: number }[];
  readonly fps: number;
  readonly transition: 'blend' | 'cut';
  readonly floorSpeed: number;
  readonly posture: Posture;
  readonly mood: MoodId | null;
  readonly camera: CameraSpec;
  readonly frame: Measure;
  readonly wallDistanceM: number;
  /** Context props, placed in the dog frame. Absent or empty: the shot draws exactly as before. */
  readonly props?: readonly PropPlan[];
  /** A fitting study placed over the posed coat for a still. */
  readonly outfitPreview?: OutfitPreview;
}

/** The bed fabrics a ledge can be covered in (the home's soft materials). */
export const LEDGE_MATERIALS = ['linen', 'chambray', 'sage', 'sageDark', 'cushion'] as const;
export type LedgeMaterial = (typeof LEDGE_MATERIALS)[number];

/**
 * A prop as capture.mjs resolved it. bowl: the home's food bowl, its centre at `position` (the
 * bowl's base; `up` is normally 0, on the floor). ledge: a soft block centred on the dog's
 * midline, its near face `distanceM` in front of the dog's root, its top at `heightM`.
 */
export type PropPlan =
  | { readonly type: 'carry'; readonly toy: string }
  | { readonly type: 'bowl'; readonly position: Triple; readonly food: FoodId | null; readonly foodLeft: number }
  | {
    readonly type: 'ledge'; readonly heightM: number; readonly distanceM: number;
    readonly widthM: number; readonly depthM: number; readonly material: LedgeMaterial;
  };

/** Where on a bone's part of the body a point is read: see `locate`. */
export type LocateHow = 'tip' | 'lowest' | 'pivot';
export interface Located {
  /** The point, in the dog frame. */
  readonly point: Triple;
  /** The bone's own position, in the dog frame. */
  readonly pivot: Triple;
  /** Skinned vertices the point was chosen from (0 for 'pivot'). */
  readonly vertices: number;
  /** How far forward the dog's body reaches below the point (any visible vertex lower than it), or null. With a sweep, the most over it. */
  readonly bodyFrontBelow: number | null;
}

export interface CameraInfo {
  readonly kind: CameraKind;
  readonly azimuthDeg: number;
  readonly elevationDeg: number;
  readonly lensMm: number;
  readonly verticalFovDeg: number;
  readonly distanceM: number;
  /** World positions; the dog's root stands at the origin facing `headingDeg`. */
  readonly position: Triple;
  readonly target: Triple;
  readonly headingDeg: number;
}

export interface PackInfo {
  readonly id: string;
  readonly bones: RigBones;
  readonly blink: readonly string[];
  readonly breath?: string;
  readonly lids: readonly string[];
  readonly visualYaw: number;
  readonly heightM: number;
  readonly coatGrade: boolean;
  readonly idleClip: string;
  readonly blinkClip?: string;
  readonly outfits: readonly string[];
  readonly defaultOutfit: string;
  /** m/s of every gait binding, by action. */
  readonly gaits: Readonly<Record<string, number>>;
  /** Every clip the pack binds, by action. */
  readonly clips: Readonly<Record<string, readonly string[]>>;
  /**
   * How the game plays each clip the pack binds: 'once' for a one-shot or a posture's enter or
   * exit (held on its last frame), 'loop' for a loop, a gait or a posture's hold.
   */
  readonly clipModes: Readonly<Record<string, 'once' | 'loop'>>;
}

export interface CaptureInfo { readonly babylon: string; readonly renderer: string; readonly webgl: number; readonly actionIds: readonly string[]; readonly renderSize: readonly [number, number] }

interface CaptureApi {
  setup(options: { quality: Quality; size: number }): CaptureInfo;
  packInfo(id: string): PackInfo | null;
  measure(model: ModelSetup): Promise<Measure>;
  startShot(plan: ShotPlan): Promise<CameraInfo>;
  /**
   * Advances frames from..to-1 in order; returns PNG data URLs when `draw`, and each frame's
   * eye closure (the largest blink-shape influence, 0 open .. 1 closed).
   */
  frames(from: number, to: number, draw: boolean): Promise<{ pngs: string[]; closure: number[] }>;
  /** One frame at an exact clip time, eyes open unless the clip itself closes them. */
  still(plan: ShotPlan, atSeconds: number): Promise<{ png: string; prerollFrames: number; eyesClosed: boolean; camera: CameraInfo }>;
  /** A point on the dog at an exact clip time (the plan plays that one clip), for placing props. */
  locate(plan: ShotPlan, atSeconds: number, bone: string, how: LocateHow, clearThroughSeconds?: number): Promise<Located>;
  endShot(): void;
}
declare global {
  interface Window { capture?: CaptureApi }
}

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const DEG = Math.PI / 180;
/** A full-frame 36 mm sensor, as round 1's Blender cameras used. */
const SENSOR_MM = 36;

interface Stage {
  engine: Engine;
  scene: Scene;
  materials: HomeMaterials;
  lighting: HomeLighting;
  quality: Quality;
  floor: Mesh;
  wall: Mesh;
  baseboard: Mesh;
  camera: TargetCamera;
}
let stage: Stage | null = null;
const bytesByUrl = new Map<string, Uint8Array>();

interface Running {
  plan: ShotPlan;
  actor: DogActor;
  next: number;
  heading: number;
  /** The shot's props, one node each (disposed with the shot). */
  props: TransformNode[];
  carried?: TransformNode;
  preview?: TransformNode;
}
let running: Running | null = null;

const WALL = { width: 30, height: 12 } as const;
const FLOOR = { size: 30 } as const;

function setup(options: { quality: Quality; size: number }): CaptureInfo {
  if (stage) throw new Error('setup runs once per page');
  canvas.width = options.size;
  canvas.height = options.size;
  canvas.style.width = `${options.size}px`;
  canvas.style.height = `${options.size}px`;
  const engine = createEngine(canvas);
  engine.setHardwareScalingLevel(hardwareScalingLevel(options.quality, window.devicePixelRatio));
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.detachControl();
  scene.clearColor = Color4.FromHexString(`${HOME_PALETTE.clear}FF`);
  const materials = createHomeMaterials(scene);
  const lighting = createHomeLighting(scene, materials, options.quality);

  // The room's oak floor and plaster wall, at the room's 2 m texture repeat.
  const floor = CreateGround('capture floor', { width: FLOOR.size, height: FLOOR.size }, scene);
  floor.material = materials.floor;
  floor.receiveShadows = true;
  floor.isPickable = false;
  // The room's painted textures are DynamicTextures, which clamp at their edge, so in the room
  // the planks show over the first 2 m tile only. Here they repeat, so the boards can slide by.
  const planks = materials.floor.diffuseTexture;
  if (planks instanceof Texture) {
    planks.wrapU = Texture.WRAP_ADDRESSMODE;
    planks.wrapV = Texture.WRAP_ADDRESSMODE;
    planks.uScale = FLOOR.size / 2;
    planks.vScale = FLOOR.size / 2;
  }
  const wall = CreatePlane('capture wall', { width: WALL.width, height: WALL.height }, scene);
  wall.material = materials.plaster;
  materials.plaster.backFaceCulling = false;
  const plaster = materials.plaster.diffuseTexture;
  if (plaster instanceof Texture) {
    plaster.wrapU = Texture.WRAP_ADDRESSMODE;
    plaster.wrapV = Texture.WRAP_ADDRESSMODE;
    plaster.uScale = WALL.width / 2;
    plaster.vScale = WALL.height / 2;
  }
  // Lit like the room's back wall: its front faces the camera (+Z).
  const normals = wall.getVerticesData('normal');
  if (normals && normals[2] < 0) wall.rotation.y = Math.PI;
  const baseboard = CreateBox('capture baseboard', { width: WALL.width, height: 0.09, depth: 0.025 }, scene);
  baseboard.material = materials.baseboard;
  baseboard.receiveShadows = true;

  const camera = new TargetCamera('capture camera', new Vector3(0, 1, 3), scene);
  camera.minZ = 0.02;
  camera.maxZ = 60;
  scene.activeCamera = camera;
  engine.resize();
  stage = { engine, scene, materials, lighting, quality: options.quality, floor, wall, baseboard, camera };
  const gl = engine.getGlInfo();
  return { babylon: Engine.Version, renderer: gl.renderer, webgl: engine.webGLVersion, actionIds: [...ACTION_IDS], renderSize: [canvas.width, canvas.height] };
}

function need(): Stage {
  if (!stage) throw new Error('call setup first');
  return stage;
}

const clipsOf = (binding: ActionBinding): string[] =>
  binding.kind === 'posture' ? [binding.enter.clip, binding.hold.clip, binding.exit.clip] : [binding.clip.clip];

function packInfo(id: string): PackInfo | null {
  const pack = packById(id, devPacks());
  if (!pack) return null;
  const idle = pack.actions.idle;
  const blink = pack.actions.blink;
  const gaits: Record<string, number> = {};
  const clips: Record<string, string[]> = {};
  const clipModes: Record<string, 'once' | 'loop'> = {};
  const mode = (clip: string, how: 'once' | 'loop'): void => { clipModes[clip] ??= how; };
  for (const [action, binding] of Object.entries(pack.actions)) {
    if (!binding) continue;
    clips[action] = clipsOf(binding);
    if (binding.kind === 'loop' && binding.metresPerSecond) gaits[action] = binding.metresPerSecond;
    if (binding.kind === 'loop') mode(binding.clip.clip, 'loop');
    else if (binding.kind === 'once') mode(binding.clip.clip, 'once');
    else {
      mode(binding.enter.clip, 'once');
      mode(binding.hold.clip, 'loop');
      mode(binding.exit.clip, 'once');
    }
  }
  return {
    id: pack.id,
    bones: pack.bones,
    blink: pack.morphs.blink ?? [],
    breath: pack.morphs.breath,
    lids: pack.morphs.lids ?? [],
    visualYaw: pack.model.visualYaw,
    heightM: pack.model.heightM,
    coatGrade: pack.model.coatGrade === true,
    idleClip: idle ? clipsOf(idle)[idle.kind === 'posture' ? 1 : 0] : '',
    blinkClip: blink?.kind === 'once' ? blink.clip.clip : undefined,
    outfits: pack.outfits.map((o) => o.id),
    defaultOutfit: pack.defaultOutfit,
    gaits,
    clips,
    clipModes,
  };
}

/**
 * A pack the actor can build: the model's own look, with every clip the shot needs bound as the
 * game would play it (a loop, or a one-shot that rests on its last frame).
 */
function capturePack(model: ModelSetup, slots: ShotPlan['slots'], mood: MoodId | null): DogPack {
  const base = model.base ? packById(model.base, devPacks()) : undefined;
  const loop = (clip: string): ActionBinding => ({ kind: 'loop', clip: { clip, seconds: 0 }, tags: ['calm'] });
  const once = (clip: string, seconds: number): ActionBinding => ({ kind: 'once', clip: { clip, seconds }, tags: ['calm'] });
  const actions: Partial<Record<ActionId, ActionBinding>> = {};
  for (const action of REQUIRED_ACTIONS) actions[action] = loop(model.idleClip);
  for (const slot of slots) actions[slot.action] = slot.loop ? loop(slot.clip) : once(slot.clip, slot.seconds);
  if (model.blinkClip) actions.blink = { kind: 'once', clip: { clip: model.blinkClip, seconds: 0 }, tags: ['calm', 'eyes-closed'] };
  const moods = Object.fromEntries(MOOD_IDS.map((id) => [id, {} as MoodPose])) as Record<MoodId, MoodPose>;
  if (mood) moods[mood] = base?.moods[mood] ?? {};
  return {
    id: model.seed,
    name: model.name,
    gentle: true,
    model: {
      url: model.url, sha256: '', bytes: 0, triangles: 0,
      visualYaw: model.visualYaw, heightM: model.heightM, rig: 'custom', coatGrade: model.coatGrade,
    },
    bones: model.bones,
    morphs: { blink: model.blink, breath: model.breath, lids: model.lids },
    actions,
    moods,
    outfits: base?.outfits ?? [],
    defaultOutfit: model.outfit,
    personality: {
      sociability: 0.5, playfulness: 0.5, learnRate: 0.5, focus: 0.5, foodDrive: 0.5,
      energy: 0.5, boldness: 0.5, pickiness: 0.5, crowdTolerance: 0.5,
    },
    wantRates: Object.fromEntries(WANT_IDS.map((id) => [id, 0])) as DogPack['wantRates'],
    preferences: base?.preferences ?? { favouriteFood: 'kibble', ordinaryFood: 'kibble', favouriteToy: 'ball', napSpot: 'rug', sunbeamLover: false },
    sounds: {},
    walkSpeed: base?.walkSpeed ?? 0.3,
    radius: base?.radius ?? 0.2,
  };
}

async function modelBytes(url: string): Promise<Uint8Array> {
  let bytes = bytesByUrl.get(url);
  if (!bytes) {
    bytes = await fetchModelBytes(url, { signal: new AbortController().signal });
    bytesByUrl.set(url, bytes);
  }
  return bytes;
}

/** Every node under the actor's root, by name. */
function nodesOf(actor: DogActor): Map<string, { setEnabled(on: boolean): void }> {
  const nodes = new Map<string, { setEnabled(on: boolean): void }>();
  for (const node of actor.root.getDescendants(false)) if (!nodes.has(node.name)) nodes.set(node.name, node);
  return nodes;
}

async function buildActor(model: ModelSetup, slots: ShotPlan['slots'], mood: MoodId | null): Promise<DogActor> {
  const { scene, lighting, quality } = need();
  const pack = capturePack(model, slots, mood);
  const actor = await createDogActor(scene, pack, await modelBytes(model.url), {
    shadows: lighting,
    signal: new AbortController().signal,
    outline: QUALITY_PROFILES[quality].outline,
  });
  const nodes = nodesOf(actor);
  if (model.showOnly) {
    const keep = new Set(model.showOnly);
    for (const mesh of actor.meshes) if (!keep.has(mesh.name)) mesh.setEnabled(false);
    for (const name of keep) nodes.get(name)?.setEnabled(true);
  }
  for (const name of model.hide ?? []) nodes.get(name)?.setEnabled(false);
  if (QUALITY_PROFILES[quality].shadows === 'blob') lighting.addBlob(actor.root, 0.62 * model.heightM);
  return actor;
}

function stateFor(id: string, action: ActionId, startedAt: number, posture: Posture, mood: MoodId | null, speed: number, heading: number): DogState {
  return {
    id,
    pos: { x: 0, z: 0 },
    heading,
    speed,
    action,
    actionStartedAt: startedAt,
    posturePhase: null,
    posture,
    mood: mood ?? 'content',
    wants: Object.fromEntries(WANT_IDS.map((w) => [w, 0])) as DogState['wants'],
    attentive: 0,
    lookAt: null,
    holding: null,
    petting: null,
    rng: 1,
  };
}

/** Index of the segment showing at shot time t. */
function segmentAt(plan: ShotPlan, t: number): number {
  let index = 0;
  for (let i = 0; i < plan.segments.length; i++) if (plan.segments[i].start <= t + 1e-9) index = i;
  return index;
}

/** Advances the actor to shot time t, as one game frame of `wallDt` real seconds. */
function advance(run: Running, t: number, simDt: number, wallDt: number): void {
  const { plan, actor, heading } = run;
  const segment = plan.segments[segmentAt(plan, t)];
  const state = stateFor(plan.model.seed, segment.action, segment.start, plan.posture, plan.mood, plan.floorSpeed, heading);
  actor.update({
    pose: { x: 0, z: 0, heading, speed: plan.floorSpeed },
    state,
    simTime: t,
    simDt,
    wallDt,
    reducedMotion: false,
    lookTarget: null,
    hand: null,
  });
  if (run.carried && actor.grip) followNode(run.carried, actor.grip);
  // The dog stays in place; the floor slides back under it at the travel speed.
  const planks = need().materials.floor.diffuseTexture;
  if (planks instanceof Texture) {
    const travelled = plan.floorSpeed * t;
    planks.uOffset = (Math.sin(heading) * travelled) / 2;
    planks.vOffset = (Math.cos(heading) * travelled) / 2;
  }
  need().lighting.update();
}

function render(): void {
  const { engine, scene } = need();
  engine.beginFrame();
  scene.render();
  engine.endFrame();
}

function draw(): string {
  render();
  // Read in the same task as the render, before the browser presents and clears the buffer.
  return canvas.toDataURL('image/png');
}

/**
 * Waits until every shader the first frame needs has compiled: materials, the shadow map and
 * the coat outline (which Babylon compiles on first use and skips until then, so without this
 * the first frames could show a dog without its outline). Drawing changes no state.
 */
async function settle(actor: DogActor): Promise<void> {
  const { scene } = need();
  const outline = scene.getOutlineRenderer();
  for (let i = 0; i < 600; i++) {
    render();
    await scene.whenReadyAsync(true);
    const waiting = actor.meshes.some((mesh) => mesh.isEnabled() && mesh.renderOutline
      && (mesh.subMeshes ?? []).some((subMesh) => !outline.isReady(subMesh, false)));
    if (!waiting) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('The outline shaders are not ready after many tries.');
}

// --- dog frame ------------------------------------------------------------------------------
// The dog faces `heading` (the sim's convention: forward = (sin h, 0, cos h)); its right is
// (-cos h, 0, sin h). Dog-frame triples are [right, up, forward].

function toWorld(p: Triple, heading: number): Vector3 {
  const f = new Vector3(Math.sin(heading), 0, Math.cos(heading));
  const r = new Vector3(-Math.cos(heading), 0, Math.sin(heading));
  return r.scale(p[0]).add(new Vector3(0, p[1], 0)).add(f.scale(p[2]));
}

function toDogFrame(v: Vector3, heading = 0): Triple {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return [-c * v.x + s * v.z, v.y, s * v.x + c * v.z];
}

async function measure(model: ModelSetup): Promise<Measure> {
  const { scene } = need();
  const actor = await buildActor(model, [], null);
  try {
    const run: Running = {
      plan: {
        model, slots: [], segments: [{ action: 'idle', start: 0 }], fps: 30, transition: 'blend', floorSpeed: 0,
        posture: 'stand', mood: null, camera: CAMERA_FALLBACK, frame: { min: [0, 0, 0], max: [0, 0, 0], eyes: null }, wallDistanceM: 1,
      },
      actor, next: 0, heading: 0, props: [],
    };
    advance(run, 0, 0, 1 / 30);
    await settle(actor);
    scene.render(); // poses the skeleton so skinned positions are current
    // Bounds of the posed vertices themselves: a mesh's own box, turned by a visual yaw, would
    // come out wider than the dog.
    const lo: Triple = [Infinity, Infinity, Infinity];
    const hi: Triple = [-Infinity, -Infinity, -Infinity];
    const point = new Vector3();
    for (const mesh of actor.meshes) {
      if (!mesh.isEnabled() || mesh.getTotalVertices() === 0) continue;
      const positions = mesh.getPositionData(true, true);
      if (!positions) continue;
      const world = mesh.getWorldMatrix();
      for (let i = 0; i < positions.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(positions[i], positions[i + 1], positions[i + 2], world, point);
        const p = toDogFrame(point);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p[k]);
          hi[k] = Math.max(hi[k], p[k]);
        }
      }
    }
    if (!Number.isFinite(lo[0])) throw new Error(`model "${model.name}": nothing visible to frame.`);
    return { min: lo, max: hi, eyes: eyeCentre(actor, model.blink) };
  } finally {
    actor.dispose();
  }
}

/** Mean of the skinned vertices the blink shapes move, as round 1 located the eyes. */
function eyeCentre(actor: DogActor, blink: readonly string[], heading = 0): Triple | null {
  const names = new Set(blink);
  const sum = new Vector3();
  let count = 0;
  for (const mesh of actor.meshes) {
    const manager = mesh.morphTargetManager;
    if (!manager || !mesh.isEnabled()) continue;
    const base = mesh.getVerticesData('position');
    const skinned = mesh.getPositionData(true, false);
    if (!base || !skinned) continue;
    const world = mesh.getWorldMatrix();
    for (let t = 0; t < manager.numTargets; t++) {
      const target = manager.getTarget(t);
      const moved = names.has(target.name) ? target.getPositions() : null;
      if (!moved) continue;
      for (let i = 0; i < base.length; i += 3) {
        const d = Math.abs(moved[i] - base[i]) + Math.abs(moved[i + 1] - base[i + 1]) + Math.abs(moved[i + 2] - base[i + 2]);
        if (d < 1e-5) continue;
        sum.addInPlace(Vector3.TransformCoordinates(new Vector3(skinned[i], skinned[i + 1], skinned[i + 2]), world));
        count++;
      }
    }
  }
  return count ? toDogFrame(sum.scale(1 / count), heading) : null;
}

// --- cameras --------------------------------------------------------------------------------

const CAMERA_FALLBACK: CameraSpec = {
  kind: 'three-quarter', azimuthDeg: 35, elevationDeg: 9, lensMm: 50, fill: 0.8, distanceHeights: 1.45, aimAboveEyesHeights: 0.05,
};

function corners(frame: Measure): Triple[] {
  const out: Triple[] = [];
  for (const x of [frame.min[0], frame.max[0]]) for (const y of [frame.min[1], frame.max[1]]) for (const z of [frame.min[2], frame.max[2]]) out.push([x, y, z]);
  return out;
}

/**
 * The camera always looks along -Z, as the home camera does, so the room's sun and fill reach
 * the dog from the same side of the picture as in the game; the dog turns instead (heading =
 * azimuth puts the camera that many degrees toward the dog's right of straight ahead).
 */
function placeCamera(plan: ShotPlan, eyesNow: Triple | null = null): CameraInfo {
  const { camera, wall, baseboard } = need();
  const spec = plan.camera;
  const frame = plan.frame;
  const heading = spec.azimuthDeg * DEG;
  const height = Math.max(0.05, frame.max[1]);
  const centre: Triple = [(frame.min[0] + frame.max[0]) / 2, (frame.min[1] + frame.max[1]) / 2, (frame.min[2] + frame.max[2]) / 2];
  let aimLocal: Triple;
  if (spec.kind === 'portrait') {
    const eyes = eyesNow ?? frame.eyes ?? [centre[0], 0.8 * height, frame.max[2] - 0.15 * (frame.max[2] - frame.min[2])];
    aimLocal = [eyes[0], eyes[1] + spec.aimAboveEyesHeights * height, eyes[2]];
  } else if (spec.kind === 'side') {
    aimLocal = centre;
  } else {
    aimLocal = [centre[0], 0.5 * height, centre[2]];
  }
  const aim = toWorld(aimLocal, heading);
  const el = spec.elevationDeg * DEG;
  const back = new Vector3(0, Math.sin(el), Math.cos(el));
  const fov = 2 * Math.atan(SENSOR_MM / 2 / spec.lensMm);
  const tan = Math.tan(fov / 2);
  const forward = back.scale(-1);
  const right = Vector3.Cross(forward, Vector3.Up()).normalize();
  const up = Vector3.Cross(right, forward).normalize();
  const points = corners(frame).map((p) => toWorld(p, heading));
  const reach = (distance: number): number => {
    const eye = aim.add(back.scale(distance));
    let most = 0;
    for (const p of points) {
      const rel = p.subtract(eye);
      const depth = Vector3.Dot(rel, forward);
      if (depth <= 0.01) return Infinity;
      most = Math.max(most, Math.abs(Vector3.Dot(rel, right)) / (depth * tan), Math.abs(Vector3.Dot(rel, up)) / (depth * tan));
    }
    return most;
  };
  let distance: number;
  if (spec.kind === 'portrait') {
    distance = spec.distanceHeights * height;
  } else {
    let lo = 0.05;
    let hi = 50;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (reach(mid) > spec.fill) lo = mid;
      else hi = mid;
    }
    distance = hi;
  }
  const position = aim.add(back.scale(distance));
  camera.position.copyFrom(position);
  camera.fov = fov;
  camera.setTarget(aim);
  // The wall stands behind the whole dog, square to the view, with its baseboard on the floor.
  const deepest = Math.min(...points.map((p) => p.z));
  const wallZ = Math.min(aim.z - plan.wallDistanceM, deepest - 0.3);
  wall.position.set(0, WALL.height / 2, wallZ);
  baseboard.position.set(0, 0.045, wallZ + 0.0125);
  const round = (v: Vector3): Triple => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
  return {
    kind: spec.kind,
    azimuthDeg: spec.azimuthDeg,
    elevationDeg: spec.elevationDeg,
    lensMm: spec.lensMm,
    verticalFovDeg: +(fov / DEG).toFixed(3),
    distanceM: +distance.toFixed(4),
    position: round(position),
    target: round(aim),
    headingDeg: spec.azimuthDeg,
  };
}

// --- shots ----------------------------------------------------------------------------------

async function startShot(plan: ShotPlan): Promise<CameraInfo> {
  endShot();
  const actor = await buildActor(plan.model, plan.slots, plan.mood);
  running = { plan, actor, next: 0, heading: plan.camera.azimuthDeg * DEG, props: [] };
  const info = placeCamera(plan);
  for (const prop of plan.props ?? []) {
    if (prop.type === 'carry') {
      if (!actor.grip || !isToyId(prop.toy)) throw new Error('A carried toy requires a grip and a toy from the basket.');
      const { scene, materials } = need();
      const toys = buildToys(scene, materials);
      for (const [id, toy] of toys) {
        if (id !== prop.toy) {
          toy.root.dispose(false, false);
          continue;
        }
        running.carried = toy.root;
        running.props.push(toy.root);
        asFurniture(toy.meshes, toy.root, true);
        followNode(toy.root, actor.grip);
      }
    } else {
      running.props.push(prop.type === 'bowl' ? placeBowl(prop, running.heading) : placeLedge(prop, running.heading));
    }
  }
  await settle(running.actor);
  return info;
}

function stepTo(run: Running, index: number): void {
  const { plan } = run;
  const dt = 1 / plan.fps;
  const t = index / plan.fps;
  const cut = plan.transition === 'cut' && index > 0 && segmentAt(plan, t) !== segmentAt(plan, (index - 1) / plan.fps);
  // A cut lets the clip mixer finish its fade within this one frame (it fades over real time).
  advance(run, t, index === 0 ? 0 : dt, cut ? Math.max(dt, BLEND_SECONDS) : dt);
}

async function frames(from: number, to: number, drawn: boolean): Promise<{ pngs: string[]; closure: number[] }> {
  const run = running;
  if (!run) throw new Error('no shot started');
  if (from !== run.next) throw new Error(`frames must run in order: expected ${run.next}, asked for ${from}`);
  const pngs: string[] = [];
  const closures: number[] = [];
  for (let i = from; i < to; i++) {
    stepTo(run, i);
    // The first moving pose can activate a different set of morphs from the framing pose.
    // Let its outline compile before recording, without advancing the actor or the clock.
    if (i === 0) await settle(run.actor);
    closures.push(Math.round(closure(run.actor, run.plan.model.blink) * 1000) / 1000);
    if (drawn) pngs.push(draw());
  }
  run.next = to;
  return { pngs, closure: closures };
}

function closure(actor: DogActor, blink: readonly string[]): number {
  const names = new Set(blink);
  let most = 0;
  for (const mesh of actor.meshes) {
    const manager = mesh.morphTargetManager;
    for (let i = 0; manager && i < manager.numTargets; i++) {
      const target = manager.getTarget(i);
      if (names.has(target.name)) most = Math.max(most, target.influence);
    }
  }
  return most;
}

/**
 * A still at an exact clip time. The game never stops breathing or blinking, so the frame is
 * reached by playing the clip from its start; if a blink happens to land on that frame, the
 * dog first rests a few frames (as in a paused game, clip held at its start) and it is played again.
 */
async function still(plan: ShotPlan, atSeconds: number): Promise<{ png: string; prerollFrames: number; eyesClosed: boolean; camera: CameraInfo }> {
  const dt = 1 / plan.fps;
  let first: { png: string; eyesClosed: boolean; camera: CameraInfo } | null = null;
  for (let preroll = 0; preroll <= 48; preroll += 4) {
    const camera = await startShot(plan);
    const run = running!;
    for (let i = 0; i < preroll; i++) advance(run, 0, 0, dt);
    const whole = Math.floor(atSeconds * plan.fps + 1e-6);
    for (let i = 0; i <= whole; i++) stepTo(run, i);
    const rest = atSeconds - whole / plan.fps;
    if (rest > 1e-6) advance(run, atSeconds, rest, rest);
    const eyesClosed = closure(run.actor, plan.model.blink) > 0.05;
    let shown = camera;
    if (plan.camera.kind === 'portrait') {
      // A portrait follows the eyes in this very pose, as round 1's did.
      render();
      shown = placeCamera(plan, eyeCentre(run.actor, plan.model.blink, run.heading));
      await settle(run.actor);
    }
    if (plan.outfitPreview) {
      render(); // The skin must be posed before sampling the surface.
      run.preview = fitOutfitPreview(run, plan.outfitPreview);
      await settle(run.actor);
    }
    const png = draw();
    first ??= { png, eyesClosed, camera: shown };
    if (!eyesClosed) return { png, prerollFrames: preroll, eyesClosed, camera: shown };
  }
  // The clip itself keeps the eyes closed here: show it as it plays.
  return { ...first!, prerollFrames: 0 };
}

function endShot(): void {
  if (running?.preview) {
    for (const mesh of running.preview.getChildMeshes(false)) need().lighting.remove(mesh);
    running.preview.dispose(false, true);
  }
  for (const node of running?.props ?? []) {
    for (const mesh of node.getChildMeshes(false)) need().lighting.remove(mesh);
    node.dispose(false, false);
  }
  running?.actor.dispose();
  running = null;
}

// --- props ----------------------------------------------------------------------------------

/** A prop's meshes as the room treats its furniture: shadows cast and received, never picked. */
function asFurniture(meshes: readonly AbstractMesh[], parent: TransformNode, casts: boolean): void {
  for (const mesh of meshes) {
    mesh.parent = parent;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    if (casts) need().lighting.add(mesh);
  }
}

/**
 * The home's food bowl, built by the home's own buildProps and filled by its setBowls. The food
 * bowl's spot is put at the origin and every other spot far off; whatever the home builds at the
 * origin is kept (the bowl, its inside and the food), the rest is let go. The bowl is turned
 * with the dog, so the food looks the same from every camera.
 */
function placeBowl(prop: Extract<PropPlan, { type: 'bowl' }>, heading: number): TransformNode {
  const { scene, materials } = need();
  if (prop.food !== null && !isFoodId(prop.food)) throw new Error(`bowl food is one of ${FOOD_IDS.join(', ')}, or null for an empty bowl.`);
  const AWAY = 1000;
  const spots = Object.fromEntries(SPOT_IDS.map((id) => [id, id === 'food-bowl' ? { x: 0, z: 0 } : { x: AWAY, z: AWAY }]));
  const layout = { spots } as unknown as HomeLayout;
  const before = new Set(scene.meshes);
  const built = buildProps(scene, layout, materials);
  built.setBowls({ food: prop.food, foodLeft: prop.foodLeft, water: 0 });
  const made = scene.meshes.filter((mesh) => !before.has(mesh));
  const atBowl = (mesh: AbstractMesh): boolean => Math.hypot(mesh.position.x, mesh.position.z) < 0.01;
  for (const mesh of made) if (!atBowl(mesh)) mesh.dispose(false, false);
  const kept = made.filter(atBowl);
  const casters = new Set<AbstractMesh>(built.casters);
  const node = new TransformNode('capture bowl', scene);
  node.position.copyFrom(toWorld(prop.position, heading));
  node.rotation.y = heading;
  // The bowl casts a shadow as the room's furniture does; the food only receives one, as at home.
  asFurniture(kept.filter((mesh) => casters.has(mesh)), node, true);
  asFurniture(kept.filter((mesh) => !casters.has(mesh)), node, false);
  return node;
}

/** A soft block in a bed fabric, square to the dog, for a paws-up greeting to rest on or against. */
function placeLedge(prop: Extract<PropPlan, { type: 'ledge' }>, heading: number): TransformNode {
  const { scene, materials } = need();
  if (!LEDGE_MATERIALS.includes(prop.material)) throw new Error(`ledge material is one of ${LEDGE_MATERIALS.join(', ')}.`);
  const node = new TransformNode('capture ledge', scene);
  node.position.copyFrom(toWorld([0, 0, prop.distanceM + prop.depthM / 2], heading));
  node.rotation.y = heading;
  const block = CreateBox('capture ledge block', { width: prop.widthM, height: prop.heightM, depth: prop.depthM }, scene);
  block.position.y = prop.heightM / 2;
  block.material = materials[prop.material];
  asFurniture([block], node, true);
  return node;
}

// --- locating a point on the dog ------------------------------------------------------------

/** Indices of `bone` (and, when asked, every bone below it) in its skeleton, as the vertices name them. */
function boneIndices(mesh: AbstractMesh, bone: string, below: boolean): Set<number> {
  const out = new Set<number>();
  const found = mesh.skeleton?.bones.find((b) => b.name === bone);
  if (!found) return out;
  const visit = (b: typeof found): void => {
    out.add(b.getIndex());
    if (below) for (const child of b.getChildren()) visit(child);
  };
  visit(found);
  return out;
}

/** Every visible vertex of the dog as drawn this frame, in world space, with the weight it gives `bone`. */
function drawnVertices(actor: DogActor, bone: string | null, below: boolean): { at: Vector3; weight: number }[] {
  const drawn: { at: Vector3; weight: number }[] = [];
  for (const mesh of actor.meshes) {
    if (!mesh.isEnabled() || mesh.getTotalVertices() === 0) continue;
    const positions = mesh.getPositionData(true, true);
    if (!positions) continue;
    const ids = bone && mesh.skeleton ? boneIndices(mesh, bone, below) : new Set<number>();
    const sets = ids.size ? [
      [mesh.getVerticesData(VertexBuffer.MatricesIndicesKind), mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)],
      [mesh.getVerticesData(VertexBuffer.MatricesIndicesExtraKind), mesh.getVerticesData(VertexBuffer.MatricesWeightsExtraKind)],
    ] as const : [];
    const world = mesh.getWorldMatrix();
    for (let v = 0; v < positions.length / 3; v++) {
      let weight = 0;
      for (const [indices, weights] of sets) {
        if (!indices || !weights) continue;
        for (let k = 0; k < 4; k++) if (ids.has(indices[v * 4 + k])) weight += weights[v * 4 + k];
      }
      drawn.push({ at: Vector3.TransformCoordinatesFromFloatsToRef(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2], world, new Vector3()), weight });
    }
  }
  return drawn;
}

/** The study samples the actual pose, including the mood-driven ear and breathing layers. */
function fitOutfitPreview(run: Running, preview: OutfitPreview): TransformNode {
  const { actor, plan, heading } = run;
  const { scene } = need();
  const bone = (name: string | undefined): TransformNode => {
    const node = actor.root.getDescendants(false).find((n) => n.name === name);
    if (!(node instanceof TransformNode)) throw new Error('The fitting anchor is not ready.');
    return node;
  };
  const world = (p: Triple): Vector3 => toWorld(p, heading);
  const local = (p: Vector3): Triple => toDogFrame(p, heading);
  const height = plan.model.heightM;
  let root: TransformNode;
  if (preview.piece === 'ear-bow') {
    const ear = bone(plan.model.bones.earR);
    const vertices = drawnVertices(actor, ear.name, true).filter((v) => v.weight >= 0.35).map((v) => local(v.at));
    root = buildBow(scene, preview, bowAnchor(local(freshPosition(ear)), vertices, height), height, world);
  } else {
    const neck = bone(plan.model.bones.neck);
    const shoulder = local(freshPosition(neck));
    const coat: CoatTriangle[] = [];
    for (const mesh of actor.meshes) {
      if (!mesh.isEnabled() || mesh.getTotalVertices() === 0) continue;
      const positions = mesh.getPositionData(true, true);
      const indices = mesh.getIndices();
      if (!positions || !indices) continue;
      const matrix = mesh.getWorldMatrix();
      const points: Triple[] = [];
      for (let i = 0; i < positions.length; i += 3) {
        points.push(local(Vector3.TransformCoordinates(Vector3.FromArray(positions, i), matrix)));
      }
      for (let i = 0; i < indices.length; i += 3) coat.push([points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]]);
    }
    root = buildKerchief(scene, preview, coat, shoulder, height, world);
  }
  asFurniture(root.getChildMeshes(false), root, true);
  return root;
}

/** How far forward (dog frame) any drawn vertex lower than `y` reaches, or null when none is. */
function frontBelow(drawn: readonly { at: Vector3 }[], y: number, heading: number): number | null {
  let most: number | null = null;
  for (const { at } of drawn) if (at.y < y) most = Math.max(most ?? -Infinity, toDogFrame(at, heading)[2]);
  return most;
}

/** Plays the plan's sequence up to an exact time and poses the skeleton there. */
function playTo(run: Running, atSeconds: number): void {
  const whole = Math.floor(atSeconds * run.plan.fps + 1e-6);
  for (let i = run.next; i <= whole; i++) stepTo(run, i);
  run.next = whole + 1;
  const rest = atSeconds - whole / run.plan.fps;
  if (rest > 1e-6) advance(run, atSeconds, rest, rest);
  render(); // poses the skeleton so skinned positions are current
}

/**
 * A point on the dog at an exact clip time, in the dog frame. The clip is played from its start
 * (as a still is) and the skinned vertices that follow `bone` (a weight of at least one half) are
 * read: 'tip' is the one farthest from the bone's own position (for a jaw or head bone, the tip
 * of the muzzle; only the bone itself counts, so parts on bones of their own are left out),
 * 'lowest' the lowest one of the bone and every bone below it (for a leg bone, the underside of
 * the paw), 'pivot' the bone's own position. Also reports how far forward the body reaches below
 * the point, so a ledge can stand just in front of the chest: at that moment, or, with
 * `clearThroughSeconds`, at any frame of the clip from its start to that time.
 */
async function locate(plan: ShotPlan, atSeconds: number, bone: string, how: LocateHow, clearThroughSeconds?: number): Promise<Located> {
  await startShot({ ...plan, props: [] });
  try {
    const run = running!;
    playTo(run, atSeconds);
    const node = run.actor.root.getDescendants(false).find((n) => n.name === bone);
    if (!(node instanceof TransformNode)) throw new Error(`"${bone}" is not a bone of the model.`);
    const pivotWorld = node.getAbsolutePosition().clone();
    const pivot = toDogFrame(pivotWorld, run.heading);
    const drawn = drawnVertices(run.actor, bone, how === 'lowest');
    let best: Vector3 | null = how === 'pivot' ? pivotWorld : null;
    let vertices = 0;
    if (how !== 'pivot') {
      let bestScore = -Infinity;
      for (const { at, weight } of drawn) {
        if (weight < 0.5) continue;
        vertices++;
        const score = how === 'tip' ? Vector3.DistanceSquared(at, pivotWorld) : -at.y;
        if (score > bestScore) {
          bestScore = score;
          best = at;
        }
      }
    }
    if (!best) {
      const hint = how === 'lowest' ? '; try a bone higher up the leg (every bone below it counts too)' : '';
      throw new Error(`no visible part of the model follows "${bone}" (a weight of at least one half)${hint}.`);
    }
    const y = best.y;
    let front = frontBelow(drawn, y, run.heading);
    if (clearThroughSeconds !== undefined) {
      // The same clip again from its start, every frame, so the near face clears the whole of it.
      await startShot({ ...plan, props: [] });
      const sweep = running!;
      const last = Math.floor(clearThroughSeconds * plan.fps + 1e-6);
      for (let i = 0; i <= last; i++) {
        playTo(sweep, i / plan.fps);
        const here = frontBelow(drawnVertices(sweep.actor, null, false), y, sweep.heading);
        if (here !== null) front = Math.max(front ?? -Infinity, here);
      }
    }
    return { point: toDogFrame(best, run.heading), pivot, vertices, bodyFrontBelow: front };
  } finally {
    endShot();
  }
}

window.capture = { setup, packInfo, measure, startShot, frames, still, locate, endShot };
