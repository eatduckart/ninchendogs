#!/usr/bin/env node
// Run from the repository root after grafting.
// node scripts/assets/meshy/check-motion.mjs <steps.json> <combined.glb> [--out report.json]
//
// Compare the approved surface to the original and the rig and tracks to the
// pinned input export. Resolve references before comparing actual bytes so
// export order and buffer offsets do not matter. This complements compare-glb.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual as same, parseArgs } from 'node:util';
import { accessor, readGlb } from './compare-glb.mjs';

const json = file => JSON.parse(readFileSync(file, 'utf8'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = file => digest(readFileSync(file));
class Review extends Error {}
function check(ok, detail) {
  if (!ok) throw new Review(detail);
}

function byName(items) {
  const map = new Map(items.map(item => [item.name, item]));
  check(map.size === items.length && !map.has(undefined), 'unique names');
  return map;
}

function raw(g, record) {
  const { byteOffset = 0, ...layout } = g.json.bufferViews[record.bufferView];
  const bytes = g.bin.subarray(byteOffset, byteOffset + layout.byteLength);
  check(layout.buffer === 0 && bytes.length === layout.byteLength, 'embedded data');
  return { ...record, bufferView: { ...layout, bytes } };
}

function data(g, index) {
  const a = g.json.accessors[index];
  const result = a.bufferView === undefined ? { ...a } : raw(g, a);
  if (a.sparse) {
    const s = a.sparse;
    result.sparse = { ...s, indices: raw(g, s.indices), values: raw(g, s.values) };
  }
  return result;
}

const layout = a => ({ ...a, bufferView: { ...a.bufferView, bytes: undefined } });

function surface(g) {
  const { meshes, images, materials, textures, samplers, extensionsUsed } = g.json;
  const attrs = obj => Object.fromEntries(Object.entries(obj).map(([k, i]) => [k, data(g, i)]));
  const geometry = byName(meshes.map(mesh => {
    check(mesh.primitives.length === 1, 'mesh primitives');
    const p = mesh.primitives[0];
    const attributes = { ...p.attributes };
    delete attributes.JOINTS_0;
    delete attributes.WEIGHTS_0;
    return { ...mesh, primitives: [{ ...p, attributes: attrs(attributes),
      indices: data(g, p.indices), targets: p.targets?.map(attrs) }] };
  }));
  return { geometry, materials, textures, samplers, extensionsUsed, images: images.map(i => raw(g, i)) };
}

const nodeName = (g, index) => g.json.nodes[index].name;
const jointNames = g => g.json.skins[0].joints.map(i => nodeName(g, i));

function rig(g, plume) {
  const { skins, scenes, scene, nodes, meshes, extensionsRequired } = g.json;
  check(skins.length === 1, 'skin count');
  const names = ids => ids.map(i => nodeName(g, i));
  const tree = byName(nodes.map(n => ({ ...n, children: names(n.children ?? []),
    mesh: n.mesh === undefined ? undefined : meshes[n.mesh].name })));
  const joints = jointNames(g);
  const matrices = data(g, skins[0].inverseBindMatrices);
  const view = matrices.bufferView;
  check(matrices.type === 'MAT4' && matrices.componentType === 5126 && !matrices.sparse
    && matrices.count === joints.length && !matrices.byteOffset && !view.byteStride
    && view.byteLength === joints.length * 64, 'bind matrices');
  if (plume) {
    const { parent, joints: added } = plume;
    check(added.length === (plume.inner ? 4 : plume.crest ? 3 : 2) && same(joints.splice(-added.length), added),
      'appended controls');
    check(same(tree.get(parent).children, [added[0]]), 'control parent');
    tree.get(parent).children = [];
    for (const [i, name] of added.entries()) {
      const node = tree.get(name);
      check(same(node.children, added.slice(i + 1, i + 2)) && node.mesh === undefined && node.skin === undefined,
        'control chain');
      tree.delete(name);
    }
    matrices.count = joints.length;
    view.byteLength = joints.length * 64;
    view.bytes = view.bytes.subarray(0, view.byteLength);
  }
  return { scene, scenes: scenes.map(s => ({ ...s, nodes: names(s.nodes) })), extensionsRequired, tree,
    skin: { ...skins[0], joints, inverseBindMatrices: matrices } };
}

function skinRows(g, meshIndex) {
  const attrs = g.json.meshes[meshIndex].primitives[0].attributes;
  const joints = data(g, attrs.JOINTS_0);
  const weights = data(g, attrs.WEIGHTS_0);
  const count = g.json.accessors[attrs.POSITION].count;
  for (const a of [joints, weights]) {
    check(a.type === 'VEC4' && a.count === count && !a.normalized && !a.sparse
      && !a.byteOffset && !a.bufferView.byteStride, 'skin layout');
  }
  check(joints.componentType === 5121 && weights.componentType === 5126, 'skin components');
  return { joints, weights };
}

// Decode only the rows whose raw bytes changed. Fold the new controls
// back onto their donors and check every other share.
function transfers(g, meshIndex, before, after, plume, names) {
  const { arc, tip, crest, parent, pelvis, root, joints: [first, second, third, inner] } = plume;
  const { rotation: [qx, qy, qz, qw], translation: [tx, ty, tz], scale } =
    g.json.nodes.find(n => n.name === g.json.skins[0].name);
  check(!qx && !qz && !scale, 'upright armature');
  const positions = accessor(g, g.json.meshes[meshIndex].primitives[0].attributes.POSITION).data;
  check(same(layout(before.joints), layout(after.joints)) && same(layout(before.weights), layout(after.weights)),
    'coat skin layout');
  const stats = { meshIndex, vertices: 0, arc: 0, tip: 0, maxWeightDeltaAfterFolding: 0 };
  if (crest) stats.crest = 0;
  if (inner) stats.inner = 0;
  function read(row, i) {
    const weights = new Map();
    for (let k = 4 * i; k < 4 * i + 4; k++) {
      const id = names[row.joints.bufferView.bytes[k]];
      const w = row.weights.bufferView.bytes.readFloatLE(4 * k);
      check(id && w >= 0 && w <= 1 && (!w || !weights.has(id)), 'skin influences');
      if (w) weights.set(id, w);
    }
    return weights;
  }
  for (let i = 0; i < before.joints.count; i++) {
    if (before.joints.bufferView.bytes.readUInt32LE(i * 4) === after.joints.bufferView.bytes.readUInt32LE(i * 4)
      && before.weights.bufferView.bytes.compare(after.weights.bufferView.bytes,
        16 * i, 16 * i + 16, 16 * i, 16 * i + 16) === 0) continue;
    const old = read(before, i);
    const next = read(after, i);
    // Invert the armature yaw and convert glTF Y-up to local Blender Z-up, in mm.
    const x = positions[3 * i] - tx;
    const z = positions[3 * i + 2] - tz;
    const back = -1000 * (2 * qy * qw * x + (qw * qw - qy * qy) * z);
    const height = 1000 * (positions[3 * i + 1] - ty);
    const distal = old.get(parent) ?? 0;
    check(plume.joints.some(name => next.has(name)), 'skin outside the control region');
    if (next.has(first)) {
      check(distal >= arc.minWeight && back >= arc.minBackMm && height >= arc.minHeightMm
        && !next.has(parent), 'upper control region');
      next.set(parent, next.get(first));
      next.delete(first);
      stats.arc++;
    }
    for (const joint of [second, inner]) {
      if (!joint || !next.has(joint)) continue;
      check(old.has(pelvis) && distal + (old.get(root) ?? 0) > tip.minTail && back > tip.backMm[0]
        && height > tip.heightMm[0] && height < tip.heightMm.at(-1), 'lower control region');
      next.set(pelvis, (next.get(pelvis) ?? 0) + next.get(joint));
      next.delete(joint);
      stats[joint === second ? 'tip' : 'inner']++;
    }
    if (next.has(third)) {
      check(old.has(pelvis) && old.size <= 3 && back > crest.minBackMm && height > crest.minHeightMm,
        'crest control region');
      next.set(pelvis, (next.get(pelvis) ?? 0) + next.get(third));
      next.delete(third);
      stats.crest++;
    }
    check(next.size === old.size, 'donor count');
    for (const [id, weight] of old) {
      const delta = Math.abs(weight - next.get(id));
      check(delta <= 1e-6, 'donor weights');
      stats.maxWeightDeltaAfterFolding = Math.max(stats.maxWeightDeltaAfterFolding, delta);
    }
    stats.vertices++;
  }
  check(stats.arc && stats.tip && (!crest || stats.crest) && (!inner || stats.inner), 'active controls');
  return stats;
}

function checkSkins(base, candidate, plume) {
  const edits = [];
  const nodes = byName(candidate.json.nodes);
  for (const node of base.json.nodes.filter(n => n.mesh !== undefined)) {
    const before = skinRows(base, node.mesh);
    const after = skinRows(candidate, nodes.get(node.name).mesh);
    if (plume?.coats.includes(node.name)) {
      edits.push(transfers(base, node.mesh, before, after, plume, jointNames(candidate)));
    } else {
      check(same(before, after), 'original skin bytes');
    }
  }
  check(!plume || edits.length === 2, 'coat selection');
  return edits;
}

function channels(g, clip) {
  const tracks = new Map();
  const referenced = new Set();
  for (const { target, sampler } of clip.channels) {
    const name = nodeName(g, target.node);
    const key = JSON.stringify([name, target.path]);
    const { input, output, ...settings } = clip.samplers[sampler];
    check(!tracks.has(key), 'unique channel targets');
    tracks.set(key, { name, path: target.path, input, output,
      sampler: { ...settings, input: data(g, input) }, values: data(g, output) });
    referenced.add(sampler);
  }
  check(referenced.size === clip.samplers.length, 'channel samplers');
  return tracks;
}

// Extra controls share the union of the original key times. On fast swings
// the recipe also samples between those keys. Only the intermediate times
// can round differently when converting Blender frames to float32 seconds.
function controlGrid(base, clip, plume) {
  const steps = plume.subdivisions?.[clip.name] ?? 1;
  check(Number.isSafeInteger(steps) && steps > 0, 'control subdivisions');
  const inputs = new Set(clip.samplers.map(s => s.input));
  const keys = new Set();
  for (const input of inputs) {
    for (const t of accessor(base, input).data) keys.add(t);
  }
  const times = [...keys].sort((a, b) => a - b);
  return { times, steps };
}

function checkControlTimes(times, { times: keys, steps }) {
  check(times.length === (keys.length - 1) * steps + 1, 'control sample count');
  for (let i = 0; i < times.length; i++) {
    const k = Math.floor(i / steps);
    const offset = i % steps;
    if (offset === 0) {
      check(times[i] === keys[k], 'control key time');
    } else {
      const expected = keys[k] + (keys[k + 1] - keys[k]) * offset / steps;
      check(Math.abs(times[i] - expected) <= 5e-7, 'control subdivision time');
    }
  }
}

function checkSamples(g, track, duration, grid) {
  const times = accessor(g, track.input).data;
  const samples = accessor(g, track.output);
  const input = track.sampler.input;
  check(track.sampler.interpolation === 'LINEAR' && input.type === 'SCALAR'
    && input.componentType === 5126 && track.values.componentType === 5126
    && times.length === samples.count && track.values.type === (track.path === 'rotation' ? 'VEC4' : 'VEC3')
    && samples.data.every(Number.isFinite), 'transform samples');
  check(times[0] >= 0 && times.at(-1) <= duration + 1e-6 && times.every((t, i) => !i || t > times[i - 1])
    && Math.fround(input.min[0]) === times[0] && Math.fround(input.max[0]) === times.at(-1),
    'sample times within the clip');
  if (grid) checkControlTimes(times, grid);
  if (track.path === 'rotation') {
    for (let i = 0; i < samples.data.length; i += 4) {
      check(Math.abs(Math.hypot(...samples.data.subarray(i, i + 4)) - 1) < 1e-5, 'unit rotations');
    }
  }
  if (grid && track.path === 'scale') {
    // Allow float32 matrix decomposition noise on the new controls.
    check(samples.data.every(v => Math.abs(v - 1) <= 1e-4), 'unit control scales');
  }
  return samples.data;
}

// Only the explicitly retimed reaches use a new 30 Hz sample grid.
function retiming(steps, allowed) {
  if (!steps.retime) return {};
  const spec = steps.steps.find(s => s.module === 'curl_reach');
  check(spec && Array.isArray(steps.retime), 'retiming recipe');
  const { clips } = json(spec.params);
  check(same(new Set(steps.retime), new Set(Object.keys(clips)))
    && steps.retime.every(name => allowed.includes(name)), 'retimed clip selection');
  return Object.fromEntries(steps.retime.map(name => [name, clips[name].keys.at(-1)[0] + 1]));
}

function checkRetimed(base, candidate, old, next, count) {
  const times = accessor(candidate, next.input).data;
  const duration = (count - 1) / 30;
  const input = next.sampler.input;
  check(times.length === count && times.every((t, i) => t === Math.fround(i / 30))
    && input.min[0] === 0 && Math.fround(input.max[0]) === times.at(-1), 'declared reach timing');
  check(next.sampler.interpolation === old.sampler.interpolation && old.values.type === next.values.type
    && old.values.componentType === next.values.componentType, 'retimed track format');
  if (next.path === 'weights') {
    const original = accessor(base, old.output).data;
    const updated = accessor(candidate, next.output).data;
    check(original.every(v => v === 0) && updated.every(v => v === 0)
      && updated.length === count * original.length / old.sampler.input.count, 'neutral morph track');
    return;
  }
  const values = checkSamples(candidate, next, duration);
  if (next.path === 'scale') {
    check(values.every((v, i) => v === values[i % 3] && Math.abs(v - 1) <= 1e-6), 'constant reach scales');
  }
}

const COMPRESSION = 'SitCoat3';
function compressionRecipe(steps, allowed) {
  const step = steps.steps.find(s => s.module === 'ground_sit');
  if (!step) return;
  const recipe = readFileSync(step.params);
  const { compression } = JSON.parse(recipe);
  if (!compression) return;
  const actions = ['authored_sit_down', 'authored_sit', 'authored_rise_sit'];
  check(same(new Set(actions), new Set(Object.keys(compression)))
    && actions.every(name => allowed.includes(name)), 'seated compression actions');
  return { curves: compression, sha256: digest(recipe) };
}

// Match pose_solver.sample: monotone cubic interpolation, with level ends
// and a hold beyond the last declared key.
function compressionSamples(keys, count) {
  check(keys.length && keys[0][0] === 0, 'first compression key');
  const values = keys.map(([frame, weights], i) => {
    const value = weights[COMPRESSION];
    check(Number.isInteger(frame) && frame < count && (!i || frame > keys[i - 1][0])
      && same(Object.keys(weights), [COMPRESSION]) && Number.isFinite(value) && value >= 0 && value <= 1,
      'compression key and weight');
    return value;
  });
  const span = i => keys[i + 1][0] - keys[i][0];
  const slope = i => (values[i + 1] - values[i]) / span(i);
  const tangents = values.map((_, i) => {
    if (!i || i === values.length - 1 || slope(i - 1) * slope(i) <= 0) return 0;
    const a = 2 * span(i) + span(i - 1);
    const b = span(i) + 2 * span(i - 1);
    return (a + b) / (a / slope(i - 1) + b / slope(i));
  });
  let i = 0;
  return Array.from({ length: count }, (_, frame) => {
    while (i + 1 < keys.length && frame >= keys[i + 1][0]) i++;
    if (i === keys.length - 1) return values[i];
    const h = span(i);
    const t = (frame - keys[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * values[i] + (t3 - 2 * t2 + t) * h * tangents[i]
      + (-2 * t3 + 3 * t2) * values[i + 1] + (t3 - t2) * h * tangents[i + 1];
  });
}

// The original two neutral samples become one row per frame. Compare the
// entire packed weight buffer, including every unchanged neighbouring shape.
function checkCompression(old, next, targets, samples) {
  const slot = targets.indexOf(COMPRESSION);
  check(old.sampler.input.count === 2 && old.values.count === targets.length * 2
    && old.values.bufferView.bytes.every(b => b === 0), 'neutral compression baseline');
  const times = Buffer.alloc(samples.length * 4);
  const weights = Buffer.alloc(samples.length * targets.length * 4);
  for (const [i, value] of samples.entries()) {
    times.writeFloatLE(i / 30, i * 4);
    weights.writeFloatLE(value, (i * targets.length + slot) * 4);
  }
  const expand = (a, bytes) => ({ ...a, count: bytes.length / 4,
    bufferView: { ...a.bufferView, byteLength: bytes.length, bytes } });
  check(same(next.sampler, { ...old.sampler, input: expand(old.sampler.input, times) })
    && same(next.values, expand(old.values, weights)), 'declared compression samples');
}

function checkClips(base, candidate, { allowed, plume, retimed, compression }) {
  const added = plume?.joints ?? [];
  const nodes = byName(base.json.nodes);
  const compressionCounts = {};
  const previous = byName(base.json.animations);
  const clips = byName(candidate.json.animations);
  check(same(new Set(clips.keys()), new Set(previous.keys())), 'clip selection');
  const changed = {};
  let preserved = 0;
  let extra = 0;
  for (const [name, clip] of previous) {
    const tracks = channels(candidate, clips.get(name));
    const duration = Math.max(...clip.samplers.map(s => base.json.accessors[s.input].max[0]));
    const keys = compression?.curves[name];
    const samples = keys && compressionSamples(keys, Math.round(duration * 30) + 1);
    let compressed = 0;
    for (const [key, old] of channels(base, clip)) {
      const next = tracks.get(key);
      check(next, 'existing tracks in ' + name);
      tracks.delete(key);
      const sameTiming = same(old.sampler, next.sampler);
      const targets = samples && old.path === 'weights'
        && base.json.meshes[nodes.get(old.name).mesh].extras?.targetNames;
      if (targets && targets.includes(COMPRESSION)) {
        checkCompression(old, next, targets, samples);
        compressed++;
      } else if (retimed[name]) {
        checkRetimed(base, candidate, old, next, retimed[name]);
      } else if (sameTiming && same(old.values, next.values)) {
        preserved++;
        continue;
      } else {
        check(sameTiming && allowed.includes(name) && ['rotation', 'translation'].includes(next.path)
          && same(layout(old.values), layout(next.values)),
          'original channel bytes in ' + name);
        checkSamples(candidate, next, duration);
      }
      changed[name] = (changed[name] ?? 0) + 1;
    }
    if (samples) {
      check(compressed === 3, 'both coats and sweater compression');
      compressionCounts[name] = samples.length;
    }
    const grid = plume && controlGrid(base, clip, plume);
    for (const track of tracks.values()) {
      check(added.includes(track.name) && ['rotation', 'translation', 'scale'].includes(track.path),
        'additional channels in ' + name);
      checkSamples(candidate, track, duration, grid);
    }
    check(tracks.size === 3 * added.length, 'complete control tracks in ' + name);
    extra += tracks.size;
  }
  check(same(new Set(Object.keys(changed)), new Set(allowed)), 'intended clip edits');
  return { clips: clips.size, preservedChannels: preserved, addedChannels: extra, changedChannels: changed,
    ...(compression ? { compression: { target: COMPRESSION, recipeSha256: compression.sha256,
      meshes: 3, samplesPerMesh: compressionCounts } } : {}),
    ...(Object.keys(retimed).length ? { retimedSamplesAt30Hz: retimed } : {}) };
}

export function checkMotion(stepsFile, candidateFile) {
  const steps = json(stepsFile);
  const registry = json(new URL('./dogs.json', import.meta.url));
  const baseline = steps.baseline ?? json(join(dirname(steps.scene), 'round3.json')).files.glb;
  check(resolve(baseline.path) === resolve(steps.scene.replace(/\.blend$/, '.glb')), 'matching scene and export');
  if (steps.baseline) check(hash(steps.scene) === steps.sha256, 'pinned scene');
  const sourceSha256 = hash(steps.source);
  const baselineSha256 = hash(baseline.path);
  check(sourceSha256 === registry.dogs[steps.dog].source.sha256 && baselineSha256 === baseline.sha256,
    'approved inputs');
  const source = readGlb(steps.source);
  const base = readGlb(baseline.path);
  const candidate = readGlb(candidateFile);
  const step = steps.steps.find(s => s.module === 'plume_controls' || s.module === 'gravity_plume' || s.module === 'loose_plume');
  const plume = step && json(step.params);
  const allowed = plume ? [...Object.keys(plume.seat.actions), plume.hello.action] : steps.review;
  check(Array.isArray(allowed) && allowed.length && new Set(allowed).size === allowed.length,
    'explicit animation edits');
  const approved = surface(candidate);
  check(same(approved, surface(source)) && same(approved, surface(base)), 'approved surface and textures');
  check(same(rig(base), rig(candidate, plume)), 'scene, nodes and existing bind transforms');
  const skinTransfers = checkSkins(base, candidate, plume);
  const addedJoints = plume?.joints ?? [];
  const animation = checkClips(base, candidate, { allowed, plume, retimed: retiming(steps, allowed),
    compression: compressionRecipe(steps, allowed) });
  return {
    sourceSha256, baselineSha256, candidateSha256: hash(candidateFile),
    meshes: approved.geometry.size, images: approved.images.length, materials: approved.materials.length,
    morphTargets: candidate.json.meshes.reduce((n, m) => n + (m.primitives[0].targets?.length ?? 0), 0),
    originalJoints: jointNames(base).length, addedJoints, skinTransfers, ...animation,
  };
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
    check(positionals.length === 2, 'usage: node check-motion.mjs <steps.json> <combined.glb> [--out report.json]');
    const report = JSON.stringify(checkMotion(...positionals), null, 2) + '\n';
    if (values.out) writeFileSync(values.out, report);
    process.stdout.write(report);
  } catch (err) {
    console.error('Review ' + (err instanceof Review ? err.message : 'the recipe, GLB inputs and output path') + '.');
    process.exitCode = 1;
  }
}
