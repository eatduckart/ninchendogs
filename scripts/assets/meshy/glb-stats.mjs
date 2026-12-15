#!/usr/bin/env node
// Print a compact JSON summary of one or more GLB files without loading any 3D library:
// meshes (triangles, vertices, morph targets), materials and images, skins (joint names),
// animations (name, channel count, duration) and the scene's position bounds.
//
//   node scripts/assets/meshy/glb-stats.mjs <file.glb> [more.glb ...] [--joints]
//
// Read-only. Treats every input as untrusted data: it only parses the JSON chunk.

import { readFileSync } from 'node:fs';

export function readGlbJson(path) {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a GLB`);
  const jsonLength = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error(`${path}: first chunk is not JSON`);
  return { json: JSON.parse(buf.subarray(20, 20 + jsonLength).toString('utf8')), bytes: buf.length };
}

export function glbStats(path, { joints = false } = {}) {
  const { json: g, bytes } = readGlbJson(path);
  const acc = g.accessors ?? [];
  let triangles = 0;
  let vertices = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const meshes = (g.meshes ?? []).map((m) => {
    let tris = 0;
    let verts = 0;
    for (const p of m.primitives) {
      const pos = acc[p.attributes.POSITION];
      verts += pos.count;
      const mode = p.mode ?? 4;
      const n = p.indices !== undefined ? acc[p.indices].count : pos.count;
      if (mode === 4) tris += n / 3;
      if (pos.min && pos.max) for (let i = 0; i < 3; i += 1) {
        min[i] = Math.min(min[i], pos.min[i]);
        max[i] = Math.max(max[i], pos.max[i]);
      }
    }
    triangles += tris;
    vertices += verts;
    return { name: m.name ?? null, triangles: tris, vertices: verts,
      morphTargets: m.primitives[0]?.targets?.length ?? 0,
      attributes: Object.keys(m.primitives[0]?.attributes ?? {}) };
  });
  const animations = (g.animations ?? []).map((a) => {
    let duration = 0;
    for (const s of a.samplers) duration = Math.max(duration, acc[s.input]?.max?.[0] ?? 0);
    return { name: a.name ?? null, channels: a.channels.length, duration: Number(duration.toFixed(4)) };
  });
  const skins = (g.skins ?? []).map((s) => ({ name: s.name ?? null, joints: s.joints.length,
    ...(joints ? { jointNames: s.joints.map((j) => g.nodes[j].name) } : {}) }));
  return {
    file: path, bytes, generator: g.asset?.generator ?? null,
    triangles, vertices, meshes, skins, animations,
    materials: (g.materials ?? []).map((m) => m.name ?? null),
    images: (g.images ?? []).map((i) => ({ name: i.name ?? null, mimeType: i.mimeType ?? null })),
    nodes: (g.nodes ?? []).length,
    positionBounds: Number.isFinite(min[0]) ? { min, max } : null,
  };
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/').replace(/^\//, '')}`
  || process.argv[1]?.endsWith('glb-stats.mjs')) {
  const args = process.argv.slice(2);
  const joints = args.includes('--joints');
  for (const f of args.filter((a) => !a.startsWith('--'))) {
    console.log(JSON.stringify(glbStats(f, { joints })));
  }
}
