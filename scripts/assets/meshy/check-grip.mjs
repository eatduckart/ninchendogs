/**
 * Run after assets:dogs from the repository root
 * node scripts/assets/meshy/check-grip.mjs <id> [--seed <number>] [--out <report.json>]
 *
 * Check the model on its own, then measure when the sim hands over each toy.
 * A sound grip during a clip cannot by itself ensure a smooth handoff.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { runnerImport } from 'vite';
import { createIO, sha256 } from '../glb-io.mjs';

const load = async (path) => (await runnerImport('src/' + path + '.ts', { configFile: false })).module;
const { packById } = await load('dogs/registry');
const { createDogActor } = await load('engine/dogActor');
const { followNode, freshPosition, freshWorldMatrix } = await load('engine/nodes');
const { buildToys } = await load('scenes/home/toys');
const { HOME } = await load('scenes/home/layout');
const { createWorld, stepWorld } = await load('sim/world');
const { SIM_DT, SIM_HZ } = await load('sim/types');
const { mouthPoint } = await load('sim/fetch');
const { positionals: [id], values } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, seed: { type: 'string' } } });
const pack = packById(id);
assert(pack, 'Provide a pack id.');
const { grip } = JSON.parse(readFileSync('assets-source/dogs/' + id + '/recipe.json', 'utf8'));
assert.equal(grip.socket, pack.bones.carrySocket);
assert.deepEqual(grip.clips, ['pickup', 'drop'].map((a) => pack.actions[a].clip.clip));
// The contact cue comes from the pack (the moment the sim hands the toy over) and must sit in the low hold.
const cueOf = Object.fromEntries(['pickup', 'drop'].map((a) => [a, pack.actions[a].contactSeconds]));
for (const [action, seconds] of Object.entries(cueOf)) {
  assert(Number.isFinite(seconds) && seconds > 0, 'Give the pack a contactSeconds for ' + action + '.');
  const at = seconds * grip.fps;
  assert(at >= grip.hold[0] - 1e-6 && at <= grip.hold[1] + 1e-6, 'Keep the ' + action + ' contact inside the low hold.');
}
const ctx = { packs: new Map([[id, pack]]), layout: HOME };
const seed = Number(values.seed ?? 3);
assert(Number.isSafeInteger(seed), 'Use an integer seed.');
const to = { x: 0.6, z: -0.6 };
const start = () => createWorld(ctx, { seed, roster: [id] });
const round = (v) => +v.toFixed(4);
const mm = (v) => round(v * 1000);
const pose = { x: 0, z: 0, heading: 0, speed: 0 };
const nominal = mouthPoint(pose, pose.heading, pack);
const wardrobeDate = new Date(2026, 0, 1);
const frame = { simDt: SIM_DT, wallDt: SIM_DT, reducedMotion: false, hand: null, lookTarget: null };

function minimum(mesh, distance) {
  const coords = mesh.getPositionData(true, true);
  const world = mesh.computeWorldMatrix(true);
  const p = new Vector3();
  let min = Infinity;
  for (let i = 0; i < coords.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(coords[i], coords[i + 1], coords[i + 2], world, p);
    min = Math.min(min, distance(p));
  }
  assert(Number.isFinite(min), 'Check mesh coordinates.');
  return min;
}

function clearance(actor, toy) {
  followNode(toy.root, actor.grip);
  assert(Vector3.Distance(freshPosition(toy.root), freshPosition(actor.grip)) < 1e-6, 'Check the toy centre.');
  return Math.min(...toy.meshes.map((mesh) => minimum(mesh, (p) => p.y)));
}

// Outfits with the same meshes only swap the knit palette. Measure each
// distinct coat beneath the garment and the natural coat on the same pose.
function coatChoices(actor) {
  const choices = new Map();
  for (const outfit of pack.outfits.length ? pack.outfits : [{ id: 'none' }]) {
    actor.wear(outfit.id, wardrobeDate);
    const visible = actor.meshes.filter((m) => m.isEnabled(false) && m.skeleton && !outfit.render?.garments?.includes(m.name));
    const coat = visible.reduce((a, b) => a.getTotalVertices() > b.getTotalVertices() ? a : b);
    if (outfit.render?.show?.length) assert(outfit.render.show.includes(coat.name), 'Check the visible coat.');
    if (!choices.has(coat)) choices.set(coat, []);
    choices.get(coat).push(outfit.id);
  }
  return [...choices].map(([coat, outfits]) => ({ coat, outfits }));
}

function measure(actor, toys) {
  const coats = coatChoices(actor);
  const initial = start().dogs[id];
  const results = {};
  let time = 0;
  for (const action of ['pickup', 'carry', 'chew', 'drop']) {
    if (action === 'chew' && !pack.actions.chew) continue;
    const loop = pack.actions[action].kind === 'loop';
    const { clip, metresPerSecond: speed = 0 } = pack.actions[action];
    const count = Math.round(clip.seconds * SIM_HZ) * (loop ? 2 : 1);
    const state = { ...initial, pos: pose, speed, action, actionStartedAt: time, mood: 'content' };
    const nearest = coats.map(() => []);
    const height = [];
    const floor = Object.fromEntries([...toys.keys()].map((name) => [name, Infinity]));
    let atCue;
    for (let tick = 0; tick <= count; tick++) {
      actor.update({ ...frame, pose: { ...pose, speed }, state, simTime: time + tick / SIM_HZ });
      const g = freshWorldMatrix(actor.grip);
      const centre = g.getTranslation();
      height.push(centre.y);
      for (const n of actor.root.getDescendants(false)) n.computeWorldMatrix(true);
      coats.forEach(({ coat, outfits }, i) => {
        actor.wear(outfits[0], wardrobeDate);
        assert(coat.isEnabled(), 'Check the outfit choice.');
        coat.skeleton.prepare(true);
        nearest[i].push(Math.sqrt(minimum(coat, (p) => Vector3.DistanceSquared(p, centre))));
      });
      for (const [name, toy] of toys) floor[name] = Math.min(floor[name], clearance(actor, toy));
      if (!loop && tick === Math.round(cueOf[action] * SIM_HZ)) {
        const axis = Vector3.TransformNormal(new Vector3(0, 0, 1), g).normalize();
        atCue = {
          centreMm: centre.asArray().map(mm),
          pitchDeg: round(Math.asin(axis.y) * 180 / Math.PI),
          planarOffsetFromMouthPointMm: mm(Math.hypot(centre.x - nominal.x, centre.z - nominal.z)),
        };
      }
    }
    assert(Math.max(...nearest.flat()) < 0.01, 'Check contact with the narrowest grip.');
    assert(Object.values(floor).every((v) => v >= 0), 'Review toy clearance.');
    if (atCue) assert(atCue.planarOffsetFromMouthPointMm < 5 && Math.abs(atCue.pitchDeg) < 10, 'Review grip at contact.');
    results[action] = {
      samples: count + 1, atCue,
      centreHeightMm: [mm(Math.min(...height)), mm(Math.max(...height))],
      nearestCoatVertexMm: [mm(Math.min(...nearest.flat())), mm(Math.max(...nearest.flat()))],
      ...(coats.length === 1 ? {} : {
        coats: coats.map(({ outfits }, i) => ({
          outfits, nearestCoatVertexMm: [mm(Math.min(...nearest[i])), mm(Math.max(...nearest[i]))],
        })),
      }),
      lowestAttachedVertexMm: Object.fromEntries(Object.entries(floor).map(([name, v]) => [name, mm(v)])),
    };
    time += (count + 1) / SIM_HZ;
  }
  return results;
}

function handoff(actor, toy, model) {
  let world = start();
  const result = {};
  const atRest = (point) => new Vector3(point.x, model.restHeight, point.z);
  const toss = { kind: 'toss-toy', toy, to };
  for (let tick = 0; tick < 30 * SIM_HZ; tick++) {
    const prev = world;
    world = stepWorld(world, tick === 0 ? [toss] : [], ctx);
    const state = world.dogs[id];
    const { pos, speed, heading } = state;
    actor.update({ ...frame, pose: { ...pos, speed, heading }, state, simTime: world.t });
    const transferred = state.holding !== prev.dogs[id].holding;
    const { action, actionStartedAt } = transferred ? prev.dogs[id] : state;
    if (action !== 'pickup' && action !== 'drop') continue;
    const elapsed = world.t - actionStartedAt;
    const isCue = Math.abs(elapsed - cueOf[action]) < SIM_DT / 2;
    const withinHold = grip.hold[0] <= elapsed * grip.fps + 1e-6 && elapsed * grip.fps <= grip.hold[1] + 1e-6;
    if (!withinHold && !transferred) continue;
    const p = freshPosition(actor.grip);
    const record = (result[action] ??= {});
    if (withinHold) {
      record.lowestIfAttachedMm = Math.min(record.lowestIfAttachedMm ?? Infinity, mm(clearance(actor, model)));
    }
    if (isCue) {
      record.moodAtCue = state.mood;
      const target = action === 'pickup' ? prev.toys[toy].pos : mouthPoint(pos, heading, pack);
      record.cueDistanceMm = mm(Vector3.Distance(p, atRest(target)));
    }
    if (transferred) {
      const floor = action === 'pickup' ? prev.toys[toy].pos : world.toys[toy].pos;
      record.transferSeconds = round(elapsed);
      record.transferDistanceMm = mm(Vector3.Distance(p, atRest(floor)));
      record.transferredInHold = withinHold;
    }
    if (result.drop?.transferSeconds && elapsed * grip.fps >= grip.hold[1] - 1e-6) {
      assert(result.pickup?.transferSeconds && result.pickup?.moodAtCue && result.drop.moodAtCue, 'Review the toy sequence.');
      return result;
    }
  }
  throw new Error('Choose a toss that includes a complete return.');
}

async function check(scene) {
  const bytes = readFileSync('public/dogs/' + id + '/model.glb');
  assert.equal(sha256(bytes), pack.model.sha256, 'Refresh the pack and manifest together.');
  // Decode locally as in the pack tests, with no request for an external decoder.
  const io = await createIO();
  const doc = await io.readBinary(bytes);
  for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
  const materials = Object.fromEntries(['ball', 'ballSeam', 'ropeCream', 'ropeBlue'].map((k) => [k, new StandardMaterial(k, scene)]));
  const toys = buildToys(scene, materials);
  const deps = { shadows: { add() {}, remove() {} }, signal: new AbortController().signal };
  const actor = await createDogActor(scene, pack, await io.writeBinary(doc), deps);
  try {
    assert(actor.grip, 'Check the carry socket.');
    return {
      modelSha256: pack.model.sha256,
      method: [
        'Babylon NullEngine at sim frequency, regular motion and no camera gaze.',
        'Clips face +Z in content mood. Every home toy follows the grip through both gestures and two carry cycles.',
        ...(pack.actions.chew ? ['Two chew cycles use the same grip. Distinct coats are measured separately with their outfits.'] : []),
        'Handoffs use separate single-dog tosses with sim poses and moods. Distances are from grip to resting toy centre.',
        'The cue is each clip\'s contactSeconds from the pack, where the sim hands the toy over.',
        'At the cue, pickup uses the landed toy and drop uses the projected mouth point. Transfer uses the actual placement.',
        'lowestIfAttachedMm measures the lowest toy vertex during the low pose with the sim mood even when the toy is on the floor.',
        'Negative values mean the toy would extend through the floor. Account for head tilt when easing a handoff onto the floor.',
      ],
      hz: SIM_HZ, holdSeconds: grip.hold.map((i) => round(i / grip.fps)),
      cueSeconds: Object.fromEntries(Object.entries(cueOf).map(([action, seconds]) => [action, round(seconds)])),
      clips: measure(actor, toys),
      handoff: { seed, to, toys: Object.fromEntries([...toys].map(([k, t]) => [k, handoff(actor, k, t)])) },
    };
  } finally {
    actor.dispose();
  }
}

const engine = new NullEngine();
try {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const data = await check(scene);

  const transfers = Object.values(data.handoff.toys).flatMap((row) => [row.pickup, row.drop]);
  if (!transfers.every((event) => event.transferredInHold)) {
    console.warn('The sim hands off a toy outside the low pose. Review timing before in-game use.');
  }
  if (transfers.some((event) => event.lowestIfAttachedMm < 0)) {
    console.warn('Account for mood and floor height when handing over a toy.');
  }
  const report = JSON.stringify(data, null, 2) + '\n';
  if (values.out) writeFileSync(values.out, report);
  else process.stdout.write(report);
} finally {
  engine.dispose();
}
