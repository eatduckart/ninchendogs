#!/usr/bin/env node
// Decode-compare the approved model core of an original GLB and a re-rigged GLB, without a 3D library.
//
//   node scripts/assets/meshy/compare-glb.mjs <original.glb> <rerigged.glb> [--node CarrySocket] [--out report.json]
//
// Per mesh (matched by name): every vertex of each file is matched to the other file's vertex with the
// same position and UV (to 1e-6 m / 1e-6), then normals, UVs and every morph target's position and normal
// deltas are compared; triangles are compared as sets of matched vertices; morph target names and default
// weights, materials (every level, texture references resolved to sampler settings and image bytes, so
// a wrap mode or KHR_texture_transform change shows), each mesh's material, embedded image bytes (SHA-256),
// the extras of every node that has them, and extensionsUsed are compared too. Skin attributes (JOINTS_0,
// WEIGHTS_0) are expected to differ and are only summarised. --node compares a node's bind-pose world
// matrix (position in mm, rotation in degrees). Exit code 1 when a check fails. Read-only.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));

/**
 * A path as a committed report shows it: relative to this repo, or to the earlier game's checkout
 * (as assets-source/dogs/SOURCES.json writes origins), never a machine's own folders.
 */
export function reportPath(file) {
  const absolute = path.resolve(file);
  const inRepo = path.relative(REPO, absolute);
  if (inRepo && !inRepo.startsWith('..') && !path.isAbsolute(inRepo)) return inRepo.split(path.sep).join('/');
  const parts = absolute.split(/[\\/]/);
  const game = parts.lastIndexOf('game');
  return game > 0 ? `old repo: ${parts.slice(game).join('/')}` : path.basename(absolute);
}

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const READERS = {
  5120: ['getInt8', 1], 5121: ['getUint8', 1], 5122: ['getInt16', 2], 5123: ['getUint16', 2],
  5125: ['getUint32', 4], 5126: ['getFloat32', 4],
};
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export function readGlb(path) {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a GLB`);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOff);
  const bin = buf.subarray(binOff + 8, binOff + 8 + binLen);
  return { json, bin, view: new DataView(bin.buffer, bin.byteOffset, bin.byteLength) };
}

function readView(g, bvIndex, byteOffset, componentType, count, comps, normalized) {
  const bv = g.json.bufferViews[bvIndex];
  const [fn, size] = READERS[componentType];
  const stride = bv.byteStride || size * comps;
  const base = (bv.byteOffset || 0) + (byteOffset || 0);
  const out = new Float64Array(count * comps);
  for (let i = 0; i < count; i += 1) {
    for (let c = 0; c < comps; c += 1) {
      let v = g.view[fn](base + i * stride + c * size, true);
      if (normalized && NORM[componentType]) v = Math.max(v / NORM[componentType], -1);
      out[i * comps + c] = v;
    }
  }
  return out;
}

export function accessor(g, index) {
  const a = g.json.accessors[index];
  const comps = COMPONENTS[a.type];
  let data = a.bufferView !== undefined
    ? readView(g, a.bufferView, a.byteOffset, a.componentType, a.count, comps, a.normalized)
    : new Float64Array(a.count * comps);
  if (a.sparse) {
    const s = a.sparse;
    const idx = readView(g, s.indices.bufferView, s.indices.byteOffset, s.indices.componentType, s.count, 1, false);
    const val = readView(g, s.values.bufferView, s.values.byteOffset, a.componentType, s.count, comps, a.normalized);
    data = Float64Array.from(data);
    for (let i = 0; i < s.count; i += 1) for (let c = 0; c < comps; c += 1) data[idx[i] * comps + c] = val[i * comps + c];
  }
  return { data, comps, count: a.count };
}

export function meshData(g, mesh) {
  if (mesh.primitives.length !== 1) throw new Error(`mesh ${mesh.name}: ${mesh.primitives.length} primitives (one expected)`);
  const p = mesh.primitives[0];
  const get = (k) => (p.attributes[k] !== undefined ? accessor(g, p.attributes[k]) : null);
  const pos = get('POSITION');
  const indices = p.indices !== undefined ? accessor(g, p.indices).data : Float64Array.from({ length: pos.count }, (_, i) => i);
  return {
    name: mesh.name, pos, nrm: get('NORMAL'), uv: get('TEXCOORD_0'), joints: get('JOINTS_0'), weights: get('WEIGHTS_0'),
    indices, material: p.material,
    targets: (p.targets ?? []).map((t) => ({ pos: t.POSITION !== undefined ? accessor(g, t.POSITION) : null,
      nrm: t.NORMAL !== undefined ? accessor(g, t.NORMAL) : null })),
    targetNames: mesh.extras?.targetNames ?? null, weightsDefault: mesh.weights ?? null,
  };
}

// Vertices match when position and UV agree within TOL (float32 round-trip noise is ~1e-7).
const TOL = 2e-6;
const CELL = 1e-4;
const cell = (v) => Math.floor(v / CELL);
function cellKey(x, y, z) { return `${x},${y},${z}`; }
function buildGrid(m) {
  const grid = new Map();
  const p = m.pos.data;
  for (let i = 0; i < m.pos.count; i += 1) {
    const k = cellKey(cell(p[i * 3]), cell(p[i * 3 + 1]), cell(p[i * 3 + 2]));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  return grid;
}
function candidates(A, grid, B, i) {
  const p = B.pos.data;
  const cx = cell(p[i * 3]); const cy = cell(p[i * 3 + 1]); const cz = cell(p[i * 3 + 2]);
  const out = [];
  for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1) {
    for (const j of grid.get(cellKey(cx + dx, cy + dy, cz + dz)) ?? []) {
      if (vecDiff(A.pos.data, j, p, i, 3) > TOL) continue;
      if (A.uv && B.uv && vecDiff(A.uv.data, j, B.uv.data, i, 2) > TOL) continue;
      out.push(j);
    }
  }
  return out;
}

function vecDiff(a, ia, b, ib, n) {
  let d = 0;
  for (let c = 0; c < n; c += 1) d = Math.max(d, Math.abs(a[ia * n + c] - b[ib * n + c]));
  return d;
}

function angleDeg(a, ia, b, ib) {
  let dot = 0; let la = 0; let lb = 0; let same = true;
  for (let c = 0; c < 3; c += 1) {
    dot += a[ia * 3 + c] * b[ib * 3 + c]; la += a[ia * 3 + c] ** 2; lb += b[ib * 3 + c] ** 2;
    if (a[ia * 3 + c] !== b[ib * 3 + c]) same = false;
  }
  // Identical values (zero-length normals included, which some approved meshes have) are 0 degrees apart.
  if (same) return 0;
  if (la === 0 || lb === 0) return 90;
  return (Math.acos(Math.max(-1, Math.min(1, dot / Math.sqrt(la * lb)))) * 180) / Math.PI;
}

/** For every vertex of `to`, the index of the `from` vertex with the same position and UV (within TOL)
 *  and the closest normal, or -1. */
export function matchVertices(from, to) {
  const grid = buildGrid(from);
  const out = new Int32Array(to.pos.count).fill(-1);
  for (let i = 0; i < to.pos.count; i += 1) {
    const cands = candidates(from, grid, to, i);
    if (!cands.length) continue;
    let best = cands[0]; let bestAng = Infinity;
    if (from.nrm && to.nrm) for (const c of cands) { const ang = angleDeg(from.nrm.data, c, to.nrm.data, i); if (ang < bestAng) { bestAng = ang; best = c; } }
    out[i] = best;
  }
  return out;
}

function compareMesh(A, B) {
  const grid = buildGrid(A);
  const match = new Int32Array(B.pos.count).fill(-1);
  const covered = new Uint8Array(A.pos.count);
  let maxPos = 0; let maxUv = 0; let maxNrmDeg = 0; let unmatched = 0;
  const tPos = A.targets.map(() => 0);
  const tNrm = A.targets.map(() => 0);
  const tNrmOver = A.targets.map(() => 0);
  for (let i = 0; i < B.pos.count; i += 1) {
    const cands = candidates(A, grid, B, i);
    if (!cands.length) { unmatched += 1; continue; }
    // Closest normal; among equally close ones, the same index, then one not matched yet.
    let best = cands[0]; let bestAng = Infinity; let bestRank = 3;
    for (const c of cands) {
      const ang = A.nrm && B.nrm ? angleDeg(A.nrm.data, c, B.nrm.data, i) : 0;
      const rank = c === i ? 0 : (covered[c] ? 2 : 1);
      if (ang < bestAng - 1e-9 || (Math.abs(ang - bestAng) <= 1e-9 && rank < bestRank)) { bestAng = ang; best = c; bestRank = rank; }
    }
    match[i] = best;
    covered[best] = 1;
    maxPos = Math.max(maxPos, vecDiff(A.pos.data, best, B.pos.data, i, 3));
    if (A.uv && B.uv) maxUv = Math.max(maxUv, vecDiff(A.uv.data, best, B.uv.data, i, 2));
    if (A.nrm && B.nrm) maxNrmDeg = Math.max(maxNrmDeg, bestAng);
    A.targets.forEach((t, k) => {
      const u = B.targets[k];
      if (!u) return;
      if (t.pos && u.pos) tPos[k] = Math.max(tPos[k], vecDiff(t.pos.data, best, u.pos.data, i, 3));
      if (t.nrm && u.nrm) {
        const dn = vecDiff(t.nrm.data, best, u.nrm.data, i, 3);
        tNrm[k] = Math.max(tNrm[k], dn);
        if (dn > 0.05) tNrmOver[k] += 1;
      }
    });
  }
  // Triangles as sets of original vertex indices.
  const triKey = (a, b, c) => [a, b, c].sort((x, y) => x - y).join(',');
  // Triangles of B through the match, then through the position/UV class (duplicate vertices collapse).
  const cls = new Int32Array(A.pos.count);
  for (let i = 0; i < A.pos.count; i += 1) {
    const c = candidates(A, grid, A, i);
    cls[i] = c.length ? Math.min(...c) : i;
  }
  const triAc = new Map();
  for (let t = 0; t < A.indices.length; t += 3) {
    const k = triKey(cls[A.indices[t]], cls[A.indices[t + 1]], cls[A.indices[t + 2]]);
    triAc.set(k, (triAc.get(k) ?? 0) + 1);
  }
  const triBc = new Map();
  let triUnmatched = 0;
  for (let t = 0; t < B.indices.length; t += 3) {
    const m = [match[B.indices[t]], match[B.indices[t + 1]], match[B.indices[t + 2]]];
    if (m.some((x) => x < 0)) { triUnmatched += 1; continue; }
    const k = triKey(cls[m[0]], cls[m[1]], cls[m[2]]);
    triBc.set(k, (triBc.get(k) ?? 0) + 1);
  }
  let triDiff = 0;
  for (const [k, n] of triAc) triDiff += Math.abs(n - (triBc.get(k) ?? 0));
  for (const [k, n] of triBc) if (!triAc.has(k)) triDiff += n;
  const influences = (m) => {
    if (!m.weights) return null;
    let max = 0; let sumMin = Infinity; let sumMax = -Infinity;
    for (let i = 0; i < m.weights.count; i += 1) {
      let n = 0; let s = 0;
      for (let c = 0; c < 4; c += 1) { const w = m.weights.data[i * 4 + c]; if (w > 0) n += 1; s += w; }
      max = Math.max(max, n); sumMin = Math.min(sumMin, s); sumMax = Math.max(sumMax, s);
    }
    return { maxInfluences: max, weightSum: [Number(sumMin.toFixed(5)), Number(sumMax.toFixed(5))] };
  };
  const same = (x, y) => Boolean(x && y && x.data.length === y.data.length && x.data.every((v, k) => v === y.data[k]));
  const identical = {
    POSITION: same(A.pos, B.pos), NORMAL: A.nrm ? same(A.nrm, B.nrm) : null, TEXCOORD_0: A.uv ? same(A.uv, B.uv) : null,
    indices: A.indices.length === B.indices.length && A.indices.every((v, k) => v === B.indices[k]),
    morphTargets: A.targets.length === B.targets.length && A.targets.every((t, k) => same(t.pos, B.targets[k].pos)
      && (!t.nrm || same(t.nrm, B.targets[k].nrm))),
  };
  return {
    decodedValuesIdentical: identical,
    vertices: { original: A.pos.count, rerigged: B.pos.count, reriggedUnmatched: unmatched,
      originalNotCovered: A.pos.count - covered.reduce((s, x) => s + x, 0) },
    triangles: { original: A.indices.length / 3, rerigged: B.indices.length / 3, unmatched: triUnmatched, multisetDifference: triDiff },
    maxDifference: { positionM: maxPos, uv: maxUv, normalDeg: Number(maxNrmDeg.toFixed(4)) },
    morphTargets: {
      names: { original: A.targetNames, rerigged: B.targetNames, same: JSON.stringify(A.targetNames) === JSON.stringify(B.targetNames) },
      defaultWeights: { original: A.weightsDefault, rerigged: B.weightsDefault },
      maxPositionDeltaDifferenceM: tPos, maxNormalDeltaDifference: tNrm.map((x) => Number(x.toFixed(6))),
      verticesWithNormalDeltaDifferenceOver005: tNrmOver,
    },
    skin: { original: influences(A), rerigged: influences(B) },
  };
}

function worldMatrices(g) {
  const nodes = g.json.nodes ?? [];
  const parent = new Map();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
  const local = (n) => {
    if (n.matrix) return n.matrix.slice();
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
    const [sx, sy, sz] = n.scale ?? [1, 1, 1];
    const [tx, ty, tz] = n.translation ?? [0, 0, 0];
    return [
      (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
      2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
      2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
      tx, ty, tz, 1];
  };
  const mul = (a, b) => {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  const cache = new Map();
  const world = (i) => {
    if (!cache.has(i)) cache.set(i, parent.has(i) ? mul(world(parent.get(i)), local(nodes[i])) : local(nodes[i]));
    return cache.get(i);
  };
  return { world, find: (name) => nodes.findIndex((n) => n.name === name), parent };
}

function compareNode(A, B, name) {
  const wa = worldMatrices(A); const wb = worldMatrices(B);
  const ia = wa.find(name); const ib = wb.find(name);
  if (ia < 0 || ib < 0) return { node: name, found: { original: ia >= 0, rerigged: ib >= 0 } };
  const ma = wa.world(ia); const mb = wb.world(ib);
  const pos = Math.hypot(ma[12] - mb[12], ma[13] - mb[13], ma[14] - mb[14]);
  let worstAxis = 0;
  for (let c = 0; c < 3; c += 1) {
    const a = ma.slice(c * 4, c * 4 + 3); const b = mb.slice(c * 4, c * 4 + 3);
    const la = Math.hypot(...a); const lb = Math.hypot(...b);
    const d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
    worstAxis = Math.max(worstAxis, (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI);
  }
  const parentName = (g, w, i) => (w.parent.has(i) ? g.json.nodes[w.parent.get(i)].name : null);
  return { node: name, positionDifferenceMm: Number((pos * 1000).toFixed(4)), axisDifferenceDeg: Number(worstAxis.toFixed(4)),
    parent: { original: parentName(A, wa, ia), rerigged: parentName(B, wb, ib) },
    reriggedIsJoint: (B.json.skins ?? []).some((s) => s.joints.includes(ib)) };
}

function imageHashes(g) {
  return (g.json.images ?? []).map((im) => {
    const bv = g.json.bufferViews[im.bufferView];
    const bytes = g.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    return { name: im.name ?? null, mimeType: im.mimeType, bytes: bv.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
  });
}

/** JSON with keys sorted at every level (a replacer array would drop nested keys). */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** A material with its name dropped and every texture reference resolved to what it means (the sampler's
 *  settings, the image bytes' SHA-256, the texture's name), so files that order textures differently
 *  still compare equal and any change of a wrap mode, filter, transform or image shows. */
function resolvedMaterial(g, m, hashes) {
  const rest = JSON.parse(JSON.stringify(m));
  delete rest.name;
  const resolve = (node) => {
    if (Array.isArray(node)) { node.forEach(resolve); return; }
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (k.endsWith('Texture') && v && typeof v === 'object' && Number.isInteger(v.index)) {
        const tex = g.json.textures?.[v.index] ?? {};
        node[k] = { ...v, index: undefined, texture: { name: tex.name ?? null,
          sampler: tex.sampler !== undefined ? (g.json.samplers?.[tex.sampler] ?? {}) : null,
          image: tex.source !== undefined ? hashes[tex.source]?.sha256 ?? null : null } };
        delete node[k].index;
      }
      resolve(node[k]);
    }
  };
  resolve(rest);
  return canonical(rest);
}

export function compare(origPath, newPath, { node } = {}) {
  const A = readGlb(origPath); const B = readGlb(newPath);
  const meshes = {};
  for (const ma of A.json.meshes) {
    const mb = B.json.meshes.find((m) => m.name === ma.name);
    meshes[ma.name] = mb ? compareMesh(meshData(A, ma), meshData(B, mb)) : { missing: true };
  }
  const imgA = imageHashes(A); const imgB = imageHashes(B);
  const matA = (A.json.materials ?? []).map((m) => ({ name: m.name, json: resolvedMaterial(A, m, imgA) }));
  const matB = (B.json.materials ?? []).map((m) => ({ name: m.name, json: resolvedMaterial(B, m, imgB) }));
  const materials = matA.map((m) => {
    const o = matB.find((x) => x.name === m.name);
    return { name: m.name, present: Boolean(o), same: Boolean(o) && o.json === m.json, original: m.json, rerigged: o?.json ?? null };
  });
  // Which material each approved mesh uses, by name.
  const meshMaterial = (g, mesh) => {
    const p = mesh?.primitives?.[0];
    return p?.material !== undefined ? g.json.materials?.[p.material]?.name ?? null : null;
  };
  const meshMaterials = Object.fromEntries((A.json.meshes ?? []).map((ma) => {
    const mb = (B.json.meshes ?? []).find((m) => m.name === ma.name);
    const a = meshMaterial(A, ma); const b = meshMaterial(B, mb);
    return [ma.name, { original: a, rerigged: b, same: a === b }];
  }));
  // Extras of every node of the original that has any, by node name.
  const nodeExtras = Object.fromEntries((A.json.nodes ?? []).filter((n) => n.extras !== undefined).map((n) => {
    const o = (B.json.nodes ?? []).find((x) => x.name === n.name);
    return [n.name, { present: Boolean(o), same: Boolean(o) && canonical(o.extras ?? null) === canonical(n.extras) }];
  }));
  const extUsedA = [...(A.json.extensionsUsed ?? [])].sort();
  const extUsedB = [...(B.json.extensionsUsed ?? [])].sort();
  const report = {
    original: reportPath(origPath), rerigged: reportPath(newPath), meshes,
    images: { original: imgA, rerigged: imgB, sameBytes: JSON.stringify(imgA.map((i) => i.sha256)) === JSON.stringify(imgB.map((i) => i.sha256)) },
    materials,
    materialsNote: 'compared with keys sorted at every level and texture references resolved to sampler settings, image SHA-256 and texture name',
    meshMaterials,
    nodeExtras,
    extensionsUsed: { original: extUsedA, rerigged: extUsedB, missing: extUsedA.filter((e) => !extUsedB.includes(e)) },
    node: node ? compareNode(A, B, node) : null,
    skins: (B.json.skins ?? []).map((s) => ({ name: s.name ?? null, joints: s.joints.length })),
    animations: (B.json.animations ?? []).map((a) => {
      let d = 0;
      for (const s of a.samplers) d = Math.max(d, B.json.accessors[s.input].max?.[0] ?? 0);
      const paths = {};
      for (const c of a.channels) paths[c.target.path] = (paths[c.target.path] ?? 0) + 1;
      return { name: a.name, seconds: Number(d.toFixed(5)), channels: paths };
    }),
  };
  const fails = [];
  for (const [name, m] of Object.entries(meshes)) {
    if (m.missing) { fails.push(`${name}: missing`); continue; }
    if (m.vertices.reriggedUnmatched || m.vertices.originalNotCovered) fails.push(`${name}: vertices do not match`);
    if (m.triangles.unmatched || m.triangles.multisetDifference) fails.push(`${name}: triangles differ`);
    if (m.maxDifference.positionM > 1e-6 || m.maxDifference.uv > 1e-6) fails.push(`${name}: positions or UVs differ`);
    if (m.maxDifference.normalDeg > 0.5) fails.push(`${name}: normals differ by ${m.maxDifference.normalDeg} deg`);
    if (!m.morphTargets.names.same) fails.push(`${name}: morph target names differ`);
    if (m.morphTargets.maxPositionDeltaDifferenceM.some((x) => x > 1e-6)) fails.push(`${name}: morph targets differ`);
  }
  if (!report.images.sameBytes) fails.push('images differ');
  if (materials.some((m) => !m.same)) fails.push(`materials differ: ${materials.filter((m) => !m.same).map((m) => m.name).join(', ')}`);
  for (const [name, m] of Object.entries(meshMaterials)) if (!m.same) fails.push(`${name}: material ${m.rerigged} instead of ${m.original}`);
  for (const [name, n] of Object.entries(nodeExtras)) if (!n.same) fails.push(`node ${name}: extras ${n.present ? 'differ' : 'missing (no such node)'}`);
  const materialText = canonical(A.json.materials ?? []);
  const lacking = report.extensionsUsed.missing.filter((e) => materialText.includes(JSON.stringify(e)));
  if (lacking.length) fails.push(`extensionsUsed lacks ${lacking.join(', ')}, which the approved materials use`);
  if (report.node && !(report.node.positionDifferenceMm < 0.01 && report.node.axisDifferenceDeg < 0.01)) fails.push(`node ${node} moved`);
  report.fails = fails;
  return report;
}

if (process.argv[1]?.endsWith('compare-glb.mjs')) {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const files = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
  const report = compare(files[0], files[1], { node: opt('--node') });
  const out = opt('--out');
  if (out) writeFileSync(out, `${JSON.stringify(report, null, 1)}\n`);
  console.log(JSON.stringify({ meshes: Object.fromEntries(Object.entries(report.meshes).map(([k, v]) => [k, v.missing ? 'missing'
    : { vertices: v.vertices, triangles: v.triangles, maxDifference: v.maxDifference,
      morph: { same: v.morphTargets.names.same, pos: v.morphTargets.maxPositionDeltaDifferenceM, nrm: v.morphTargets.maxNormalDeltaDifference,
        nrmOver005: v.morphTargets.verticesWithNormalDeltaDifferenceOver005 },
      skin: v.skin }])),
  images: report.images.sameBytes, materials: report.materials.map((m) => [m.name, m.same]), node: report.node,
  skins: report.skins, animations: report.animations.length, fails: report.fails }, null, 1));
  process.exitCode = report.fails.length ? 1 : 0;
}
