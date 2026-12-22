/* global requestAnimationFrame */
/** G15 round two. A pair of textile samples on open boards, outside the playable plan. */
import { EngineStore } from '@babylonjs/core/Engines/engineStore';
import { DOG_PACKS } from '../../../../src/dogs/registry.ts';
import { createGameView } from '../../../../src/engine/gameView.ts';
import { destinations } from '../../../../src/scenes/home/arrangement.ts';
import { furniture } from '../../../../src/scenes/home/furniture.ts';
import { HOME } from '../../../../src/scenes/home/layout.ts';
import { createWorld } from '../../../../src/sim/world.ts';

const diameter = 0.58;
const piece = 'round-weave';

export function weaveSample(scene, at) {
  // Ask for the ordinary mesh, then enlarge only this study's horizontal axes.
  const [source] = destinations(HOME, { piece, turns: 0, copy: 1 }, {
    owned: { [piece]: { count: 1 } }, radii: DOG_PACKS.map(p => p.radius),
  });
  if (!source) throw new Error('Check the source textile');
  const fibre = { sage: scene.getMaterialByName('sage'), linen: scene.getMaterialByName('linen') };
  if (!fibre.sage || !fibre.linen) throw new Error('Check both fibres');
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
function standingMargin(scene, pack, at) {
  const root = scene.getTransformNodeByName(`dog ${pack.id}`);
  let reach = 0;
  for (const mesh of root.getChildMeshes()) {
    if (!mesh.isEnabled() || !mesh.isVisible || !mesh.getTotalVertices()) continue;
    mesh.skeleton?.prepare(true);
    const m = mesh.computeWorldMatrix(true).m;
    const xyz = mesh.getPositionData(true, true);
    if (!xyz) continue;
    for (let i = 0; i < xyz.length; i += 3) {
      const axis = j => xyz[i] * m[j] + xyz[i + 1] * m[4 + j] + xyz[i + 2] * m[8 + j] + m[12 + j];
      if (axis(1) <= 0.03) reach = Math.max(reach, Math.hypot(axis(0) - at.x, axis(2) - at.z));
    }
  }
  if (!reach) throw new Error('Check the standing pose');
  return Math.floor(1000 * (diameter * Math.cos(Math.PI / 24) / 2 - reach));
}

export async function capture(canvas, { quality, fps, frame, frames }) {
  if (DOG_PACKS.length !== 2) throw new Error('This study needs the pair');
  const ctx = { layout: HOME, packs: new Map(DOG_PACKS.map(p => [p.id, p])) };
  const world = createWorld(ctx, { seed: 23, roster: DOG_PACKS.map(p => p.id) });
  const centres = [{ x: -0.36, z: 0.53 }, { x: 0.36, z: 0.53 }];
  for (const [i, pack] of DOG_PACKS.entries()) {
    const body = world.dogs[pack.id];
    const at = centres[i];
    body.heading = 0;
    // Centre the stance, accounting for the distance from the root to the rear feet.
    const offset = 0.12 * pack.model.heightM;
    body.pos = { x: at.x, z: at.z + offset };
  }

  let tick = 0;
  // Start the study clock before the view takes its first reading, independent of load time.
  const start = performance.now();
  Object.defineProperty(performance, 'now', { configurable: true, value: () => start + 1000 * tick / fps });
  let view;
  try {
    view = await createGameView(canvas, DOG_PACKS, { quality, layout: HOME, reducedMotion: false });
    const scene = EngineStore.LastCreatedScene;
    // Plain coats for the size study only. The usual seasonal choice stays in play.
    for (const p of DOG_PACKS) view.setOutfit(p.id, 'none', new Date(2026, 11, 21, 12));
    // Bare boards in this capture only. No placement is supplied to the game.
    scene.getMeshByName('floor: dusty blue rug').setEnabled(false);
    const samples = centres.flatMap(at => weaveSample(scene, at));
    const discs = scene.meshes.filter(m => m.name.startsWith('soft shadow under dog '));
    const mapped = scene.lights.some(light => light.shadowEnabled && light.getShadowGenerator());
    const heights = samples.map(m => Math.round(1000 * m.getBoundingInfo().boundingBox.maximumWorld.y));
    const width = Math.round(2000 * samples[0].getBoundingInfo().boundingBox.extendSizeWorld.x);
    const render = () => {
      const state = { ...world, t: tick / fps, tick: tick * 60 / fps };
      view.render(state, state, 1);
    };
    render();
    await scene.whenReadyAsync();

    const movement = DOG_PACKS.map(() => ({ blink: [], breath: [] }));
    let image, margin, poses;
    let screen = Infinity;
    for (tick = 1; tick <= frames; tick++) {
      render();
      const actors = view.debug.probe().dogs;
      if (actors.length !== 2) throw new Error('Check the pair');
      const framing = view.debug.framing();
      for (const [i, p] of DOG_PACKS.entries()) {
        const a = actors.find(d => d.dog === p.id);
        const { box } = framing.find(d => d.dog === p.id);
        screen = Math.min(screen, box.left, box.top, canvas.clientWidth - box.right, canvas.clientHeight - box.bottom);
        movement[i].blink.push(a.blink);
        movement[i].breath.push(a.morphs[p.morphs.breath]);
        if (quality === 'low' && !discs.some(m => m.isEnabled() && m.isVisible &&
          Math.hypot(m.position.x - a.root.x, m.position.z - a.root.z, m.position.y - 0.008) < 1e-5)) {
          throw new Error('Check the contact plane');
        }
      }
      if (tick === frame) {
        if (actors.some(a => a.blink !== null || a.shown.action !== 'idle')) throw new Error('Check the still pose');
        image = canvas.toDataURL('image/png').split(',')[1];
        margin = DOG_PACKS.map((p, i) => standingMargin(scene, p, centres[i]));
        poses = actors.map(a => a.clips.map(c => c.clip));
      }
      if (tick % 15 === 0) await new Promise(requestAnimationFrame);
    }
    const span = values => Math.max(...values) - Math.min(...values);
    const active = movement.every(({ blink, breath }) => {
      // The probe is null between blinks and reports progress from zero to one during a blink.
      const closing = blink.findIndex(value => value !== null && value > 0);
      return closing >= 0 && blink.includes(null, closing + 1) && span(breath) > 0;
    });
    return { image, margin, screen: Math.floor(screen * 10) / 10, active, mapped, heights, width, poses, size: [canvas.width, canvas.height],
      hashes: DOG_PACKS.map(p => p.model.sha256) };
  } finally {
    delete performance.now;
    view?.dispose();
  }
}
