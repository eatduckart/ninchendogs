import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { expect, it, vi } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { MOOD_IDS, type DogPack } from '../dogs/types';
import { fitFarFraming, fitNearFraming, followFraming, framingFit } from '../scenes/home/camera';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { fakeContext } from '../sim/testing';
import { SIM_DT, SIM_HZ, type DogState, type Intent } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import { createDogActor, type ActorFrame, type DogActor } from './dogActor';
import { EYE_SHARE, lookTargetFor } from './gazeTarget';
import * as moods from './moodLayer';

async function shippedModel(pack: DogPack) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const file = new URL(`../../public${pack.model.url.split('?')[0]}`, import.meta.url);
  const model = await io.read(decodeURIComponent(file.pathname).replace(/^\/(?=[A-Za-z]:)/, ''));
  model.getRoot().listExtensionsUsed().find(e => e.extensionName === 'EXT_meshopt_compression')?.dispose();
  return io.writeBinary(model);
}

// Same floor measure as the pack checks: drawn vertices whose strongest weight follows the tail.
function lowestTailPoint(scene: Scene, actor: DogActor, pack: DogPack) {
  const root = scene.getTransformNodeByName(pack.bones.tail?.[0] ?? '');
  if (!root) return Infinity;
  let lowest = Infinity;
  for (const mesh of actor.meshes) {
    if (!mesh.isEnabled(false) || !mesh.isVisible || !mesh.skeleton) continue;
    mesh.skeleton.prepare(true);
    const tail = mesh.skeleton.bones.map(bone => {
      const node = bone.getTransformNode();
      return node && (node === root || node.isDescendantOf(root));
    });
    const indices = mesh.getVerticesData('matricesIndices') ?? [];
    const weights = mesh.getVerticesData('matricesWeights') ?? [];
    const world = mesh.computeWorldMatrix(true).m;
    const p = mesh.getPositionData(true, true) ?? [];
    for (let i = 0, j = 0; i < p.length; i += 3, j += 4) {
      let most = j;
      for (let k = j + 1; k < j + 4; k++) if (weights[k] > weights[most]) most = k;
      if (tail[indices[most]]) lowest = Math.min(lowest, p[i] * world[1] + p[i + 1] * world[5] + p[i + 2] * world[9] + world[13]);
    }
  }
  return lowest;
}

const roster = DOG_PACKS.map(pack => pack.id);
const home = createWorld(fakeContext(DOG_PACKS), { seed: 80, roster });

interface Amounts {
  base: number;
  total: number;
  shownBase: number;
  shownTotal: number;
}
type Draw = (frame: ActorFrame, lifted: boolean, room?: boolean) => Amounts;

async function withRig(pack: DogPack, run: (scene: Scene, actor: DogActor, draw: Draw) => void) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const actor = await createDogActor(scene, pack, await shippedModel(pack), {
    shadows: { add() {}, remove() {} }, signal: new AbortController().signal,
  });
  // Observe the actor's own addition between the lean and the seated adjustment.
  const seated = moods.seatedTail;
  const lean = vi.spyOn(moods, 'withLean');
  const layer = vi.spyOn(moods, 'seatedTail');
  try {
    run(scene, actor, (frame, lifted, room = true) => {
      lean.mockClear();
      layer.mockClear();
      actor.update(room ? { ...frame, roomLiftMs: lifted ? 1500 : null } : frame);
      const before = lean.mock.results[0], after = layer.mock.results[0];
      if (before?.type !== 'return' || after?.type !== 'return') throw new Error('Expected the tail layer on every draw');
      const [total, seat, gain] = layer.mock.calls[0];
      const base = before.value;
      return {
        base: base.tailWag, total: total.tailWag,
        shownBase: seated(base, seat, gain).tailWag, shownTotal: after.value.tailWag,
      };
    });
  } finally {
    lean.mockRestore();
    layer.mockRestore();
    actor.dispose();
    engine.dispose();
  }
}

for (const [i, pack] of DOG_PACKS.entries()) {
  it(`eases the wag of a close view out on the way back to the room · pack ${i + 1}`, async () => {
    const camera = new Vector3(0, 0.667, 1.65), pose = { x: 0, z: 0, heading: 0, speed: 0 };
    const stroked: DogState = {
      ...home.dogs[pack.id], pos: pose, heading: 0, speed: 0, posture: 'stand', action: 'idle',
      posturePhase: null, actionStartedAt: 0, lookAt: 'player', holding: null, petting: { region: 'back', since: 1 },
    };
    await withRig(pack, (_, _actor, draw) => {
      let time = 1;
      const at = (near: boolean) => {
        time += SIM_DT;
        return draw({ state: stroked, simDt: SIM_DT, wallDt: SIM_DT, simTime: time, camera, lookTarget: camera, pose, hand: null,
          reducedMotion: false, near, stroke: near ? { strokeSpeed: 80, source: 'pointer' } : null }, false, !near);
      };
      let last = at(true);
      for (let k = 0; k < 6 * SIM_HZ; k++) last = at(true);
      expect(last.total - last.base).toBeGreaterThan(0.1);
      for (let k = 0; k < 2 * SIM_HZ; k++) {
        const next = at(false);
        expect(Math.abs((next.total - next.base) - (last.total - last.base)), `frame ${k}`).toBeLessThan(0.05);
        last = next;
      }
      expect(last.total - last.base).toBeLessThan(0.01);
    });
  });

  it(`brings nothing of an earlier wag along when it comes home again · pack ${i + 1}`, async () => {
    const camera = new Vector3(0, 0.667, 1.65), pose = { x: 0, z: 0, heading: 0, speed: 0 };
    const stroked: DogState = {
      ...home.dogs[pack.id], pos: pose, heading: 0, speed: 0, posture: 'stand', action: 'idle',
      posturePhase: null, actionStartedAt: 0, lookAt: 'player', holding: null, petting: { region: 'back', since: 1 },
    };
    await withRig(pack, (_, actor, draw) => {
      let time = 1;
      const at = (near: boolean) => {
        time += SIM_DT;
        return draw({ state: near ? stroked : { ...stroked, petting: null }, simDt: SIM_DT, wallDt: SIM_DT, simTime: time, camera, lookTarget: camera, pose, hand: null,
          reducedMotion: false, ...(near && { near, stroke: { strokeSpeed: 80, source: 'pointer' as const } }) }, false, !near);
      };
      for (let k = 0; k < 6 * SIM_HZ; k++) at(true);
      actor.hide();
      const back = at(false);
      expect(back.total).toBe(back.base);
    });
  });

  it.each([['this dog', true], ['the other dog', false]] as const)(`carries the wag of the room on as the camera comes close to %s · pack ${i + 1}`, async (_, near) => {
    const camera = new Vector3(0, 0.667, 1.65), pose = { x: 0, z: 0, heading: 0, speed: 0 };
    const stand: DogState = {
      ...home.dogs[pack.id], pos: pose, heading: 0, speed: 0, posture: 'stand', action: 'idle',
      posturePhase: null, actionStartedAt: 0, lookAt: 'player', holding: null, petting: null,
    };
    await withRig(pack, (_scene, actor, draw) => {
      let time = 0;
      for (const after of [4, 10, 16, 22]) {
        // A new room each time: nothing is left of the last one.
        actor.hide();
        const at = (state: DogState, lifted: boolean, close?: boolean) => {
          time += SIM_DT;
          const { total, base } = draw({ state, simDt: SIM_DT, wallDt: SIM_DT, simTime: time, camera, lookTarget: camera, pose, hand: null,
            reducedMotion: false, ...(close !== undefined && { near: close }) }, lifted, close === undefined);
          return total - base;
        };
        const held = { ...stand, petting: { since: time, region: 'back' as const } };
        for (let k = 0; k < 90; k++) at(held, false);
        let last = at(stand, true);
        for (let k = 0; k < after; k++) last = at(stand, false);
        expect(last).toBeGreaterThan(0);
        for (let k = 0; k < 2 * SIM_HZ; k++) {
          const next = at(stand, false, near);
          expect(Math.abs(next - last), `${after} frames in, frame ${k}`).toBeLessThan(0.05);
          last = next;
        }
        expect(last).toBe(0);
      }
    });
  });

  it(`keeps a standing wag in the room where the hand lifted · pack ${i + 1}`, async () => {
    const camera = new Vector3(0, 0.667, 1.65);
    const pose = { x: 0, z: 0, heading: 0, speed: 0 };
    const stand: DogState = {
      ...home.dogs[pack.id], pos: pose, heading: 0, speed: 0, posture: 'stand', action: 'idle',
      posturePhase: null, actionStartedAt: 0, lookAt: 'player', holding: null, petting: null,
    };
    await withRig(pack, (_, actor, draw) => {
      let time = 0;
      const sample = (state: DogState, lift = false, room = true) => {
        time += SIM_DT;
        const { total, base } = draw({ state, simDt: SIM_DT, wallDt: SIM_DT, simTime: time,
          camera, lookTarget: camera, pose, hand: null, reducedMotion: false }, lift, room);
        return total - base;
      };
      for (const mode of ['ordinary', 'close-up', 'away', 'room']) {
        const held = { ...stand, petting: { since: time, region: 'back' as const } };
        for (let i = 0; i < 90; i++) expect(sample(held, false, mode !== 'ordinary')).toBe(0);
        if (mode === 'away') actor.hide();
        const start = sample(stand, true, mode === 'room' || mode === 'away');
        if (mode === 'room') expect(start).toBeGreaterThan(0);
        else expect(start).toBe(0);
        expect(sample(stand, false, false)).toBe(0);
        expect(sample(stand)).toBe(0);
      }
    });
  }, 60_000);

  it(`a seated wag keeps the tail clear of the floor in every mood · pack ${i + 1}`, async () => {
    if (!pack.bones.tail?.length) return;
    const camera = new Vector3(0, 0.667, 1.65);
    const pose = { x: 0, z: 0, heading: 0, speed: 0 };
    await withRig(pack, (scene, actor, draw) => {
      let time = 0;
      for (const reducedMotion of [false, true]) {
        let peak = 0;
        for (const mood of MOOD_IDS) {
          const since = time;
          const sit: DogState = {
            ...home.dogs[pack.id], pos: pose, heading: 0, speed: 0, posture: 'sit', action: 'sit',
            posturePhase: 'hold', actionStartedAt: 0, mood, lookAt: 'player', holding: null, petting: null,
          };
          const held = { ...sit, petting: { since, region: 'back' as const } };
          let lowest = Infinity;
          for (let frame = 0; frame < 135; frame++) {
            time += SIM_DT;
            const state = frame < 90 ? held : sit;
            const sample = draw({
              state, simDt: SIM_DT, wallDt: SIM_DT, camera, lookTarget: camera,
              pose, hand: null, simTime: time, reducedMotion,
            }, frame === 90);
            peak = Math.max(peak, sample.shownTotal - sample.shownBase);
            if (frame >= 89) lowest = Math.min(lowest, lowestTailPoint(scene, actor, pack));
          }
          expect(lowest, mood).toBeLessThan(Infinity);
          expect(lowest, mood).toBeGreaterThanOrEqual(-0.002);
        }
        const gain = pack.seatedTailGain ?? 1;
        expect(peak).toBeGreaterThan(0.24 * gain);
        expect(peak).toBeLessThanOrEqual(0.25 * gain);
      }
    });
  }, 180_000);
}

// Recorded turns on 2026-12-26, two of them again on 2026-12-29. Recheck their timing on an approved sim change.
// Both opening calls, then one Pet key stroke every 18 seconds, starting at 5 seconds.
it.each([
  { index: 0, seed: 4, visit: 8, turn: 21 },
  { index: 0, seed: 67, visit: 5, turn: 13 },
  { index: 0, seed: 78, visit: 7, turn: 14 },
  { index: 1, seed: 15, visit: 2, turn: 12 },
])('eases the actual wag down through the walking turn at $seed/$visit', async ({ index, seed, visit, turn }) => {
  const pack = DOG_PACKS[index];
  const ctx = fakeContext(DOG_PACKS, { features: { 'home.closeUp': 'room' } });
  const aspect = 390 / 844;
  const near = fitNearFraming(aspect, HOME), far = fitFarFraming(aspect, HOME);
  const lift = (5 + (visit - 1) * 18) * SIM_HZ + 90;
  await withRig(pack, (_, actor, draw) => {
    let w = createWorld(ctx, { seed, roster });
    let camera: Vector3 | undefined;
    let previous: Amounts | undefined, turned = 0;
    while (w.tick < lift + 38) {
      const input: Intent[] = w.tick === 0 ? roster.map(dog => ({ kind: 'call', dog })) : [];
      const tick = (w.tick - 5 * SIM_HZ) % (18 * SIM_HZ);
      if (tick === 0 || tick === 90) {
        input.push({ kind: 'pet', dog: pack.id, phase: tick ? 'end' : 'start', region: 'back', strokeSpeed: 120 });
      }
      w = stepWorld(w, input, ctx);
      if (w.tick <= lift - 150) continue;
      if (!camera) {
        const subjects = DOG_PACKS.map(p => {
          const pos = w.dogs[p.id].pos;
          return { ...pos, y: perchHeightAt(HOME, pos), height: p.model.heightM };
        });
        const eye = framingFit(near, far, followFraming(near, far, aspect, HOME, subjects)).position;
        camera = new Vector3(eye.x, eye.y, eye.z);
      }
      const state = w.dogs[pack.id];
      const pose = { ...state.pos, heading: state.heading, speed: state.speed };
      const elevation = perchHeightAt(HOME, pose);
      const eye = elevation + EYE_SHARE * pack.model.heightM;
      const lookTarget = lookTargetFor(state, pose, camera, w.toys, w.t, eye, actor.eyeHeight);
      const now = draw({ state, pose, simTime: w.t, simDt: SIM_DT, wallDt: SIM_DT,
        reducedMotion: false, camera, lookTarget, hand: null, elevation }, w.tick === lift + 1);
      if (w.tick <= lift) continue;
      if (w.tick === lift + 1) expect(state.action).toBe('walk');
      if (!turned && !lookTarget?.equals(camera)) {
        turned = w.tick - lift;
        expect(previous!.total).toBeGreaterThan(previous!.base);
      }
      if (turned && previous) {
        const step = 0.25 * Math.PI / 0.625 * SIM_DT;
        expect(now.total - now.base).toBeLessThanOrEqual(previous.total - previous.base + 1e-12);
        expect(now.shownTotal - now.shownBase).toBeLessThanOrEqual(previous.shownTotal - previous.shownBase + 1e-12);
        expect(Math.abs(now.total - previous.total)).toBeLessThanOrEqual(Math.abs(now.base - previous.base) + step);
        expect(Math.abs(now.shownTotal - previous.shownTotal)).toBeLessThanOrEqual(Math.abs(now.shownBase - previous.shownBase) + step);
      }
      previous = now;
    }
    expect(turned).toBe(turn);
    expect(previous!.total).toBe(previous!.base);
  });
}, 60_000);
