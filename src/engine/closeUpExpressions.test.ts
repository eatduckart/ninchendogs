import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { fakeContext } from '../sim/testing';
import type { DogState } from '../sim/types';
import { createWorld } from '../sim/world';
import { createDogActor, type ActorFrame, type DogActor } from './dogActor';
import { moodChannels } from './moodLayer';
import { OPEN_MOST_S } from './vitals';

const DT = 1 / 60;
const world = createWorld(fakeContext(DOG_PACKS), { seed: 7, roster: DOG_PACKS.map(p => p.id) });

describe.each(DOG_PACKS.map((pack, i) => [i + 1, pack] as const))('close-up answers · pack %i', (_, pack) => {
  let scene: Scene;
  let actor: DogActor;
  let bytes: Uint8Array;
  let time: number;
  const camera = new Vector3(0, 0.667, 1.65);
  const pose = { x: 0, z: 0, heading: 0, speed: 0 };
  const awake: DogState = {
    ...world.dogs[pack.id], pos: pose, heading: 0, speed: 0, mood: 'content', action: 'idle',
    posture: 'stand', posturePhase: null, lookAt: 'player', petting: null,
  };
  const base = moodChannels(pack.moods.content);
  const frame = (state: DogState, extra: Partial<ActorFrame> = {}) => {
    time += extra.simDt ?? 0;
    actor.update({
      pose, state, simTime: time, simDt: 0, wallDt: DT, camera, lookTarget: camera, hand: null,
      reducedMotion: false, expressions: true, ...extra,
    });
    return actor.debug.probe()!;
  };
  const run = (n: number, state = awake, extra?: Partial<ActorFrame>) => Array.from({ length: n }, () => frame(state, extra));

  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const file = new URL(`../../public${pack.model.url.split('?')[0]}`, import.meta.url);
    const model = await io.read(decodeURIComponent(file.pathname).replace(/^\/(?=[A-Za-z]:)/, ''));
    model.getRoot().listExtensionsUsed().find(e => e.extensionName === 'EXT_meshopt_compression')?.dispose();
    bytes = await io.writeBinary(model);
  }, 60_000);

  beforeEach(async () => {
    time = 0;
    scene = new Scene(new NullEngine());
    scene.useRightHandedSystem = true;
    actor = await createDogActor(scene, pack, bytes, {
      shadows: { add: () => undefined, remove: () => undefined }, signal: new AbortController().signal,
    });
  }, 60_000);

  afterEach(() => {
    actor?.dispose();
    scene?.getEngine().dispose();
  });

  it('greets once with ears and wag, then settles until the next entry', () => {
    const hello = () => {
      const samples = run(150);
      expect(samples.some(d => d.mood.earLift > base.earLift && d.mood.tailWag > base.tailWag)).toBe(true);
      expect(samples.every(d => d.mood.lidClose === base.lidClose && d.mood.bounce === base.bounce)).toBe(true);
      expect(samples.at(-1)?.mood).toEqual(base);
    };
    run(2, awake, { expressions: false });
    hello();
    expect(run(60).every(d => d.mood.earLift === base.earLift)).toBe(true);
    run(2, awake, { expressions: false });
    hello();
    actor.hide();
    hello();
  });

  it('waits for a bright waking before greeting and leaves a later rest quiet', () => {
    const resting: DogState = { ...awake, action: 'nap', posture: 'nap', posturePhase: 'hold', lookAt: null };
    const quiet = () => expect(run(120, resting, { lookTarget: null }).every(d =>
      d.mood.earLift === base.earLift && d.mood.tailWag === base.tailWag)).toBe(true);
    quiet();
    expect(run(150).some(d => d.mood.earLift > base.earLift)).toBe(true);
    quiet();
    expect(run(120).every(d => d.mood.earLift === base.earLift)).toBe(true);
  });

  it('follows a hand on either side gently, keeping the face up and the chin response at its approved amount', () => {
    const pet: DogState = { ...awake, petting: { region: 'chin', since: 0 } };
    run(150);
    for (const side of [1, -1]) {
      const hand = new Vector3(side * 0.12, 0.05, 0.2);
      const idle = run(20, awake, { hand }).at(-1)!;
      expect(idle.gaze.target?.x).toBe(0);
      const contact = run(90, pet, { hand });
      const last = contact.at(-1)!;
      expect(last.gaze.face.x * side).toBeGreaterThan(0.06);
      expect(last.gaze.face.x * side).toBeLessThan(0.28);
      expect(last.gaze.face.y).toBeGreaterThan(0);
      expect(contact.every(d => d.mood.lidClose <= 0.35)).toBe(true);
      expect(last.mood.lidClose).toBeCloseTo(0.35, 2);
      const ordinary = run(60, pet, { hand, expressions: false }).at(-1)!;
      expect(ordinary.gaze.target?.x).toBe(0);
      const lifted = run(120, awake, { hand });
      expect(lifted.every(d => d.gaze.target?.x === 0)).toBe(true);
      // The existing lean eases out at 4/s and comes to rest below one thousandth.
      for (const [i, d] of lifted.entries()) {
        const amount = ordinary.mood.lidClose / 0.35 * Math.exp(-4 * DT * (i + 1));
        expect(d.mood.lidClose).toBeCloseTo(amount < 1e-3 ? 0 : 0.35 * amount, 10);
      }
      expect(lifted.at(-1)?.mood.lidClose).toBe(0);
    }
  });

  it.each(['pointer', 'key'] as const)('adds one little lift and wag after a long slow stroke from the %s', source => {
    const pet: DogState = { ...awake, petting: { region: source === 'key' ? 'back' : 'head', since: 0 } };
    const stroke = { source, strokeSpeed: source === 'key' ? 120 : 50 };
    const playing = { simDt: DT, reducedMotion: source === 'key' };
    run(120, awake, playing);
    const held = run(90, pet, { ...playing, stroke });
    expect(held.every(d => d.mood.bounce === base.bounce)).toBe(true);
    const answer = run(120, awake, playing);
    const lift = answer.map(d => d.mood.bounce - base.bounce);
    const peak = Math.max(...lift);
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(0.3);
    expect(answer[lift.indexOf(peak)].mood.tailWag).toBeGreaterThan(base.tailWag);
    expect(lift.filter((b, i) => b > 0 && (i === 0 || lift[i - 1] === 0))).toHaveLength(1);
    expect(answer.slice(60).every(d => d.mood.bounce === base.bounce)).toBe(true);
    expect(answer.every((d, i) => d.mood.lidClose <= (i ? answer[i - 1] : held.at(-1)!).mood.lidClose)).toBe(true);
    expect(answer.at(-1)?.mood).toEqual(base);
  });

  it('keeps a key stroke centred even with a recent point on the other side', () => {
    const pet: DogState = { ...awake, petting: { region: 'back', since: 0 } };
    const hand = new Vector3(0.12, 0.1, 0.1);
    const key = run(80, pet, { hand, simDt: DT, stroke: { source: 'key', strokeSpeed: 120 } });
    expect(key.every(d => d.gaze.target?.x === 0 && d.mood.headTilt === base.headTilt)).toBe(true);
  });

  it('requires continuing slow contact in active play and forgets it on Back', () => {
    const pet: DogState = { ...awake, petting: { region: 'head', since: 0 } };
    const slow = { source: 'pointer', strokeSpeed: 60 } as const;
    const fast = { ...slow, strokeSpeed: 121 };
    const quiet = () => expect(run(55, awake, { simDt: DT }).every(d => d.mood.bounce === base.bounce)).toBe(true);
    run(70, pet, { simDt: DT, stroke: slow });
    quiet();
    run(100, pet, { simDt: DT, stroke: fast });
    quiet();
    run(40, pet, { simDt: DT, stroke: slow });
    run(5, pet, { simDt: DT, stroke: fast });
    run(40, pet, { simDt: DT, stroke: slow });
    quiet();
    run(90, pet, { simDt: 0, stroke: slow });
    quiet();
    run(90, pet, { simDt: DT, stroke: slow });
    frame(awake, { expressions: false, simDt: DT });
    quiet();
  });

  it('keeps the rump grounded after a seated stroke', () => {
    const sit: DogState = { ...awake, posture: 'sit', action: 'sit', posturePhase: 'hold' };
    const pet: DogState = { ...sit, petting: { region: 'head', since: 0 } };
    run(120, sit, { simDt: DT });
    run(90, pet, { simDt: DT, stroke: { source: 'pointer', strokeSpeed: 0 } });
    const response = run(60, sit, { simDt: DT });
    expect(response.every(d => d.mood.bounce === base.bounce)).toBe(true);
    expect(response.some(d => d.mood.tailWag > base.tailWag)).toBe(true);
  });

  it('distinguishes two short strokes even when a single draw spans the change of hands', () => {
    const touch = { simDt: DT, stroke: { source: 'pointer', strokeSpeed: 50 } as const };
    for (const since of [0, 0.7]) run(42, { ...awake, petting: { region: 'head', since } }, touch);
    expect(run(45, awake, { simDt: DT }).every(d => d.mood.bounce === base.bounce)).toBe(true);
  });

  it('keeps the step steady when a stroll follows the stroke', () => {
    const pet: DogState = { ...awake, petting: { region: 'head', since: 0 } };
    run(90, pet, { simDt: DT, stroke: { source: 'pointer', strokeSpeed: 60 } });
    const stroll = run(60, { ...awake, action: 'walk', speed: 0.32 }, { simDt: DT, pose: { ...pose, speed: 0.32 } });
    expect(stroll.every(d => d.mood.bounce === base.bounce)).toBe(true);
    expect(stroll.some(d => d.mood.tailWag > base.tailWag)).toBe(true);
  });

  it('keeps a breathing, blinking face through a held stroke with reduced motion', () => {
    const pet: DogState = { ...awake, petting: { region: 'head', since: 0 } };
    const held = run(630, pet, { reducedMotion: true, hand: new Vector3(0.08, 0.3, 0.1) });
    expect(held.every(d => d.mood.lidClose <= 0.3 && (d.blink !== null || d.eyesOpen.seconds <= OPEN_MOST_S))).toBe(true);
    const blink = held.findIndex(d => d.blink !== null && d.blink > 0.35);
    expect(blink).toBeGreaterThanOrEqual(0);
    expect(held.slice(blink).some(d => d.blink === null)).toBe(true);
    const breath = pack.morphs.breath;
    if (breath) expect(new Set(held.map(d => d.morphs[breath])).size).toBeGreaterThan(60);
  });

  it('only moves the aim across an active hand in front, leaving a different look alone', () => {
    const pet: DogState = { ...awake, petting: { region: 'back', since: 0 } };
    const hand = new Vector3(0, 0, -0.1);
    const eye = new Vector3(1.65, 0.667, 0);
    const side = { ...pose, heading: Math.PI / 2 };
    const touch = { hand, camera: eye, pose: side, lookTarget: eye };
    const answer = frame(pet, touch);
    expect(answer.gaze.target?.z).toBeLessThan(0);
    expect(answer.gaze.target?.y).toBeCloseTo(eye.y);
    expect(frame(pet, { ...touch, hand: null }).gaze.target?.z).toBe(0);
    expect(frame(pet, { ...touch, pose }).gaze.target?.z).toBe(0);
    expect(frame(pet, { ...touch, lookTarget: null }).gaze.target).toBeNull();
    const other = new Vector3(0.3, 0.25, 1);
    const watching = frame({ ...pet, lookAt: { toy: 'ball' } }, { ...touch, lookTarget: other });
    expect(watching.gaze.target).toMatchObject({ x: 0.3, y: 0.25, z: 1 });
  });
});
