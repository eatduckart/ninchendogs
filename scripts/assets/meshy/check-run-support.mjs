/**
 * From the repository root, with LFS inputs available after assets:dogs
 * node scripts/assets/meshy/check-run-support.mjs <id> [--out <report.json>]
 *
 * Replay the built stride through the game's actual actor and compare with
 * the same build without the support keys. No HTTP listener or browser.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { createServer } from 'vite';
import { createIO, sha256 } from '../glb-io.mjs';
import { clipSeconds } from '../glb-summary.mjs';
import { optimizeModel } from '../optimize-glb.mjs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const round = (v) => +v.toFixed(5);

// 1,200 Hz for the entire cycle, 12,000 Hz near 19/60 s. Include both
// ends of the stride and the authored and interpolated 60 Hz samples.
const hz = 12_000;
const focus = 19 * hz / 60;
const frame = hz / 60;
const turn = (a, b) => 360 / Math.PI * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(a, b))));

function supportPatches(mesh, spec) {
  const groups = { ...spec.padBones, rump: spec.rumpBones };
  const patches = Object.fromEntries(Object.keys(groups).map((key) => [key, []]));
  const bones = mesh.skeleton.bones;
  const indices = mesh.getVerticesData('matricesIndices');
  const weights = mesh.getVerticesData('matricesWeights');
  for (let i = 0; i < mesh.getTotalVertices(); i++) {
    let best = 4 * i;
    for (let j = 1; j < 4; j++) if (weights[4 * i + j] > weights[best]) best = 4 * i + j;
    const name = bones[indices[best]].name;
    for (const [key, names] of Object.entries(groups)) {
      if (names.includes(name)) patches[key].push(i);
    }
  }
  for (const ids of Object.values(patches)) assert(ids.length > 0, 'Check the support regions.');
  return patches;
}

function measure(actor, pack, spec, duration) {
  const mesh = actor.meshes.reduce((a, b) => a.getTotalVertices() > b.getTotalVertices() ? a : b);
  const mask = supportPatches(mesh, spec);
  const heights = new Float64Array(mesh.getTotalVertices());
  const point = new Vector3();
  const pose = { x: 0, z: 0, heading: Math.PI / 2, speed: pack.actions.run.metresPerSecond };
  const state = {
    id: pack.id, pos: { x: 0, z: 0 }, heading: pose.heading, speed: pose.speed,
    action: 'run', actionStartedAt: 0, posturePhase: null, posture: 'stand',
    mood: 'content', wants: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 },
    attentive: 0, lookAt: null, holding: null, petting: null, rng: 1,
  };
  const lowest = {};
  const playback = [];
  let previous = null;
  let samples = 0;
  let last = 0;
  for (let tick = 0; tick <= Math.round(duration * hz); tick++) {
    if (tick % 10 && Math.abs(tick - focus) > 80) continue;
    const t = tick / hz;
    const dt = (tick - last) / hz;
    actor.update({ pose, state, simTime: t, simDt: dt, wallDt: dt, reducedMotion: false, hand: null, lookTarget: null });
    for (const node of actor.root.getDescendants(false)) node.computeWorldMatrix(true);
    mesh.skeleton.prepare(true);
    const positions = mesh.getPositionData(true, true);
    const world = mesh.computeWorldMatrix(true);
    const mm = { coat: Infinity };
    for (let j = 0; j < heights.length; j++) {
      Vector3.TransformCoordinatesFromFloatsToRef(positions[3 * j], positions[3 * j + 1], positions[3 * j + 2], world, point);
      heights[j] = point.y * 1000;
      mm.coat = Math.min(mm.coat, heights[j]);
    }
    for (const [region, ids] of Object.entries(mask)) {
      mm[region] = ids.reduce((min, i) => Math.min(min, heights[i]), Infinity);
    }
    for (const key of Object.keys(mm)) {
      assert(Number.isFinite(mm[key]), 'Check the skin positions.');
      mm[key] = round(mm[key]);
      if (!lowest[key] || mm[key] < lowest[key].mm) lowest[key] = { mm: mm[key], tick };
    }
    if (tick % frame === 0) {
      const rotations = mesh.skeleton.bones.map((b) => b.getTransformNode().rotationQuaternion.clone().normalize());
      const peak = previous ? Math.max(...rotations.map((q, i) => turn(q, previous[i]))) : 0;
      playback.push({ frame: tick / frame, ...mm, peakLocalDeg: round(peak) });
      previous = rotations;
    }
    samples++;
    last = tick;
  }
  return {
    vertices: { coat: heights.length, ...Object.fromEntries(Object.entries(mask).map(([k, v]) => [k, v.length])) },
    samples, lowest, playback,
  };
}

function tracks(document, spec) {
  const run = document.getRoot().listAnimations().find((a) => a.getName() === spec.clip);
  const channels = new Map();
  for (const channel of run.listChannels()) {
    const sampler = channel.getSampler();
    channels.set(channel.getTargetNode().getName() + '/' + channel.getTargetPath(),
      [sampler.getInterpolation(), sampler.getInput().getArray(), sampler.getOutput().getArray()]);
  }
  return { duration: clipSeconds(run), channels };
}

// Decode meshopt with the installed codec, just like the engine pack tests.
async function replay(io, document, pack, spec, duration, createDogActor) {
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension.extensionName === 'EXT_meshopt_compression') extension.dispose();
  }
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const deps = { shadows: { add() {}, remove() {} }, signal: new AbortController().signal };
  let actor;
  try {
    actor = await createDogActor(scene, pack, await io.writeBinary(document), deps);
    return measure(actor, pack, spec, duration);
  } finally {
    actor?.dispose();
    engine.dispose();
  }
}

async function checkRun(id, vite) {
  const { DOG_PACKS } = await vite.ssrLoadModule('/src/dogs/registry.ts');
  const { createDogActor } = await vite.ssrLoadModule('/src/engine/dogActor.ts');
  const pack = DOG_PACKS.find((p) => p.id === id);
  assert(pack, 'Provide a pack id.');
  const dir = 'assets-source/dogs/' + id + '/';
  const spec = json('assets-source/meshy/' + id + '/run-r4.json');
  const recipe = json(dir + 'recipe.json');
  const source = readFileSync(dir + recipe.source);
  const bytes = readFileSync('public/dogs/' + id + '/model.glb');
  assert.equal(sha256(bytes), pack.model.sha256, 'Refresh the pack and its manifest together.');
  assert.equal(pack.actions.run.clip.clip, spec.clip);
  assert.equal(recipe.runSupport.clip, spec.clip);
  const io = await createIO();
  const base = await optimizeModel(io, source, { ...recipe, runSupport: undefined }, id);
  const before = await io.readBinary(base.bytes);
  const after = await io.readBinary(bytes);
  const approved = tracks(await io.read('assets-source/meshy/' + id + '/combined-run-r4.glb'), spec);
  const prior = tracks(before, spec);
  const built = tracks(after, spec);
  assert.equal(built.duration, approved.duration);
  assert.equal(prior.duration, approved.duration);
  for (const name of spec.chain) {
    const key = name + '/rotation';
    assert(approved.channels.has(key) && built.channels.has(key), 'Check the tail chain.');
    assert.deepEqual(built.channels.get(key), approved.channels.get(key), 'Check the approved swing.');
  }
  const shifts = Object.keys(recipe.runSupport.offsetsMm).map((name) => name + '/translation');
  assert.deepEqual(new Set(prior.channels.keys()), new Set(built.channels.keys()));
  for (const [key, track] of prior.channels) {
    if (shifts.includes(key)) assert.notDeepEqual(built.channels.get(key), track, 'Check the support keys.');
    else assert.deepEqual(built.channels.get(key), track, 'Check the other stride tracks.');
  }
  const control = await replay(io, before, pack, spec, built.duration, createDogActor);
  const supported = await replay(io, after, pack, spec, built.duration, createDogActor);
  assert.deepEqual(supported.vertices, control.vertices);
  assert(supported.lowest.coat.mm >= 0, 'Review the coat at floor level.');
  for (const key of Object.keys(spec.padBones)) {
    assert(supported.lowest[key].mm < 1, 'Check that each paw reaches the floor.');
  }
  assert.deepEqual(supported.playback.map((r) => r.peakLocalDeg), control.playback.map((r) => r.peakLocalDeg),
    'Review the local turns.');
  return {
    sourceSha256: sha256(source), modelSha256: pack.model.sha256, clip: spec.clip,
    supportRecipeSha256: sha256(JSON.stringify(recipe.runSupport)),
    durationSeconds: built.duration, speedMps: pack.actions.run.metresPerSecond,
    method: [
      'Babylon NullEngine, content mood and a side view. Distances are millimetres above the floor.',
      'Minima use the full skinned coat and the dominant foot, toe and upper rear joint patches from the approved run.',
      'One tick is 1/12000 s. Sample every ten ticks, plus every tick within 80 ticks of 19/60 s.',
      'Use a 0.21 mm floor clearance target on each leg at 240 Hz to allow for interpolation.',
      'Playback frames are at 60 Hz. The control uses the same phone recipe without the lower leg offsets.',
    ],
    focusFrame: focus / frame, approvedTailRotations: spec.chain, adjustedTracks: shifts,
    maxAdjustmentMm: round(Math.max(...Object.values(recipe.runSupport.offsetsMm)
      .flatMap((rows) => rows.map((row) => Math.hypot(...row.slice(1)))))),
    control, supported,
  };
}

const { positionals, values } = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom', optimizeDeps: { noDiscovery: true },
});
try {
  const report = await checkRun(positionals[0], vite);
  const text = JSON.stringify(report, null, 2) + '\n';
  if (values.out) writeFileSync(values.out, text);
  else process.stdout.write(text);
} finally {
  await vite.close();
}
