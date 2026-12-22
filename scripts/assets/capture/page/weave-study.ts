/** G15 round two. A pair of textile samples on open boards, outside the playable plan. */
import { EngineStore } from '@babylonjs/core/Engines/engineStore';
import type { Scene } from '@babylonjs/core/scene';
import type { DogPack, RigMorphs } from '../../../../src/dogs/types';
import type { DogProbe, Quality } from '../../../../src/engine/types';
import { createHomeMaterials, type HomeMaterials } from '../../../../src/scenes/home/materials';
import type { Vec2 } from '../../../../src/sim/types';
import { DOG_PACKS } from '../../../../src/dogs/registry';
import { createGameView } from '../../../../src/engine/gameView';
import { destinations } from '../../../../src/scenes/home/arrangement';
import { furniture } from '../../../../src/scenes/home/furniture';
import { HOME } from '../../../../src/scenes/home/layout';
import { createWorld } from '../../../../src/sim/world';

const diameter = 0.58;
const piece = 'round-weave';

export function weaveSample(scene: Scene, at: Vec2, fibre: HomeMaterials) {
  // Ask for the ordinary mesh, then enlarge only this study's horizontal axes.
  const [source] = destinations(HOME, { piece, turns: 0, copy: 1 }, {
    owned: { [piece]: { count: 1 } }, radii: DOG_PACKS.map(p => p.radius),
  });
  if (!source) throw new Error('Check the source textile');
  const layers = furniture(scene, { ...HOME, placed: [source] }, fibre, 'floor');
  const scale = diameter / (2 * layers[0].getBoundingInfo().boundingBox.extendSize.x);
  for (const layer of layers) {
    layer.scaling.set(scale, 1, scale);
    layer.position.x = at.x;
    layer.position.z = at.z;
    layer.isPickable = false;
    layer.receiveShadows = true;
    layer.freezeWorldMatrix();
  }
  return layers;
}

// The outer ring is a regular polygon. Its inradius is a conservative edge in every direction.
function standingMargin(scene: Scene, pack: DogPack, at: Vec2) {
  const root = scene.getTransformNodeByName(`dog ${pack.id}`);
  if (!root) throw new Error('Check the pair');
  let reach = 0;
  for (const mesh of root.getChildMeshes()) {
    if (!mesh.isEnabled() || !mesh.isVisible || !mesh.getTotalVertices()) continue;
    mesh.skeleton?.prepare(true);
    const m = mesh.computeWorldMatrix(true).m;
    const xyz = mesh.getPositionData(true, true);
    if (!xyz) continue;
    for (let i = 0; i < xyz.length; i += 3) {
      const axis = (j: number) => xyz[i] * m[j] + xyz[i + 1] * m[4 + j] + xyz[i + 2] * m[8 + j] + m[12 + j];
      if (axis(1) <= 0.03) reach = Math.max(reach, Math.hypot(axis(0) - at.x, axis(2) - at.z));
    }
  }
  if (!reach) throw new Error('Check the standing pose');
  return Math.floor(1000 * (diameter * Math.cos(Math.PI / 24) / 2 - reach));
}

// An outline has its own shader, outside the scene's material readiness check.
// Draw at time zero until all of its submeshes can take part in the same frame.
export async function settleStudy(scene: Scene, render: () => void): Promise<void> {
  const outline = scene.getOutlineRenderer();
  for (let i = 0; i < 600; i++) {
    render();
    await scene.whenReadyAsync(true);
    const waiting = scene.meshes.some(m => m.isEnabled() && m.renderOutline &&
      (m.subMeshes ?? []).some(part => !outline.isReady(part, false)));
    if (!waiting) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('The study outline is still getting ready');
}

export function openEyes(pose: DogProbe, shapes: RigMorphs): boolean {
  const keys = [...(shapes.blink ?? []), ...(shapes.lids ?? [])];
  return pose.blink === null && !!shapes.blink?.length && keys.every(key => pose.morphs[key] === 0);
}

interface StudyOptions {
  quality: Quality;
  fps: number;
  frame: number;
  frames: number;
}

export async function capture(canvas: HTMLCanvasElement, { quality, fps, frame, frames }: StudyOptions) {
  if (DOG_PACKS.length !== 2) throw new Error('This study needs the pair');
  const ctx = { layout: HOME, packs: new Map(DOG_PACKS.map(p => [p.id, p])) };
  const initial = createWorld(ctx, { seed: 23, roster: DOG_PACKS.map(p => p.id) });
  const dogs = { ...initial.dogs };
  const centres = [{ x: -0.36, z: 0.53 }, { x: 0.36, z: 0.53 }];
  for (const [i, pack] of DOG_PACKS.entries()) {
    const at = centres[i];
    // Centre the stance, accounting for the distance from the root to the rear feet.
    const offset = 0.12 * pack.model.heightM;
    dogs[pack.id] = { ...dogs[pack.id], heading: 0, pos: { x: at.x, z: at.z + offset } };
  }
  const world = { ...initial, dogs };

  let tick = 0;
  // Start the study clock before the view takes its first reading, independent of load time.
  const start = performance.now();
  Object.defineProperty(performance, 'now', { configurable: true, value: () => start + 1000 * tick / fps });
  let releaseView: (() => void) | undefined;
  try {
    const view = await createGameView(canvas, DOG_PACKS, { quality, layout: HOME, reducedMotion: false });
    releaseView = () => view.dispose();
    const scene = EngineStore.LastCreatedScene;
    if (!scene) throw new Error('Check the study room');
    // Plain coats for the size study only. The usual seasonal choice stays in play.
    for (const p of DOG_PACKS) view.setOutfit(p.id, 'none', new Date(2026, 11, 21, 12));
    // Bare boards in this capture only. No placement is supplied to the game.
    const rug = scene.getMeshByName('floor: dusty blue rug');
    if (!rug) throw new Error('Check the floor');
    rug.setEnabled(false);
    const fibre = createHomeMaterials(scene, false, false);
    const samples = centres.flatMap(at => weaveSample(scene, at, fibre));
    const discs = scene.meshes.filter(m => m.name.startsWith('soft shadow under dog '));
    const mapped = scene.lights.some(light => light.shadowEnabled && light.getShadowGenerator());
    const heights = samples.map(m => Math.round(1000 * m.getBoundingInfo().boundingBox.maximumWorld.y));
    const width = Math.round(2000 * samples[0].getBoundingInfo().boundingBox.extendSizeWorld.x);
    const render = () => {
      const state = { ...world, t: tick / fps, tick: tick * 60 / fps };
      view.render(state, state, 1);
    };
    await settleStudy(scene, render);

    const movement = DOG_PACKS.map((): { blink: (number | null)[]; breath: number[] } => ({ blink: [], breath: [] }));
    let image, margin, poses;
    let screen = Infinity;
    for (tick = 1; tick <= frames; tick++) {
      render();
      const actors = view.debug.probe().dogs;
      if (actors.length !== 2) throw new Error('Check the pair');
      const framing = view.debug.framing();
      for (const [i, p] of DOG_PACKS.entries()) {
        const a = actors.find(d => d.dog === p.id);
        const bounds = framing.find(d => d.dog === p.id);
        if (!a || !bounds || !p.morphs.breath) throw new Error('Check both poses and their framing');
        const { box } = bounds;
        if (tick === frame && (!openEyes(a, p.morphs) || a.shown.action !== 'idle')) throw new Error('Check the still pose');
        screen = Math.min(screen, box.left, box.top, canvas.clientWidth - box.right, canvas.clientHeight - box.bottom);
        movement[i].blink.push(a.blink);
        movement[i].breath.push(a.morphs[p.morphs.breath]);
        if (quality === 'low' && !discs.some(m => m.isEnabled() && m.isVisible &&
          Math.hypot(m.position.x - a.root.x, m.position.z - a.root.z, m.position.y - 0.008) < 1e-5)) {
          throw new Error('Check the contact plane');
        }
      }
      if (tick === frame) {
        image = canvas.toDataURL('image/png').split(',')[1];
        margin = DOG_PACKS.map((p, i) => standingMargin(scene, p, centres[i]));
        poses = actors.map(a => a.clips.map(c => c.clip));
      }
      if (tick % 15 === 0) await new Promise(requestAnimationFrame);
    }
    if (!image || !margin || !poses) throw new Error('Choose a frame in the study');
    const span = (values: number[]) => Math.max(...values) - Math.min(...values);
    const active = movement.every(({ blink, breath }) => {
      // The probe is null between blinks and reports progress from zero to one during a blink.
      const closing = blink.findIndex(value => value !== null && value > 0);
      return closing >= 0 && blink.includes(null, closing + 1) && span(breath) > 0;
    });
    return { image, margin, screen: Math.floor(screen * 10) / 10, active, mapped, heights, width, poses, size: [canvas.width, canvas.height],
      hashes: DOG_PACKS.map(p => p.model.sha256) };
  } finally {
    Reflect.deleteProperty(performance, 'now');
    releaseView?.();
  }
}
