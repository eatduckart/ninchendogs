/**
 * createGameView: the one 3D view of the game. It owns the WebGL2 engine, the home diorama and
 * one actor per dog pack. main.ts drives it: render(prev, curr, alpha) once per animation
 * frame (there is no internal render loop), pick() for input, resize() on any layout change.
 *
 * Loading (guardrail 3): every dog, and the sofa they rest on, loads in parallel and the promise
 * resolves only when all are ready and their shaders compiled. Any failure, a lost GPU context or
 * the time limit disposes everything and rejects with a GameViewError; the shell then shows its calm
 * "getting things ready" retry. Nothing ever draws one dog alone, a dog half loaded, a bind pose, or
 * a dog resting on a seat that is not there.
 */
import { CreatePickingRay } from '@babylonjs/core/Culling/ray.core';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Scene } from '@babylonjs/core/scene';
import type { DogId, DogPack } from '../dogs/types';
import type { CameraHud } from '../scenes/home/camera';
import { perchHeightAt } from '../scenes/home/layout';
import { homeFor, isWiderRoom } from '../scenes/home/roomSize';
import { createHomeScene } from '../scenes/home/homeScene';
import { SOFA_MODEL } from '../scenes/home/sofa';
import { headReach } from '../sim/footprint';
import { createDogActor, type ActorHit, type DogActor } from './dogActor';
import { EYE_SHARE, lookTargetFor } from './gazeTarget';
import { dogWins } from './pickGeometry';
import { asGameViewError, GameViewError } from './errors';
import { lerp, poseSteadier, safeAlpha } from './interpolate';
import { stageModelDecoder } from './loaders';
import { fetchModelBytes } from './loadModel';
import { hardwareScalingLevel, QUALITY_PROFILES } from './quality';
import { createStatsProbe } from './stats';
import { tossFrame } from './tossFrame';
import {
  type CreateGameView,
  type DogFraming,
  type GameView,
  type GameViewOptions,
  type PickResult,
  type TossViewAsk,
  type Quality,
} from './types';

/** Getting ready may be quiet this long: every arriving byte starts the count again. */
export const DEFAULT_TIMEOUT_MS = 30_000;
/** ...and may take this long in all, however slowly the bytes still arrive. */
const LONGEST_LOAD_MS = 180_000;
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
      // Leave context disposal to the browser. The shell retries on a fresh canvas.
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

/** Finish every task in a phase before releasing its resources, including on cancellation. */
async function loadTogether<const Tasks extends readonly Promise<unknown>[]>(controller: AbortController, tasks: Tasks) {
  try {
    const results = await Promise.all(tasks);
    if (controller.signal.aborted) throw controller.signal.reason;
    return results;
  } catch (error) {
    if (!controller.signal.aborted) controller.abort(error);
    await Promise.allSettled(tasks);
    throw error;
  }
}

/** Never resolves. Rejects once the loading is called off. */
function stopped(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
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

/** Where a dog looks (kept in gazeTarget.ts; read here by the face tests too). */
export { EYE_SHARE, lookTargetFor } from './gazeTarget';

export const createGameView = (async (canvas: HTMLCanvasElement, packs: readonly DogPack[], options: GameViewOptions): Promise<GameView> => {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const longestMs = Math.max(timeoutMs, LONGEST_LOAD_MS);
  const quiet = (): void => controller.abort(new GameViewError('timeout', `Getting ready was quiet for ${Math.round(timeoutMs / 1000)} s.`));
  let quietTimer = setTimeout(quiet, timeoutMs);
  const longestTimer = setTimeout(() => controller.abort(new GameViewError('timeout', `Getting ready took longer than ${Math.round(longestMs / 1000)} s.`)), longestMs);
  const stillArriving = (): void => {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(quiet, timeoutMs);
  };
  const stopTimers = (): void => {
    clearTimeout(quietTimer);
    clearTimeout(longestTimer);
  };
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
    // An interrupted transfer can end before the browser reports a network problem.
    // Keep all downloads parallel, then start scene and shader work only with a full set.
    const download = (id: string, model: Pick<DogPack['model'], 'url' | 'bytes'>) => fetchModelBytes(model.url, {
      signal: controller.signal,
      expectedBytes: model.bytes,
      onBytes: (loaded, total) => {
        stillArriving();
        received.set(id, Math.min(model.bytes, (loaded / Math.max(1, total)) * model.bytes));
        report();
      },
    });
    const closeMode = options.features?.['home.closeUp'];
    const near = closeMode && closeMode !== 'room' ? import('../scenes/home/closeUp') : undefined;
    const [startDecoder, closeUp, sofa, ...models] = await loadTogether(controller, [
      stageModelDecoder(controller.signal),
      // Nothing can call this download off, so its wait gives way to the loading limits instead.
      Promise.race([near, stopped(controller.signal)]),
      download('sofa', SOFA_MODEL),
      ...packs.map((pack) => download(pack.id, pack.model).catch((error: unknown) => {
        throw asGameViewError(error, 'load-failed', pack.id);
      })),
    ]);

    await startDecoder();
    controller.signal.throwIfAborted();
    scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    // Input is ours (src/input/gestures.ts). The scene does not need browser controls.
    scene.detachControl();
    let layout = options.layout ?? homeFor(options.features);
    // Arranging changes the plan during a visit, never the size of the room.
    const widerRoom = isWiderRoom(layout);
    const home = createHomeScene(scene, layout, quality, options.features, options.lightingTime, packs, closeUp);
    engine.resize();
    home.fit(engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
    const activeScene = scene;
    const tasks = packs.map(async (pack, index) => {
      const actor = await createDogActor(activeScene, pack, models[index], {
        shadows: home.lighting,
        signal: controller.signal,
        outline: QUALITY_PROFILES[quality].outline,
      });
      actors.push(actor);
      prepared++;
      report();
    });
    const furnishing = (async () => {
      await home.furnish(sofa, controller.signal);
      prepared++;
      report();
    })();
    await loadTogether(controller, [...tasks, furnishing]);
    const byId = new Map(actors.map((a) => [a.id, a]));
    const heightOf = new Map(packs.map((p) => [p.id, p.model.heightM]));
    const sizeOf = new Map(packs.map(p => [p.id, { radius: p.radius, reach: headReach(p) }]));
    for (const pack of packs) {
      const actor = byId.get(pack.id);
      if (actor) home.lighting.addBlob(actor.root, 0.62 * pack.model.heightM);
    }
    await whenReady(scene, controller.signal);
    engine.onContextLostObservable.remove(lostWhileLoading);
    if (contextIsLost(engine)) throw new GameViewError('context-lost', 'The graphics context went away while getting ready.');
    stopTimers();
    options.signal?.removeEventListener('abort', cancel);
    options.onProgress?.(1);

    const readyEngine = engine;
    const readyScene = scene;
    const hands = new Map<DogId, { point: Vector3; at: number }>();
    const probe = createStatsProbe(readyEngine, readyScene);
    let reducedMotion = options.reducedMotion;
    /** Gate G2 'home.tossView': what the shell asks of the camera for a toss (to rest while one is on its way). */
    let tossAsk: TossViewAsk = 'follow';
    /** A new ask or a refit needs a complete draw before the player can see that view. */
    let tossReady = false;
    let closeDone = true;
    let hud: CameraHud | undefined;
    let contextLost = false;
    let disposed = false;
    let lastWall = performance.now();
    const steadiers = new Map<DogId, ReturnType<typeof poseSteadier>>();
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
      if (hud) hud = { ...hud, heightPx: canvas.getBoundingClientRect().height };
      tossReady = false;
      readyEngine.setHardwareScalingLevel(hardwareScalingLevel(quality, window.devicePixelRatio));
      readyEngine.resize();
      home.fit(readyEngine.getRenderWidth() / Math.max(1, readyEngine.getRenderHeight()));
    };

    const view: GameView = {
      render(prev, curr, alpha, closeUp = null, stroke = null, roomLifts = null) {
        if (disposed) return;
        const now = performance.now();
        const wallDt = Math.min(0.1, Math.max(0, (now - lastWall) / 1000));
        lastWall = now;
        const a = safeAlpha(alpha);
        const simTime = lerp(prev.t, curr.t, a);
        const simDt = lastSim === null ? 0 : Math.min(0.25, Math.max(0, simTime - lastSim));
        const roomWag = options.features?.['home.roomWag'] === 'wag' && closeUp === null
          && (lastSim === null || simTime >= lastSim);
        lastSim = simTime;
        const placed = actors.flatMap((actor) => {
          const state = curr.dogs[actor.id];
          if (!state) {
            actor.hide();
            return [];
          }
          const steady = steadiers.get(actor.id) ?? poseSteadier();
          steadiers.set(actor.id, steady);
          const pose = steady(prev.t, curr.t, prev.dogs[actor.id], state, a);
          return [{ actor, state, pose, elevation: perchHeightAt(layout, pose) }];
        });
        // The camera moves first, so every dog looks at where it is this frame.
        const subjects = placed.map(({ actor, pose, elevation }) => ({
          id: actor.id, x: pose.x, z: pose.z, y: elevation, heading: pose.heading,
          height: heightOf.get(actor.id) ?? 0.5, ...sizeOf.get(actor.id),
        }));
        // A toss is judged in the view as it was thrown (sim/tossPath): the camera holds while one is in the air or waits to go.
        home.frameCamera(subjects, wallDt, reducedMotion, tossFrame(curr, tossAsk), hud, closeUp);
        for (const { actor, state, pose, elevation } of placed) {
          const hand = hands.get(actor.id);
          // The caller has judged the speed. Each placed actor sees only its own slow time.
          const ms = roomWag ? roomLifts?.get(actor.id) : undefined;
          const standingEye = elevation + EYE_SHARE * (heightOf.get(actor.id) ?? 0.5);
          actor.update({
            pose, state, simTime, simDt, wallDt, reducedMotion, elevation, widerRoom,
            ...roomWag && { roomLiftMs: ms !== undefined && Number.isFinite(ms) && ms > 0 ? ms : null },
            lookTarget: lookTargetFor(state, pose, home.camera.position, curr.toys, simTime, standingEye, actor.eyeHeight, layout),
            camera: home.camera.position, ...closeUp !== null && { near: actor.id === closeUp }, stroke: actor.id === closeUp ? stroke : null,
            hand: state.petting && hand && now - hand.at < HAND_MEMORY_MS ? hand.point : null,
          });
        }
        const facesClearForBird = options.features?.['home.outsideLife'] === 'bird'
          && placed.every(({ actor }) => (actor.debug.face()?.face.z ?? -1) > 0.1);
        const mode = options.features?.['home.closeUp'];
        const closeHead = closeUp && mode && mode !== 'room' ? byId.get(closeUp)?.debug.face()?.headAt : undefined;
        home.update({
          prev, curr, alpha: a, simTime, gripOf: dog => byId.get(dog)?.grip ?? null,
          toyInHand: options.toyInHand, facesClearForBird, closeHead,
        });
        if (contextLost) return;
        readyEngine.beginFrame();
        readyScene.render();
        readyEngine.endFrame();
        tossReady = home.tossViewReady();
        closeDone = home.closeViewDone();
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
        const place = home.pick(ray, perPixel);
        if (best && (place?.kind === 'toy' || dogWins(best.hit.t, place))) {
          const point = new Vector3(best.hit.point.x, best.hit.point.y, best.hit.point.z);
          hands.set(best.actor.id, { point, at: performance.now() });
          return { kind: 'dog', dog: best.actor.id, region: best.hit.region, at: { x: point.x, z: point.z } };
        }
        if (!place) return { kind: 'none' };
        if (place.kind === 'toy') return { kind: 'toy', toy: place.toy, at: place.at };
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
      tossCamera: () => home.tossCamera(),
      askTossView(ask) {
        if (ask !== tossAsk) tossReady = false;
        tossAsk = ask;
      },
      tossViewReady: () => tossReady,
      closeViewDone: () => closeDone,
      setHudInsets(insets) {
        const heightPx = canvas.getBoundingClientRect().height;
        if (hud && hud.heightPx === heightPx && hud.topPx === insets.topPx && hud.bottomPx === insets.bottomPx) return;
        hud = { ...insets, heightPx };
        tossReady = false;
      },
      setLayout(next) {
        if (disposed || next === layout) return;
        layout = next;
        home.setLayout(next);
        tossReady = false;
      },
      markPlaces(marks) {
        if (!disposed) home.markPlaces(marks);
      },
      pickPiece(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        if (disposed || rect.width === 0) return { piece: null, at: null };
        const { origin, direction } = CreatePickingRay(readyScene, clientX - rect.left, clientY - rect.top, Matrix.Identity(), home.camera, false);
        return home.pickPiece({ origin, direction: direction.normalizeToNew() });
      },
      resize: rescale,
      stats: () => probe.read(),
      debug: {
        play: (dog, action) => byId.get(dog)?.debug.play(action),
        mood: (dog, mood) => byId.get(dog)?.debug.mood(mood),
        resume: (dog) => byId.get(dog)?.debug.resume(),
        framing: () => (disposed ? [] : framing()),
        probe: () => ({
          simTime: lastSim,
          dogs: disposed ? [] : actors.flatMap((actor) => actor.debug.probe() ?? []),
          toys: disposed ? {} : home.toyPoses(),
        }),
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
    stopTimers();
    options.signal?.removeEventListener('abort', cancel);
    for (const actor of actors) actor.dispose();
    scene?.dispose();
    engine?.dispose();
    throw asGameViewError(controller.signal.aborted && !(error instanceof GameViewError) ? controller.signal.reason : error, 'load-failed');
  }
}) satisfies CreateGameView;
