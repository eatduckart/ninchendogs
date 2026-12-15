/**
 * Every dog pack the game can load (the roster and the dev-only test dog), built through the
 * engine from the very model it ships (public/dogs/<id>/model.glb) in a NullEngine: its bindings
 * resolve, the first idle pose is on and stands on the floor, breathing and blinking go on while
 * the game is paused under reduced motion, every outfit dresses, and the dog can be petted. This is
 * the automated proof that a new pack loads with no engine change; `npm run check:packs` runs it
 * with the pack contract.
 *
 * The meshopt compression is decoded here (the app's decoder is a browser script); nothing else
 * about the file changes.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { MorphTarget } from '@babylonjs/core/Morph/morphTarget';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterEach, describe, expect, it } from 'vitest';
import { createDogActor, type ActorFrame, type DogActor } from '../engine/dogActor';
import type { DogState } from '../sim/types';
import { devPacks } from './registry';
import type { DogPack } from './types';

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

function frame(dog: DogState, simTime: number, simDt: number, wallDt: number, reducedMotion = false): ActorFrame {
  return {
    pose: { x: dog.pos.x, z: dog.pos.z, heading: dog.heading, speed: dog.speed },
    state: dog, simTime, simDt, wallDt, reducedMotion, lookTarget: null, hand: null,
  };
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
});
