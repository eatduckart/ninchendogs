/**
 * Every pack the game can load, built from its shipped model in a NullEngine: its back paws are
 * found by measuring the idle pose (no pack field names them), a touch on one reads as the paws, and
 * a dog standing on a perch is drawn at the perch's height.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterEach, describe, expect, it } from 'vitest';
import { devPacks } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import type { DogState } from '../sim/types';
import { createDogActor, findBackPaws, type ActorFrame, type DogActor } from './dogActor';

const REPO = new URL('../../', import.meta.url);
const pathOf = (url: URL): string => decodeURIComponent(url.pathname).replace(/^\/(?=[A-Za-z]:)/, '');

async function shippedModel(pack: DogPack): Promise<Uint8Array> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(pathOf(new URL(`public${pack.model.url.split('?')[0]}`, REPO)));
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension.extensionName === 'EXT_meshopt_compression') extension.dispose();
  }
  return io.writeBinary(document);
}

const state = (id: string): DogState => ({
  id, pos: { x: 0, z: 0 }, heading: 0, speed: 0, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
  mood: 'content', wants: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 }, attentive: 0,
  lookAt: null, holding: null, petting: null, rng: 1,
});

const frame = (dog: DogState, elevation = 0): ActorFrame => ({
  pose: { x: dog.pos.x, z: dog.pos.z, heading: dog.heading, speed: 0 },
  state: dog, simTime: 0, simDt: 0, wallDt: 1 / 60, reducedMotion: false, lookTarget: null, hand: null, elevation,
});

/** Paw bones as the rigs so far name them; the engine never reads these names, the test only checks against them. */
const PAW_NAME = /^(?:hind[._]paw|rearToe)[._][LR]$/;

describe.each(devPacks().map((pack) => [pack.id, pack] as const))('the %s pack', (_id, pack) => {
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
    actor = await createDogActor(scene, pack, await shippedModel(pack), {
      shadows: { add: () => undefined, remove: () => undefined },
      signal: new AbortController().signal,
    });
    return { scene, dog: actor };
  };

  it('finds both back paws by measuring its idle pose', async () => {
    const { scene, dog } = await build();
    dog.update(frame(state(pack.id)));
    const neck = scene.getTransformNodeByName(pack.bones.neck);
    const tail = pack.bones.tail?.[0] ? scene.getTransformNodeByName(pack.bones.tail[0]) ?? undefined : undefined;
    expect(neck).not.toBeNull();
    const nodes = scene.transformNodes.filter((node) => !(node.name.startsWith('dog ')));
    const paws = findBackPaws(dog.root, nodes, neck as TransformNode, tail, pack.model.heightM);
    expect(paws.map((p) => p.name).sort()).toEqual(scene.transformNodes.filter((n) => PAW_NAME.test(n.name)).map((n) => n.name).sort());
  }, 60_000);

  it('reads a touch on a back paw as the paws, from behind and above', async () => {
    const { scene, dog } = await build();
    dog.update(frame(state(pack.id)));
    const paw = scene.transformNodes.find((n) => PAW_NAME.test(n.name));
    expect(paw).toBeDefined();
    paw?.computeWorldMatrix(true);
    const at = paw?.getAbsolutePosition() ?? Vector3.Zero();
    // Behind the dog (it faces the camera at heading 0, so its rear is toward -Z) and above.
    const origin = new Vector3(at.x, 1.0, at.z - 1.2);
    const target = new Vector3(at.x, Math.max(at.y, 0.02), at.z);
    const direction = target.subtract(origin).normalize();
    const hit = dog.hit({ origin, direction }, 0.02);
    expect(hit?.region).toBe('paws');
  }, 60_000);

  it('stands at the height of the seat it is on', async () => {
    const { dog } = await build();
    dog.update(frame(state(pack.id), 0.35));
    expect(dog.root.position.y).toBeCloseTo(0.35, 6);
    let lowest = Infinity;
    for (const mesh of dog.meshes) {
      if (!mesh.isEnabled(false)) continue;
      mesh.skeleton?.prepare(true);
      mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: false });
      mesh.computeWorldMatrix(true);
      lowest = Math.min(lowest, mesh.getBoundingInfo().boundingBox.minimumWorld.y);
    }
    expect(Math.abs(lowest - 0.35)).toBeLessThan(0.03);
  }, 60_000);
});
