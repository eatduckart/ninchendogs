/**
 * The engine against the real source dog models, in a NullEngine: every clip a binding table
 * names exists, and an actor built from that table plays clips exactly, keeps breathing and
 * blinking while the game is paused, stands on the floor and can be petted.
 *
 * Set NINCHENDOGS_SOURCE_MODELS to a directory of
 * source GLB files to opt in; models are matched by byte length and content hash. When the
 * variable is unset or blank this suite skips without scanning outside the repository, and
 * unreadable configured paths are reported instead of throwing during test discovery.
 */
import type { Animation } from '@babylonjs/core/Animations/animation';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { MorphTarget } from '@babylonjs/core/Morph/morphTarget';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { MOOD_IDS, type ActionBinding, type ActionId, type DogPack, type MoodPose, type RigBones, type RigMorphs } from '../dogs/types';
import type { DogState } from '../sim/types';
import { createDogActor, type ActorFrame, type DogActor } from './dogActor';
import { loadModelContainer } from './loadModel';

const loop = (clip: string, seconds: number, metresPerSecond?: number): ActionBinding =>
  ({ kind: 'loop', clip: { clip, seconds }, metresPerSecond, tags: ['calm'] });
const once = (clip: string, seconds: number): ActionBinding => ({ kind: 'once', clip: { clip, seconds }, tags: ['calm'] });
const posture = (enter: [string, number], hold: [string, number], exit: [string, number]): ActionBinding => ({
  kind: 'posture',
  enter: { clip: enter[0], seconds: enter[1] },
  hold: { clip: hold[0], seconds: hold[1] },
  exit: { clip: exit[0], seconds: exit[1] },
  tags: ['rest'],
});

interface Fixture {
  readonly sha256: string;
  readonly bytes: number;
  readonly heightM: number;
  readonly visualYaw: number;
  readonly bones: RigBones;
  readonly morphs: RigMorphs;
  readonly actions: Partial<Record<ActionId, ActionBinding>>;
}

/** The two source rigs the first packs are built on, told apart by content, with the clips their packs bind. */
const FIXTURES: readonly Fixture[] = [
  {
    sha256: '5beda561953685a93faa42592636a617e1b5b3e28b1ed337bb81362a69982bf6',
    bytes: 15385932,
    heightM: 0.5,
    visualYaw: 0,
    bones: { root: 'root', neck: 'neck', head: 'head', jaw: 'jaw', earL: 'ear.L', earR: 'ear.R', tail: ['tail_01', 'tail_02', 'tail_03'], carrySocket: 'CarrySocket' },
    morphs: { blink: ['Blink'], breath: 'Breath', lids: ['Quarter', 'Half', 'ThreeQuarter'] },
    actions: {
      idle: loop('idle', 4), walk: loop('walk', 1, 0.32), trot: loop('trot', 0.666667, 0.65), run: loop('run', 0.433333, 1.55),
      carry: loop('carry', 1, 0.32), sniff: loop('sniff', 3), eat: loop('eat', 2), play_bounce: loop('play_bounce', 0.8),
      sit: posture(['sit_down', 0.8], ['sit', 4], ['rise_sit', 0.5]),
      lie: posture(['lie_down', 1.2], ['rest', 4], ['rise', 0.6]),
      nap: posture(['curl_down', 1.6], ['curled_sleep', 5], ['curl_rise', 0.9]),
      belly_up: posture(['belly_up_wiggle', 1.6], ['belly_up_nap', 5], ['belly_up_rise', 1]),
      greet: once('paws_up', 1.2), pickup: once('pickup', 0.6), drop: once('drop', 0.6), shake_off: once('idle_shake', 1.2),
      look_around: once('idle_look', 3), blink: once('blink', 0.333333),
    },
  },
  {
    sha256: 'c8d21738623e24937a37819bf83aad715645010768123927cb005c94cdf3e175',
    bytes: 19005624,
    heightM: 0.375,
    visualYaw: -0.5352737379558496,
    bones: { root: 'root', neck: 'neck', head: 'head', jaw: 'jaw', earL: 'ear.L', earR: 'ear.R', tail: ['tail.base', 'tail.tip'], carrySocket: 'CarrySocket' },
    morphs: { blink: ['Blink'], breath: 'Breath', lids: ['LidQuarter', 'LidHalf', 'LidThreeQuarter'] },
    actions: {
      idle: loop('idle', 4), walk: loop('walk_regular', 0.366667, 0.42), trot: loop('trot', 0.3, 1), run: loop('run', 0.25, 1.8),
      carry: loop('carry', 0.266667, 1.2), sniff: loop('sniff', 3), eat: loop('eat', 2), chew: loop('chew', 1.2),
      sit: posture(['sit_down', 1.2], ['sit', 4], ['rise_sit', 1]),
      lie: posture(['settle', 1.5], ['rest', 4], ['rise', 1]),
      greet: once('greet', 2), pickup: once('pickup', 0.6), drop: once('drop', 0.6), bark: once('bark', 0.8),
      look_around: once('attention', 2.4), blink: once('blink', 0.333333),
    },
  },
];

/**
 * The few Node APIs this test needs, typed here: src/ compiles with browser types only, so the
 * built-ins are imported dynamically (Vitest runs this file in Node).
 */
interface SourceModelFs {
  readonly readFile: (path: string) => Uint8Array;
  readonly readDir: (path: string) => string[];
  readonly size: (path: string) => number;
  readonly sha256: (data: Uint8Array) => string;
  readonly join: (...parts: string[]) => string;
}

interface NodeApis extends SourceModelFs {
  readonly env: Readonly<Record<string, string | undefined>>;
}

async function nodeApis(): Promise<NodeApis> {
  const load = (name: string): Promise<Record<string, (...args: never[]) => unknown>> => import(/* @vite-ignore */ name);
  const [fs, crypto, path] = await Promise.all([load('node:fs'), load('node:crypto'), load('node:path')]);
  const call = <T>(fn: (...args: never[]) => unknown, ...args: unknown[]): T => (fn as (...a: unknown[]) => T)(...args);
  return {
    readFile: (p) => call<Uint8Array>(fs.readFileSync, p),
    readDir: (p) => call<string[]>(fs.readdirSync, p),
    size: (p) => call<{ size: number }>(fs.statSync, p).size,
    sha256: (data) => call<{ update(d: Uint8Array): { digest(e: 'hex'): string } }>(crypto.createHash, 'sha256').update(data).digest('hex'),
    join: (...parts) => call<string>(path.join, ...parts),
    env: (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env,
  };
}

const node = await nodeApis();

/** Return only vetted bytes. Directory names and OS messages stay out of logs and test titles. */
function discoverSourceModels(configuredDir: string | undefined, fs: SourceModelFs) {
  const dir = configuredDir?.trim();
  const sources: { fixture: Fixture; bytes: Uint8Array }[] = [];
  let unreadable = 0;
  if (!dir) return { sources, unreadable };
  let entries: string[];
  try {
    entries = fs.readDir(dir);
  } catch {
    return { sources, unreadable: 1 };
  }

  for (const name of entries) {
    if (!name.toLowerCase().endsWith('.glb')) continue;
    const file = fs.join(dir, name);
    try {
      const size = fs.size(file);
      const possible = FIXTURES.filter((f) => f.bytes === size && !sources.some((s) => s.fixture === f));
      if (!possible.length) continue;
      const bytes = fs.readFile(file);
      const hash = fs.sha256(bytes);
      const fixture = possible.find((f) => f.sha256 === hash);
      if (fixture) sources.push({ fixture, bytes });
    } catch {
      unreadable++;
    }
  }
  return { sources, unreadable };
}

const clipsOf = (binding: ActionBinding): string[] =>
  binding.kind === 'posture' ? [binding.enter.clip, binding.hold.clip, binding.exit.clip] : [binding.clip.clip];

function packFor(fixture: Fixture, index: number): DogPack {
  const moods = Object.fromEntries(MOOD_IDS.map((mood) => [mood, {} as MoodPose])) as DogPack['moods'];
  return {
    id: `fixture-${index}`,
    name: 'Fixture',
    gentle: true,
    model: { url: '', sha256: fixture.sha256, bytes: fixture.bytes, triangles: 0, visualYaw: fixture.visualYaw, heightM: fixture.heightM, rig: 'meshy-quadruped-v1' },
    bones: fixture.bones,
    morphs: fixture.morphs,
    actions: fixture.actions,
    moods,
    outfits: [],
    defaultOutfit: 'none',
    personality: { sociability: 0.5, playfulness: 0.5, learnRate: 0.5, focus: 0.5, foodDrive: 0.5, energy: 0.5, boldness: 0.5, pickiness: 0.5, crowdTolerance: 0.5 },
    wantRates: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 },
    preferences: { favouriteFood: 'kibble', ordinaryFood: 'kibble', favouriteToy: 'ball', napSpot: 'bed-1', sunbeamLover: false },
    sounds: {},
    walkSpeed: 0.3,
    radius: 0.2,
    body: { rearM: 0.2, halfWidthM: 0.1 },
  };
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

const { sources, unreadable } = discoverSourceModels(node.env.NINCHENDOGS_SOURCE_MODELS, node);
if (unreadable) console.warn(`Check NINCHENDOGS_SOURCE_MODELS. Unreadable paths skipped: ${unreadable}.`);
const shadows = { add: () => undefined, remove: () => undefined };

describe('source model discovery', () => {
  it('reads no files unless a source directory was chosen', () => {
    let reads = 0;
    const fs = { ...node, readDir: () => { reads++; return []; } };
    expect(discoverSourceModels(undefined, fs)).toEqual({ sources: [], unreadable: 0 });
    expect(discoverSourceModels('   ', fs)).toEqual({ sources: [], unreadable: 0 });
    expect(reads).toBe(0);
  });

  it('reports an unreadable directory without sharing paths', () => {
    const fs = { ...node, readDir: () => { throw new Error('EACCES'); } };
    expect(discoverSourceModels('models', fs)).toEqual({ sources: [], unreadable: 1 });
  });

  it('skips unreadable files and other content, keeping only the matching bytes', () => {
    const fixture = FIXTURES[0]!;
    const fs = {
      ...node,
      readDir: () => ['blocked-stat.glb', 'blocked-read.glb', 'other.glb', 'good.glb', 'notes.txt'],
      size: (file: string) => {
        if (file.endsWith('blocked-stat.glb')) throw new Error('EACCES');
        return fixture.bytes;
      },
      readFile: (file: string) => {
        if (file.endsWith('blocked-read.glb')) throw new Error('EACCES');
        return new Uint8Array([Number(file.endsWith('good.glb'))]);
      },
      sha256: (data: Uint8Array) => data[0] === 1 ? fixture.sha256 : 'other',
    };
    expect(discoverSourceModels('models', fs)).toEqual({
      sources: [{ fixture, bytes: new Uint8Array([1]) }], unreadable: 2,
    });
  });
});

describe.skipIf(sources.length === 0)('source dog models in the engine', () => {
  let engine: NullEngine | null = null;
  let actor: DogActor | null = null;
  afterEach(() => {
    actor?.dispose();
    actor = null;
    engine?.dispose();
    engine = null;
  });

  const setup = async (bytes: Uint8Array, fixture: Fixture, index: number): Promise<{ scene: Scene; pack: DogPack; actor: DogActor }> => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const pack = packFor(fixture, index);
    actor = await createDogActor(scene, pack, new Uint8Array(bytes), { shadows, signal: new AbortController().signal });
    return { scene, pack, actor };
  };

  it.each(sources.map((s, i) => [i, s] as const))('model %i has every clip its binding table names', async (_, { fixture, bytes }) => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const container = await loadModelContainer(scene, new Uint8Array(bytes), new AbortController().signal);
    const names = new Set(container.animationGroups.map((g) => g.name));
    const named = Object.values(fixture.actions).flatMap((binding) => (binding ? clipsOf(binding) : []));
    expect(named.filter((clip) => !names.has(clip))).toEqual([]);
    container.dispose();
  });

  it.each(sources.map((s, i) => [i, s] as const))('model %i plays a posture hold exactly and stands on the floor', async (index, { fixture, bytes }) => {
    const { scene, pack, actor: dog } = await setup(bytes, fixture, index);
    const sit = state(pack.id, { action: 'sit', actionStartedAt: 0, posturePhase: 'hold', posture: 'sit' });
    for (let i = 0; i <= 30; i++) dog.update(frame(sit, 1 + i / 60, 1 / 60, 1 / 60));
    const neck = scene.getTransformNodeByName(fixture.bones.neck);
    const hold = fixture.actions.sit?.kind === 'posture' ? fixture.actions.sit.hold.clip : '';
    const group = scene.animationGroups.find((g) => g.name === hold);
    const track = group?.targetedAnimations.find((t) => t.target === neck && t.animation.targetProperty === 'rotationQuaternion')?.animation as Animation;
    const expected = track.evaluate((group?.from ?? 0) + 1.5 * track.framePerSecond) as Quaternion;
    expect(Math.abs(Quaternion.Dot(expected, neck?.rotationQuaternion as Quaternion))).toBeGreaterThan(0.99999);

    const idle = state(pack.id);
    dog.update(frame(idle, 0, 0, 1));
    dog.update(frame(idle, 0, 0, 1));
    let lowest = Infinity;
    for (const mesh of dog.meshes) {
      if (!mesh.isEnabled(false)) continue;
      mesh.skeleton?.prepare(true);
      mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: false });
      mesh.computeWorldMatrix(true);
      lowest = Math.min(lowest, mesh.getBoundingInfo().boundingBox.minimumWorld.y);
    }
    expect(Math.abs(lowest)).toBeLessThan(0.01);
  });

  it.each(sources.map((s, i) => [i, s] as const))('model %i keeps breathing and blinking while paused under reduced motion', async (index, { fixture, bytes }) => {
    const { scene, pack, actor: dog } = await setup(bytes, fixture, index);
    const targets = (name: string | undefined): MorphTarget[] =>
      scene.morphTargetManagers.flatMap((m) => Array.from({ length: m.numTargets }, (_, i) => m.getTarget(i))).filter((t) => t.name === name);
    const breath = targets(fixture.morphs.breath);
    const blink = targets(fixture.morphs.blink?.[0]);
    expect(breath.length).toBeGreaterThan(0);
    expect(blink.length).toBeGreaterThan(0);
    const still = state(pack.id, { action: 'lie', posturePhase: 'hold', posture: 'lie' });
    const breaths: number[] = [];
    let blinked = 0;
    for (let i = 0; i < 12 * 60; i++) {
      dog.update(frame(still, 5, 0, 1 / 60, true));
      breaths.push(breath[0].influence);
      blinked = Math.max(blinked, blink[0].influence);
    }
    expect(Math.max(...breaths) - Math.min(...breaths)).toBeGreaterThan(0.1);
    expect(blinked).toBeGreaterThan(0.9);
  });

  it.each(sources.map((s, i) => [i, s] as const))('model %i can be petted on the head, chin and back', async (index, { fixture, bytes }) => {
    const { scene, pack, actor: dog } = await setup(bytes, fixture, index);
    dog.update(frame(state(pack.id), 0, 0, 1 / 60));
    const at = (name: string | undefined): Vector3 => {
      const node = scene.getTransformNodeByName(name ?? '');
      node?.computeWorldMatrix(true);
      return node?.getAbsolutePosition().clone() ?? Vector3.Zero();
    };
    const head = at(fixture.bones.head);
    const snout = at(fixture.bones.carrySocket);
    const center = Vector3.Lerp(head, snout, 0.4);
    const radius = Math.max(0.05, 0.8 * Vector3.Distance(head, snout));
    const fromFront = (y: number) => ({ origin: { x: center.x, y, z: 3 }, direction: { x: 0, y: 0, z: -1 } });
    expect(dog.hit(fromFront(center.y + radius * 0.5), 0)?.region).toBe('head');
    expect(dog.hit(fromFront(center.y - radius * 0.6), 0)?.region).toBe('chin');
    const neck = at(fixture.bones.neck);
    const tail = at(fixture.bones.tail?.[0]);
    const middle = Vector3.Lerp(neck, tail, 0.5);
    expect(dog.hit({ origin: { x: middle.x, y: 3, z: middle.z }, direction: { x: 0, y: -1, z: 0 } }, 0)?.region).toBe('back');
    expect(dog.hit({ origin: { x: 2, y: 3, z: 2 }, direction: { x: 0, y: -1, z: 0 } }, 0)).toBeNull();
  });
});
