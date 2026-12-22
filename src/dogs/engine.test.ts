/**
 * Every dog pack the game can load (the roster and the dev-only test dog), built through the
 * engine from the very model it ships (public/dogs/<id>/model.glb) in a NullEngine: its bindings
 * resolve, the first idle pose is on and stands on the floor, breathing and blinking go on while
 * the game is paused under reduced motion (lying and seated), the eyelids show one whole pose at a
 * time (the clip's, the expression's or the blink's, the authored blink at its own pace), the tail
 * stays clear of the floor in every seated mood, blinking goes on while its gaze follows toss after
 * toss, it stands no taller than a toss counts it (sim/tossPath STAND_SHARE, REAR_SHARE in a
 * greeting), every outfit dresses, the dog can be petted, a pack with a meal fit lowers its mouth
 * over the food from its meal pose, and its head as drawn stays inside the room two dogs keep for it
 * (DogPack.head, sim/footprint headSpace) in every clip, mood and look. This is
 * the automated proof that a new pack loads with no engine change; `npm run check:packs` runs it
 * with the pack contract.
 *
 * The meshopt compression is decoded here (the app's decoder is a browser script); nothing else
 * about the file changes.
 */
import type { Animation } from '@babylonjs/core/Animations/animation';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { MorphTarget } from '@babylonjs/core/Morph/morphTarget';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterEach, describe, expect, it } from 'vitest';
import { BLEND_SECONDS } from '../engine/clipMixer';
import { createDogActor, type ActorFrame, type DogActor } from '../engine/dogActor';
import { lookTargetFor, TOY_MIDDLE_M } from '../engine/gazeTarget';
import { freshPosition } from '../engine/nodes';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { createHomeMaterials } from '../scenes/home/materials';
import { BOWL_INSIDE, buildProps } from '../scenes/home/props';
import { silentCanvas } from '../scenes/home/silentCanvas';
import { headingTo } from '../sim/math';
import { viewerPoint } from '../sim/plan';
import { gripReach } from '../sim/body';
import { FOOTPRINT_GAP_M, HEAD_DOWN, headReach, headSpace, passingSpace, pointClearance, type Footprint } from '../sim/footprint';
import { flightPoint } from '../sim/tossArc';
import { REAR_SHARE, STAND_SHARE } from '../sim/tossPath';
import type { DogState, ToyFlight } from '../sim/types';
import { devPacks } from './registry';
import { MOOD_IDS, resolveAction, type ActionId, type DogPack } from './types';

const REPO = new URL('../../', import.meta.url);
/** A filesystem path from a file: URL (a Windows drive path loses its leading slash). */
const pathOf = (url: URL): string => decodeURIComponent(url.pathname).replace(/^\/(?=[A-Za-z]:)/, '');

/** The shipped model with its meshopt compression decoded, as the browser's decoder would. */
async function shippedModel(pack: DogPack): Promise<Uint8Array> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(pathOf(new URL(`public${pack.model.url.split('?')[0]}`, REPO)));
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension.extensionName === 'EXT_meshopt_compression') extension.dispose();
  }
  return io.writeBinary(document);
}

function state(id: string, patch: Partial<DogState> = {}): DogState {
  return {
    id, pos: { x: 0, z: 0 }, heading: 0, speed: 0, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
    mood: 'content', wants: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 }, attentive: 0,
    lookAt: null, holding: null, petting: null, rng: 1, ...patch,
  };
}

function frame(dog: DogState, simTime: number, simDt: number, wallDt: number, reducedMotion = false, lookTarget: Vector3 | null = null): ActorFrame {
  return {
    pose: { x: dog.pos.x, z: dog.pos.z, heading: dog.heading, speed: dog.speed },
    state: dog, simTime, simDt, wallDt, reducedMotion, lookTarget, hand: null,
  };
}

/**
 * The lowest point of the tail in world space, in metres (the floor is at 0): every drawn vertex
 * that follows the first tail bone or a bone beneath it most, skinned and with its shape keys on,
 * so a coat shape that eases a seated pose is counted as drawn.
 */
function lowestTailPoint(scene: Scene, dog: DogActor, pack: DogPack): number {
  const tailRoot = scene.getTransformNodeByName(pack.bones.tail?.[0] ?? '');
  if (!tailRoot) return Infinity;
  let lowest = Infinity;
  for (const mesh of dog.meshes) {
    if (!mesh.isEnabled(false) || !mesh.isVisible || !mesh.skeleton) continue;
    mesh.skeleton.prepare(true);
    const inTail = mesh.skeleton.bones.map((bone) => {
      const node = bone.getTransformNode();
      return !!node && (node === tailRoot || node.isDescendantOf(tailRoot));
    });
    const indices = mesh.getVerticesData('matricesIndices') ?? [];
    const weights = mesh.getVerticesData('matricesWeights') ?? [];
    const world = mesh.computeWorldMatrix(true).m;
    const positions = mesh.getPositionData(true, true) ?? [];
    for (let v = 0; v < positions.length / 3; v++) {
      let most = 0;
      for (let j = 1; j < 4; j++) if (weights[4 * v + j] > weights[4 * v + most]) most = j;
      if (!inTail[indices[4 * v + most]]) continue;
      lowest = Math.min(lowest, positions[3 * v] * world[1] + positions[3 * v + 1] * world[5] + positions[3 * v + 2] * world[9] + world[13]);
    }
  }
  return lowest;
}

/**
 * Every drawn point of the head on the floor plane (x, z), skinned: each vertex that follows the head
 * bone or a bone beneath it (the jaw, the ears) most. Every `stride`th vertex, which is plenty for a
 * hull: neighbouring vertices lie millimetres apart.
 */
function headPoints(scene: Scene, dog: DogActor, pack: DogPack, stride = 3): { x: number; z: number }[] {
  const head = scene.getTransformNodeByName(pack.bones.head);
  if (!head) return [];
  const points: { x: number; z: number }[] = [];
  for (const mesh of dog.meshes) {
    if (!mesh.isEnabled(false) || !mesh.isVisible || !mesh.skeleton) continue;
    mesh.skeleton.prepare(true);
    const inHead = mesh.skeleton.bones.map((bone) => {
      const node = bone.getTransformNode();
      return !!node && (node === head || node.isDescendantOf(head));
    });
    const indices = mesh.getVerticesData('matricesIndices') ?? [];
    const weights = mesh.getVerticesData('matricesWeights') ?? [];
    const world = mesh.computeWorldMatrix(true).m;
    const positions = mesh.getPositionData(true, true) ?? [];
    for (let v = 0; v < positions.length / 3; v += stride) {
      let most = 0;
      for (let j = 1; j < 4; j++) if (weights[4 * v + j] > weights[4 * v + most]) most = j;
      if (!inHead[indices[4 * v + most]]) continue;
      const px = positions[3 * v], py = positions[3 * v + 1], pz = positions[3 * v + 2];
      points.push({ x: px * world[0] + py * world[4] + pz * world[8] + world[12], z: px * world[2] + py * world[6] + pz * world[10] + world[14] });
    }
  }
  return points;
}

/** Furthest signed distance over every skinned and dressed vertex, with the dog at the origin facing +z. */
function outermostPoint(dog: DogActor, space: Footprint): number {
  const head = space.head!;
  let worst = -Infinity;
  for (const mesh of dog.meshes) {
    if (!mesh.isEnabled() || !mesh.isVisible || !mesh.getTotalVertices()) continue;
    mesh.skeleton?.prepare(true);
    const m = mesh.computeWorldMatrix(true).m;
    const points = mesh.getPositionData(true, true)!;
    for (let j = 0; j < points.length; j += 3) {
      const px = points[j], py = points[j + 1], pz = points[j + 2];
      const x = px * m[0] + py * m[4] + pz * m[8] + m[12];
      const z = px * m[2] + py * m[6] + pz * m[10] + m[14];
      // Project onto each capsule along +z. Stay in numbers here, over millions of vertices.
      const bodyDz = Math.max(0, -space.rear - z, z - space.front);
      const headDz = Math.max(0, head.back - z, z - head.front);
      const bodyGap = Math.sqrt(x * x + bodyDz * bodyDz) - space.halfWidth;
      const headGap = Math.sqrt(x * x + headDz * headDz) - head.halfWidth;
      worst = Math.max(worst, Math.min(bodyGap, headGap));
    }
  }
  expect(Number.isFinite(worst)).toBe(true);
  return worst;
}

const shadows = { add: () => undefined, remove: () => undefined };
const PACKS = devPacks().map((pack) => [pack.id, pack] as const);

describe.each(PACKS)('the %s pack in the engine', (_id, pack) => {
  let engine: NullEngine | null = null;
  let actor: DogActor | null = null;
  // Decode the shipped bytes once per pack. Each scene gets its own copy, actor and engine.
  let decoded: Promise<Uint8Array> | undefined;
  afterEach(() => {
    actor?.dispose();
    actor = null;
    engine?.dispose();
    engine = null;
  });

  const build = async (): Promise<{ scene: Scene; dog: DogActor }> => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    decoded ??= shippedModel(pack);
    actor = await createDogActor(scene, pack, new Uint8Array(await decoded), { shadows, signal: new AbortController().signal });
    return { scene, dog: actor };
  };

  it('builds from its model and stands on the floor in its first idle pose', async () => {
    const { dog } = await build();
    const idle = state(pack.id);
    for (let i = 0; i < 5; i++) dog.update(frame(idle, i / 60, 1 / 60, 1 / 60));
    let lowest = Infinity;
    for (const mesh of dog.meshes) {
      if (!mesh.isEnabled(false)) continue;
      mesh.skeleton?.prepare(true);
      mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: false });
      mesh.computeWorldMatrix(true);
      lowest = Math.min(lowest, mesh.getBoundingInfo().boundingBox.minimumWorld.y);
    }
    expect(dog.root.isEnabled()).toBe(true);
    expect(Math.abs(lowest)).toBeLessThan(0.02);
  }, 60_000);

  it('keeps breathing and blinking while paused under reduced motion, even lying still', async () => {
    const { scene, dog } = await build();
    const targets = (name: string): MorphTarget[] =>
      scene.morphTargetManagers.flatMap((m) => Array.from({ length: m.numTargets }, (_, i) => m.getTarget(i))).filter((t) => t.name === name);
    const blink = (pack.morphs.blink ?? []).flatMap(targets);
    const breath = pack.morphs.breath ? targets(pack.morphs.breath) : [];
    const neck = scene.getTransformNodeByName(pack.bones.neck);
    const chest = neck?.parent instanceof TransformNode ? neck.parent : null;
    expect(blink.length).toBeGreaterThan(0);
    expect(breath.length > 0 || chest !== null).toBe(true);

    const still = state(pack.id, { action: 'lie', posturePhase: 'hold', posture: 'lie' });
    const breathing: number[] = [];
    let blinked = 0;
    for (let i = 0; i < 12 * 60; i++) {
      dog.update(frame(still, 5, 0, 1 / 60, true));
      breathing.push(breath.length ? breath[0].influence : chest?.scaling.x ?? 0);
      blinked = Math.max(blinked, ...blink.map((t) => t.influence));
    }
    expect(Math.max(...breathing) - Math.min(...breathing)).toBeGreaterThan(breath.length ? 0.1 : 0.01);
    expect(blinked).toBeGreaterThan(0.9);
  }, 60_000);

  it('keeps breathing and blinking while seated and paused under reduced motion', async () => {
    const { scene, dog } = await build();
    const targets = (name: string): MorphTarget[] =>
      scene.morphTargetManagers.flatMap((m) => Array.from({ length: m.numTargets }, (_, i) => m.getTarget(i))).filter((t) => t.name === name);
    const blink = (pack.morphs.blink ?? []).flatMap(targets);
    const breath = pack.morphs.breath ? targets(pack.morphs.breath) : [];
    const neck = scene.getTransformNodeByName(pack.bones.neck);
    const chest = neck?.parent instanceof TransformNode ? neck.parent : null;
    expect(blink.length).toBeGreaterThan(0);
    expect(breath.length > 0 || chest !== null).toBe(true);

    const seated = state(pack.id, { action: 'sit', posturePhase: 'hold', posture: 'sit', mood: 'excited' });
    const breathing: number[] = [];
    let blinked = 0;
    for (let i = 0; i < 12 * 60; i++) {
      dog.update(frame(seated, 5, 0, 1 / 60, true));
      breathing.push(breath.length ? breath[0].influence : chest?.scaling.x ?? 0);
      blinked = Math.max(blinked, ...blink.map((t) => t.influence));
    }
    expect(Math.max(...breathing) - Math.min(...breathing)).toBeGreaterThan(breath.length ? 0.1 : 0.01);
    expect(blinked).toBeGreaterThan(0.9);
  }, 60_000);

  it('keeps breathing and blinking while its gaze follows toss after toss through the air', async () => {
    const { scene, dog } = await build();
    const blink = (pack.morphs.blink ?? []).flatMap((name) =>
      scene.morphTargetManagers.flatMap((m) => Array.from({ length: m.numTargets }, (_, i) => m.getTarget(i))).filter((t) => t.name === name));
    const standing = state(pack.id, { mood: 'curious' });
    let blinks = 0, wasClosed = false;
    for (let i = 0; i < 20 * 60; i++) {
      const t = i / 60;
      // A new toss every second and a half, from the player's hand to one side of the room or the other.
      const k = Math.floor(t / 1.5);
      const flight: ToyFlight = { from: { x: 0, z: 2.7 }, to: { x: k % 2 ? 0.5 : -0.5, z: -0.6 }, startedAt: k * 1.5, duration: 1.1, height: 0.6, arc: 0.4 };
      const p = flightPoint(flight, t);
      dog.update(frame(standing, t, 1 / 60, 1 / 60, false, new Vector3(p.x, 0.03 + p.lift, p.z)));
      const closed = Math.max(...blink.map((m) => m.influence)) > 0.9;
      if (closed && !wasClosed) blinks++;
      wasClosed = closed;
    }
    // About one blink every two to six seconds, as ever.
    expect(blinks).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('aims its gaze from where its head really is, so lying down it looks down at a toy in front of it, never up past it', async () => {
    const { scene, dog } = await build();
    const head = scene.getTransformNodeByName(pack.bones.head) as TransformNode;
    const eyeIn = (posture: 'stand' | 'sit' | 'lie'): number => {
      const pose = state(pack.id, posture === 'stand' ? {} : { action: posture, posturePhase: 'hold', posture });
      for (let i = 0; i < 90; i++) dog.update(frame(pose, 5 + i / 60, 1 / 60, 1 / 60));
      const eye = dog.eyeHeight;
      expect(eye, posture).not.toBeNull();
      // Its head bone in the clip's pose, before the gaze turns it.
      expect(eye as number).toBeGreaterThan(0.05);
      expect(Math.abs((eye as number) - freshPosition(head).y)).toBeLessThan(0.08);
      return eye as number;
    };
    const standing = eyeIn('stand'), lying = eyeIn('lie');
    expect(lying).toBeLessThan(standing - 0.05);
    // A toy lying a quarter of a metre in front of its nose: the gaze goes toward it no higher than its own
    // eyes, never up into the air above it (the face is kept from pointing below level while it looks: faceLevel.ts).
    const pose = { x: 0, z: 0, heading: 0, speed: 0 };
    const lyingState = state(pack.id, { action: 'lie', posturePhase: 'hold', posture: 'lie', lookAt: { toy: 'ball' } });
    const toys = { ball: { pos: { x: 0, z: gripReach(pack) + 0.25 }, heldBy: null, inFlight: null } };
    const target = lookTargetFor(lyingState, pose, new Vector3(0, 2, 4), toys, 5, lying);
    expect(target).not.toBeNull();
    if (!target) return;
    expect(target.y).toBeLessThanOrEqual(lying);
    expect(target.y).toBeGreaterThanOrEqual(TOY_MIDDLE_M - 1e-9);
    // Hidden, it has no eyes to aim from.
    dog.hide();
    expect(dog.eyeHeight).toBeNull();
  }, 60_000);

  it('stands no taller than a toss counts it (sim/tossPath), in every clip and in lively moods', async () => {
    const { dog } = await build();
    const tallest = (action: ActionId, mood: DogState['mood']): number => {
      const posture = action === 'sit' ? 'sit' : action === 'lie' ? 'lie' : action === 'nap' ? 'nap' : 'stand';
      const playing = state(pack.id, { action, actionStartedAt: 0, posture, posturePhase: posture === 'stand' ? null : 'hold', mood, lookAt: 'player' });
      let top = 0;
      for (let t = 0; t < 3; t += 0.1) {
        dog.update(frame(playing, t, 0.1, 0.1, false, new Vector3(0, 1.5, 3.9)));
        for (const mesh of dog.meshes) {
          if (!mesh.isEnabled(false) || !mesh.isVisible) continue;
          mesh.skeleton?.prepare(true);
          mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: false });
          mesh.computeWorldMatrix(true);
          top = Math.max(top, mesh.getBoundingInfo().boundingBox.maximumWorld.y);
        }
      }
      return top;
    };
    for (const action of Object.keys(pack.actions) as ActionId[]) {
      for (const mood of ['excited', 'curious', 'playful'] as const) {
        const share = action === 'greet' ? REAR_SHARE : STAND_SHARE;
        expect(tallest(action, mood), `${action}, ${mood}`).toBeLessThanOrEqual(share * pack.model.heightM);
      }
    }
  }, 120_000);

  /** Every morph target on the dog with this name, across all its meshes. */
  const targetsIn = (scene: Scene, name: string): MorphTarget[] =>
    scene.morphTargetManagers.flatMap((m) => Array.from({ length: m.numTargets }, (_, i) => m.getTarget(i))).filter((t) => t.name === name);
  /** The lid step names as the pack lists them, mildest first: each graded lid key, then the blink keys together. */
  const lidStepNames = (scene: Scene): string[][] =>
    [...(pack.morphs.lids ?? []).map((name) => [name]), pack.morphs.blink ?? []]
      .map((names) => names.filter((name) => targetsIn(scene, name).length > 0))
      .filter((names) => names.length > 0);
  /** The lid in steps, as morph targets. */
  const lidStepsIn = (scene: Scene): MorphTarget[][] => lidStepNames(scene).map((names) => names.flatMap((name) => targetsIn(scene, name)));
  const shown = (step: readonly MorphTarget[]): number => Math.max(...step.map((t) => t.influence));
  /** How closed a set of lid step values is, 0 open .. 1 closed: step i counts in full at (i + 1) / steps. */
  const closureOf = (values: readonly number[]): number => Math.min(1, values.reduce((sum, v, i) => sum + (v * (i + 1)) / values.length, 0));
  const petted = (dog: DogState, region: 'head' | 'chin' | 'back' | 'belly'): DogState => ({ ...dog, petting: { region, since: 0 } });
  /** The clip a pack binds to an action as one looping or one-shot clip, with its tracks by shape name. */
  const clipTracks = (scene: Scene, clip: string): { group: AnimationGroup; track: (name: string) => Animation | undefined } | null => {
    const group = scene.animationGroups.find((g) => g.name === clip);
    if (!group) return null;
    const byShape = new Map<string, Animation>();
    for (const { target, animation } of group.targetedAnimations) {
      const name = (target as MorphTarget).name;
      if (animation.targetProperty === 'influence' && !byShape.has(name)) byShape.set(name, animation);
    }
    return { group, track: (name) => byShape.get(name) };
  };
  /** The shapes a pack's authored blink moves besides the lid steps and the breath (an eye retreat, say). */
  const blinkCompanions = (scene: Scene): string[] => {
    const binding = pack.actions.blink;
    const blinkClip = binding?.kind === 'once' ? clipTracks(scene, binding.clip.clip) : null;
    if (!blinkClip) return [];
    const stepNames = new Set(lidStepNames(scene).flat());
    const names = new Set<string>();
    for (const { target, animation } of blinkClip.group.targetedAnimations) {
      const name = (target as MorphTarget).name;
      if (animation.targetProperty !== 'influence' || stepNames.has(name) || name === pack.morphs.breath) continue;
      const values = animation.getKeys().map((k) => Number(k.value));
      if (Math.max(...values) - Math.min(...values) > 1e-3) names.add(name);
    }
    return [...names];
  };
  const standing = (patch: Partial<DogState> = {}): DogState => state(pack.id, patch);
  const lyingDown = (patch: Partial<DogState> = {}): DogState => state(pack.id, { action: 'lie', posturePhase: 'hold', posture: 'lie', ...patch });

  it('shows one whole lid pose at a time: a blink over sleepy, petted or blinking lids never adds a second closure', async () => {
    const { scene, dog } = await build();
    const steps = lidStepsIn(scene);
    const blinkStep = steps[steps.length - 1];
    const scenes: { label: string; dog: DogState; playing: boolean }[] = [
      { label: 'sleepy, lying, paused', dog: lyingDown({ mood: 'sleepy' }), playing: false },
      { label: 'head stroke, lying, paused', dog: petted(lyingDown(), 'head'), playing: false },
      { label: 'sleepy chin stroke, lying, paused', dog: petted(lyingDown({ mood: 'sleepy' }), 'chin'), playing: false },
      // Standing too: a pack's rest clip may keep the eyes shut on its own.
      { label: 'sleepy, standing, paused', dog: standing({ mood: 'sleepy' }), playing: false },
      { label: 'head stroke, standing, paused', dog: petted(standing(), 'head'), playing: false },
      // The idle clip may blink on its own while an ambient blink comes along.
      { label: 'sleepy, idle, playing', dog: standing({ mood: 'sleepy' }), playing: true },
    ];
    let t = 0;
    for (const { label, dog: still, playing } of scenes) {
      let most = 0;
      let closed = 0;
      for (let i = 0; i < 16 * 60; i++, t += 1 / 60) {
        dog.update(frame(still, playing ? t : 5, playing ? 1 / 60 : 0, 1 / 60));
        const total = steps.reduce((sum, step) => sum + shown(step), 0);
        most = Math.max(most, total);
        closed = Math.max(closed, shown(blinkStep));
      }
      expect(most, `${label}: lid steps shown together`).toBeLessThanOrEqual(1.01);
      expect(closed, `${label}: the eyes still close fully in a blink`).toBeGreaterThan(0.9);
    }
  }, 120_000);

  it('never shows the lids more open than the playing clip or the expression asks for', async () => {
    const { scene, dog } = await build();
    const names = lidStepNames(scene);
    const steps = lidStepsIn(scene);
    const idle = pack.actions.idle;
    const idleClip = idle?.kind === 'loop' ? clipTracks(scene, idle.clip.clip) : null;
    const fps = idleClip?.group.targetedAnimations[0]?.animation.framePerSecond ?? 60;
    /** The idle clip's own lid closure t seconds in (it loops from the action's start at 0). */
    const idleClosure = (t: number): number => {
      if (!idleClip) return 0;
      const { group, track } = idleClip;
      const seconds = (group.to - group.from) / fps;
      const frameAt = group.from + (((t % seconds) + seconds) % seconds) * fps;
      return closureOf(names.map((step) => Math.max(...step.map((name) => Number(track(name)?.evaluate(frameAt) ?? 0)))));
    };
    const sleepyLids = pack.moods.sleepy?.lidClose ?? 0;
    const scenes: { label: string; dog: DogState; playing: boolean; floor: number }[] = [
      // The idle clip's own blink shows in full, ambient blink or not.
      { label: 'idle, playing', dog: standing(), playing: true, floor: 0 },
      { label: 'sleepy, idle, playing', dog: standing({ mood: 'sleepy' }), playing: true, floor: sleepyLids },
      // A blink over sleepy or petted lids never opens them first.
      { label: 'sleepy, standing, paused', dog: standing({ mood: 'sleepy' }), playing: false, floor: sleepyLids },
      { label: 'sleepy, lying, paused', dog: lyingDown({ mood: 'sleepy' }), playing: false, floor: sleepyLids },
      { label: 'sleepy head stroke, standing, paused', dog: petted(standing({ mood: 'sleepy' }), 'head'), playing: false, floor: sleepyLids },
    ];
    let clipClosed = 0;
    for (const { label, dog: still, playing, floor } of scenes) {
      let lowest = Infinity;
      let blinks = 0;
      let wasOpen = true;
      for (let i = 0; i < 16 * 60; i++) {
        const t = i / 60;
        dog.update(frame(still, playing ? t : 5, playing ? 1 / 60 : 0, 1 / 60));
        const closure = closureOf(steps.map(shown));
        if (closure > 0.9 && wasOpen) blinks++;
        wasOpen = closure < 0.9;
        // Past the first two seconds, once the mood and the clip mix have settled.
        if (i < 2 * 60) continue;
        // The clip's closure a frame either side, so a key landing between frames counts once.
        const clip = playing ? Math.min(idleClosure(t - 1 / 60), idleClosure(t), idleClosure(t + 1 / 60)) : 0;
        if (playing) clipClosed = Math.max(clipClosed, clip);
        lowest = Math.min(lowest, closure - Math.max(clip, floor));
      }
      expect(lowest, `${label}: lids shown against what the clip and the expression ask for`).toBeGreaterThan(-0.02);
      expect(blinks, `${label}: blinks`).toBeGreaterThan(0);
    }
    // The bound idle of every shipped pack blinks on its own (the test dog's has no lids).
    if (pack.morphs.lids?.length) expect(clipClosed, 'the idle clip blinks on its own').toBeGreaterThan(0.9);
  }, 120_000);

  it('replays the authored blink with its own timing: every frame matches the blink clip', async () => {
    const binding = pack.actions.blink;
    // A pack with no authored blink closes its lids through the generated blink alone.
    if (binding?.kind !== 'once') return;
    const { scene, dog } = await build();
    const blinkClip = clipTracks(scene, binding.clip.clip);
    expect(blinkClip).not.toBeNull();
    const { group, track } = blinkClip!;
    const fps = group.targetedAnimations[0].animation.framePerSecond;
    const seconds = (group.to - group.from) / fps;
    const names = [...lidStepNames(scene).flat(), ...blinkCompanions(scene)];
    const lidCount = lidStepNames(scene).flat().length;
    // Calm, lying and paused: the only thing that closes the lids is the ambient blink.
    const calm = lyingDown();
    const frames: number[][] = [];
    for (let i = 0; i < 14 * 60; i++) {
      dog.update(frame(calm, 5, 0, 1 / 60));
      frames.push(names.map((name) => Math.max(...targetsIn(scene, name).map((t) => t.influence))));
    }
    const closed = (values: readonly number[]): boolean => values.slice(0, lidCount).some((v) => v > 1e-4);
    const start = frames.findIndex(closed);
    expect(start).toBeGreaterThan(0);
    let end = start;
    while (end < frames.length && closed(frames[end])) end++;
    expect(end).toBeLessThan(frames.length);
    // The blink clip at s seconds in, in the same shape order.
    const authored = (s: number): number[] => names.map((name) => Number(track(name)?.evaluate(group.from + Math.min(seconds, Math.max(0, s)) * fps) ?? 0));
    // Find where in the clip the first shown frame falls; from there every frame, including the
    // open one either side, must follow the clip one frame (1/60 s) at a time.
    let best = Infinity;
    for (let phase = -1 / 60; phase <= seconds; phase += 1 / 1200) {
      let worst = 0;
      for (let k = -1; k <= end - start; k++) {
        const want = authored(phase + k / 60);
        const got = frames[start + k];
        // While the blink is open its other shapes are the clip's own, so compare the lids there.
        const count = closed(want) ? names.length : lidCount;
        for (let n = 0; n < count; n++) worst = Math.max(worst, Math.abs(got[n] - want[n]));
      }
      best = Math.min(best, worst);
    }
    expect(best, 'the shown blink against the authored blink, frame by frame').toBeLessThan(0.02);
    // And it lasts as long as the clip's own closing and opening.
    expect((end - start) / 60).toBeLessThanOrEqual(seconds + 1 / 60);
  }, 60_000);

  it('keeps the eye shapes that travel with the lids as the clip has them under a held expression, and gives a blink its own', async () => {
    const binding = pack.actions.blink;
    if (binding?.kind !== 'once') return;
    const { scene, dog } = await build();
    const companions = blinkCompanions(scene);
    // A model whose blink moves nothing besides the lids has nothing more to check here.
    if (!companions.length) return;
    const steps = lidStepsIn(scene);
    const blinkStep = steps[steps.length - 1];
    const { group, track } = clipTracks(scene, binding.clip.clip)!;
    const blinkTrack = track(pack.morphs.blink?.[0] ?? '');
    const closedFrame = blinkTrack?.getKeys().find((k) => Number(k.value) > 0.999)?.frame;
    expect(closedFrame).toBeDefined();
    const closedValue = (name: string): number => Number(track(name)?.evaluate(closedFrame ?? group.from) ?? 0);
    const value = (name: string): number => targetsIn(scene, name)[0].influence;

    // The resting eye as the rest clip has it, between blinks.
    const resting = new Map<string, number>();
    for (let i = 0; i < 6 * 60 && resting.size < companions.length; i++) {
      dog.update(frame(lyingDown(), 5, 0, 1 / 60));
      if (i >= 2 * 60 && closureOf(steps.map(shown)) < 1e-4) for (const name of companions) resting.set(name, value(name));
    }
    expect(resting.size).toBe(companions.length);

    for (const [label, still] of [
      ['sleepy', lyingDown({ mood: 'sleepy' })],
      ['head stroke', petted(lyingDown(), 'head')],
      ['sleepy chin stroke', petted(lyingDown({ mood: 'sleepy' }), 'chin')],
    ] as const) {
      const seen: { closure: number; blink: number; values: number[] }[] = [];
      for (let i = 0; i < 16 * 60; i++) {
        dog.update(frame(still, 5, 0, 1 / 60));
        if (i >= 2 * 60) seen.push({ closure: closureOf(steps.map(shown)), blink: shown(blinkStep), values: companions.map(value) });
      }
      // The expression's own closure: what the lids hold between blinks (most frames).
      const holding = seen.map((f) => f.closure).sort((a, b) => a - b)[Math.floor(seen.length / 2)];
      expect(holding, `${label}: lids held part way`).toBeGreaterThan(0.15);
      let held = 0;
      let fullyClosed = 0;
      for (const f of seen) {
        companions.forEach((name, k) => {
          if (f.blink > 0.999) {
            fullyClosed++;
            expect(f.values[k], `${label}: ${name} with the eyes fully closed in a blink`).toBeCloseTo(closedValue(name), 2);
          } else if (Math.abs(f.closure - holding) < 2e-3) {
            // The expression's lids alone: the eye itself stays as the rest clip has it.
            held++;
            expect(f.values[k], `${label}: ${name} under the held lids`).toBeCloseTo(resting.get(name)!, 6);
          }
        });
      }
      expect(held, `${label}: frames with the lids held`).toBeGreaterThan(0);
      expect(fullyClosed, `${label}: frames fully closed`).toBeGreaterThan(0);
    }
  }, 120_000);

  it('keeps the blink rhythm while petted: full closures land on the same frames', async () => {
    const closures = async (dogState: DogState): Promise<number[]> => {
      const { scene, dog } = await build();
      const steps = lidStepsIn(scene);
      const frames: number[] = [];
      for (let i = 0; i < 14 * 60; i++) {
        dog.update(frame(dogState, 5, 0, 1 / 60));
        if (shown(steps[steps.length - 1]) > 0.95) frames.push(i);
      }
      actor?.dispose();
      actor = null;
      engine?.dispose();
      engine = null;
      return frames;
    };
    const calm = await closures(lyingDown());
    expect(calm.length).toBeGreaterThan(0);
    expect(await closures(petted(lyingDown(), 'head'))).toEqual(calm);
  }, 60_000);

  it('keeps breathing and blinking while paused and petted, in every mood, lying and standing', async () => {
    const { scene, dog } = await build();
    const steps = lidStepsIn(scene);
    const breath = pack.morphs.breath ? targetsIn(scene, pack.morphs.breath) : [];
    const neck = scene.getTransformNodeByName(pack.bones.neck);
    const chest = neck?.parent instanceof TransformNode ? neck.parent : null;
    for (const mood of MOOD_IDS) {
      for (const still of [petted(lyingDown({ mood }), 'head'), petted(standing({ mood }), 'head')]) {
        const breathing: number[] = [];
        let blinked = 0;
        for (let i = 0; i < 12 * 60; i++) {
          dog.update(frame(still, 5, 0, 1 / 60));
          breathing.push(breath.length ? breath[0].influence : chest?.scaling.x ?? 0);
          blinked = Math.max(blinked, shown(steps[steps.length - 1]));
        }
        expect(Math.max(...breathing) - Math.min(...breathing), `${mood}, ${still.posture}: breathing`).toBeGreaterThan(breath.length ? 0.1 : 0.01);
        expect(blinked, `${mood}, ${still.posture}: blinking`).toBeGreaterThan(0.9);
      }
    }
  }, 180_000);

  it('keeps the tail clear of the floor while sitting, in every mood', async () => {
    // No tail bones (allowed by the pack contract): the mood layer adds no tail motion to measure.
    if (!pack.bones.tail?.length) return;
    const { scene, dog } = await build();
    const sit = pack.actions.sit;
    expect(sit?.kind).toBe('posture');
    const enterSeconds = sit?.kind === 'posture' ? sit.enter.seconds : 0;
    const dt = 1 / 60;
    let t = 0;
    let lowest = Infinity;
    // Down into the sit, then a while in each mood, held.
    const settling = state(pack.id, { action: 'sit', posturePhase: 'enter', posture: 'sit', mood: MOOD_IDS[0] });
    for (let i = 0; t < enterSeconds; i++, t += dt) {
      dog.update(frame(settling, t, dt, dt));
      if (i % 3 === 0) lowest = Math.min(lowest, lowestTailPoint(scene, dog, pack));
    }
    for (const mood of MOOD_IDS) {
      const held = state(pack.id, { action: 'sit', posturePhase: 'hold', posture: 'sit', mood });
      for (let i = 0; i < 90; i++, t += dt) {
        dog.update(frame(held, t, dt, dt));
        if (i % 3 === 0) lowest = Math.min(lowest, lowestTailPoint(scene, dog, pack));
      }
    }
    expect(lowest).toBeLessThan(Infinity);
    // An authored tail may rest on the floor in the sit; the mood layer must not press it through.
    expect(lowest).toBeGreaterThanOrEqual(-0.002);
  }, 180_000);

  it('has room for the lie and curl on both numbered pads', async () => {
    silentCanvas();
    const { scene, dog } = await build();
    const { casters } = buildProps(scene, HOME, createHomeMaterials(scene), 'heap', true);
    let t = 0;
    for (const id of ['bed-1', 'bed-2'] as const) {
      const spot = HOME.spots[id], name = id.replace('-', ' ');
      const rim = casters.find((m) => m.name === name + ' rim')!;
      const pad = casters.find((m) => m.name === name + ' cushion')!;
      const intoRim = rim.computeWorldMatrix(true).clone().invert();
      const ring = rim.getVerticesData('position')!;
      let inside = Infinity, top = -Infinity;
      for (let i = 0; i < ring.length; i += 3) {
        inside = Math.min(inside, Math.hypot(ring[i], ring[i + 2]));
        top = Math.max(top, ring[i + 1]);
      }
      // The middle of each straight edge is a little closer than the 32 corners.
      inside *= Math.cos(Math.PI / 32);
      const elevation = perchHeightAt(HOME, spot);
      pad.computeWorldMatrix(true);
      expect(pad.getBoundingInfo().boundingBox.maximumWorld.y).toBeCloseTo(elevation, 5);
      const heading = headingTo(spot, viewerPoint(HOME));
      for (const choice of ['none', ...pack.outfits.map((o) => o.id)]) {
        dog.wear(choice, new Date(2026, 11, 21));
        for (const posture of ['lie', 'nap'] as const) {
          const action = resolveAction(pack, posture), pose = pack.actions[action];
          if (pose?.kind !== 'posture') throw Error('Expected a settling pose');
          let reach = 0;
          const actionStartedAt = t;
          for (const posturePhase of ['enter', 'hold', 'exit'] as const) {
            const seconds = pose[posturePhase].seconds;
            const samples = Math.max(12, Math.ceil(seconds * 12)), dt = seconds / samples;
            const resting = state(pack.id, { pos: spot, heading, action, actionStartedAt, posture, posturePhase,
              mood: posture === 'nap' ? 'sleepy' : 'content' });
            for (let k = 0; k < samples; k++, t += dt) {
              dog.update({ ...frame(resting, t, dt, dt), elevation });
              for (const mesh of dog.meshes) {
                if (!mesh.isEnabled() || !mesh.isVisible || !mesh.getTotalVertices()) continue;
                mesh.skeleton?.prepare(true);
                const m = mesh.computeWorldMatrix(true).multiply(intoRim).m;
                const v = mesh.getPositionData(true, true)!;
                for (let j = 0; j < v.length; j += 3) {
                  const x = v[j], y = v[j + 1], z = v[j + 2];
                  if (x * m[1] + y * m[5] + z * m[9] + m[13] > top) continue;
                  reach = Math.max(reach, Math.hypot(x * m[0] + y * m[4] + z * m[8] + m[12], x * m[2] + y * m[6] + z * m[10] + m[14]));
                }
              }
            }
          }
          expect(reach, id).toBeGreaterThan(0);
          expect(inside - reach, id).toBeGreaterThan(0.001);
        }
      }
    }
  }, 120_000);

  it('dresses in every outfit it lists', async () => {
    const { dog } = await build();
    const now = new Date(2026, 11, 25);
    for (const choice of ['seasonal', 'none', ...pack.outfits.map((outfit) => outfit.id)]) {
      dog.wear(choice, now);
      dog.update(frame(state(pack.id), 0, 0, 1 / 60));
      expect(dog.meshes.some((mesh) => mesh.isEnabled() && mesh.isVisible), choice).toBe(true);
    }
  }, 60_000);

  it('can be petted along the back, and a ray elsewhere misses', async () => {
    const { scene, dog } = await build();
    dog.update(frame(state(pack.id), 0, 0, 1 / 60));
    const at = (name: string | undefined) => {
      const node = name ? scene.getTransformNodeByName(name) : null;
      node?.computeWorldMatrix(true);
      return node?.getAbsolutePosition().clone() ?? null;
    };
    const neck = at(pack.bones.neck);
    const tail = at(pack.bones.tail?.[0]) ?? at(pack.bones.root);
    expect(neck).not.toBeNull();
    expect(tail).not.toBeNull();
    const middle = { x: (neck!.x + tail!.x) / 2, z: (neck!.z + tail!.z) / 2 };
    const hit = dog.hit({ origin: { x: middle.x, y: 3, z: middle.z }, direction: { x: 0, y: -1, z: 0 } }, 0);
    expect(hit?.region).toBe('back');
    expect(dog.hit({ origin: { x: 2, y: 3, z: 2 }, direction: { x: 0, y: -1, z: 0 } }, 0)).toBeNull();
  }, 60_000);

  it('lowers its mouth over the food from its meal pose, with the gaze eased out', async () => {
    // A pack without a meal fit eats from the ordinary stand-off with the gaze on the bowl, as before.
    if (!pack.meal) return;
    const eat = pack.actions.eat;
    expect(eat?.kind).toBe('loop');
    const seconds = eat?.kind === 'loop' ? eat.clip.seconds : 0;
    const { scene, dog } = await build();
    const mouth = scene.getTransformNodeByName(pack.bones.jaw ?? pack.bones.head);
    expect(mouth).not.toBeNull();
    // Heading 0 faces +z: the bowl's centre sits the meal reach straight ahead.
    const bowl = { x: 0, z: pack.meal.reachM };
    const eating = state(pack.id, { action: 'eat', actionStartedAt: 0 });
    const dt = 1 / 60;
    /** The mouth at its lowest over one whole eat loop, after a second to let the gaze settle. */
    const lowestMouth = (lookTarget: Vector3 | null) => {
      let lowest = { y: Infinity, fromCentre: Infinity };
      for (let i = 0; i < Math.round((1 + seconds) * 60); i++) {
        dog.update(frame(eating, i * dt, dt, dt, false, lookTarget));
        if (i * dt < 1) continue;
        mouth!.computeWorldMatrix(true);
        const p = mouth!.getAbsolutePosition();
        if (p.y < lowest.y) lowest = { y: p.y, fromCentre: Math.hypot(p.x - bowl.x, p.z - bowl.z) };
      }
      return lowest;
    };
    const eased = lowestMouth(null);
    expect(eased.fromCentre, 'mouth inside the rim at its lowest').toBeLessThan(BOWL_INSIDE.rimR);
    // With the gaze held on a point above the bowl (as a bowl look target would), the head stays
    // higher: why a clip that aims the head itself eats with the gaze eased out.
    if (pack.meal.clipAimsHead) {
      const aimed = lowestMouth(new Vector3(bowl.x, 0.2, bowl.z));
      expect(aimed.y).toBeGreaterThan(eased.y);
    }
  }, 60_000);

  it('meets the floor ahead of itself at the pickup and drop contact', async () => {
    const cued = (['pickup', 'drop'] as const).filter((action) => {
      const binding = pack.actions[action];
      return binding?.kind === 'once' && binding.contactSeconds !== undefined;
    });
    // A pack without a carry socket or contact cues hands toys over at the clip's end, as before.
    if (!pack.bones.carrySocket || cued.length === 0) return;
    const { dog } = await build();
    expect(dog.grip).not.toBeNull();
    const dt = 1 / 60;
    const reach = gripReach(pack);
    for (const action of cued) {
      const binding = pack.actions[action];
      const contact = binding?.kind === 'once' ? binding.contactSeconds ?? 0 : 0;
      const playing = state(pack.id, { action, actionStartedAt: 0 });
      for (let t = 0; t < contact - 1e-9; t += dt) dog.update(frame(playing, t, dt, dt));
      dog.update(frame(playing, contact, dt, dt));
      const at = freshPosition(dog.grip!);
      // Heading 0 faces +z: the grip sits the pack's grip reach straight ahead, low by the floor.
      expect(Math.hypot(at.x, at.z - reach), `${action} grip on the floor plane`).toBeLessThan(0.006);
      expect(at.y, `${action} grip height`).toBeLessThan(0.06);
    }
  }, 60_000);

  it('keeps the full drawn coat, tail and outfit in the space for going around each other', async () => {
    const { dog } = await build();
    const space = passingSpace(pack, false, false);
    const outfits = new Set(['none', ...pack.outfits.map((o) => o.id)]);
    let t = 0;
    for (const choice of outfits) {
      dog.wear(choice, new Date(2026, 11, 21));
      for (const [mood, look] of [
        ['content', null], ['excited', new Vector3(3, 0.4, 0.75)], ['bored', new Vector3(-3, 0.4, 0.75)],
      ] as const) {
        // Allow the full side-to-side look and mood change to settle before measuring.
        const calm = state(pack.id, { actionStartedAt: t, mood, lookAt: look ? 'player' : null });
        for (let i = 0; i < 120; i++) {
          dog.update(frame(calm, t, 1 / 60, 1 / 60, false, look));
          t += 1 / 60;
        }
        for (const requested of ['idle', 'walk', 'trot', 'sit', 'lie'] as const) {
          const action = resolveAction(pack, requested);
          const binding = pack.actions[action]!;
          const phases = binding.kind === 'posture' ? ['enter', 'hold', 'exit'] as const : [null] as const;
          const speed = binding.kind === 'loop' ? binding.metresPerSecond ?? 0 : 0;
          const posture = action === 'sit' || action === 'lie' ? action : 'stand';
          const actionStartedAt = t;
          for (const phase of phases) {
            const clip = binding.kind === 'posture' ? binding[phase!] : binding.clip;
            const pose = state(pack.id, { action, actionStartedAt, speed, posture, posturePhase: phase, mood, lookAt: look ? 'player' : null });
            const samples = Math.max(12, Math.ceil(clip.seconds * 10));
            const dt = clip.seconds / samples;
            const looping = binding.kind === 'loop' || phase === 'hold';
            // Keep all transition samples, then measure a whole unblended cycle at the same cadence.
            const blend = looping ? Math.ceil(BLEND_SECONDS / dt) : 0;
            let full = 0;
            let worst = -Infinity;
            for (let i = 0; i < blend + samples; i++) {
              dog.update(frame(pose, t, dt, dt, false, look));
              worst = Math.max(worst, outermostPoint(dog, space));
              if (looping && i >= blend) {
                const clips = dog.debug.probe()!.clips;
                if (clips.some((c) => c.clip === clip.clip && c.loop && c.weight === 1)) full++;
              }
              t += dt;
            }
            if (looping) expect(full, 'a whole cycle at full weight').toBe(samples);
            // Half of the gap belongs to each dog.
            expect(worst, `${action} ${phase ?? 'loop'}, ${mood}, ${choice}`).toBeLessThanOrEqual(FOOTPRINT_GAP_M / 2);
          }
        }
      }
    }
  }, 180_000);

  it('keeps its head as drawn inside the room two dogs keep for it (DogPack.head, sim/footprint headSpace), in every clip, mood and look', async () => {
    // Two dogs keep FOOTPRINT_GAP_M between their head spaces, so a drawn head never more than half of
    // that outside its own never meets the other dog's head or body. A rearing greeting is left out: it
    // lifts the head above the other dogs' heads (sim/tossPath REAR_SHARE). So is the turn round a dog
    // makes as it curls up for a nap and back out of it (the curl's enter and exit turn the whole body
    // round, head and all): not yet kept clear of the other dogs.
    const { scene, dog } = await build();
    const slack = FOOTPRINT_GAP_M / 2;
    const head = headReach(pack);
    // Looks: none, far to its right and low, and up at the player's eye ahead.
    const looks = [null, new Vector3(3, 0.3, 0.6), new Vector3(0, 1.5, 3.9)];
    const combos: [DogState['mood'], Vector3 | null][] = [
      ['excited', looks[0]!], ['excited', looks[1]!], ['excited', looks[2]!], ['content', looks[0]!], ['curious', looks[1]!],
      ['playful', looks[2]!], ['sleepy', looks[0]!], ['proud', looks[1]!],
    ];
    const problems: string[] = [];
    const furthest = { up: -Infinity, low: -Infinity, side: 0 };
    for (const action of Object.keys(pack.actions) as ActionId[]) {
      if (action === 'greet') continue;
      const binding = pack.actions[action]!;
      const low = HEAD_DOWN.has(action);
      // (Standing at the middle of the floor facing +z, as the engine draws it here.)
      const placed = { pos: { x: 0, z: 0 }, heading: 0, footprint: headSpace(pack, action === 'carry', low) };
      const phases = binding.kind !== 'posture' ? ([null] as const) : action === 'nap' ? (['hold'] as const) : (['enter', 'hold', 'exit'] as const);
      for (const phase of phases) {
        for (const [mood, look] of combos) {
          const posture = binding.kind === 'posture' ? (action as DogState['posture']) : 'stand';
          const playing = state(pack.id, { action, actionStartedAt: 0, posture, posturePhase: phase, mood, lookAt: look ? 'player' : null });
          let worst = 0;
          for (let i = 0; i < 60; i++) {
            dog.update(frame(playing, i * 0.05, 0.05, 0.05, false, look));
            if (i % 4 !== 3) continue;
            for (const p of headPoints(scene, dog, pack)) {
              worst = Math.max(worst, pointClearance(p, placed));
              furthest[low ? 'low' : 'up'] = Math.max(furthest[low ? 'low' : 'up'], p.z);
              furthest.side = Math.max(furthest.side, Math.abs(p.x));
            }
          }
          if (worst > slack) problems.push(`${action}${phase ? ` ${phase}` : ''}, ${mood}, look ${look ? `${look.x},${look.z}` : 'none'}: ${((worst - slack) * 100).toFixed(1)} cm outside`);
        }
      }
    }
    expect(problems).toEqual([]);
    // And no looser than it needs to be: the room asked for is within a few centimetres of the head as drawn.
    expect(head.reachM - furthest.up, 'reach').toBeLessThan(0.03);
    expect(head.lowReachM - furthest.low, 'low reach').toBeLessThan(0.03);
    expect(head.halfWidthM - furthest.side, 'half width').toBeLessThan(0.02);
  }, 240_000);
});
