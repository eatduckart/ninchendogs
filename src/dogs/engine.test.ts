/**
 * Every dog pack the game can load (the roster and the dev-only test dog), built through the
 * engine from the very model it ships (public/dogs/<id>/model.glb) in a NullEngine: its bindings
 * resolve, the first idle pose is on and stands on the floor, breathing and blinking go on while
 * the game is paused under reduced motion (lying and seated), the tail stays clear of the floor in
 * every seated mood, blinking goes on while its gaze follows toss after toss, it stands no taller
 * than a toss counts it (sim/tossPath STAND_SHARE, REAR_SHARE in a greeting), every outfit dresses,
 * the dog can be petted, and a pack with a meal fit lowers its mouth over the food from its meal
 * pose. This is
 * the automated proof that a new pack loads with no engine change; `npm run check:packs` runs it
 * with the pack contract.
 *
 * The meshopt compression is decoded here (the app's decoder is a browser script); nothing else
 * about the file changes.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { MorphTarget } from '@babylonjs/core/Morph/morphTarget';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterEach, describe, expect, it } from 'vitest';
import { createDogActor, type ActorFrame, type DogActor } from '../engine/dogActor';
import { LOOK_DOWN_MAX_RAD, lookTargetFor } from '../engine/gazeTarget';
import { freshPosition } from '../engine/nodes';
import { BOWL_INSIDE } from '../scenes/home/props';
import { gripReach } from '../sim/body';
import { flightPoint } from '../sim/tossArc';
import { REAR_SHARE, STAND_SHARE } from '../sim/tossPath';
import type { DogState, ToyFlight } from '../sim/types';
import { devPacks } from './registry';
import { MOOD_IDS, type ActionId, type DogPack } from './types';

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

const shadows = { add: () => undefined, remove: () => undefined };
const PACKS = devPacks().map((pack) => [pack.id, pack] as const);

describe.each(PACKS)('the %s pack in the engine', (_id, pack) => {
  let engine: NullEngine | null = null;
  let actor: DogActor | null = null;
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
    actor = await createDogActor(scene, pack, await shippedModel(pack), { shadows, signal: new AbortController().signal });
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
    // A toy lying a quarter of a metre in front of its nose: the gaze goes down to it (within the gentle
    // look-down limit), never up into the air above it.
    const pose = { x: 0, z: 0, heading: 0, speed: 0 };
    const lyingState = state(pack.id, { action: 'lie', posturePhase: 'hold', posture: 'lie', lookAt: { toy: 'ball' } });
    const toys = { ball: { pos: { x: 0, z: gripReach(pack) + 0.25 }, heldBy: null, inFlight: null } };
    const target = lookTargetFor(lyingState, pose, new Vector3(0, 2, 4), toys, 5, lying);
    expect(target).not.toBeNull();
    if (!target) return;
    expect(target.y).toBeLessThanOrEqual(lying);
    expect(Math.atan2(lying - target.y, Math.hypot(target.x, target.z))).toBeLessThanOrEqual(LOOK_DOWN_MAX_RAD + 1e-9);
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
});
