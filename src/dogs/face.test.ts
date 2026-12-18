/**
 * The face of a dog sitting at the player's feet as a toss goes up, as drawn: each shipped model built
 * through the engine in a NullEngine, driven by the sim step by step (the scene from the toss audit: a
 * dog begging at the player's feet sets off after a toss). The audit found the head twisted to the
 * edge of its turn to look up at the camera, then dropping about 20 degrees nose-down as the dog rose
 * and turned away, with a blink held over from the turn landing at the bottom of the drop: from the
 * high camera the brow then hides the eyes and the face reads heavy-lidded, a look docs/LOKI.md
 * section 8 keeps out of the game.
 *
 * Here, in the follow framing and the wide one: while its face is turned toward the camera in a clip
 * that carries the head up, it is never drawn pointing lower than FACE_FLOOR_RAD; sitting and looking
 * at the player it faces the camera with no twist of the head, and looks up toward it (dogActor
 * EYE_CONTACT_UP_RAD) rather than down past it; and its lids never close while its head
 * is swinging or dipping (a blink waits for the head to settle). Breathing and blinking go on throughout.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { MorphTarget } from '@babylonjs/core/Morph/morphTarget';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterEach, describe, expect, it } from 'vitest';
import { createDogActor, FACE_FLOOR_RAD, FACE_UP_ACTIONS, HEAD_TURN_RAD_S, type DogActor } from '../engine/dogActor';
import { EYE_SHARE, lookTargetFor } from '../engine/gazeTarget';
import { blendFit, fitCloseCamera, fitHomeCamera, followFraming } from '../scenes/home/camera';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import type { SimDog } from '../sim/state';
import { startBeg } from '../sim/habits';
import { fakeContext } from '../sim/testing';
import { VIEW_ASPECT } from '../sim/tossPath';
import type { TossCamera, World } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import { DOG_PACKS } from './registry';
import type { ActionId, DogPack } from './types';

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

const shadows = { add: () => undefined, remove: () => undefined };
const DEG = Math.PI / 180;

/**
 * A session where `pack`'s dog begs at the player's feet, settled into its sit, and then sets off after
 * a toss landing behind it: every sim step from a little before the toss to a few seconds after.
 */
function begThenFetch(pack: DogPack, camera: TossCamera, landing: { readonly x: number; readonly z: number }, lying: { readonly x: number; readonly z: number } | null): { readonly steps: readonly World[]; readonly tossAt: number } | null {
  const ctx = fakeContext(DOG_PACKS);
  const roster = DOG_PACKS.map((p) => p.id);
  const other = DOG_PACKS.find((p) => p.id !== pack.id) as DogPack;
  for (let seed = 1; seed <= 40; seed++) {
    let w = createWorld(ctx, { seed, roster });
    const me = w.dogs[pack.id] as SimDog, them = w.dogs[other.id] as SimDog;
    // The other dog is busy with a toy of its own, away to one side; this one comes to beg.
    w = {
      ...w,
      dogs: {
        [pack.id]: { ...me, pos: { x: 0.3, z: 0.1 }, mind: { ...me.mind, routine: startBeg(0) } },
        [other.id]: {
          ...them, pos: { x: -0.9, z: -0.5 }, holding: 'rope',
          mind: { ...them.mind, routine: { kind: 'toy', toy: 'rope', stage: 'play', toPlayer: false, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 60 } },
        },
      },
      toys: { ...w.toys, rope: { pos: { x: -0.9, z: -0.25 }, heldBy: other.id, inFlight: null }, ...(lying ? { ball: { pos: lying, heldBy: null, inFlight: null } } : {}) },
    };
    const steps: World[] = [];
    for (let i = 0; i < 60 * 5; i++) {
      w = stepWorld(w, [], ctx);
      steps.push(w);
    }
    const sitting = w.dogs[pack.id] as SimDog;
    if (sitting.mind.routine.kind !== 'beg' || sitting.posture !== 'sit' || sitting.posturePhase !== 'hold') continue;
    const tossAt = steps.length;
    w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: landing, camera }], ctx);
    steps.push(w);
    const r = (w.dogs[pack.id] as SimDog).mind.routine;
    if (r.kind !== 'toy' || r.toy !== 'ball') continue;
    for (let i = 0; i < 60 * 3; i++) {
      w = stepWorld(w, [], ctx);
      steps.push(w);
    }
    return { steps, tossAt };
  }
  return null;
}

/** The cameras the toss audit recorded in: the follow framing on the dogs at the player's feet, and the wide one. */
function cameras(): Record<string, TossCamera> {
  const close = fitCloseCamera(VIEW_ASPECT, HOME), wide = fitHomeCamera(VIEW_ASPECT, HOME);
  const subjects = DOG_PACKS.map((p, i) => ({ x: i === 0 ? -0.3 : 0.3, z: 0.56, y: 0, height: p.model.heightM }));
  const follow = followFraming(close, wide, VIEW_ASPECT, HOME, subjects);
  return {
    follow: { aspect: VIEW_ASPECT, zoom: follow.zoom, pan: follow.pan, goal: null },
    wide: { aspect: VIEW_ASPECT, zoom: 1, pan: 0, goal: null },
  };
}

describe.each(DOG_PACKS.map((p) => [p.id, p] as const))('the %s pack, begging and then setting off after a toss', (_id, pack) => {
  let engine: NullEngine | null = null;
  let actor: DogActor | null = null;
  afterEach(() => {
    actor?.dispose();
    actor = null;
    engine?.dispose();
    engine = null;
  });

  /** Where the toss is asked to land: across the room to one side or the other, or straight behind. */
  const LANDINGS = {
    'to the left': [{ x: -0.95, z: -0.1 }, null],
    'to the right': [{ x: 1.2, z: -0.45 }, null],
    behind: [{ x: 0.3, z: -0.75 }, null],
    // The scene from the audit: the toy lies on the floor behind it and hops from there.
    'from behind it': [{ x: -0.6, z: -0.7 }, { x: 0.55, z: -0.45 }],
  } as const;
  for (const [name, camera] of Object.entries(cameras())) for (const [where, [landing, lying]] of Object.entries(LANDINGS)) {
    it(`keeps its face up toward the player, untwisted, and never closes its eyes on a moving head (${name}, a toss ${where})`, async () => {
      const session = begThenFetch(pack, camera, landing, lying);
      expect(session, 'a seed where it begs and then fetches').not.toBeNull();
      if (!session) return;
      engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      actor = await createDogActor(scene, pack, await shippedModel(pack), { shadows, signal: new AbortController().signal });
      const fit = blendFit(fitCloseCamera(camera.aspect, HOME), fitHomeCamera(camera.aspect, HOME), camera.zoom, camera.pan);
      const eye = new Vector3(fit.position.x, fit.position.y, fit.position.z);
      const blinkTargets = (pack.morphs.blink ?? []).flatMap((n) =>
        scene.morphTargetManagers.flatMap((m) => Array.from({ length: m.numTargets }, (_, i) => m.getTarget(i))).filter((t: MorphTarget) => t.name === n));
      const dt = 1 / 60;
      let lowest = Infinity, twist = 0, sat = 0, upFrames = 0, closedOnTurn = 0, blinked = 0, below = 0;
      let lastFace: Vector3 | null = null, wasClosed = false;
      session.steps.forEach((w, i) => {
        const state = w.dogs[pack.id] as SimDog;
        const pose = { x: state.pos.x, z: state.pos.z, heading: state.heading, speed: state.speed };
        const elevation = perchHeightAt(HOME, state.pos);
        const lookTarget = lookTargetFor(state, pose, eye, w.toys, w.t, actor!.eyeHeight ?? elevation + EYE_SHARE * pack.model.heightM);
        actor!.update({ pose, state, simTime: w.t, simDt: dt, wallDt: dt, reducedMotion: false, lookTarget, hand: null, elevation, camera: eye });
        const probe = actor!.debug.probe();
        if (!probe || i < 60) return;
        const face = new Vector3(probe.gaze.face.x, probe.gaze.face.y, probe.gaze.face.z);
        const head = probe.gaze.headAt;
        const pitch = Math.asin(Math.max(-1, Math.min(1, face.y)));
        const toCamera = Math.atan2(eye.x - head.x, eye.z - head.z), facing = Math.atan2(face.x, face.z);
        const across = Math.abs(Math.atan2(Math.sin(toCamera - facing), Math.cos(toCamera - facing)));
        const speed = lastFace ? Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(face, lastFace)))) / dt : 0;
        lastFace = face;
        // Toward the camera in a clip that carries the head up: never drawn nose-down.
        if (across < 60 * DEG && FACE_UP_ACTIONS.has(probe.shown.action as ActionId)) {
          upFrames++;
          lowest = Math.min(lowest, pitch);
        }
        // Sitting to beg, looking at the player: its body faces the camera, so its head looks straight out
        // with no twist (never held at the edge of its turn, half away, eyes raised sideways to the viewer).
        if (i < session.tossAt && state.posture === 'sit' && state.posturePhase === 'hold' && state.lookAt === 'player') {
          sat++;
          const bodyToCamera = Math.atan2(eye.x - state.pos.x, eye.z - state.pos.z);
          twist = Math.max(twist, Math.abs(Math.atan2(Math.sin(bodyToCamera - state.heading), Math.cos(bodyToCamera - state.heading))), across);
          // And up toward the camera: how far below the line from its head to the camera its face points.
          below = Math.max(below, Math.atan2(eye.y - head.y, Math.hypot(eye.x - head.x, eye.z - head.z)) - pitch);
        }
        const closed = Math.max(0, ...blinkTargets.map((t) => t.influence)) > 0.5;
        if (closed && !wasClosed) {
          blinked++;
          // A blink starting while the face swings or dips toward the camera: the heavy-lidded read.
          if (across < 60 * DEG && speed > HEAD_TURN_RAD_S * 1.5) closedOnTurn++;
        }
        wasClosed = closed;
      });
      console.info(`${name}, a toss ${where}: lowest face toward the camera ${(lowest / DEG).toFixed(1)} degrees; begging, body or face at most ${(twist / DEG).toFixed(1)} degrees from the camera, face at most ${(below / DEG).toFixed(1)} degrees below it`);
      expect(upFrames).toBeGreaterThan(60);
      expect(lowest, 'lowest face pitch toward the camera').toBeGreaterThanOrEqual(FACE_FLOOR_RAD - 1 * DEG);
      expect(sat).toBeGreaterThan(30);
      expect(twist, 'body or face turned from the camera while it begs').toBeLessThan(20 * DEG);
      // Looking up at the player as it begs, not down past them (the review of the toss fixes: from the high
      // wide camera its face pointed about 30 degrees below the viewer, and its eyes read downcast).
      expect(below, 'face below the line to the camera while it begs').toBeLessThan(20 * DEG);
      expect(closedOnTurn).toBe(0);
      // (Blinking itself goes on as ever: dogs/engine.test.ts, while paused, seated and following toss after toss.)
      void blinked;
    }, 120_000);
  }
});
