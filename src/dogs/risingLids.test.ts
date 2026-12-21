/**
 * Getting up from a sleepy rest, every shipped dog's eyes open within a moment (the seated-pose audit,
 * 2026-12-18): it found a dog rising with its lids still heavy for about a second, which reads soft and
 * downcast (the portrayal checklist, 8.2 and 8.3). Sleepy now shows only while a dog lies down or naps
 * (sim/mood.ts), and lowered lids lift quicker than they lower (engine/moodLayer.ts LID_OPEN_RATE).
 *
 * Each pack's own model is built through the engine in a NullEngine and driven by the sim: a tired dog
 * lies down, rests sleepily, then gets up to go and nap elsewhere. Its lids as drawn come from the actor's
 * dev probe (the expression's lid closure, which a sleepy mood lowers).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDogActor } from '../engine/dogActor';
import { lookTargetFor } from '../engine/gameView';
import { fitFarFraming } from '../scenes/home/camera';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import type { Routine, SimDog } from '../sim/state';
import { fakeContext } from '../sim/testing';
import type { World } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import { DOG_PACKS } from './registry';
import type { DogPack } from './types';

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

const DT = 1 / 60;
/** How soon after it starts to get up its lids are open. */
const OPEN_WITHIN_S = 0.4;
/** Open: the expression lowers the lids no more than this (a sleepy mood lowers them by half). */
const OPEN_MAX = 0.05;
const shadows = { add: () => undefined, remove: () => undefined };

const set = (w: World, id: string, patch: Partial<SimDog>, routine: Routine): World => {
  const dog = w.dogs[id] as SimDog;
  return { ...w, dogs: { ...w.dogs, [id]: { ...dog, ...patch, mind: { ...dog.mind, routine } } } };
};

describe('getting up from a sleepy rest', () => {
  let engine: NullEngine;
  let scene: Scene;
  beforeAll(() => {
    engine = new NullEngine();
    scene = new Scene(engine);
  });
  afterAll(() => {
    scene.dispose();
    engine.dispose();
  });

  for (const pack of DOG_PACKS) {
    it(`opens its eyes within ${OPEN_WITHIN_S} s (pack ${DOG_PACKS.indexOf(pack) + 1})`, async () => {
      const actor = await createDogActor(scene, pack, await shippedModel(pack), { shadows, signal: new AbortController().signal });
      const fit = fitFarFraming(786 / 1704, HOME);
      const eye = new Vector3(fit.position.x, fit.position.y, fit.position.z);
      const ctx = fakeContext(DOG_PACKS);
      let w = createWorld(ctx, { seed: 3, roster: DOG_PACKS.map((p) => p.id) });
      // The others stand quietly well out of the way.
      DOG_PACKS.filter((p) => p.id !== pack.id).forEach((p, i) => {
        w = set(w, p.id, { pos: { x: -0.9 + i * 0.5, z: 0.6 }, heading: 0 }, { kind: 'idle', until: 100 });
      });
      // Tired, lying down on the rug for a good while.
      const dog = w.dogs[pack.id] as SimDog;
      w = set(w, pack.id, { pos: { x: 0.3, z: 0.1 }, heading: 0, wants: { ...dog.wants, rest: 0.7 } },
        { kind: 'rest', posture: 'lie', goal: null, facing: 0, hold: 100, settledAt: null, until: 100 });
      const lids: { t: number; lidClose: number; posture: string; phase: string | null; mood: string }[] = [];
      const step = (): void => {
        w = stepWorld(w, [], ctx);
        const state = w.dogs[pack.id] as SimDog;
        const pose = { x: state.pos.x, z: state.pos.z, heading: state.heading, speed: state.speed };
        const elevation = perchHeightAt(HOME, state.pos);
        const lookTarget = lookTargetFor(state, pose, eye, w.toys, w.t, elevation + 0.85 * pack.model.heightM);
        actor.update({ pose, state, simTime: w.t, simDt: DT, wallDt: DT, reducedMotion: false, lookTarget, hand: null, elevation, camera: eye });
        lids.push({ t: w.t, lidClose: actor.debug.probe()?.mood.lidClose ?? 0, posture: state.posture, phase: state.posturePhase, mood: state.mood });
      };
      for (let i = 0; i < 8 / DT; i++) step();
      const lying = lids.filter((l) => l.posture === 'lie' && l.phase === 'hold');
      expect(lying.length, 'settled lying down').toBeGreaterThan(60);
      expect(Math.max(...lying.map((l) => l.lidClose)), 'sleepy lids while it rests').toBeGreaterThan(0.3);
      // Then off to nap somewhere else (as a tired dog's next routine often is): it gets up and walks there.
      w = set(w, pack.id, {}, { kind: 'rest', posture: 'nap', goal: { x: -0.3, z: 0.55 }, facing: 0, hold: 30, settledAt: null, until: w.t + 50 });
      const from = lids.length;
      for (let i = 0; i < 5 / DT; i++) step();
      const after = lids.slice(from);
      const rose = after.find((l) => l.phase === 'exit');
      expect(rose, 'it gets up').toBeDefined();
      const late = after.filter((l) => l.t >= rose!.t + OPEN_WITHIN_S && l.posture !== 'nap');
      expect(late.length).toBeGreaterThan(60);
      const heavy = late.filter((l) => l.lidClose > OPEN_MAX);
      expect(heavy.slice(0, 3).map((l) => `t ${(l.t - rose!.t).toFixed(2)} s after rising: lids ${l.lidClose.toFixed(2)}, ${l.posture} ${l.phase ?? ''} ${l.mood}`)).toEqual([]);
      actor.dispose();
    }, 60_000);
  }
});
