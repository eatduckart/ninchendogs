/**
 * One dog on screen, built from its DogPack alone: no dog is named here, and nothing about a
 * particular dog is decided here. Adding a dog means adding a pack; this file does not change.
 *
 * Every frame, in this order: place the root, sample the clip mix, add the mood (ears, head,
 * tail), the petting lean and the gaze, then breathing and blinking (the eyelids show one whole
 * pose at a time: the clip's, the expression's or the blink's, see eyelids.ts). Breathing and
 * blinking run on real time and never stop: a pack must name a blink shape its model has, and a
 * model with no breath shape breathes through the bone its neck hangs from (the chest on every
 * rig so far).
 */
import type { Animation } from '@babylonjs/core/Animations/animation';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MorphTarget } from '@babylonjs/core/Morph/morphTarget';
import type { Scene } from '@babylonjs/core/scene';
import {
  ACTION_FALLBACKS,
  REQUIRED_ACTIONS,
  type ActionBinding,
  type ActionId,
  type DogId,
  type DogPack,
  type MoodId,
  type OutfitChoice,
} from '../dogs/types';
import type { DogState, PetRegion } from '../sim/types';
import { advancePostureClock, cueFor, type PostureClock } from './clipTiming';
import { EMPTY_MIX, stepMix, type MixState } from './clipMixer';
import { applyDogLook, releaseUnused } from './dogMaterials';
import { asGameViewError, GameViewError } from './errors';
import { yawForHeading, type DogPose } from './interpolate';
import { loadModelContainer } from './loadModel';
import { cameraUpFrom, eyeContactReach, FACE_LEVEL_MIN_RAD, FACE_LEVEL_WHILE_LOOKING, FACE_LOWER_RAD_S, FACE_UP_ACTIONS, faceFloor } from './faceLevel';
import { createLook, LOOK_LIMITS, measureFaceForward, type Look } from './look';
import { createMoodRig, dampChannels, easeSeat, MOOD_RANGE, moodChannels, NEUTRAL_MOOD, seatedTail, withLean, type Lean, type MoodChannels } from './moodLayer';
import { freshPosition, freshWorldMatrix } from './nodes';
import { classifyPetRegion, hitDogParts, type Ray, type Vec3 } from './pickGeometry';
import { createPoseSampler } from './poseSampler';
import { createCloseWag } from './closeWag';
import { createRoomWag } from './roomWag';
import { companionsOf, eyeLayout, poseClosure, shownEyes, stepPose } from './eyelids';
import { BREATH_HZ, blinkClosure, blinkProgress, breathValue, openMaxSeconds, seedFrom, startBlink, stepBlink, stepBreath, type BlinkState } from './vitals';
import type { CloseUpStroke, DogProbe } from './types';
import { createWardrobe, garmentNames, resolveOutfit } from './wardrobe';

/** Where the dog's meshes register to cast the sun's shadow (and leave it on disposal). */
export interface ShadowCasters {
  add(mesh: AbstractMesh): void;
  remove(mesh: AbstractMesh): void;
}

export interface ActorFrame {
  readonly pose: DogPose;
  readonly state: DogState;
  /** Interpolated sim seconds for this frame. */
  readonly simTime: number;
  /** Sim seconds since the previous frame; zero while the game is paused. */
  readonly simDt: number;
  /** Real seconds since the previous frame: breathing, blinking, fades and gaze use it. */
  readonly wallDt: number;
  readonly reducedMotion: boolean;
  /** World point the dog attends to, or null to relax the gaze. */
  readonly lookTarget: Vector3 | null;
  /** The wider plan. There a dog walking along with its eyes on a toy keeps the level of its face with its gaze (look.ts separateAim). */
  readonly widerRoom?: boolean;
  /** Last touch point on this dog while it is being petted. */
  readonly hand: Vector3 | null;
  /** Active slow milliseconds on a hand lift. Null between lifts, absent outside the room choice. */
  readonly roomLiftMs?: number | null;
  /** Height of what the dog stands on (a perch such as the sofa's seat); 0 or absent on the floor. */
  readonly elevation?: number;
  /**
   * Where the player's eye (the camera) is. A face turned toward it, in a clip that carries the head up,
   * is held near the line to it so its eyes read open (faceLevel.ts). Absent: the face is only kept from
   * pointing below level (FACE_LEVEL_MIN_RAD).
   */
  readonly camera?: Vector3 | null;
  /** The camera has come close to this dog (G20): under a hand its eyes stay open (moodLayer withLean). False: to the other one. Absent in the room. */
  readonly near?: boolean;
  /** The hand on this dog while the camera is close to it: how fast it strokes. */
  readonly stroke?: CloseUpStroke | null;
}

export interface ActorHit {
  readonly t: number;
  readonly point: Vec3;
  readonly region: PetRegion;
}

export interface DogActor {
  readonly id: DogId;
  readonly root: TransformNode;
  /** A carried toy follows this node (in the mouth), when the rig has a carry socket. */
  readonly grip: TransformNode | null;
  readonly meshes: readonly AbstractMesh[];
  /**
   * How high the dog's head is above the floor as last drawn (its head bone, in the clip's pose
   * before the gaze turns it): where its eyes look from, standing, sitting or lying. Null until placed.
   */
  readonly eyeHeight: number | null;
  update(frame: ActorFrame): void;
  /** Not home this session (or not yet placed): nothing is drawn. */
  hide(): void;
  /** Ray against the dog's head, body and back paws; `inflate` widens them for a fingertip. */
  hit(ray: Ray, inflate: number): ActorHit | null;
  wear(choice: OutfitChoice, now: Date): void;
  /** The coat outline on or off (the quality tier decides). */
  setOutline(on: boolean): void;
  readonly debug: {
    play(action: ActionId): void;
    mood(mood: MoodId): void;
    resume(): void;
    /** Where the face points as last drawn (a unit vector, world) and where the head bone is; null before it is placed. */
    face(): { readonly face: Vector3; readonly headAt: Vector3 } | null;
    /** What this dog was last drawn doing (motion audits); reads only. Null until placed. */
    probe(): DogProbe | null;
  };
  dispose(): void;
}

const clipsOf = (binding: ActionBinding): string[] =>
  binding.kind === 'posture' ? [binding.enter.clip, binding.hold.clip, binding.exit.clip] : [binding.clip.clip];

/** The pack's bindings whose clips the model really has; the required ones must all be there. */
function usableBindings(pack: DogPack, groups: readonly AnimationGroup[]): Map<ActionId, ActionBinding> {
  const names = new Set(groups.map((g) => g.name));
  const usable = new Map<ActionId, ActionBinding>();
  const missing: string[] = [];
  for (const [action, binding] of Object.entries(pack.actions) as [ActionId, ActionBinding | undefined][]) {
    if (!binding) continue;
    const absent = clipsOf(binding).filter((clip) => !names.has(clip));
    if (absent.length) missing.push(`${action} (${absent.join(', ')})`);
    else usable.set(action, binding);
  }
  const unbound = REQUIRED_ACTIONS.filter((action) => !usable.has(action));
  if (unbound.length) {
    throw new GameViewError('invalid-asset', `Assets for ${pack.id} are not ready: no clip yet for ${unbound.join(', ')}.`, { dog: pack.id });
  }
  if (missing.length) console.info(`[engine] ${pack.id}: these actions use the shared fallbacks until their clips arrive:`, missing);
  return usable;
}

/** Follows the shared fallbacks to an action this dog can show; idle always exists. */
function bindingFor(bindings: ReadonlyMap<ActionId, ActionBinding>, action: ActionId): { action: ActionId; binding: ActionBinding } {
  const seen = new Set<ActionId>();
  for (let current: ActionId | undefined = action; current && !seen.has(current); current = ACTION_FALLBACKS[current]) {
    const binding = bindings.get(current);
    if (binding) return { action: current, binding };
    seen.add(current);
  }
  return { action: 'idle', binding: bindings.get('idle') as ActionBinding };
}

interface MorphTrack {
  readonly targets: readonly MorphTarget[];
  readonly animation: Animation;
}

/** First track per morph name in a clip, applied to every target with that name. */
function morphTracks(group: AnimationGroup, byName: ReadonlyMap<string, readonly MorphTarget[]>): MorphTrack[] {
  const tracks = new Map<string, MorphTrack>();
  for (const { target, animation } of group.targetedAnimations) {
    if (!(target instanceof MorphTarget) || animation.targetProperty !== 'influence' || tracks.has(target.name)) continue;
    tracks.set(target.name, { targets: byName.get(target.name) ?? [target], animation });
  }
  return [...tracks.values()];
}

function keyRange(group: AnimationGroup, morph: string): { lo: number; hi: number } | null {
  const entry = group.targetedAnimations.find((t) => t.target instanceof MorphTarget && t.target.name === morph);
  if (!entry) return null;
  const values = entry.animation.getKeys().map((k) => Number(k.value)).filter(Number.isFinite);
  return values.length ? { lo: Math.min(...values), hi: Math.max(...values) } : null;
}

/** Breath depth when a clip does not breathe on its own (short one-shots). */
const DEFAULT_BREATH = { base: 0, depth: 0.18 } as const;
/** How much the chest bone swells at the top of a breath when the model has no breath shape. */
const CHEST_SWELL = 0.014;
/** How quickly the eyes open as the camera comes close during a stroke, per second. */
const NEAR_RATE = 4;
/** A body lean of this many radians at full petting, toward the hand, and about twice that seen from near. */
const LEAN_ROLL = 0.05;
const NEAR_LEAN = 1.2;
/** How quickly the floor under the face takes hold and lets go as clips change (per second). */
const FLOOR_EASE_HZ = 10;
/** How quickly a face looking at the player eases into its wider reach up (per second). */
const EYE_CONTACT_EASE_HZ = 4;
/** The gaze has turned to something new when its aim swings this far round in one frame (or it finds a target). */
const GAZE_TURN_RAD = (20 * Math.PI) / 180;
/** The head counts as turning (a blink that falls due waits) while the face swings faster than this (radians a second). */
export const HEAD_TURN_RAD_S = 0.8;

/**
 * Below this (radians, under level) a face in a clip that carries the head up is in a dip: a blink waits.
 * A few degrees under the face floor (FACE_LEVEL_MIN_RAD), so the small bob of a trot never holds blinking
 * back (the review of the blink hold found a dog trotting after a toy blinking only at the longest gap).
 */
export const BLINK_DIP_RAD = FACE_LEVEL_MIN_RAD - (5 * Math.PI) / 180;

/**
 * Whether a blink that falls due waits (vitals stepBlink): while the face as drawn turns on the body
 * faster than HEAD_TURN_RAD_S (`speed`, the body's own turn taken out), on the frame the gaze turns to
 * something new, and, where the floor under the face holds (`floorHolds`: clips that carry the head up,
 * or lying while looking), while the face dips below BLINK_DIP_RAD. Clips that lower the head on purpose
 * (eating, sniffing) wait only on a turn.
 */
export function headUnsettled(speed: number, gazeTurned: boolean, pitch: number, floorHolds: boolean): boolean {
  return speed > HEAD_TURN_RAD_S || gazeTurned || (floorHolds && pitch < BLINK_DIP_RAD);
}
/** A back paw's pick sphere, as a share of the dog's height. */
const PAW_RADIUS = 0.1;

/**
 * Everything an actor made besides the model container. The container is always disposed
 * first (it owns the rig), then these in reverse, skipping nodes the rig took with it.
 */
class Owned {
  private readonly items: { dispose(): void }[] = [];

  add<T extends { dispose(): void }>(item: T): T {
    this.items.push(item);
    return item;
  }

  node(node: TransformNode): TransformNode {
    this.items.push({ dispose: () => node.isDisposed() || node.dispose() });
    return node;
  }

  disposeAfter(container: AssetContainer): void {
    container.dispose();
    for (const item of this.items.reverse()) item.dispose();
    this.items.length = 0;
  }
}

export async function createDogActor(
  scene: Scene,
  pack: DogPack,
  bytes: ArrayBufferView,
  deps: {
    readonly shadows: ShadowCasters;
    readonly signal: AbortSignal;
    readonly outline?: boolean;
    /**
     * Keep the face up where it can be seen (faceLevel.ts; decided at G8 round 2). Default true;
     * false draws the gaze as it was before that decision, kept only as the tests' reference.
     */
    readonly faceLevel?: boolean;
  },
): Promise<DogActor> {
  const container = await loadModelContainer(scene, bytes, deps.signal).catch((error: unknown) => {
    throw asGameViewError(error, 'invalid-asset', pack.id);
  });
  const owned = new Owned();
  try {
    return build(scene, pack, container, { shadows: deps.shadows, outline: deps.outline ?? true, faceLevel: deps.faceLevel ?? true }, owned);
  } catch (error) {
    owned.disposeAfter(container);
    throw asGameViewError(error, 'invalid-asset', pack.id);
  }
}

function build(
  scene: Scene,
  pack: DogPack,
  container: AssetContainer,
  { shadows, outline, faceLevel }: { readonly shadows: ShadowCasters; readonly outline: boolean; readonly faceLevel: boolean },
  owned: Owned,
): DogActor {
  // A model never brings its own camera or lights into the room.
  for (const item of [...container.cameras, ...container.lights]) item.dispose();
  container.cameras.length = 0;
  container.lights.length = 0;
  for (const group of container.animationGroups) group.stop();

  const bindings = usableBindings(pack, container.animationGroups);
  const garments = garmentNames(pack.outfits);
  const dogLook = applyDogLook(scene, container, { coatGrade: pack.model.coatGrade === true, garments, outline });
  for (const material of dogLook.materials) owned.add(material);
  const wardrobe = owned.add(createWardrobe(scene, container.meshes, pack.outfits));
  releaseUnused(container);
  container.addAllToScene();

  const root = owned.node(new TransformNode(`dog ${pack.id}`, scene));
  const lean = owned.node(new TransformNode(`dog ${pack.id} lean`, scene));
  const visual = owned.node(new TransformNode(`dog ${pack.id} model`, scene));
  lean.parent = root;
  visual.parent = lean;
  visual.rotation.y = pack.model.visualYaw;
  for (const node of [...container.meshes, ...container.transformNodes]) if (!node.parent) node.parent = visual;
  root.setEnabled(false);

  const nodes = new Map<string, TransformNode>();
  for (const node of [...container.transformNodes, ...container.meshes]) if (!nodes.has(node.name)) nodes.set(node.name, node);
  const bone = (name: string | undefined): TransformNode | undefined => (name ? nodes.get(name) : undefined);
  const { bones, morphs } = pack;
  const neck = bone(bones.neck);
  const head = bone(bones.head);
  if (!bone(bones.root) || !neck || !head) {
    throw new GameViewError('invalid-asset', `Assets for ${pack.id} are not ready: the pack's root, neck and head bones are not all in this model.`, { dog: pack.id });
  }
  const earL = bone(bones.earL);
  const earR = bone(bones.earR);
  const tail = (bones.tail ?? []).flatMap((name) => bone(name) ?? []);
  const socket = bone(bones.carrySocket);
  const snout = socket ?? bone(bones.jaw) ?? null;

  const morphTargets = container.morphTargetManagers.flatMap((manager) =>
    Array.from({ length: manager.numTargets }, (_, i) => manager.getTarget(i)));
  const byName = new Map<string, MorphTarget[]>();
  for (const target of morphTargets) byName.set(target.name, [...(byName.get(target.name) ?? []), target]);
  const blinkKeys = (morphs.blink ?? []).filter((name) => byName.has(name));
  // Lid closure in steps, mildest first: each graded lid key, then every blink key together (one
  // per eye on some rigs), so both eyes always close as one.
  const lidSteps = [...(morphs.lids ?? []).filter((name) => byName.has(name)).map((name) => [name]), ...(blinkKeys.length ? [blinkKeys] : [])];
  if (!blinkKeys.length) {
    throw new GameViewError('invalid-asset', `Assets for ${pack.id} are not ready: the pack names no blink shape this model has.`, { dog: pack.id });
  }
  const breathMorph = morphs.breath && byName.has(morphs.breath) ? morphs.breath : null;
  const chest = breathMorph ? null : chestOf(neck, visual);
  const chestChildren = chest ? chest.getChildren((n): n is TransformNode => n instanceof TransformNode, true) : [];
  if (!breathMorph) {
    if (!chest) throw new GameViewError('invalid-asset', `Assets for ${pack.id} are not ready: no breath shape, and the neck hangs from no bone.`, { dog: pack.id });
    console.info(`[engine] ${pack.id}: breathing comes from its chest bone (the model has no breath shape).`);
  }

  // The authored blink, when the pack has one, is replayed for every procedural blink: its lid
  // sequence and any eye shapes that move with it are the approved look of a blink.
  const blinkBinding = bindings.get('blink');
  const blinkGroup = blinkBinding?.kind === 'once' ? container.animationGroups.find((g) => g.name === blinkBinding.clip.clip) : undefined;
  const blinkCurves = blinkGroup ? morphTracks(blinkGroup, byName).filter((track) => track.targets[0].name !== morphs.breath) : [];
  const blinkFps = blinkGroup?.targetedAnimations[0]?.animation.framePerSecond ?? 60;
  const blinkSeconds = blinkGroup ? Math.max(0.1, (blinkGroup.to - blinkGroup.from) / blinkFps) : 0.17;
  // The eyes as whole poses (see eyelids.ts): the lid steps, then every shape the authored blink
  // moves along with them (an eye surface that settles back under the lid, on some models).
  const lidNames = new Set(lidSteps.flat());
  const blinkTracks = new Map(blinkCurves.map((track) => [track.targets[0].name, track.animation]));
  const companions = [...blinkTracks].filter(([name, animation]) => {
    if (lidNames.has(name)) return false;
    const values = animation.getKeys().map((k) => Number(k.value)).filter(Number.isFinite);
    return values.length > 0 && Math.max(...values) - Math.min(...values) > 1e-3;
  }).map(([name]) => name);
  const eyes = eyeLayout(lidSteps, companions);
  const eyeTargets = eyes.names.map((name) => byName.get(name) ?? []);
  const authoredEyes = (frame: number): number[] => eyes.names.map((name) => Number(blinkTracks.get(name)?.evaluate(frame) ?? 0));
  const blinkPose = (progress: number, companions: readonly number[]) => blinkCurves.length && blinkGroup
    ? authoredEyes(blinkGroup.from + progress * blinkSeconds * blinkFps)
    : stepPose(eyes, blinkClosure(progress), companions);

  // Measure the rig before any clip writes to it: the bind pose is the reference for every axis.
  const moodRig = createMoodRig(root, { earL, earR, neck, head, tail });
  const look: Look = createLook({
    root, visual, neck, head,
    profile: { faceForwardModel: measureFaceForward(visual, head, snout), ...LOOK_LIMITS },
  });
  let grip: TransformNode | null = null;
  if (socket) {
    // A toy is held in the model's own axes (crosswise in the mouth in the neutral pose), then
    // follows the head. glTF bone axes need not be model axes, so normalise the bind basis once.
    grip = owned.node(new TransformNode(`dog ${pack.id} grip`, scene));
    grip.parent = socket;
    const socketBind = Quaternion.Identity();
    const visualBind = Quaternion.Identity();
    freshWorldMatrix(socket).decompose(undefined, socketBind);
    freshWorldMatrix(visual).decompose(undefined, visualBind);
    grip.rotationQuaternion = socketBind.conjugate().multiply(visualBind).normalize();
  }

  const sampler = createPoseSampler(container.animationGroups, {
    morphTargets,
    procedural: new Set(breathMorph ? [breathMorph] : []),
    ownedNodes: [earL, earR, neck, head, ...tail].filter((n): n is TransformNode => !!n),
    ownedMorphs: eyes.names,
    ownedScales: chest ? [chest, ...chestChildren] : [],
  });

  const breathByClip = new Map<string, { base: number; depth: number }>();
  const blinksOnItsOwn = new Set<string>();
  for (const group of container.animationGroups) {
    const breath = breathMorph ? keyRange(group, breathMorph) : null;
    breathByClip.set(group.name, breath && breath.hi - breath.lo > 0.02 ? { base: breath.lo, depth: breath.hi - breath.lo } : { base: breath?.lo ?? 0, depth: DEFAULT_BREATH.depth });
    const closes = blinkKeys.some((name) => {
      const range = keyRange(group, name);
      return range !== null && range.lo < 0.2 && range.hi > 0.8;
    });
    if (closes) blinksOnItsOwn.add(group.name);
  }

  // Never a bind pose: the first idle frame is on before anything can draw.
  const idle = bindings.get('idle') as ActionBinding;
  const idleClip = clipsOf(idle)[idle.kind === 'posture' ? 1 : 0];
  sampler.apply([{ clip: idleClip, time: 0, loop: true, weight: 1 }]);
  groundModel(visual, container.meshes);
  const backPaws = findBackPaws(root, container.transformNodes, neck, tail[0], pack.model.heightM);
  const pawRadius = PAW_RADIUS * pack.model.heightM;

  const meshes = container.meshes.filter((mesh) => mesh.getTotalVertices() > 0);
  for (const mesh of meshes) shadows.add(mesh);
  owned.add({ dispose: () => meshes.forEach((mesh) => shadows.remove(mesh)) });
  wardrobe.wear(resolveOutfit(pack.outfits, pack.defaultOutfit, new Date()));

  const seed = seedFrom(pack.id);
  let clock: PostureClock | null = null;
  let mix: MixState = EMPTY_MIX;
  let mood: MoodChannels = NEUTRAL_MOOD;
  let leanState: Lean = { amount: 0, side: 0, region: null };
  let breathPhase = (seed % 1000) / 1000;
  let blink: BlinkState = startBlink(seed);
  let heldClipSeconds = 0;
  let wagPhase = 0;
  let roomWag: ReturnType<typeof createRoomWag> | undefined;
  let seat = 0;
  let closeWag = createCloseWag();
  /** 0 in the room .. 1 once the camera is close to this dog (ActorFrame.near), eased. */
  let near = 0;
  /** How far the body goes over to the side by its height just now, seen from near. */
  let leanOver = 0;
  let bouncePhase = (seed % 997) / 997;
  let placed = false;
  /** Where the gaze was last aimed (a direction on the floor plane from the dog), and how long since it turned to something new. */
  let gazeYaw: number | null = null;
  let sinceGazeTurn = Infinity;
  /** How high the head bone stands in the clip's pose (before the gaze), as last drawn. */
  let eyeHeight: number | null = null;
  /** Whether the head has not settled this frame (headUnsettled): a blink that falls due waits (vitals stepBlink). */
  let unsettled = false;
  /** The blink rate last drawn at (dev probe only). */
  let blinkRate = 1;
  /** Dev probe only: what the last frame drew (written once per frame, never read by drawing). */
  let shownLast: { action: ActionId; phase: DogState['posturePhase']; target: Vector3 | null; channels: MoodChannels } | null = null;
  let eyeBones: TransformNode[] | null = null;
  /** How firmly the floor under the face holds (eased toward 1 in clips that carry the head up, 0..1). */
  let floorWeight = 0;
  /** How far up the face may reach now (the look's ordinary limit, widened while it looks at the player). */
  let reachUp: number = LOOK_LIMITS.maxPitchUpRadians;
  /** The face as last drawn (world): where the floor reads which way it is turned. */
  let lastFace: Vector3 | null = null;
  /** The body's yaw when the face was last drawn (lastFace), so a blink waits only on the head turning on the body. */
  let lastYaw: number | null = null;
  /** The floor under the face now (radians above level): it comes down no faster than FACE_LOWER_RAD_S. */
  let floorLevel = FACE_LEVEL_MIN_RAD;
  /** The face's drawn level: its pitch at its highest lately, coming down no faster than FACE_LOWER_RAD_S. */
  let drawnLevel = 0;
  let posture: DogState['posture'] = 'stand';
  let debugPlay: { action: ActionId; elapsed: number } | null = null;
  let debugMood: MoodId | null = null;
  let disposed = false;
  const toLocal = new Matrix();

  const timingFor = (state: DogState, simTime: number): { action: ActionId; actionStartedAt: number; posturePhase: DogState['posturePhase']; time: number } => {
    if (!debugPlay) return { action: state.action, actionStartedAt: state.actionStartedAt, posturePhase: state.posturePhase, time: simTime };
    const { binding } = bindingFor(bindings, debugPlay.action);
    const enter = binding.kind === 'posture' ? binding.enter.seconds : 0;
    return {
      action: debugPlay.action,
      actionStartedAt: 0,
      posturePhase: binding.kind === 'posture' ? (debugPlay.elapsed < enter ? 'enter' : 'hold') : null,
      time: debugPlay.elapsed,
    };
  };

  const writeVitals = (channels: MoodChannels, wallDt: number, speed: number): void => {
    const postureHz = posture === 'nap' || posture === 'belly_up' ? 0.65 : posture === 'lie' ? 0.8 : 1;
    const paceHz = speed > 0.6 ? 1.5 : 1;
    breathPhase = stepBreath(breathPhase, wallDt, BREATH_HZ * channels.breathRate * postureHz * paceHz);
    if (breathMorph) {
      let value = 0;
      for (const source of mix.sources) {
        const shape = breathByClip.get(source.clip) ?? DEFAULT_BREATH;
        value += source.weight * (shape.base + shape.depth * breathValue(breathPhase));
      }
      for (const target of byName.get(breathMorph) ?? []) target.influence = value;
    } else if (chest) {
      // The sampler rewrote these scales this frame, so the swell never accumulates. Each child
      // takes the inverse, so only the chest itself swells and the legs and neck keep their size.
      const swell = 1 + CHEST_SWELL * breathValue(breathPhase);
      chest.scaling.scaleInPlace(swell);
      for (const child of chestChildren) child.scaling.scaleInPlace(1 / swell);
    }
    // A clip that already blinks on its own needs fewer extra blinks.
    const dominant = mix.sources.reduce((a, b) => (b.weight > a.weight ? b : a), mix.sources[0]);
    const rate = channels.blinkRate * (dominant && blinksOnItsOwn.has(dominant.clip) ? 0.6 : 1);
    blinkRate = rate;
    blink = stepBlink(blink, wallDt, rate, blinkSeconds, unsettled);
    // Three whole eye poses can ask at once: the clip's own (as the sampler just wrote it), the
    // expression's and the ambient blink's. The most closed one shows as it is, so two closures
    // never add up. The expression lowers the lids only, keeping the clip's other eye shapes; the
    // authored blink brings its own.
    const sampled = eyeTargets.map((targets) => targets[0]?.influence ?? 0);
    // A clip can have its own blink. If its clock stands still, let the opening half
    // of the same blink lift its lids within one blink length. Only open further,
    // and keep the eye surfaces together with the lids. Ambient blinks keep their clock.
    let clipEyes = sampled;
    if (heldClipSeconds > blinkSeconds / 2 && poseClosure(eyes, sampled) > 0) {
      const opening = blinkPose(Math.min(1, heldClipSeconds / blinkSeconds), []);
      if (poseClosure(eyes, opening) < poseClosure(eyes, sampled)) clipEyes = opening;
    }
    const clipCompanions = companionsOf(eyes, clipEyes);
    const expression = channels.lidClose > 0 ? stepPose(eyes, channels.lidClose, clipCompanions) : null;
    const progress = blinkProgress(blink, blinkSeconds);
    const blinking = progress === null ? null : blinkPose(progress, clipCompanions);
    const shown = shownEyes(eyes, clipEyes, expression, blinking) ?? clipEyes;
    if (shown === sampled) return;
    eyeTargets.forEach((targets, i) => {
      for (const target of targets) target.influence = shown[i];
    });
  };

  /**
   * The gaze, with the face kept up where it can be seen (faceLevel.ts), every dog alike. In a clip that
   * carries the head up, the face is lifted toward the line to the camera while it is turned toward it,
   * and kept from pointing below level facing any way; lying down, it is kept from pointing below level
   * while the dog looks at something. The lift rides on the clip (look.ts), so its own motion still shows;
   * the floor comes down no faster than FACE_LOWER_RAD_S. While it looks at the player the face may reach a
   * little further up to meet them gently (eyeContactReach).
   */
  const aimFace = (frame: ActorFrame, action: ActionId): void => {
    if (!faceLevel) {
      look.apply(frame.lookTarget, frame.wallDt, { reducedMotion: frame.reducedMotion, snap: !placed });
      lastFace = look.readout().face;
      return;
    }
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(frame.wallDt) ? frame.wallDt : 0));
    const camera = frame.camera ?? null;
    const looking = frame.lookTarget !== null;
    const tier = FACE_UP_ACTIONS.has(action) ? 'camera' : FACE_LEVEL_WHILE_LOOKING.has(action) && looking ? 'level' : null;
    const held = tier === null ? 0 : 1;
    floorWeight = placed ? floorWeight + (held - floorWeight) * (1 - Math.exp(-FLOOR_EASE_HZ * dt)) : held;
    const { face, headAt } = look.readout();
    const ordinary = LOOK_LIMITS.maxPitchUpRadians;
    const cameraUp = cameraUpFrom(headAt, camera);
    // Looking at the player: the sim asks for it, and the gaze is on the camera (not where it is going).
    const atPlayer = frame.state.lookAt === 'player' && looking && camera !== null && Vector3.DistanceSquared(frame.lookTarget, camera) < 1e-6;
    const reachWanted = atPlayer && cameraUp !== null ? eyeContactReach(cameraUp, ordinary) : ordinary;
    // The wider reach eases in, and eases out no faster than a face is ever lowered.
    reachUp = !placed ? reachWanted
      : reachWanted > reachUp ? reachUp + (reachWanted - reachUp) * (1 - Math.exp(-EYE_CONTACT_EASE_HZ * dt))
      : Math.max(reachWanted, reachUp - FACE_LOWER_RAD_S * dt);
    // The floor this frame: toward the camera line in head-up clips, just under level lying down. It
    // rises at once (the lift itself rises gently) and comes down no faster than FACE_LOWER_RAD_S; nor
    // does the face's own drawn level (a look moving from the player down to a toy, a clip lowering the
    // head as a dog rises from a sit), so the head is never let fall, while a clip's quicker small motion
    // still shows below it (FACE_DIP_RAD).
    const wanted = tier === 'camera' ? faceFloor(headAt, lastFace ?? face, camera) : FACE_LEVEL_MIN_RAD;
    const step = FACE_LOWER_RAD_S * dt;
    floorLevel = !placed || tier === null ? wanted : Math.max(wanted, Math.min(floorLevel, reachUp) - step, Math.min(drawnLevel, reachUp) - step);
    const at = frame.state.lookAt;
    const followingToy = frame.widerRoom === true && tier === 'camera' && frame.pose.speed > 0.05
      && at !== null && at !== 'player' && 'toy' in at;
    look.apply(frame.lookTarget, frame.wallDt, {
      reducedMotion: frame.reducedMotion,
      separateAim: followingToy,
      snap: !placed,
      minPitch: floorWeight > 1e-3 ? floorLevel : null,
      floorWeight,
      maxPitchUp: reachUp,
    });
    lastFace = look.readout().face;
    const drawn = Math.asin(Math.max(-1, Math.min(1, lastFace.y)));
    drawnLevel = placed ? Math.max(drawn, drawnLevel - step) : drawn;
  };

  /**
   * Notes when the gaze turns to something new (a new target, or one GAZE_TURN_RAD or more round from
   * the last): a blink that falls due then waits (headUnsettled), and the dev probe reads it.
   */
  const noteGaze = (target: Vector3 | null, pose: ActorFrame['pose'], wallDt: number): void => {
    const yaw = target ? Math.atan2(target.x - pose.x, target.z - pose.z) : null;
    const turned = yaw !== null && (gazeYaw === null || Math.abs(Math.atan2(Math.sin(yaw - gazeYaw), Math.cos(yaw - gazeYaw))) >= GAZE_TURN_RAD);
    sinceGazeTurn = turned ? 0 : sinceGazeTurn + Math.max(0, wallDt);
    gazeYaw = yaw;
  };

  const updateLean = (state: DogState, hand: Vector3 | null, dt: number): void => {
    const target = state.petting ? 1 : 0;
    const amount = leanState.amount + (target - leanState.amount) * (1 - Math.exp(-4 * dt));
    let side = leanState.side;
    if (hand && state.petting) {
      freshWorldMatrix(root).invertToRef(toLocal);
      const local = Vector3.TransformCoordinates(hand, toLocal);
      side += (Math.max(-1, Math.min(1, local.x / 0.12)) - side) * (1 - Math.exp(-6 * dt));
    }
    leanState = { amount: amount < 1e-3 ? 0 : amount, side, region: state.petting?.region ?? leanState.region };
  };

  const actor: DogActor = {
    id: pack.id,
    root,
    grip,
    meshes,
    get eyeHeight() {
      return placed ? eyeHeight : null;
    },
    update(frame) {
      if (disposed) return;
      const { pose, state } = frame;
      root.setEnabled(true);
      root.position.set(pose.x, frame.elevation ?? 0, pose.z);
      root.rotation.y = yawForHeading(pose.heading);
      posture = state.posture;

      if (debugPlay) debugPlay.elapsed += frame.wallDt;
      const timing = timingFor(state, frame.simTime);
      const { binding } = bindingFor(bindings, timing.action);
      if (debugPlay && binding.kind === 'once' && debugPlay.elapsed > binding.clip.seconds) debugPlay = { action: 'idle', elapsed: 0 };
      clock = advancePostureClock(clock, timing, timing.time);
      const speed = debugPlay && binding.kind === 'loop' ? binding.metresPerSecond ?? 0 : pose.speed;
      const cue = cueFor(binding, clock, timing.time, speed);
      const clipDt = debugPlay ? frame.wallDt : frame.simDt;
      heldClipSeconds = placed && clipDt === 0 ? heldClipSeconds + frame.wallDt : 0;
      mix = stepMix(mix, cue, { simDt: clipDt, wallDt: frame.wallDt, durationOf: sampler.duration });
      sampler.apply(mix.sources);

      const target = moodChannels(pack.moods[debugMood ?? state.mood] ?? {});
      mood = placed ? dampChannels(mood, target, frame.wallDt) : target;
      updateLean(state, frame.hand, frame.wallDt);
      near = placed ? near + ((frame.near ? 1 : 0) - near) * (1 - Math.exp(-NEAR_RATE * frame.wallDt)) : frame.near ? 1 : 0;
      if (!frame.near && near < 1e-3) near = 0;
      const channels = withLean(mood, leanState, near);
      const close = closeWag.step(frame, channels);
      if (debugPlay || debugMood) roomWag = undefined;
      else if (frame.roomLiftMs !== undefined) roomWag ??= createRoomWag();
      // While the camera is close to a dog the room has no new lifts, but a wag already begun runs on to its end.
      else if (frame.near === undefined) roomWag = undefined;
      const tail = roomWag ? roomWag.step(frame, close.channels) : close.channels;
      // While sitting, a pack may soften the added tail height and wag (seatedTailGain); the authored
      // tail and every sign of life carry on. The action, not the sim posture, so Dog lab previews match.
      const seatedNow = timing.action === 'sit';
      seat = placed ? easeSeat(seat, seatedNow, frame.wallDt) : seatedNow ? 1 : 0;
      const tailChannels = seatedTail(tail, seat, pack.seatedTailGain);
      wagPhase = (wagPhase + frame.wallDt * 2 * Math.PI * MOOD_RANGE.wagHz * (frame.reducedMotion ? 0.6 : 1)) % (2 * Math.PI * 1000);
      const roll = -leanState.side * LEAN_ROLL * (1 + NEAR_LEAN * near) * leanState.amount * (frame.reducedMotion ? 0.5 : 1) + close.sway;
      // Across the room the whole dog turns a little about the floor. From near that would take the outer paws a
      // centimetre under it, so there the body goes over by its height instead, and what is on the floor stays there.
      lean.rotation.z = roll * (1 - near);
      const over = Math.tan(roll * near);
      if (over !== leanOver) {
        leanOver = over;
        lean.setPreTransformMatrix(Matrix.FromValues(1, 0, 0, 0, -over, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
      }
      // A springy mood bobs the standing body a little; it settles while the dog sits or rests.
      bouncePhase = (bouncePhase + frame.wallDt * MOOD_RANGE.bounceHz) % 1;
      const spring = MOOD_RANGE.bounce * pack.model.heightM;
      const bob = posture === 'stand' ? channels.bounce * spring : 0;
      lean.position.y = bob * Math.abs(Math.sin(bouncePhase * Math.PI)) * (frame.reducedMotion ? 0.4 : 1) + close.hop * spring;
      moodRig.apply(tailChannels, wagPhase, frame.reducedMotion);
      eyeHeight = freshPosition(head).y;
      // How fast the face as drawn swings (its gaze and its clip together), so a blink waits for it to settle.
      // (Measured on the body: the face as drawn last frame is turned with the body's own turn since, so a dog
      // trotting round a curve, its head steady on its shoulders, still blinks as ever; only the head turning
      // on its neck, or its clip swinging it, holds a blink back.)
      const yawBefore = lastYaw;
      const faceBefore = lastFace && yawBefore !== null ? Vector3.TransformNormal(lastFace, Matrix.RotationY(root.rotation.y - yawBefore)) : lastFace;
      aimFace(frame, timing.action);
      lastYaw = root.rotation.y;
      const headSpeed = faceBefore && lastFace && frame.wallDt > 1e-6
        ? Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(lastFace, faceBefore)))) / frame.wallDt
        : 0;
      noteGaze(frame.lookTarget, pose, frame.wallDt);
      const pitch = lastFace ? Math.asin(Math.max(-1, Math.min(1, lastFace.y))) : 0;
      unsettled = placed && headUnsettled(headSpeed, sinceGazeTurn === 0, pitch, floorWeight > 0.5);
      writeVitals(channels, frame.wallDt, pose.speed);
      shownLast = { action: bindingFor(bindings, timing.action).action, phase: timing.posturePhase, target: frame.lookTarget, channels };
      placed = true;
    },
    hide() {
      root.setEnabled(false);
      roomWag = undefined;
      closeWag = createCloseWag();
      placed = false;
      lastFace = null;
      lastYaw = null;
      eyeHeight = null;
    },
    hit(ray, inflate) {
      if (disposed || !root.isEnabled()) return null;
      const headAt = freshPosition(head);
      const snoutAt = snout ? freshPosition(snout) : headAt;
      const headCenter = Vector3.Lerp(headAt, snoutAt, 0.4);
      const headRadius = Math.max(0.05, 0.8 * Vector3.Distance(headAt, snoutAt));
      const bodyRadius = 0.24 * pack.model.heightM;
      const front = freshPosition(neck);
      const back = tail[0] ? freshPosition(tail[0]) : front.add(front.subtract(headAt).scale(1.5));
      const a = front.subtract(new Vector3(0, 0.4 * bodyRadius, 0));
      const b = back.subtract(new Vector3(0, 0.6 * bodyRadius, 0));
      const paws = backPaws.map((paw) => {
        // The paw and the bottom of the leg above it, never sunk below the floor it stands on.
        const at = Vector3.Lerp(freshPosition(paw), paw.parent instanceof TransformNode ? freshPosition(paw.parent) : freshPosition(paw), 0.35);
        at.y = Math.max(at.y, root.position.y + 0.6 * pawRadius);
        return at;
      });
      const hit = hitDogParts(ray, {
        head: { center: headCenter, radius: headRadius },
        body: { a, b, radius: bodyRadius },
        paws,
        pawRadius,
      }, inflate);
      if (!hit) return null;
      return { t: hit.t, point: hit.point, region: classifyPetRegion(hit, posture === 'belly_up') };
    },
    wear(choice, now) {
      wardrobe.wear(resolveOutfit(pack.outfits, choice, now));
    },
    setOutline(on) {
      for (const mesh of dogLook.outlined) mesh.renderOutline = on;
    },
    debug: {
      play(action) {
        debugPlay = { action, elapsed: 0 };
      },
      mood(next) {
        debugMood = next;
      },
      resume() {
        debugPlay = null;
        debugMood = null;
      },
      face() {
        return placed && !disposed ? look.readout() : null;
      },
      probe() {
        if (disposed || !placed || !shownLast) return null;
        const v3 = (v: Vector3): { x: number; y: number; z: number } => ({ x: v.x, y: v.y, z: v.z });
        const gaze = look.readout();
        const morphs: Record<string, number> = {};
        for (const [name, targets] of byName) {
          if (eyes.names.includes(name) || name === breathMorph || /eye|lid|blink|brow/i.test(name)) morphs[name] = targets[0].influence;
        }
        eyeBones ??= container.transformNodes.filter((node) => /eye/i.test(node.name));
        return {
          dog: pack.id,
          shown: { action: shownLast.action, phase: shownLast.phase, labPreview: debugPlay?.action ?? null, labMood: debugMood },
          clips: mix.sources.map(({ clip, time, weight, loop, rate }) => ({ clip, time, weight, loop, rate })),
          mixTarget: mix.target,
          root: { x: root.position.x, y: root.position.y, z: root.position.z, yaw: root.rotation.y },
          eyeHeight,
          gaze: {
            target: shownLast.target ? v3(shownLast.target) : null,
            yaw: gaze.yaw,
            pitch: gaze.pitch,
            lift: gaze.lift,
            aimHeading: gazeYaw,
            sinceTurn: Number.isFinite(sinceGazeTurn) ? sinceGazeTurn : null,
            face: v3(gaze.face),
            headAt: v3(gaze.headAt),
          },
          morphs,
          blink: blinkProgress(blink, blinkSeconds),
          eyesOpen: { seconds: blink.open ?? 0, most: openMaxSeconds(blinkRate), unsettled },
          mood: { ...shownLast.channels },
          eyeBones: eyeBones.map((node) => {
            const q = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
            return { name: node.name, rotation: { x: q.x, y: q.y, z: q.z, w: q.w } };
          }),
          grip: grip ? v3(freshPosition(grip)) : null,
        };
      },
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      owned.disposeAfter(container);
    },
  };
  return actor;
}

/**
 * The back paws, measured once in the first idle pose with no pack field: on each side, the lowest
 * bone that ends a chain (no bone hangs from it), near the floor and behind the middle of the body
 * (between the neck and the tail). Every leg so far ends in such a bone, whatever its rig calls it.
 */
export function findBackPaws(
  root: TransformNode,
  nodes: readonly TransformNode[],
  neck: TransformNode,
  tailBase: TransformNode | undefined,
  heightM: number,
): TransformNode[] {
  const toRoot = freshWorldMatrix(root).clone().invert();
  const local = (node: TransformNode): Vector3 => Vector3.TransformCoordinates(freshPosition(node), toRoot);
  const neckAt = local(neck);
  // The dog faces -Z in its root's frame, so its rear is toward +Z.
  const rearZ = tailBase ? local(tailBase).z : neckAt.z + 0.6 * heightM;
  const middle = (neckAt.z + rearZ) / 2;
  const parents = new Set(nodes.map((node) => node.parent));
  const sides = new Map<number, { node: TransformNode; y: number }>();
  for (const node of nodes) {
    if (parents.has(node)) continue;
    const at = local(node);
    if (at.y > 0.25 * heightM || at.z <= middle) continue;
    const side = at.x < neckAt.x ? -1 : 1;
    const best = sides.get(side);
    if (!best || at.y < best.y) sides.set(side, { node, y: at.y });
  }
  return [...sides.values()].map((entry) => entry.node);
}

/** The bone a dog's neck hangs from: where a model with no breath shape breathes. */
function chestOf(neck: TransformNode, visual: TransformNode): TransformNode | null {
  const parent = neck.parent;
  return parent instanceof TransformNode && parent !== visual ? parent : null;
}

/**
 * Sets the model so its lowest point in the first idle frame touches the floor (y = 0). The
 * legacy models are already grounded; a new rig exported off the floor needs no hand fix.
 */
function groundModel(visual: TransformNode, meshes: readonly AbstractMesh[]): void {
  for (const mesh of meshes) mesh.skeleton?.prepare(true);
  let lowest = Infinity;
  for (const mesh of meshes) {
    if (!mesh.getTotalVertices() || !mesh.isEnabled(false)) continue;
    mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: false });
    mesh.computeWorldMatrix(true);
    lowest = Math.min(lowest, mesh.getBoundingInfo().boundingBox.minimumWorld.y);
  }
  if (!Number.isFinite(lowest)) return;
  if (Math.abs(lowest) > 0.05) console.warn(`[engine] a model was ${lowest.toFixed(3)} m off the floor; grounded it.`);
  visual.position.y -= lowest;
}
