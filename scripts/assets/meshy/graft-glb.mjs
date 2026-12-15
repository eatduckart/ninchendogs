#!/usr/bin/env node
// Put the approved mesh data back into a re-rigged GLB, byte for byte.
//
//   node scripts/assets/meshy/graft-glb.mjs <original.glb> <exported.glb> <out.glb>
//
// Why: a Blender import/export round trip keeps positions and UVs but recomputes normals (up to about
// 0.6 degrees) and the morph targets' normal deltas, and splits a few vertices. The approved meshes and
// their eyelid morph targets must stay untouched, so for every mesh present in both files (by name) this
// writes the original primitive's accessors unchanged (POSITION, NORMAL, TEXCOORD_n, COLOR_n, indices,
// sparse or dense morph targets, the mesh's default morph weights and target names) and builds only
// JOINTS_0/WEIGHTS_0 anew, in the original vertex order, from the exported file's matching vertices
// (same position and UV, closest normal). When every exported material has an original material of the
// same name, the original materials, textures, samplers and images are written unchanged and in their
// original order (a Blender round trip can rewrite a sampler's per-axis wrap modes, a texture transform or
// a packed texture), and every primitive points at its material by name; otherwise only images whose
// bytes differ are replaced with the original's bytes. Nodes that exist in both files by name get the
// original node's extras back (the exporter runs without extras). Everything else (nodes, skin,
// animations) comes from the export. Fails when an original vertex has no match or when the matches
// carry different skin data.

import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readGlb, meshData, matchVertices } from './compare-glb.mjs';

const SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

class Writer {
  constructor() { this.parts = []; this.length = 0; this.views = []; this.accessors = []; this.viewCache = new Map(); this.accCache = new Map(); }

  addBytes(bytes, extra = {}) {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) { this.parts.push(Buffer.alloc(pad)); this.length += pad; }
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.length, ...extra });
    this.parts.push(Buffer.from(bytes));
    this.length += bytes.length;
    return this.views.length - 1;
  }

  copyView(g, tag, index) {
    const k = `${tag}:${index}`;
    if (!this.viewCache.has(k)) {
      const bv = g.json.bufferViews[index];
      const bytes = g.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
      const extra = {};
      if (bv.byteStride !== undefined) extra.byteStride = bv.byteStride;
      if (bv.target !== undefined) extra.target = bv.target;
      this.viewCache.set(k, this.addBytes(bytes, extra));
    }
    return this.viewCache.get(k);
  }

  copyAccessor(g, tag, index) {
    const k = `${tag}:${index}`;
    if (!this.accCache.has(k)) {
      const a = JSON.parse(JSON.stringify(g.json.accessors[index]));
      if (a.bufferView !== undefined) a.bufferView = this.copyView(g, tag, a.bufferView);
      if (a.sparse) {
        a.sparse.indices.bufferView = this.copyView(g, tag, a.sparse.indices.bufferView);
        a.sparse.values.bufferView = this.copyView(g, tag, a.sparse.values.bufferView);
      }
      this.accessors.push(a);
      this.accCache.set(k, this.accessors.length - 1);
    }
    return this.accCache.get(k);
  }

  addAccessor(bytes, meta) {
    const view = this.addBytes(bytes, { target: 34962 });
    this.accessors.push({ bufferView: view, ...meta });
    return this.accessors.length - 1;
  }

  glb(json) {
    json.buffers = [{ byteLength: this.length }];
    json.bufferViews = this.views;
    json.accessors = this.accessors;
    let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
    let bin = Buffer.concat(this.parts);
    bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
    header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);
    const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
    const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
    return Buffer.concat([header, jh, jsonBuf, bh, bin]);
  }
}

function rawAccessor(g, index) {
  // Raw (not normalised) values of a dense accessor, plus its layout.
  const a = g.json.accessors[index];
  const bv = g.json.bufferViews[a.bufferView];
  const comps = COMPONENTS[a.type]; const size = SIZES[a.componentType];
  const stride = bv.byteStride || comps * size;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const rows = [];
  for (let i = 0; i < a.count; i += 1) rows.push(g.bin.subarray(base + i * stride, base + i * stride + comps * size));
  return { rows, a };
}

const baseName = (n) => (typeof n === 'string' ? n.replace(/\.\d{3}$/, '') : n);

/** Extensions a glTF JSON actually uses (every key under any "extensions" object). */
function extensionsIn(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => extensionsIn(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'extensions' && v && typeof v === 'object') Object.keys(v).forEach((e) => out.add(e));
      extensionsIn(v, out);
    }
  }
  return out;
}

export function graft(origPath, exportedPath, outPath) {
  const A = readGlb(origPath); const B = readGlb(exportedPath);
  const json = JSON.parse(JSON.stringify(B.json));
  const w = new Writer();
  const report = { meshes: {}, images: [] };
  const done = new Set();
  // Approved materials (and everything they reference) restored when every exported one has its original.
  const origMat = new Map((A.json.materials ?? []).map((m, i) => [m.name, i]));
  const restoreMaterials = (B.json.materials ?? []).length > 0
    && (B.json.materials ?? []).every((m) => origMat.has(baseName(m.name)));
  const materialIndex = (bIndex) => (restoreMaterials && bIndex !== undefined
    ? origMat.get(baseName(B.json.materials[bIndex].name)) : bIndex);

  json.meshes.forEach((mb, mi) => {
    const ia = A.json.meshes.findIndex((m) => m.name === mb.name);
    if (ia < 0 || mb.primitives.length !== 1 || A.json.meshes[ia].primitives.length !== 1) {
      mb.primitives.forEach((p) => {
        for (const k of Object.keys(p.attributes)) p.attributes[k] = w.copyAccessor(B, 'B', p.attributes[k]);
        if (p.indices !== undefined) p.indices = w.copyAccessor(B, 'B', p.indices);
        (p.targets ?? []).forEach((t) => { for (const k of Object.keys(t)) t[k] = w.copyAccessor(B, 'B', t[k]); });
        if (p.material !== undefined) p.material = materialIndex(p.material);
      });
      report.meshes[mb.name] = { grafted: false };
      return;
    }
    const ma = A.json.meshes[ia];
    const pa = ma.primitives[0]; const pb = B.json.meshes[mi].primitives[0];
    const dA = meshData(A, ma); const dB = meshData(B, B.json.meshes[mi]);
    const match = matchVertices(dB, dA); // for each original vertex, the exported vertex
    const missing = match.reduce((n, x) => n + (x < 0 ? 1 : 0), 0);
    if (missing) throw new Error(`${mb.name}: ${missing} original vertices have no match in the export`);
    const joints = rawAccessor(B, pb.attributes.JOINTS_0);
    const weights = rawAccessor(B, pb.attributes.WEIGHTS_0);
    // Exported duplicates of one original vertex must carry the same skin.
    const back = matchVertices(dA, dB);
    let conflicts = 0;
    for (let j = 0; j < back.length; j += 1) {
      const i = back[j];
      if (i < 0) continue;
      const k = match[i];
      if (!joints.rows[k].equals(joints.rows[j]) || !weights.rows[k].equals(weights.rows[j])) conflicts += 1;
    }
    if (conflicts) throw new Error(`${mb.name}: ${conflicts} exported duplicates carry different skin data`);
    const jBytes = Buffer.concat(Array.from(match, (k) => joints.rows[k]));
    const wBytes = Buffer.concat(Array.from(match, (k) => weights.rows[k]));
    const prim = { attributes: {}, material: materialIndex(pb.material), mode: pa.mode ?? pb.mode };
    if (prim.mode === undefined) delete prim.mode;
    if (prim.material === undefined) delete prim.material;
    for (const [k, v] of Object.entries(pa.attributes)) {
      if (k === 'JOINTS_0' || k === 'WEIGHTS_0' || k.startsWith('JOINTS_') || k.startsWith('WEIGHTS_')) continue;
      prim.attributes[k] = w.copyAccessor(A, 'A', v);
    }
    const jm = joints.a; const wm = weights.a;
    prim.attributes.JOINTS_0 = w.addAccessor(jBytes, { componentType: jm.componentType, count: dA.pos.count, type: 'VEC4' });
    prim.attributes.WEIGHTS_0 = w.addAccessor(wBytes, { componentType: wm.componentType, count: dA.pos.count, type: 'VEC4',
      ...(wm.normalized ? { normalized: true } : {}) });
    if (pa.indices !== undefined) prim.indices = w.copyAccessor(A, 'A', pa.indices);
    if (pa.targets) prim.targets = pa.targets.map((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, w.copyAccessor(A, 'A', v)])));
    mb.primitives = [prim];
    if (ma.weights) mb.weights = ma.weights; else delete mb.weights;
    if (ma.extras) mb.extras = ma.extras; else delete mb.extras;
    report.meshes[mb.name] = { grafted: true, vertices: dA.pos.count, exportedVertices: dB.pos.count,
      morphTargets: (pa.targets ?? []).length };
    done.add(mb.name);
  });

  // Skins and animations from the export.
  (json.skins ?? []).forEach((s) => { if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = w.copyAccessor(B, 'B', s.inverseBindMatrices); });
  (json.animations ?? []).forEach((an) => an.samplers.forEach((sm) => {
    sm.input = w.copyAccessor(B, 'B', sm.input); sm.output = w.copyAccessor(B, 'B', sm.output);
  }));
  // Node extras of the approved file, by node name.
  const origNodes = new Map((A.json.nodes ?? []).filter((n) => n.name !== undefined).map((n) => [n.name, n]));
  report.nodeExtras = [];
  (json.nodes ?? []).forEach((n) => {
    const o = origNodes.get(n.name);
    if (o?.extras !== undefined && JSON.stringify(n.extras) !== JSON.stringify(o.extras)) {
      n.extras = JSON.parse(JSON.stringify(o.extras));
      report.nodeExtras.push(n.name);
    }
  });
  if (restoreMaterials) {
    // Approved materials, textures, samplers and images, unchanged and in their original order.
    json.materials = JSON.parse(JSON.stringify(A.json.materials));
    json.textures = A.json.textures ? JSON.parse(JSON.stringify(A.json.textures)) : undefined;
    json.samplers = A.json.samplers ? JSON.parse(JSON.stringify(A.json.samplers)) : undefined;
    json.images = (A.json.images ?? []).map((im) => {
      const out = JSON.parse(JSON.stringify(im));
      if (im.bufferView !== undefined) out.bufferView = w.copyView(A, 'A', im.bufferView);
      report.images.push({ name: im.name ?? null, bytes: 'original' });
      return out;
    });
    for (const k of ['textures', 'samplers', 'images']) if (json[k] === undefined || !json[k].length) delete json[k];
    report.materials = `original (${json.materials.length}, with their textures, samplers and images)`;
  } else (json.images ?? []).forEach((im) => {
    const bvB = B.json.bufferViews[im.bufferView];
    const bytesB = B.bin.subarray(bvB.byteOffset || 0, (bvB.byteOffset || 0) + bvB.byteLength);
    const ia = (A.json.images ?? []).findIndex((x) => x.name === im.name && x.mimeType === im.mimeType);
    let use = 'exported';
    if (ia >= 0) {
      const bvA = A.json.bufferViews[A.json.images[ia].bufferView];
      const bytesA = A.bin.subarray(bvA.byteOffset || 0, (bvA.byteOffset || 0) + bvA.byteLength);
      if (!bytesA.equals(bytesB)) { im.bufferView = w.copyView(A, 'A', A.json.images[ia].bufferView); use = 'original (export differed)'; }
      else { im.bufferView = w.copyView(B, 'B', im.bufferView); use = 'identical'; }
    } else im.bufferView = w.copyView(B, 'B', im.bufferView);
    report.images.push({ name: im.name ?? null, bytes: use });
  });
  json.asset = { ...json.asset, extras: { ...(json.asset.extras ?? {}),
    graftedFrom: { approvedMeshesFrom: origPath.split(/[\\/]/).pop(), skinAndAnimationsFrom: exportedPath.split(/[\\/]/).pop() } } };
  // Extensions: exactly those the result uses (restored materials may use ones the export did not).
  const rest = { ...json };
  const req = rest.extensionsRequired;
  delete rest.extensionsUsed;
  delete rest.extensionsRequired;
  const used = [...extensionsIn(rest)].sort();
  if (used.length) json.extensionsUsed = used; else delete json.extensionsUsed;
  if (req) json.extensionsRequired = req.filter((e) => used.includes(e));
  if (json.extensionsRequired && !json.extensionsRequired.length) delete json.extensionsRequired;
  report.extensionsUsed = used;
  const out = w.glb(json);
  writeFileSync(outPath, out);
  report.bytes = out.length;
  report.sha256 = createHash('sha256').update(out).digest('hex');
  return report;
}

if (process.argv[1]?.endsWith('graft-glb.mjs')) {
  const [orig, exported, out] = process.argv.slice(2);
  if (!out) { console.error('usage: graft-glb.mjs <original.glb> <exported.glb> <out.glb>'); process.exit(2); }
  try { console.log(JSON.stringify(graft(orig, exported, out))); } catch (err) { console.error(err.message); process.exit(1); }
}
