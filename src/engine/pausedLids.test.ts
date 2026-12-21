import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { fakeContext } from '../sim/testing';
import { createWorld } from '../sim/world';
import { createDogActor } from './dogActor';
import { eyeLayout, poseClosure } from './eyelids';
import { OPEN_MOST_S } from './vitals';

async function shippedModel(pack: DogPack) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const file = new URL(`../../public${pack.model.url.split('?')[0]}`, import.meta.url);
  const model = await io.read(decodeURIComponent(file.pathname).replace(/^\/(?=[A-Za-z]:)/, ''));
  model.getRoot().listExtensionsUsed().find((e) => e.extensionName === 'EXT_meshopt_compression')?.dispose();
  return io.writeBinary(model);
}

const DT = 1 / 60;
// The standing pose at 72.35 s in the seed 12 close-up check, measured from the start of idle.
const PAUSE_AT = 161 * DT;

it('opens a held clip blink in a paused close-up and keeps breathing and blinking', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const world = createWorld(fakeContext(DOG_PACKS), { seed: 12, roster: DOG_PACKS.map((p) => p.id) });
  let sawClipBlink = false;
  try {
    for (const pack of DOG_PACKS) {
      const actor = await createDogActor(scene, pack, await shippedModel(pack), {
        shadows: { add: () => undefined, remove: () => undefined }, signal: new AbortController().signal,
      });
      const { lids = [], blink = [], breath } = pack.morphs;
      const layout = eyeLayout([...lids.map((key) => [key]), blink], []);
      const duration = pack.actions.blink?.kind === 'once' ? pack.actions.blink.clip.seconds : 0.17;
      const state = { ...world.dogs[pack.id], lookAt: 'player' as const };
      const pose = { ...state.pos, heading: 0, speed: 0 };
      const camera = new Vector3(pose.x, 0.667, pose.z + 1.65);
      const drawn = (simTime: number, simDt: number) => {
        actor.update({ pose, state, simTime, simDt, wallDt: DT, reducedMotion: true, camera, lookTarget: camera, hand: null });
        const probe = actor.debug.probe()!;
        return { probe, closure: poseClosure(layout, layout.names.map((key) => probe.morphs[key])) };
      };
      const first = drawn(PAUSE_AT - DT, DT);
      expect(first.probe.blink).toBeNull();
      const blinkFrames = Math.ceil(duration / DT);
      const opening = Array.from({ length: blinkFrames }, () => drawn(PAUSE_AT - DT, 0).closure);
      expect(opening.at(-1)).toBeCloseTo(0, 5);
      const resumed = drawn(PAUSE_AT, DT);
      expect(resumed.probe.blink).toBeNull();
      if (first.closure > 0.5) {
        expect(opening.some((c) => c > 0 && c < first.closure)).toBe(true);
        expect(resumed.closure).toBeGreaterThan(0.8);
        sawClipBlink = true;
      }
      const held = Array.from({ length: 12 / DT }, () => drawn(PAUSE_AT, 0));
      const settled = held.slice(blinkFrames);
      expect(settled.some(({ probe, closure }) => probe.blink !== null && closure > 0.8)).toBe(true);
      expect(settled.filter(({ probe }) => probe.blink === null).every(({ closure }) => closure === 0)).toBe(true);
      expect(Math.max(...settled.filter(({ probe }) => probe.blink === null).map(({ probe }) => probe.eyesOpen.seconds))).toBeLessThanOrEqual(OPEN_MOST_S);
      if (breath) expect(new Set(held.map(({ probe }) => probe.morphs[breath])).size).toBeGreaterThan(60);
      actor.dispose();
    }
    expect(sawClipBlink).toBe(true);
  } finally {
    engine.dispose();
  }
}, 60_000);
