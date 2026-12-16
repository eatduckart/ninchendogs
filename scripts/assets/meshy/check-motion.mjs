#!/usr/bin/env node
// Run from the repository root after grafting.
// node scripts/assets/meshy/check-motion.mjs <steps.json> <combined.glb> [--out report.json]
//
// Compare the approved surface to the original and the rig and tracks to the
// pinned input export. Resolve references before comparing actual bytes so
// export order and buffer offsets do not matter. This complements compare-glb.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual as same, parseArgs } from 'node:util';
import { accessor, readGlb } from './compare-glb.mjs';

const json = file => JSON.parse(readFileSync(file, 'utf8'));
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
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
    check(added.length === 2 && same(joints.splice(-2), added), 'appended controls');
    check(same(tree.get(parent).children, [added[0]]), 'control parent');
    tree.get(parent).children = [];
    for (const [i, name] of added.entries()) {
      const node = tree.get(name);
      check(same(node.children, added.slice(i + 1)) && node.mesh === undefined && node.skin === undefined,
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
  const { arc, tip, parent, pelvis, root, joints: [first, second] } = plume;
  const { rotation: [qx, qy, qz, qw], translation: [tx, ty, tz], scale } =
    g.json.nodes.find(n => n.name === g.json.skins[0].name);
  check(!qx && !qz && !scale, 'upright armature');
  const positions = accessor(g, g.json.meshes[meshIndex].primitives[0].attributes.POSITION).data;
  check(same(layout(before.joints), layout(after.joints)) && same(layout(before.weights), layout(after.weights)),
    'coat skin layout');
  const stats = { meshIndex, vertices: 0, arc: 0, tip: 0, maxWeightDeltaAfterFolding: 0 };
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
    check(next.has(first) || next.has(second), 'skin outside the control region');
    if (next.has(first)) {
      check(distal >= arc.minWeight && back >= arc.minBackMm && height >= arc.minHeightMm
        && !next.has(parent), 'upper control region');
      next.set(parent, next.get(first));
      next.delete(first);
      stats.arc++;
    }
    if (next.has(second)) {
      check(old.has(pelvis) && distal + (old.get(root) ?? 0) > tip.minTail && back > tip.backMm[0]
        && height > tip.heightMm[0] && height < tip.heightMm.at(-1), 'lower control region');
      next.set(pelvis, (next.get(pelvis) ?? 0) + next.get(second));
      next.delete(second);
      stats.tip++;
    }
    check(next.size === old.size, 'donor count');
    for (const [id, weight] of old) {
      const delta = Math.abs(weight - next.get(id));
      check(delta <= 1e-6, 'donor weights');
      stats.maxWeightDeltaAfterFolding = Math.max(stats.maxWeightDeltaAfterFolding, delta);
    }
    stats.vertices++;
  }
  check(stats.arc && stats.tip, 'active controls');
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

function checkSamples(g, track, duration) {
  const times = accessor(g, track.input).data;
  const samples = accessor(g, track.output);
  check(track.sampler.interpolation === 'LINEAR' && track.sampler.input.type === 'SCALAR'
    && track.sampler.input.componentType === 5126 && track.values.componentType === 5126
    && times.length === samples.count && samples.comps === (track.path === 'rotation' ? 4 : 3)
    && samples.data.every(Number.isFinite), 'transform samples');
  check(times[0] >= 0 && times.at(-1) <= duration + 1e-6 && times.every((t, i) => !i || t > times[i - 1]),
    'sample times within the clip');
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

function checkClips(base, candidate, allowed, added, retimed) {
  const previous = byName(base.json.animations);
  const clips = byName(candidate.json.animations);
  check(same(new Set(clips.keys()), new Set(previous.keys())), 'clip selection');
  const changed = {};
  let preserved = 0;
  let extra = 0;
  for (const [name, clip] of previous) {
    const tracks = channels(candidate, clips.get(name));
    const duration = Math.max(...clip.samplers.map(s => base.json.accessors[s.input].max[0]));
    for (const [key, old] of channels(base, clip)) {
      const next = tracks.get(key);
      check(next, 'existing tracks in ' + name);
      tracks.delete(key);
      const sameTiming = same(old.sampler, next.sampler);
      if (retimed[name]) {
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
    for (const track of tracks.values()) {
      check(added.includes(track.name) && ['rotation', 'translation', 'scale'].includes(track.path),
        'additional channels in ' + name);
      checkSamples(candidate, track, duration);
    }
    check(tracks.size === 3 * added.length, 'complete control tracks in ' + name);
    extra += tracks.size;
  }
  check(same(new Set(Object.keys(changed)), new Set(allowed)), 'intended clip edits');
  return { clips: clips.size, preservedChannels: preserved, addedChannels: extra, changedChannels: changed,
    ...(Object.keys(retimed).length ? { retimedSamplesAt30Hz: retimed } : {}) };
}

export function checkMotion(stepsFile, candidateFile) {
  const steps = json(stepsFile);
  const registry = json(new URL('./dogs.json', import.meta.url));
  const baseline = steps.baseline ?? json(join(dirname(steps.scene), 'round3.json')).files.glb;
  const sourceSha256 = hash(steps.source);
  const baselineSha256 = hash(baseline.path);
  check(sourceSha256 === registry.dogs[steps.dog].source.sha256 && baselineSha256 === baseline.sha256,
    'approved inputs');
  const source = readGlb(steps.source);
  const base = readGlb(baseline.path);
  const candidate = readGlb(candidateFile);
  const step = steps.steps.find(s => s.module === 'plume_controls');
  const plume = step && json(step.params);
  const allowed = plume ? [...Object.keys(plume.seat.actions), plume.hello.action] : steps.review;
  check(Array.isArray(allowed), 'explicit animation edits');
  const approved = surface(candidate);
  check(same(approved, surface(source)) && same(approved, surface(base)), 'approved surface and textures');
  check(same(rig(base), rig(candidate, plume)), 'scene, nodes and existing bind transforms');
  const skinTransfers = checkSkins(base, candidate, plume);
  const addedJoints = plume?.joints ?? [];
  const animation = checkClips(base, candidate, allowed, addedJoints, retiming(steps, allowed));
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
