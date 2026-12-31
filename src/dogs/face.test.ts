/**
 * How every shipped dog carries its face, as drawn from the home camera: each pack's own model built
 * through the engine in a NullEngine, driven by the sim (or by a held pose), with its gaze aimed by the
 * game's own gameView lookTargetFor, and measured in the far framing and the follow framing on a
 * portrait phone. (The audits below were read in the Wide framing before gate G2 was decided; since
 * 2026-12-17 only the follow camera remains, and the far end of its framings stands in for Wide here.)
 *
 * The frame audits found a face pitched 7 to 16 degrees below level while a dog looked at something on
 * the floor, deepest as it sat or rose from a sit. From the high home camera the brow then covers the
 * top of the eyes, so they read hooded, looking up from under the brow: a head carried low (the
 * portrayal checklist, 8.2 and 8.3), with every lid shape open. A begging dog faced the player's place
 * just ahead of it, so its head sat at the edge of its sideways turn and at the top of its upward
 * reach; and rising from a beg after a toss, the head dropped about 20 degrees in 0.4 s as it turned away.
 *
 * The measure is the face's pitch against the line from its head to the camera: how far below that
 * line the face points. The audits put the read here:
 * - about 8 degrees below (begging, follow framing): open, attentive eyes;
 * - about 18 to 19 degrees below (begging, wide framing, with a wider reach up): open;
 * - 27 to 31 degrees below (a floor gaze or the rise under the follow camera; begging under the wide
 *   camera with the ordinary reach): hooded.
 * So the face stays at most BELOW_CAMERA_MAX (20 degrees) below that line. Where the camera stands
 * so high that a face could only meet that by tipping its nose up past its reach (the wide framing on
 * a portrait phone stands 36 to 44 degrees above a dog's head), the face goes as far up as its reach
 * allows instead: the ordinary 12 degrees, or 24 while it looks at the player. And whatever the
 * camera, a face in a head-up clip never points more than LEVEL_MIN (3 degrees) below level, facing
 * any way: no head carried low in silhouette either. A clip's own quicker motion (a gait's nod, a
 * breath) may carry the face up to DIP either side of these, never further, and the face's level over
 * two seconds keeps within them; nor does the lift push the face above its reach.
 *
 * These numbers are this test's own contract (the engine's constants live in engine/faceLevel.ts); a
 * frame counts only once the face has been turned within TOWARD of the camera across the floor for a
 * quarter second (the lift raises a face gently) in a clip that carries the head up (the engine's
 * FACE_UP_ACTIONS). Clips that lower the head on purpose
 * (eating, drinking, sniffing, picking up, lying down) keep their own motion, measured against the same
 * dog drawn with the gaze as it was before G8 round 2 (the actor's faceLevel option set to false).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDogActor, type DogActor } from '../engine/dogActor';
import { FACE_UP_ACTIONS } from '../engine/faceLevel';
import { EYE_SHARE, lookTargetFor } from '../engine/gameView';
import { yawForHeading } from '../engine/interpolate';
import { measureFaceForward } from '../engine/look';
import { freshPosition, freshWorldMatrix } from '../engine/nodes';
import { fitFarFraming, fitNearFraming, followFraming, framingFit, type CameraFit } from '../scenes/home/camera';
import { HOME, perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { isWiderRoom } from '../scenes/home/roomSize';
import { startBeg } from '../sim/habits';
import { headingTo } from '../sim/math';
import { startPlayer, viewerPoint } from '../sim/plan';
import type { Routine, SimDog } from '../sim/state';
import { fakeContext } from '../sim/testing';
import type { DogState, Intent, Vec2, World } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import { DOG_PACKS } from './registry';
import { activeHabit, type ActionId, type DogPack } from './types';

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

const DEG = Math.PI / 180;
/** A portrait phone (the audits recorded at 786 by 1704 CSS px). */
const ASPECT = 786 / 1704;
const DT = 1 / 60;
/** The most the face may point below the line from its head to the camera. */
const BELOW_CAMERA_MAX = 20 * DEG;
/** The lowest a face in a head-up clip may point, below level, whatever the camera. */
const LEVEL_MIN = -3 * DEG;
/** How far up from level a face can reach: ordinarily, and while it looks at the player. */
const REACH_UP = 12 * DEG;
const REACH_UP_AT_PLAYER = 24 * DEG;
/** Turned this close to the camera across the floor, the face counts as toward it. */
const TOWARD = 60 * DEG;
/** Measuring slack: a frame's lag in the easing, and rounding. */
const SLACK = 1 * DEG;
/** The most a clip's own quicker motion may carry the face either side of those limits. */
const DIP = 3 * DEG;
/** Frames a face must have been turned toward the camera, in a head-up clip, before it counts (a quarter second). */
const SETTLE_FRAMES = 15;
/** The most a clip's quicker motion may carry a lifted face above the floor. */
const OVER = 1 * DEG;
/** The level of the face: its pitch averaged over this long (longer than a clip's idle sway). */
const LEVEL_WINDOW_S = 2;
/** The quickest the floor's lift may raise a face beyond what its clip does. */
const RAISE_PER_S = 90 * DEG;

const shadows = { add: () => undefined, remove: () => undefined };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The two framings: the far end of the follow camera, and follow on the given dogs (as the game's follow camera aims). */
function framings(subjects: readonly { readonly pos: Vec2; readonly pack: DogPack }[], layout: HomeLayout = HOME): Record<'far' | 'follow', CameraFit> {
  const near = fitNearFraming(ASPECT, layout), far = fitFarFraming(ASPECT, layout);
  const aim = followFraming(near, far, ASPECT, layout, subjects.map(({ pos, pack }) => ({ x: pos.x, z: pos.z, y: perchHeightAt(layout, pos), height: pack.model.heightM })));
  return { far, follow: framingFit(near, far, aim) };
}

interface Sample {
  readonly t: number;
  readonly state: DogState;
  readonly target: Vector3 | null;
  readonly eyeHeight: number | null;
  readonly atPlayer: boolean;
  readonly pitch: number;
  readonly lift: number;
  /** How far below the line to the camera the face points. */
  readonly below: number;
  /** The camera's height above level, seen from the head. */
  readonly cameraUp: number;
  /** The face's angle from the camera across the floor. */
  readonly across: number;
  /** The face's bearing across the floor against the bearing to what it looks at (null: nothing). */
  readonly offAim: number | null;
  readonly headUp: boolean;
  /** The face as drawn (a unit vector, world), and whether a blink is under way (the actor's dev probe). */
  readonly face: Vector3;
  readonly blinking: boolean;
  /** How long the eyes had been open, and the longest they ever stay open (vitals openMaxSeconds). */
  readonly eyesOpen: { readonly seconds: number; readonly most: number; readonly unsettled: boolean } | null;
}

/** A face in a head-up clip this far below level is in a dip (a trot's small bob stays above it), for these checks (fixed here). */
const DIP_RAD = -9 * DEG;

/** A head turning on its body faster than this counts as turning, for these checks (fixed here, whatever the actor's own threshold). */
const TURNING_ON_BODY_RAD_S = 1.2;

/** How fast the face turned on the body between two samples (the body's own turn taken out): radians a second. */
function turnOnBody(s: Sample, prev: Sample): number {
  const before = Vector3.TransformNormal(prev.face, Matrix.RotationY(yawForHeading(s.state.heading) - yawForHeading(prev.state.heading)));
  return Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(s.face, before)))) / DT;
}

interface Rig {
  readonly actor: DogActor;
  readonly head: TransformNode;
  readonly forwardInHead: Vector3;
}

/** Builds the dog and measures its face the way the gaze does (look.ts): bind-pose forward, carried by the head bone. */
async function buildRig(scene: Scene, pack: DogPack, faceLevel = true): Promise<Rig> {
  const actor = await createDogActor(scene, pack, await shippedModel(pack), { shadows, signal: new AbortController().signal, faceLevel });
  const byName = (name: string | undefined): TransformNode | null => (name ? scene.getTransformNodeByName(name) ?? (scene.getMeshByName(name) as TransformNode | null) : null);
  const head = byName(pack.bones.head) as TransformNode;
  const visual = scene.getTransformNodeByName(`dog ${pack.id} model`) as TransformNode;
  const snout = byName(pack.bones.carrySocket) ?? byName(pack.bones.jaw);
  const forwardWorld = Vector3.TransformNormal(measureFaceForward(visual, head, snout), freshWorldMatrix(visual));
  const forwardInHead = Vector3.TransformNormal(forwardWorld, Matrix.Invert(freshWorldMatrix(head))).normalize();
  return { actor, head, forwardInHead };
}

type Frame = { readonly state: DogState; readonly toys: World['toys']; readonly t: number };

/** Plays `frames` (one per sim step) through the actor with the game's gaze, and measures every frame. */
function play(rig: Rig, pack: DogPack, camera: CameraFit, frames: readonly Frame[], layout: HomeLayout = HOME): Sample[] {
  const eye = new Vector3(camera.position.x, camera.position.y, camera.position.z);
  rig.actor.hide();
  return frames.map(({ state, toys, t }) => {
    const pose = { x: state.pos.x, z: state.pos.z, heading: state.heading, speed: state.speed };
    const elevation = perchHeightAt(layout, state.pos);
    const standingEye = elevation + EYE_SHARE * pack.model.heightM;
    const lookTarget = lookTargetFor(state, pose, eye, toys, t, standingEye, rig.actor.eyeHeight, layout);
    rig.actor.update({
      pose, state, simTime: t, simDt: DT, wallDt: DT, reducedMotion: false,
      lookTarget, hand: null, elevation, camera: eye, widerRoom: isWiderRoom(layout),
    });
    // The face as the gaze measures it (the actor's own readout; a reading of the bones where it has none).
    const drawn = rig.actor.debug.face();
    const head = drawn?.headAt ?? freshPosition(rig.head);
    const face = drawn?.face ?? Vector3.TransformNormal(rig.forwardInHead, freshWorldMatrix(rig.head)).normalize();
    const pitch = Math.asin(Math.max(-1, Math.min(1, face.y)));
    const cameraUp = Math.atan2(eye.y - head.y, Math.hypot(eye.x - head.x, eye.z - head.z));
    const facing = Math.atan2(face.x, face.z);
    const across = Math.abs(wrap(Math.atan2(eye.x - head.x, eye.z - head.z) - facing));
    const offAim = lookTarget ? Math.abs(wrap(Math.atan2(lookTarget.x - head.x, lookTarget.z - head.z) - facing)) : null;
    const atPlayer = !!lookTarget && Vector3.DistanceSquared(lookTarget, eye) < 1e-8;
    const probe = rig.actor.debug.probe();
    const blinking = (probe?.blink ?? null) !== null;
    return {
      t, state, target: lookTarget, eyeHeight: probe?.eyeHeight ?? null, atPlayer, pitch, below: cameraUp - pitch, cameraUp, across, offAim, headUp: FACE_UP_ACTIONS.has(state.action),
      lift: probe?.gaze.lift ?? NaN,
      face: face.clone(), blinking, eyesOpen: probe?.eyesOpen ?? null,
    };
  });
}

/** How far a face may point below the camera line here: the limit, or as near as its reach up allows. */
const allowedBelow = (s: Sample): number => Math.max(BELOW_CAMERA_MAX, s.cameraUp - (s.atPlayer ? REACH_UP_AT_PLAYER : REACH_UP));

interface Read {
  readonly frames: number;
  /** The most the face pointed below the camera line, and by how much it passed its allowance. */
  readonly worstBelow: number;
  readonly over: number;
  /** The same for the face's level (its pitch averaged over LEVEL_WINDOW_S). */
  readonly levelOver: number;
  /** The lowest pitch in a head-up clip, facing any way, and the lowest level. */
  readonly lowest: number;
  readonly lowestLevel: number;
  /** The highest the face pointed in a head-up clip. */
  readonly highest: number;
}

function read(samples: readonly Sample[], from = 0): Read {
  let frames = 0, worstBelow = -Infinity, over = -Infinity, levelOver = -Infinity, lowest = Infinity, lowestLevel = Infinity, highest = -Infinity;
  const span = Math.round(LEVEL_WINDOW_S / DT);
  for (let i = from; i < samples.length; i++) {
    const s = samples[i]!;
    if (!s.headUp) continue;
    lowest = Math.min(lowest, s.pitch);
    highest = Math.max(highest, s.pitch);
    // The level: this frame and the LEVEL_WINDOW_S before it, all in head-up clips.
    const window = samples.slice(Math.max(0, i - span + 1), i + 1);
    const whole = window.length === span && window.every((w) => w.headUp);
    const level = whole ? window.reduce((sum, w) => sum + w.pitch, 0) / span : null;
    if (level !== null) lowestLevel = Math.min(lowestLevel, level);
    // Toward the camera, and long enough for the lift to have raised the face (it rises gently).
    const recent = samples.slice(Math.max(0, i - SETTLE_FRAMES), i + 1);
    if (recent.length <= SETTLE_FRAMES || recent.some((w) => !w.headUp || w.across > TOWARD)) continue;
    frames++;
    worstBelow = Math.max(worstBelow, s.below);
    over = Math.max(over, s.below - allowedBelow(s));
    if (level !== null && window.every((w) => w.across <= TOWARD)) {
      const levelBelow = window.reduce((sum, w) => sum + w.below - allowedBelow(w), 0) / span;
      levelOver = Math.max(levelOver, levelBelow);
    }
  }
  return { frames, worstBelow, over, levelOver, lowest, lowestLevel, highest };
}

const deg = (r: number): string => (r / DEG).toFixed(1);
const report = (name: string, r: Read): void =>
  console.info(`${name}: ${r.frames} frames toward the camera, face at most ${deg(r.worstBelow)} degrees below the camera line (${deg(r.over)} past its allowance, its level ${deg(r.levelOver)}), lowest ${deg(r.lowest)} degrees (level ${deg(r.lowestLevel)}), highest ${deg(r.highest)}`);

/**
 * The face's limits. `ceiling`: the most the face may point up, its reach (the lift never raises it
 * beyond); by default the reach while it looks at the player, which a look elsewhere eases down from.
 */
function expectLevel(name: string, r: Read, minFrames = 30, ceiling = REACH_UP_AT_PLAYER): void {
  report(name, r);
  expect(r.frames, 'frames with the face toward the camera').toBeGreaterThanOrEqual(minFrames);
  expect(r.over, 'face below the line to the camera, past its allowance (degrees)').toBeLessThanOrEqual(DIP + SLACK);
  if (Number.isFinite(r.levelOver)) expect(r.levelOver, 'the face\'s level below the line to the camera, past its allowance').toBeLessThanOrEqual(SLACK);
  expect(r.lowest, 'lowest face pitch in a head-up clip').toBeGreaterThanOrEqual(LEVEL_MIN - DIP - SLACK);
  if (Number.isFinite(r.lowestLevel)) expect(r.lowestLevel, 'lowest level of the face in a head-up clip').toBeGreaterThanOrEqual(LEVEL_MIN - SLACK);
  expect(r.highest, 'the face pointing up past its reach (and its clip\'s quicker motion)').toBeLessThanOrEqual(ceiling + DIP + SLACK);
}

/** A held pose for `seconds` (one sim step a frame). */
function hold(state: DogState, seconds: number, toys: World['toys'] = {}, t0 = 10): Frame[] {
  return Array.from({ length: Math.round(seconds / DT) }, (_, i) => ({ state, toys, t: t0 + i * DT }));
}

/** Every dog at home given `routine` from the start; the sim steps for `seconds`. */
function routineWorld(routine: () => Routine, seconds: number, ctx = fakeContext(DOG_PACKS)): { readonly ctx: ReturnType<typeof fakeContext>; readonly steps: World[] } {
  let w = createWorld(ctx, { seed: 3, roster: DOG_PACKS.map((p) => p.id) });
  const dogs: Record<string, SimDog> = {};
  DOG_PACKS.forEach((p, i) => {
    const dog = w.dogs[p.id] as SimDog;
    dogs[p.id] = { ...dog, pos: { x: (i - (DOG_PACKS.length - 1) / 2) * 0.6, z: 0.1 }, mind: { ...dog.mind, routine: routine() } };
  });
  w = { ...w, dogs };
  const steps: World[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    w = stepWorld(w, [], ctx);
    steps.push(w);
  }
  return { ctx, steps };
}

/** Every dog at home begging at the player's feet, settled into its sit; the sim steps from the start. */
const beggingWorld = (ctx?: ReturnType<typeof fakeContext>): ReturnType<typeof routineWorld> => routineWorld(() => startBeg(0), 6, ctx);

const framesOf = (steps: readonly World[], pack: DogPack): Frame[] => steps.map((w) => ({ state: w.dogs[pack.id] as DogState, toys: w.toys, t: w.t }));
const range = (xs: readonly number[]): number => Math.max(...xs) - Math.min(...xs);

describe.each(DOG_PACKS.map((p, i) => [i + 1, p] as const))('pack %i, its face as drawn from the home camera', (_slot, pack) => {
  let engine: NullEngine;
  let rig: Rig;
  /** The same dog drawn with the gaze as it was (the actor's faceLevel option off), in its own scene. */
  let before: Rig;
  beforeAll(async () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    rig = await buildRig(scene, pack);
    const other = new Scene(engine);
    other.useRightHandedSystem = true;
    before = await buildRig(other, pack, false);
  }, 60_000);
  afterAll(() => {
    rig.actor.dispose();
    before.actor.dispose();
    engine.dispose();
  });

  // G20. Same seed and times as the room and picker comparison. Keep the
  // camera on the player's side and read the actual head as well as the root.
  for (const opening of ['quiet', 'greetings']) for (const entry of ['tap', 'key', 'focus alone'] as const) {
    it(`turns toward the player on a close visit by ${entry} with both dogs home, ${opening}`, () => {
      const ctx = fakeContext(DOG_PACKS, { features: { 'home.closeUp': 'close-up' } });
      const dog = pack.id;
      let w = createWorld(ctx, { roster: DOG_PACKS.map((p) => p.id), seed: 7 });
      const start = Math.round((entry === 'tap' ? 7.1 : 3.7) / DT);
      const lift = entry === 'key' ? start + 90 : start;
      const end = lift + Math.round(20 / DT);
      const steps: World[] = [];
      let away = 0, longest = 0;
      while (w.tick <= end + 3) {
        const intents: Intent[] = w.tick === 0 && opening === 'greetings'
          ? w.order.map((dog) => ({ kind: 'call', dog })) : [];
        if (w.tick === start) {
          intents.push({ kind: 'attend', dog });
          if (entry === 'tap') intents.push({ kind: 'tap-dog', dog });
        }
        if (entry === 'key' && (w.tick === start || w.tick === lift)) {
          intents.push({ kind: 'pet', dog, phase: w.tick === lift ? 'end' : 'start', region: 'back', strokeSpeed: 120 });
        }
        w = stepWorld(w, intents, ctx);
        const d = w.dogs[dog] as SimDog;
        if (w.t <= 9.2) steps.push(w);
        if (w.tick <= start || w.tick > end) continue;
        const off = Math.abs(wrap(headingTo(d.pos, viewerPoint(HOME)) - d.heading));
        away = off > 110 * DEG ? away + 1 : 0;
        longest = Math.max(longest, away);
        if (w.tick === end) expect(d.mind.routine.kind).toBe('attend');
      }
      const atNine = steps[9 * 60 - 1]!;
      const view = framings(DOG_PACKS.map((p) => ({ pos: atNine.dogs[p.id]!.pos, pack: p }))).follow;
      const nearNine = play(rig, pack, view, framesOf(steps, pack)).filter((s) => Math.abs(s.t - 9) <= 0.15);
      expect(nearNine.length).toBeGreaterThanOrEqual(17);
      expect(Math.max(...nearNine.map((s) => s.across))).toBeLessThan(TOWARD);
      expect(Math.max(...nearNine.map(({ state: d }) => Math.abs(wrap(headingTo(d.pos, viewerPoint(HOME)) - d.heading))))).toBeLessThan(TOWARD);
      expect(longest * DT).toBeLessThanOrEqual(3.5);
      expect((w.dogs[dog] as SimDog).mind.routine.kind).not.toBe('attend');
    }, 30_000);
  }

  // G20, in the same session as the Pet key comparison. Start with both
  // greetings, then check the drawn face for the entire stay after it turns.
  if (pack === DOG_PACKS[1]) {
    it('faces the player before, during and after the key stroke on a close visit', () => {
      const ctx = fakeContext(DOG_PACKS, { features: { 'home.closeUp': 'close-up' } });
      const roster = DOG_PACKS.map((p) => p.id), dog = pack.id;
      let w = createWorld(ctx, { roster, seed: 80 });
      const entry = Math.round(62.25 / DT), down = Math.round(63.75 / DT);
      const lift = Math.round(65.25 / DT), end = lift + Math.round(20 / DT);
      const steps: World[] = [];
      while (w.tick <= end + 3) {
        const inputs: Intent[] = w.tick === 0 ? roster.map((dog) => ({ kind: 'call', dog })) : [];
        if (w.tick === entry) inputs.push({ kind: 'attend', dog });
        if (w.tick === down || w.tick === lift) {
          inputs.push({ kind: 'pet', dog, phase: w.tick === lift ? 'end' : 'start', region: 'back', strokeSpeed: 120 });
        }
        w = stepWorld(w, inputs, ctx);
        if (w.tick > entry - 60 && w.tick <= end) steps.push(w);
      }
      const view = framings(DOG_PACKS.map((p) => ({ pos: steps[0]!.dogs[p.id]!.pos, pack: p }))).follow;
      const held = play(rig, pack, view, framesOf(steps, pack)).filter((s) => s.t >= 63.4);
      const stroke = held.filter((s) => s.state.petting);
      expect(stroke).toHaveLength(lift - down);
      expect(stroke.every((s) => s.atPlayer)).toBe(true);
      expect(held).toHaveLength(end - Math.round(63.4 / DT) + 1);
      expect(Math.max(...held.map((s) => s.across))).toBeLessThan(TOWARD);
      expect((steps.at(-1)!.dogs[dog] as SimDog).mind.routine.kind).toBe('attend');
      expect((w.dogs[dog] as SimDog).mind.routine.kind).not.toBe('attend');
    }, 30_000);
  }

  const begging = beggingWorld();
  const sat = begging.steps.filter((w) => {
    const d = w.dogs[pack.id] as DogState;
    return d.posture === 'sit' && d.posturePhase === 'hold' && d.lookAt === 'player';
  });
  const seated = sat[sat.length - 1]?.dogs[pack.id] as DogState | undefined;
  const subjectsFor = (visit: ReturnType<typeof beggingWorld>) => DOG_PACKS.map((p) => ({
    pos: (visit.steps[visit.steps.length - 1]!.dogs[p.id] as DogState).pos, pack: p,
  }));
  const subjects = subjectsFor(begging);
  const called = routineWorld(() => startPlayer(0, true), 12);

  /** At the player's feet, looking up at them: the body and the face both turned to the camera. */
  const expectAtFeet = (name: string, camera: CameraFit, samples: readonly Sample[], from = 30): void => {
    const twist = Math.max(...samples.map((s) => s.across));
    const body = Math.max(...samples.map((s) => Math.abs(wrap(Math.atan2(camera.position.x - s.state.pos.x, camera.position.z - s.state.pos.z) - s.state.heading))));
    console.info(`${name}: body at most ${deg(body)} and face at most ${deg(twist)} degrees from the camera`);
    expectLevel(name, read(samples, from), Math.min(30, samples.length - from - SETTLE_FRAMES));
    expect(body, 'body turned from the camera').toBeLessThan(15 * DEG);
    expect(twist, 'face turned from the camera').toBeLessThan(15 * DEG);
  };

  const LANDINGS: Record<string, Vec2> = { 'to the left': { x: -1.0, z: -0.2 }, 'to the right': { x: 1.1, z: -0.45 }, behind: { x: 0.2, z: -1.0 } };
  // Use the same tosses, motion checks and two-second level for every plan.
  function risingAfterToss(start: ReturnType<typeof beggingWorld>, framing: string, camera: CameraFit): void {
    for (const [where, to] of Object.entries(LANDINGS)) {
      it(`rising from a beg to fetch a toy tossed ${where}: no quick drop of the head, no look back, and an open look where it goes (${framing})`, () => {
        const session = tossFromBeg(pack, start, to);
        expect(session, 'a toss this dog sets off after').not.toBeNull();
        if (!session) return;
        const samples = play(rig, pack, camera, framesOf(session.steps, pack), start.ctx.layout);
        const after = samples.slice(session.tossAt - 30);
        // How far the face drops within any 0.4 s while it rises and sets off (head-up clips).
        let drop = 0;
        for (let i = 0; i < after.length; i++) {
          for (let j = i + 1; j < after.length && after[j]!.t - after[i]!.t <= 0.4; j++) {
            if (after[i]!.headUp && after[j]!.headUp) drop = Math.max(drop, after[i]!.pitch - after[j]!.pitch);
          }
        }
        // On its way, it never looks back at the player over its shoulder (the camera well behind where it heads).
        const lookingBack = after.filter((s) => s.atPlayer && (s.state.speed > 0.05 || (s.state.action === 'sit' && s.state.posturePhase === 'exit')) &&
          Math.abs(wrap(Math.atan2(camera.position.x - s.state.pos.x, camera.position.z - s.state.pos.z) - s.state.heading)) > 60 * DEG).length;
        console.info(`rising after a toss ${where} (${framing}): the face drops at most ${deg(drop)} degrees in 0.4 s; ${lookingBack} frames looking back`);
        const rising = after.filter((s) => s.state.posture !== 'stand' || s.state.speed > 0.05);
        const level = read(rising.length > 40 ? rising : after);
        expect(Number.isFinite(level.lowestLevel), 'a full two seconds with the head up').toBe(true);
        expectLevel(`rising after a toss ${where} (${framing})`, level);
        const raise = Math.max(...after.slice(1).map((s, i) => s.lift - after[i]!.lift));
        expect(raise, 'most lift added in one step').toBeLessThanOrEqual(RAISE_PER_S * DT + 1e-6);
        expect(drop, 'the most the face drops in 0.4 s as it rises').toBeLessThanOrEqual(12 * DEG);
        expect(lookingBack, 'frames looking back at the player on its way').toBe(0);
      });
    }
  }

  for (const [framing, camera] of Object.entries(framings(subjects))) {
    it(`begging, sitting at the player's feet: faces the viewer with an open, level look (${framing})`, () => {
      expect(sat.length, 'seconds sitting and begging').toBeGreaterThan(60);
      const samples = play(rig, pack, camera, framesOf(begging.steps, pack));
      expectAtFeet(`begging sit (${framing})`, camera, samples.filter((s) => s.state.posture === 'sit' && s.state.posturePhase === 'hold' && s.state.lookAt === 'player'));
    });

    it(`begging, standing at the player's feet: faces the viewer with an open, level look (${framing})`, () => {
      expect(seated).toBeDefined();
      if (!seated) return;
      const standing: DogState = { ...seated, posture: 'stand', action: 'idle', posturePhase: null, actionStartedAt: 0 };
      expectAtFeet(`begging stand (${framing})`, camera, play(rig, pack, camera, hold(standing, 3)));
    });

    it(`called over, sitting with the player after the greeting: faces the viewer with an open, level look (${framing})`, () => {
      // (A dog that rests against the player, as on a lap, lies beside them instead.)
      if (activeHabit(pack, 'lap-rest')) return;
      const samples = play(rig, pack, camera, framesOf(called.steps, pack));
      const sitting = samples.filter((s) => s.state.posture === 'sit' && s.state.posturePhase === 'hold' && s.state.lookAt === 'player');
      expect(sitting.length, 'frames sitting with the player').toBeGreaterThan(45);
      expectAtFeet(`called over (${framing})`, camera, sitting, 0);
    });

    it(`standing at rest, looking at nothing in particular: its head carried up (${framing})`, () => {
      expect(seated).toBeDefined();
      if (!seated) return;
      const resting: DogState = { ...seated, posture: 'stand', action: 'idle', posturePhase: null, actionStartedAt: 0, lookAt: null, heading: 0 };
      expectLevel(`standing at rest (${framing})`, read(play(rig, pack, camera, hold(resting, 4)), 45), 30, REACH_UP);
    });

    // A dog in the middle of the room facing the camera, looking at a toy on the floor.
    const AT: Vec2 = { x: 0.2, z: -0.2 };
    const TOYS: Record<string, Vec2> = {
      'near, in front': { x: 0.35, z: 0.15 },
      'far, in front': { x: -0.45, z: 0.85 },
      'near, behind': { x: 0.05, z: -0.6 },
      'far, behind': { x: -0.9, z: -1.1 },
    };
    const atRest = (posture: 'stand' | 'sit' | 'lie', lookAt: Vec2 | null): DogState => ({
      ...(begging.steps[0]!.dogs[pack.id] as DogState), pos: AT, heading: 0, speed: 0, lookAt, holding: null, petting: null,
      posture, action: posture === 'stand' ? 'idle' : posture, posturePhase: posture === 'stand' ? null : 'hold', actionStartedAt: 0,
    });
    for (const posture of ['stand', 'sit'] as const) for (const [where, toy] of Object.entries(TOYS)) {
      it(`looking at a toy on the floor, ${where}, ${posture === 'stand' ? 'standing' : 'sitting'}: an open look toward it (${framing})`, () => {
        const toys: World['toys'] = { ball: { pos: toy, heldBy: null, inFlight: null } };
        const samples = play(rig, pack, framings([{ pos: AT, pack }])[framing as 'far' | 'follow'], hold(atRest(posture, toy), 4, toys));
        const name = `toy ${where}, ${posture} (${framing})`;
        expectLevel(name, read(samples, 45), where.includes('behind') ? 0 : 30, REACH_UP);
        // Still clearly looking at it: the face turns to the toy across the floor (as far as its turn allows).
        const aim = Math.abs(wrap(Math.atan2(toy.x - AT.x, toy.z - AT.z)));
        const off = Math.max(...samples.slice(45).map((s) => s.offAim ?? Infinity));
        console.info(`${name}: face bearing at most ${deg(off)} degrees off the toy (toy ${deg(aim)} degrees off the body)`);
        expect(off).toBeLessThan(Math.max(0, aim - 60 * DEG) + 12 * DEG);
      });
    }

    it(`lying down and looking at a toy: lifts its head to look, never lower than level (${framing})`, () => {
      const toy = TOYS['far, in front']!;
      const toys: World['toys'] = { ball: { pos: toy, heldBy: null, inFlight: null } };
      const fit = framings([{ pos: AT, pack }])[framing as 'far' | 'follow'];
      const looking = play(rig, pack, fit, hold(atRest('lie', toy), 4, toys)).slice(45).map((s) => s.pitch);
      const span = Math.round(LEVEL_WINDOW_S / DT);
      const levels = looking.slice(span - 1).map((_p, i) => looking.slice(i, i + span).reduce((a, b) => a + b, 0) / span);
      const lowest = Math.min(...looking), lowestLevel = Math.min(...levels);
      console.info(`lying, looking at a toy (${framing}): lowest ${deg(lowest)} degrees, its level ${deg(lowestLevel)}`);
      expect(lowestLevel).toBeGreaterThanOrEqual(LEVEL_MIN - SLACK);
      expect(lowest).toBeGreaterThanOrEqual(LEVEL_MIN - DIP - SLACK);
      // Looking at nothing, it rests its head as its clip does.
      const resting = play(rig, pack, fit, hold(atRest('lie', null), 1.5)).map((s) => s.pitch);
      const was = play(before, pack, fit, hold(atRest('lie', null), 1.5)).map((s) => s.pitch);
      expect(Math.max(...resting.map((p, i) => Math.abs(p - was[i]!)))).toBeLessThanOrEqual(0.5 * DEG);
    });

    it(`lying down, watches a nearby toy at eye level or below on the floor and the seat (${framing})`, () => {
      for (const pos of [AT, HOME.spots.sofa]) {
        const toy = { x: pos.x, z: pos.z + 0.55 };
        const surface = perchHeightAt(HOME, toy);
        expect(surface).toBe(perchHeightAt(HOME, pos));
        const toys: World['toys'] = { ball: { pos: toy, heldBy: null, inFlight: null } };
        const fit = framings([{ pos, pack }])[framing as 'far' | 'follow'];
        const lying: DogState = { ...atRest('lie', null), pos, lookAt: { toy: 'ball' } };
        const samples = play(rig, pack, fit, hold(lying, 3, toys));
        // Compare every aim after placement with the previous clip sample, before the gaze turns the head.
        const errors = samples.slice(1).map((s, i) => {
          const eye = samples[i]!.eyeHeight;
          if (eye === null || !s.target) throw new Error('Expected a placed gaze and a toy in sight');
          return Math.abs(s.target.y - Math.min(eye, surface + 0.2));
        });
        expect(Math.max(...errors)).toBeLessThan(1e-6);
        const lowest = Math.min(...samples.slice(45).map((s) => s.pitch));
        expect(lowest).toBeGreaterThanOrEqual(LEVEL_MIN - DIP - SLACK);
      }
    });

    risingAfterToss(begging, framing, camera);

    it(`rising from a beg after a toss: no blink starts while the head turns or its face is below level (${framing})`, () => {
      // The toss audit (2026-12-18): a blink held over from a turn of the gaze landed at the bottom of a
      // head drop, eyes closing on a head going down (vitals stepBlink, dogActor headUnsettled). Only once
      // the eyes have been open as long as they ever stay (vitals openMaxSeconds) does a blink come
      // whatever the head is doing: signs of life first.
      let starts = 0, onTurn = 0, low = 0, forced = 0;
      for (const to of Object.values(LANDINGS)) {
        const session = tossFromBeg(pack, begging, to);
        if (!session) continue;
        const samples = play(rig, pack, camera, framesOf(session.steps, pack));
        for (let i = Math.max(1, session.tossAt - 30); i < samples.length; i++) {
          const s = samples[i]!, prev = samples[i - 1]!;
          if (!s.blinking || prev.blinking || !s.headUp || !prev.headUp) continue;
          starts++;
          // How long the eyes had been open when this blink began.
          const open = s.eyesOpen;
          if (open && open.seconds >= open.most - 2 * DT) {
            forced++;
            continue;
          }
          if (turnOnBody(s, prev) > TURNING_ON_BODY_RAD_S) onTurn++;
          if (prev.pitch < DIP_RAD) low++;
        }
      }
      console.info(`rising after a toss (${framing}): ${starts} blinks begun in head-up clips (${forced} at the longest the eyes stay open), ${onTurn} on a turning head, ${low} below level`);
      expect(onTurn, 'blinks begun while the head turns').toBe(0);
      expect(low, 'blinks begun with the face below level').toBe(0);
    });

    it(`on its way after a toss: a blink waits while its head turns on its body, never just because its body turns (${framing})`, () => {
      // The review of the blink hold (2026-12-18): measured against the world, a dog trotting round a curve,
      // its head steady on its shoulders, counted as turning its head, and blinked only at the longest the
      // eyes ever stay open. A blink waits on the head, not on the body.
      let turningBody = 0, held = 0;
      for (const to of Object.values(LANDINGS)) {
        const session = tossFromBeg(pack, begging, to);
        if (!session) continue;
        const samples = play(rig, pack, camera, framesOf(session.steps, pack));
        for (let i = Math.max(2, session.tossAt); i < samples.length; i++) {
          const s = samples[i]!, prev = samples[i - 1]!;
          if (!s.eyesOpen || s.state.posture !== 'stand' || s.pitch < DIP_RAD) continue;
          const inWorld = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(s.face, prev.face)))) / DT;
          // The body turning under a head that stays still on it (the gaze steady on what it follows).
          if (inWorld < 1.0 || turnOnBody(s, prev) > 0.5 || turnOnBody(prev, samples[i - 2]!) > 0.5) continue;
          turningBody++;
          if (s.eyesOpen.unsettled) held++;
        }
      }
      console.info(`on its way after a toss (${framing}): a blink held back on ${held} of ${turningBody} frames with the body turning under a steady head`);
      expect(turningBody, 'frames with the body turning under a steady head').toBeGreaterThan(10);
      expect(held / turningBody, 'share of those frames holding a blink back').toBeLessThan(0.1);
    });

    it(`watching a toy in the air: follows it up, with an open look (${framing})`, () => {
      const session = tossFromBeg(pack, begging, { x: -0.3, z: -0.9 }) ?? tossFromBeg(pack, begging, { x: 0.9, z: -0.8 });
      expect(session).not.toBeNull();
      if (!session) return;
      const samples = play(rig, pack, camera, framesOf(session.steps, pack));
      const flying = samples.filter((_s, i) => i >= session.tossAt && Object.values(session.steps[i]!.toys).some((toy) => toy?.inFlight));
      expect(flying.length).toBeGreaterThan(20);
      expectLevel(`toy in the air (${framing})`, read(flying.length > 30 ? flying : samples.slice(session.tossAt)), 10);
      // It watches the toy itself: at the top of the arc its face points up toward it, above level.
      const top = Math.max(...flying.map((s) => s.pitch));
      const aimUp = Math.max(...flying.map((s) => (s.target ? s.target.y : 0)));
      console.info(`toy in the air (${framing}): face up to ${deg(top)} degrees, its target up to ${aimUp.toFixed(2)} m`);
      // (A look at a point on the floor aims 0.2 m up: well above that, it is the toy in the air.)
      expect(aimUp, 'the gaze follows the toy up into the air').toBeGreaterThan(0.35);
    });
  }

  // How the lift rides on the clip, measured against the gaze as it was, in the far framing.
  const far = framings(subjects).far;

  it('sitting at rest with nothing in particular to look at: looks out at the player, never left with its head low and turned aside', () => {
    // The calm audit (2026-12-18): a dog sitting at rest with no look of its own was left to its clip's head,
    // lowered and turned 35 to 40 degrees aside with its eyes cast down, which read as downcast (8.2, 8.3).
    expect(seated, 'a dog sitting').toBeDefined();
    if (!seated) return;
    const toward = Math.atan2(far.position.x - seated.pos.x, far.position.z - seated.pos.z);
    for (const turn of [0, 0.6, -0.6]) {
      const resting: DogState = { ...seated, heading: toward + turn, lookAt: null };
      const samples = play(rig, pack, far, hold(resting, 4)).slice(90);
      const aside = Math.max(...samples.map((s) => s.across));
      const lowest = Math.min(...samples.map((s) => s.pitch));
      console.info(`sitting at rest, turned ${deg(turn)} degrees from the camera: the face at most ${deg(aside)} degrees across from the camera, its pitch at least ${deg(lowest)} degrees`);
      expect(aside, `the face turned away from the camera (body turned ${deg(turn)})`).toBeLessThanOrEqual(15 * DEG);
      expect(lowest, `the face's lowest pitch (body turned ${deg(turn)})`).toBeGreaterThanOrEqual(LEVEL_MIN - SLACK);
    }
  });

  it('hoping for a taste, watching a toy come to rest toward the camera: never bows its head to it', () => {
    // The toss audit (2026-12-18): a dog standing hoping for a taste watched a toy slide to rest between it and
    // the camera, its head bowed to the toy and its eyes looking up from under its brow toward the viewer,
    // which read as pleading (the portrayal checklist, 8.3). A toy lying out is looked at as a spot on the
    // floor is, no higher than its eyes (gazeTarget lyingToyLook): the face stays up where it can be seen.
    expect(seated, 'a dog that has asked for a taste').toBeDefined();
    if (!seated) return;
    const toward = Math.atan2(far.position.x - seated.pos.x, far.position.z - seated.pos.z);
    for (const away of [0.4, 0.8]) {
      const toys: World['toys'] = { macaron: { pos: { x: seated.pos.x + Math.sin(toward) * away, z: seated.pos.z + Math.cos(toward) * away }, heldBy: null, inFlight: null } };
      for (const posture of ['stand', 'sit'] as const) {
        const watching: DogState = { ...seated, heading: toward, lookAt: { toy: 'macaron' }, posture, action: posture === 'sit' ? 'sit' : 'idle', posturePhase: posture === 'sit' ? 'hold' : null };
        const samples = play(rig, pack, far, hold(watching, 3, toys)).slice(60);
        const lowest = Math.min(...samples.map((s) => s.pitch));
        const aim = Math.min(...samples.map((s) => (s.target ? s.target.y : 1)));
        console.info(`${posture}, a toy at rest ${away} m toward the camera: the face at its lowest ${deg(lowest)} degrees, its aim ${aim.toFixed(2)} m up`);
        // The look aims no lower than a spot on the floor does, and the face never bows past a few degrees under level.
        expect(aim, `what it looks at (${posture}, ${away} m)`).toBeGreaterThan(0.1);
        expect(lowest, `the lowest the face points, watching the toy (${posture}, ${away} m)`).toBeGreaterThanOrEqual(LEVEL_MIN - DIP - SLACK);
      }
    }
  });
  const base = (): DogState => ({ ...(begging.steps[0]!.dogs[pack.id] as DogState), pos: { x: 0.2, z: -0.2 }, heading: 0, speed: 0, holding: null, petting: null, lookAt: null });
  const pose = (action: ActionId, extra: Partial<DogState> = {}): DogState => ({
    ...base(), action, posture: action === 'lie' ? 'lie' : action === 'sit' ? 'sit' : 'stand', posturePhase: action === 'lie' || action === 'sit' ? 'hold' : null, actionStartedAt: 10, ...extra,
  });
  const HEAD_DOWN: readonly ActionId[] = ['eat', 'drink', 'sniff', 'pickup', 'lie'];

  for (const action of HEAD_DOWN) {
    it(`${action}: a clip that lowers the head on purpose keeps its own motion, coming from standing and going back`, () => {
      if (!pack.actions[action] || FACE_UP_ACTIONS.has(action)) return;
      const bowl = action === 'eat' || action === 'drink';
      const frames = [...hold(pose('idle'), 1, {}, 10), ...hold(pose(action, { actionStartedAt: 11 }), 1.5, {}, 11)];
      const now = play(rig, pack, far, frames).map((s) => s.pitch);
      const was = play(before, pack, far, frames).map((s) => s.pitch);
      // Once the clip has taken over (a third of a second in), the face is where its clip puts it.
      const settled = Math.round(1.33 / DT);
      const apart = Math.max(...now.slice(settled).map((p, i) => Math.abs(p - was[settled + i]!)));
      console.info(`${action}${bowl ? ' (at a bowl)' : ''}: at most ${deg(apart)} degrees from the gaze as it was, once it plays`);
      expect(apart).toBeLessThanOrEqual(2 * DEG);
    });
  }

  it('coming up from the bowl: the head rises with its clip, then settles up gently, with no toss of the head', () => {
    const lowAction: ActionId = pack.actions.eat ? 'eat' : 'sniff';
    const frames = [...hold(pose(lowAction), 1.5, {}, 10), ...hold(pose('idle', { actionStartedAt: 11.5 }), 1.5, {}, 11.5)];
    const now = play(rig, pack, far, frames).map((s) => s.pitch);
    const was = play(before, pack, far, frames).map((s) => s.pitch);
    const from = Math.round(1.5 / DT);
    // What the lift adds beyond the clip's own rise grows no faster than RAISE_PER_S, over any tenth of a second.
    let fastest = 0;
    const span = Math.round(0.1 / DT);
    for (let i = from; i + span < now.length; i++) {
      fastest = Math.max(fastest, (now[i + span]! - was[i + span]!) - (now[i]! - was[i]!));
    }
    console.info(`after ${lowAction}: the lift adds at most ${deg(fastest)} degrees in 0.1 s; ${deg(now.at(-1)!)} degrees at the end (the clip alone ${deg(was.at(-1)!)})`);
    expect(fastest).toBeLessThanOrEqual(RAISE_PER_S * 0.1 + SLACK);
    expect(now.at(-1)!, 'settled up by the end').toBeGreaterThan(was.at(-1)!);
    expect(Math.max(...now.slice(from)), 'never tossed up past its reach').toBeLessThanOrEqual(REACH_UP + OVER + SLACK);
  });

  for (const action of ['idle', 'walk'] as const) {
    it(`${action === 'idle' ? 'standing at rest' : 'walking'}: the clip's own head motion still shows (far)`, () => {
      const moving = action === 'walk' ? { speed: pack.walkSpeed } : {};
      const frames = hold(pose(action, moving), 4, {}, 10);
      const now = play(rig, pack, far, frames).slice(60).map((s) => s.pitch);
      const was = play(before, pack, far, frames).slice(60).map((s) => s.pitch);
      console.info(`${action}: head pitch moves over ${deg(range(now))} degrees (the gaze as it was: ${deg(range(was))})`);
      expect(range(now)).toBeGreaterThanOrEqual(0.5 * range(was));
    });
  }

  it('with the switch set to the gaze as it was, the face is drawn as before (no floor)', () => {
    const toy = { x: 0.35, z: 0.15 };
    const toys: World['toys'] = { ball: { pos: toy, heldBy: null, inFlight: null } };
    const lowest = Math.min(...play(before, pack, far, hold(pose('idle', { lookAt: toy }), 2, toys)).slice(45).map((s) => s.pitch));
    console.info(`the gaze as it was, looking at a toy close in front: lowest ${deg(lowest)} degrees`);
    expect(lowest).toBeLessThan(LEVEL_MIN - DIP);
  });

  const wider = beggingWorld(fakeContext(DOG_PACKS, { features: { 'home.room': 'wider', 'play.tossFeel': 'steady' } }));
  const follow = framings(subjectsFor(wider), wider.ctx.layout).follow;
  risingAfterToss(wider, 'follow in the wider room with steady timing', follow);
});

/** The begging session from its sit, then a toss this dog sets off after: every step to 3 s later. */
function tossFromBeg(pack: DogPack, begging: ReturnType<typeof beggingWorld>, to: Vec2): { readonly steps: World[]; readonly tossAt: number } | null {
  const sitting = begging.steps.findIndex((w) => {
    const d = w.dogs[pack.id] as DogState;
    return d.posture === 'sit' && d.posturePhase === 'hold';
  });
  if (sitting < 0) return null;
  for (const toy of ['ball', 'rope', 'macaron', 'purple-chicken'] as const) for (let wait = 60; wait <= 120; wait += 20) {
    const start = sitting + wait;
    let w = begging.steps[Math.min(start, begging.steps.length - 1)]!;
    if (w.toys[toy]?.heldBy) continue;
    // A fresh stream per try, so some try sends this dog.
    w = { ...w, dogs: Object.fromEntries(Object.entries(w.dogs).map(([id, d]) => [id, { ...(d as SimDog), rng: ((d as SimDog).rng + wait * 7919 + toy.length) >>> 0 }])) };
    const steps = begging.steps.slice(Math.max(0, start - 60), start + 1);
    const tossAt = steps.length;
    // Thrown as the game throws it: judged in the player's view (sim/tossPath), here the far framing.
    w = stepWorld(w, [{ kind: 'toss-toy', toy, to, camera: { aspect: ASPECT, zoom: 1, pan: 0, goal: null } }], begging.ctx);
    steps.push(w);
    const r = (w.dogs[pack.id] as SimDog).mind.routine;
    if (r.kind !== 'toy' || r.toy !== toy) continue;
    for (let i = 0; i < 60 * 3; i++) {
      w = stepWorld(w, [], begging.ctx);
      steps.push(w);
    }
    return { steps, tossAt };
  }
  return null;
}
