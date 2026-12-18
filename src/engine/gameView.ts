/**
 * createGameView: the one 3D view of the game. It owns the WebGL2 engine, the home diorama and
 * one actor per dog pack. main.ts drives it: render(prev, curr, alpha) once per animation
 * frame (there is no internal render loop), pick() for input, resize() on any layout change.
 *
 * Loading (guardrail 3): every dog, and the sofa they rest on, loads in parallel and the promise
 * resolves only when all are ready and their shaders compiled. Any failure, a lost GPU context or
 * the timeout disposes everything and rejects with a GameViewError; the shell then shows its calm
 * "getting things ready" retry. Nothing ever draws one dog alone, a dog half loaded, a bind pose, or
 * a dog resting on a seat that is not there.
 */
import { CreatePickingRay } from '@babylonjs/core/Culling/ray.core';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Scene } from '@babylonjs/core/scene';
import { gateValue } from '../config/gates';
import type { DogId, DogPack } from '../dogs/types';
import type { FramingSubject } from '../scenes/home/camera';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { createHomeScene, flightPoint } from '../scenes/home/homeScene';
import { SOFA_MODEL } from '../scenes/home/sofa';
import type { DogState, World } from '../sim/types';
import { createDogActor, type ActorHit, type DogActor } from './dogActor';
import { dogWins } from './pickGeometry';
import { asGameViewError, GameViewError } from './errors';
import { interpolateDog, lerp, safeAlpha, type DogPose } from './interpolate';
import { fetchModelBytes } from './loadModel';
import { hardwareScalingLevel, QUALITY_PROFILES } from './quality';
import { createStatsProbe } from './stats';
import {
  cameraModeFrom,
  type CreateGameView,
  type DogFraming,
  type GameView,
  type GameViewOptions,
  type PickResult,
  type Quality,
} from './types';

export const DEFAULT_TIMEOUT_MS = 30_000;
/** How far from a dog a fingertip may land and still count, in CSS pixels at that dog. */
const TOUCH_SLOP_PX = 14;
/** ...but never more than this, so two dogs side by side stay distinct. */
const TOUCH_SLOP_MAX_M = 0.09;
/** A petting lean follows the hand for this long after the last touch on the dog. */
const HAND_MEMORY_MS = 1500;

/** The game's WebGL2 engine with its exact options (also used by the motion capture tool). */
export function createEngine(canvas: HTMLCanvasElement): Engine {
  let engine: Engine;
  try {
    engine = new Engine(canvas, true, {
      antialias: true,
      alpha: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      stencil: true,
      powerPreference: 'high-performance',
      audioEngine: false,
      // Keep the context alive on dispose: the shell's calm retry builds a new view on the same
      // canvas, and a deliberately lost context could not be used again.
      loseContextOnDispose: false,
      disableWebGL2Support: false,
    }, false);
  } catch (error) {
    throw new GameViewError('webgl-unavailable', 'This browser could not start WebGL.', { cause: error });
  }
  if (engine.webGLVersion < 2) {
    engine.dispose();
    throw new GameViewError('webgl-unavailable', 'This browser offers no WebGL2 context.');
  }
  return engine;
}

/** Whether the engine's WebGL context has gone away (a backstop for a missed lost event). */
function contextIsLost(engine: Engine): boolean {
  return engine._gl?.isContextLost?.() ?? false;
}

/** Resolves when every material and texture in the scene is ready to draw, or rejects on abort. */
function whenReady(scene: Scene, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = (): void => reject(signal.reason);
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    scene.executeWhenReady(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, true);
  });
}

/** A dog's eyes stand at about this share of its standing height. */
export const EYE_SHARE = 0.85;
/** The middle of a toy, above where it rests (the toys stand 5 to 7 cm tall). */
const TOY_MIDDLE_M = 0.03;
/** How far ahead a dog on its way somewhere looks. */
const LOOK_AHEAD_M = 1.5;
/**
 * On its way (moving, or rising from a sit), a dog looks at the player only while they are within this
 * angle of where it is heading; further round, it looks where it is going. The frame audits found a dog
 * turning from the viewer to fetch a toy with its head still turned back to the camera over its shoulder,
 * which reads as looking back before leaving (the portrayal checklist, 8.4).
 */
const PLAYER_ON_THE_WAY_RAD = Math.PI / 3;
/** The clips a dog plays on its way somewhere, also while it turns on the spot to set off. */
const GAITS: ReadonlySet<DogState['action']> = new Set<DogState['action']>(['walk', 'trot', 'run', 'carry']);

/**
 * Where a dog looks this frame: the player (the camera), unless the dog is on its way somewhere with the
 * player well behind its shoulder (PLAYER_ON_THE_WAY_RAD); a toy on its way through the air to the point
 * it watches, where the toy is now, so its eyes follow the toss; a point on the floor; or, on its way
 * somewhere (moving or turning to set off, or rising from a sit), straight ahead at the height of its eyes (`eye`, metres;
 * absent, a quarter metre up). The face itself is kept up where it can be seen (dogActor, faceLevel.ts).
 */
export function lookTargetFor(
  state: DogState, pose: DogPose, camera: Vector3, toys: World['toys'] = {}, simTime = 0, eye: number | null = null,
): Vector3 | null {
  // On its way: moving, turning to set off (a gait plays while it turns on the spot), or rising from a sit.
  const rising = state.action === 'sit' && state.posturePhase === 'exit';
  const onTheWay = pose.speed > 0.05 || rising || GAITS.has(state.action);
  if (state.lookAt === 'player') {
    const off = Math.atan2(camera.x - pose.x, camera.z - pose.z) - pose.heading;
    if (!onTheWay || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= PLAYER_ON_THE_WAY_RAD) return camera.clone();
  }
  const at = state.lookAt === 'player' ? null : state.lookAt;
  if (at) {
    for (const toy of Object.values(toys)) {
      const flight = toy?.inFlight;
      if (!flight || flight.to.x !== at.x || flight.to.z !== at.z) continue;
      const p = flightPoint(flight, simTime);
      if (!p) continue;
      const ground = lerp(perchHeightAt(HOME, flight.from), perchHeightAt(HOME, flight.to), p.progress);
      return new Vector3(p.x, ground + p.lift + TOY_MIDDLE_M, p.z);
    }
    return new Vector3(at.x, 0.2, at.z);
  }
  if (!onTheWay) return null;
  return new Vector3(pose.x + Math.sin(pose.heading) * LOOK_AHEAD_M, eye ?? 0.25, pose.z + Math.cos(pose.heading) * LOOK_AHEAD_M);
}

export const createGameView = (async (canvas: HTMLCanvasElement, packs: readonly DogPack[], options: GameViewOptions): Promise<GameView> => {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(new GameViewError('timeout', `Getting ready took longer than ${Math.round(timeoutMs / 1000)} s.`)), timeoutMs);
  const cancel = (): void => controller.abort(new GameViewError('aborted', 'Getting ready was cancelled.'));
  options.signal?.addEventListener('abort', cancel, { once: true });
  if (options.signal?.aborted) cancel();

  let engine: Engine | null = null;
  let scene: Scene | null = null;
  const actors: DogActor[] = [];
  try {
    if (new Set(packs.map((p) => p.id)).size !== packs.length) throw new GameViewError('invalid-asset', 'The roster lists a dog twice.');
    engine = createEngine(canvas);
    // A context lost while models load would leave a home that cannot draw: give up at once
    // (the shell retries on a fresh canvas) rather than wait for the timeout.
    const lostWhileLoading = engine.onContextLostObservable.add(() => {
      controller.abort(new GameViewError('context-lost', 'The graphics context went away while getting ready.'));
    });
    let quality: Quality = options.quality;
    engine.setHardwareScalingLevel(hardwareScalingLevel(quality, window.devicePixelRatio));
    scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    // Input is ours (src/input/gestures.ts); Babylon need not pick on every pointer move.
    scene.detachControl();
    const home = createHomeScene(scene, HOME, quality, options.camera ?? cameraModeFrom(gateValue('home.camera', false)));
    engine.resize();
    home.fit(engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));

    const expected = packs.reduce((sum, p) => sum + Math.max(1, p.model.bytes), 0) + SOFA_MODEL.bytes;
    /** Bytes received per model: each dog's by its id, and the sofa's. */
    const received = new Map<string, number>();
    let prepared = 0;
    let reported = 0;
    const report = (): void => {
      const bytes = [...received.values()].reduce((a, b) => a + b, 0);
      const fraction = 0.85 * Math.min(1, bytes / Math.max(1, expected)) + 0.15 * (prepared / (packs.length + 1));
      if (fraction > reported) {
        reported = fraction;
        options.onProgress?.(Math.min(1, fraction));
      }
    };
    const activeScene = scene;
    const tasks = packs.map(async (pack) => {
      const bytes = await fetchModelBytes(pack.model.url, {
        signal: controller.signal,
        expectedBytes: pack.model.bytes,
        onBytes: (loaded, total) => {
          received.set(pack.id, Math.min(pack.model.bytes, (loaded / Math.max(1, total)) * pack.model.bytes));
          report();
        },
      }).catch((error: unknown) => {
        throw asGameViewError(error, 'load-failed', pack.id);
      });
      const actor = await createDogActor(activeScene, pack, bytes, {
        shadows: home.lighting,
        signal: controller.signal,
        outline: QUALITY_PROFILES[quality].outline,
        faceLevel: options.faceLevel ?? gateValue('dogs.faceLevel', false) !== 'before',
      });
      actors.push(actor);
      prepared++;
      report();
      return actor;
    });
    const furnishing = (async () => {
      const bytes = await fetchModelBytes(SOFA_MODEL.url, {
        signal: controller.signal,
        expectedBytes: SOFA_MODEL.bytes,
        onBytes: (loaded, total) => {
          received.set('sofa', Math.min(SOFA_MODEL.bytes, (loaded / Math.max(1, total)) * SOFA_MODEL.bytes));
          report();
        },
      });
      await home.furnish(bytes, controller.signal);
      prepared++;
      report();
    })();
    const all = [...tasks, furnishing];
    try {
      await Promise.all(all);
    } catch (error) {
      if (!controller.signal.aborted) controller.abort(error);
      await Promise.allSettled(all);
      throw error;
    }
    const byId = new Map(actors.map((a) => [a.id, a]));
    const heightOf = new Map(packs.map((p) => [p.id, p.model.heightM]));
    for (const pack of packs) {
      const actor = byId.get(pack.id);
      if (actor) home.lighting.addBlob(actor.root, 0.62 * pack.model.heightM);
    }
    await whenReady(scene, controller.signal);
    engine.onContextLostObservable.remove(lostWhileLoading);
    if (contextIsLost(engine)) throw new GameViewError('context-lost', 'The graphics context went away while getting ready.');
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
    options.onProgress?.(1);

    const readyEngine = engine;
    const readyScene = scene;
    const hands = new Map<DogId, { point: Vector3; at: number }>();
    const probe = createStatsProbe(readyEngine, readyScene);
    let reducedMotion = options.reducedMotion;
    let contextLost = false;
    let disposed = false;
    let lastWall = performance.now();
    let lastSim: number | null = null;
    const lost = readyEngine.onContextLostObservable.add(() => {
      contextLost = true;
      options.onContextLost?.();
    });
    const restored = readyEngine.onContextRestoredObservable.add(() => {
      contextLost = false;
    });
    /** Dev tools only: each placed dog's standing height and posed box, projected to CSS px. */
    const framing = (): DogFraming[] => {
      const rect = canvas.getBoundingClientRect();
      const viewport = new Viewport(0, 0, rect.width, rect.height);
      const transform = readyScene.getTransformMatrix();
      const toScreen = (p: Vector3): Vector3 => Vector3.Project(p, Matrix.IdentityReadOnly, transform, viewport);
      return actors.flatMap((actor) => {
        if (!actor.root.isEnabled()) return [];
        const base = actor.root.getAbsolutePosition();
        const feet = toScreen(base);
        const top = toScreen(base.add(new Vector3(0, heightOf.get(actor.id) ?? 0.5, 0)));
        const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
        for (const mesh of actor.meshes) {
          if (!mesh.isEnabled() || !mesh.isVisible || mesh.getTotalVertices() === 0) continue;
          // The posed box, read and then put back, so culling keeps the box it had.
          const info = mesh.getBoundingInfo();
          const min = info.minimum.clone();
          const max = info.maximum.clone();
          mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: true });
          for (const corner of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
            const at = toScreen(corner);
            box.left = Math.min(box.left, at.x);
            box.right = Math.max(box.right, at.x);
            box.top = Math.min(box.top, at.y);
            box.bottom = Math.max(box.bottom, at.y);
          }
          mesh.getBoundingInfo().reConstruct(min, max, mesh.getWorldMatrix());
        }
        const round = (n: number): number => Math.round(n * 10) / 10;
        return [{
          dog: actor.id,
          heightPx: round(feet.y - top.y),
          box: { left: round(box.left), top: round(box.top), right: round(box.right), bottom: round(box.bottom) },
        }];
      });
    };
    const rescale = (): void => {
      readyEngine.setHardwareScalingLevel(hardwareScalingLevel(quality, window.devicePixelRatio));
      readyEngine.resize();
      home.fit(readyEngine.getRenderWidth() / Math.max(1, readyEngine.getRenderHeight()));
    };

    const view: GameView = {
      render(prev, curr, alpha) {
        if (disposed) return;
        const now = performance.now();
        const wallDt = Math.min(0.1, Math.max(0, (now - lastWall) / 1000));
        lastWall = now;
        const a = safeAlpha(alpha);
        const simTime = lerp(prev.t, curr.t, a);
        const simDt = lastSim === null ? 0 : Math.min(0.25, Math.max(0, simTime - lastSim));
        lastSim = simTime;
        const placed = actors.flatMap((actor) => {
          const state = curr.dogs[actor.id];
          if (!state) {
            actor.hide();
            return [];
          }
          const pose = interpolateDog(prev.dogs[actor.id], state, a);
          return [{ actor, state, pose, elevation: perchHeightAt(HOME, pose) }];
        });
        // The camera moves first, so every dog looks at where it is this frame.
        const subjects: FramingSubject[] = placed.map(({ actor, pose, elevation }) =>
          ({ x: pose.x, z: pose.z, y: elevation, height: heightOf.get(actor.id) ?? 0.5 }));
        home.frameCamera(subjects, wallDt, reducedMotion);
        for (const { actor, state, pose, elevation } of placed) {
          const hand = hands.get(actor.id);
          actor.update({
            pose, state, simTime, simDt, wallDt, reducedMotion, elevation,
            lookTarget: lookTargetFor(state, pose, home.camera.position, curr.toys, simTime, elevation + EYE_SHARE * (heightOf.get(actor.id) ?? 0.5)),
            camera: home.camera.position,
            hand: state.petting && hand && now - hand.at < HAND_MEMORY_MS ? hand.point : null,
          });
        }
        home.update({ prev, curr, alpha: a, simTime, gripOf: (dog) => byId.get(dog)?.grip ?? null });
        if (contextLost) return;
        readyEngine.beginFrame();
        readyScene.render();
        readyEngine.endFrame();
      },
      pick(clientX, clientY): PickResult {
        if (disposed) return { kind: 'none' };
        const rect = canvas.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        if (x < 0 || y < 0 || x > rect.width || y > rect.height) return { kind: 'none' };
        const picking = CreatePickingRay(readyScene, x, y, Matrix.Identity(), home.camera, false);
        const ray = { origin: picking.origin, direction: picking.direction.normalizeToNew() };
        const perPixel = (2 * Math.tan(home.camera.fov / 2)) / Math.max(1, rect.height);
        let best: { actor: DogActor; hit: ActorHit } | null = null;
        for (const actor of actors) {
          const depth = Vector3.Distance(home.camera.position, actor.root.getAbsolutePosition());
          const hit = actor.hit(ray, Math.min(TOUCH_SLOP_MAX_M, depth * perPixel * TOUCH_SLOP_PX));
          if (hit && (!best || hit.t < best.hit.t)) best = { actor, hit };
        }
        const place = home.pick(ray);
        if (best && dogWins(best.hit.t, place)) {
          const point = new Vector3(best.hit.point.x, best.hit.point.y, best.hit.point.z);
          hands.set(best.actor.id, { point, at: performance.now() });
          return { kind: 'dog', dog: best.actor.id, region: best.hit.region, at: { x: point.x, z: point.z } };
        }
        if (!place) return { kind: 'none' };
        return place.kind === 'prop' ? { kind: 'prop', prop: place.prop, at: place.at } : { kind: 'floor', at: place.at };
      },
      setQuality(next) {
        quality = next;
        home.setQuality(next);
        for (const actor of actors) actor.setOutline(QUALITY_PROFILES[next].outline);
        rescale();
      },
      setReducedMotion(reduced) {
        reducedMotion = reduced;
      },
      setOutfit(dog, choice, now) {
        byId.get(dog)?.wear(choice, now);
      },
      setCamera(mode) {
        home.setCameraMode(mode);
      },
      resize: rescale,
      stats: () => probe.read(),
      debug: {
        play: (dog, action) => byId.get(dog)?.debug.play(action),
        mood: (dog, mood) => byId.get(dog)?.debug.mood(mood),
        resume: (dog) => byId.get(dog)?.debug.resume(),
        framing: () => (disposed ? [] : framing()),
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        readyEngine.onContextLostObservable.remove(lost);
        readyEngine.onContextRestoredObservable.remove(restored);
        probe.dispose();
        for (const actor of actors) actor.dispose();
        readyScene.dispose();
        readyEngine.dispose();
      },
    };
    return view;
  } catch (error) {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
    for (const actor of actors) actor.dispose();
    scene?.dispose();
    engine?.dispose();
    throw asGameViewError(controller.signal.aborted && !(error instanceof GameViewError) ? controller.signal.reason : error, 'load-failed');
  }
}) satisfies CreateGameView;
