/**
 * Two dogs seen from near (G20, home.closeUp): in the visits where they come closest, the models as
 * posed never touch. Sim footprints are outlines; here it is every drawn point of both coats.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { createDogActor, type DogActor } from '../engine/dogActor';
import { clearance, HEAD_DOWN, passingSpace } from '../sim/footprint';
import { viewerPoint } from '../sim/plan';
import { fakeContext } from '../sim/testing';
import { SIM_DT, SIM_HZ, type DogState, type Intent, type World } from '../sim/types';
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

/** Every drawn point of a dog in the room, skinned. */
function surface(dog: DogActor): Vector3[] {
  const points: Vector3[] = [];
  for (const mesh of dog.meshes) {
    if (!mesh.isEnabled(false) || !mesh.isVisible || !mesh.skeleton) continue;
    mesh.skeleton.prepare(true);
    const world = mesh.computeWorldMatrix(true), at = mesh.getPositionData(true, true) ?? [];
    for (let i = 0; i < at.length; i += 3) points.push(Vector3.TransformCoordinatesFromFloatsToRef(at[i]!, at[i + 1]!, at[i + 2]!, world, new Vector3()));
  }
  return points;
}

const CELL_M = 0.04;
const cell = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** The lowest drawn point on either side of a dog standing at the middle of the room, facing out. */
function paws(dog: DogActor): { left: number; right: number } {
  let left = Infinity, right = Infinity;
  for (const p of surface(dog)) if (p.x < 0) left = Math.min(left, p.y); else right = Math.min(right, p.y);
  return { left, right };
}

/** The distance between the nearest points of two surfaces, or CELL_M when they are further apart. */
function gapBetween(a: readonly Vector3[], b: readonly Vector3[]): number {
  const grid = new Map<string, Vector3[]>();
  const of = (v: number): number => Math.floor(v / CELL_M);
  for (const p of b) {
    const key = cell(of(p.x), of(p.y), of(p.z));
    const here = grid.get(key);
    if (here) here.push(p);
    else grid.set(key, [p]);
  }
  let gap = CELL_M;
  for (const p of a) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    for (const q of grid.get(cell(of(p.x) + x, of(p.y) + y, of(p.z) + z)) ?? []) gap = Math.min(gap, Vector3.Distance(p, q));
  }
  return gap;
}

describe('two dogs during a close visit', () => {
  // Of sixty visits, those whose outlines came nearest (2026-12-31). Before the whole body counted, 3/3 touched as the dog turned.
  it.each([[3, 3], [5, 1], [9, 1], [10, 2], [12, 5]])('keep their coats apart as drawn, seed %i, visit %i', async (seed, visit) => {
    const roster = DOG_PACKS.map((p) => p.id);
    const ctx = fakeContext(DOG_PACKS, { features: { 'home.closeUp': 'close-up', 'play.dragToss': 'drag' } });
    const engine = new NullEngine(), scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const shadows = { add: () => undefined, remove: () => undefined };
    const actors: DogActor[] = [];
    for (const pack of DOG_PACKS) actors.push(await createDogActor(scene, pack, new Uint8Array(await shippedModel(pack)), { shadows, signal: new AbortController().signal }));
    const viewer = viewerPoint(ctx.layout), lookTarget = new Vector3(viewer.x, 0.7, viewer.z);
    const outline = (pack: DogPack, d: DogState) => ({ pos: d.pos, heading: d.heading, footprint: passingSpace(pack, d.holding !== null, HEAD_DOWN.has(d.action)) });
    let w: World = createWorld(ctx, { seed, roster }), measured = 0, nearest = CELL_M;
    const recent: World[] = [];
    for (let index = 0; index < visit; index++) {
      const dog = roster[(seed + index) % roster.length]!;
      while (w.tick < (5 + 36 * index) * SIM_HZ) w = stepWorld(w, [], ctx);
      for (let t = 0; t <= 26 * SIM_HZ; t++) {
        const inputs: Intent[] = t === 0 ? [{ kind: 'tap-dog', dog }, { kind: 'attend', dog }] : [];
        if (t <= 6 * SIM_HZ && t % 15 === 0) inputs.push({ kind: 'pet', dog, phase: t === 0 ? 'start' : t === 6 * SIM_HZ ? 'end' : 'move', region: 'head', strokeSpeed: 80 });
        w = stepWorld(w, inputs, ctx);
        if (index < visit - 1) continue;
        recent.push(w);
        if (t % 6 || clearance(outline(DOG_PACKS[0]!, w.dogs[roster[0]!]!), outline(DOG_PACKS[1]!, w.dogs[roster[1]!]!)) > 0.05) {
          if (recent.length > 40) recent.shift();
          continue;
        }
        for (const at of recent.splice(0)) actors.forEach((actor, i) => {
          const d = at.dogs[roster[i]!]!;
          actor.update({ pose: { x: d.pos.x, z: d.pos.z, heading: d.heading, speed: d.speed }, state: d, simTime: at.t, simDt: SIM_DT, wallDt: SIM_DT, reducedMotion: false, lookTarget, hand: null,
            // The dog in view sways a little as it is stroked (engine/closeWag.ts).
            near: d.id === dog, stroke: d.id === dog && d.petting ? { strokeSpeed: 80, source: 'pointer' } : null });
        });
        measured++;
        nearest = Math.min(nearest, gapBetween(surface(actors[0]!), surface(actors[1]!)));
      }
    }
    for (const actor of actors) actor.dispose();
    engine.dispose();
    expect(measured).toBeGreaterThan(0);
    // Further apart than this check looks, at every moment.
    expect(nearest).toBe(CELL_M);
  }, 120_000);

  it.each(DOG_PACKS.map((_, i) => i))('the paws stay on the floor as pack %i leans into the hand', async (index) => {
    const pack = DOG_PACKS[index]!, engine = new NullEngine(), scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const actor = await createDogActor(scene, pack, new Uint8Array(await shippedModel(pack)), { shadows: { add() {}, remove() {} }, signal: new AbortController().signal });
    const start = createWorld(fakeContext(DOG_PACKS), { seed: 1, roster: DOG_PACKS.map((p) => p.id) }).dogs[pack.id]!;
    const lookTarget = new Vector3(0, 0.6, 1.6), pose = { x: 0, z: 0, heading: 0, speed: 0 };
    for (const posture of ['stand', 'sit', 'lie'] as const) {
      const at = (hand: number) => {
        actor.hide();
        const state: DogState = { ...start, pos: { x: 0, z: 0 }, heading: 0, speed: 0, posture, posturePhase: posture === 'stand' ? null : 'hold', action: posture === 'stand' ? 'idle' : posture,
          actionStartedAt: 0, lookAt: 'player', holding: null, petting: hand ? { region: 'head', since: 0 } : null };
        for (let i = 1; i <= 2 * SIM_HZ; i++) actor.update({ state, pose, simDt: SIM_DT, wallDt: SIM_DT, simTime: i * SIM_DT, reducedMotion: false, lookTarget, camera: lookTarget, near: true, stroke: null, hand: hand ? new Vector3(hand, 0.4, 0.1) : null });
        return paws(actor);
      };
      const still = at(0);
      for (const hand of [-0.3, 0.3]) {
        const { left, right } = at(hand);
        // (A few millimetres for the lower coat as the head comes round.)
        expect(Math.min(left, right), `${posture}, hand at ${hand}`).toBeGreaterThan(Math.min(still.left, still.right) - 0.003);
      }
    }
    actor.dispose();
    engine.dispose();
  }, 60_000);
});
