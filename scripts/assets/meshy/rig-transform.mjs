#!/usr/bin/env node
// Write assets-source/meshy/<dog>/rig/rig-transform.json: how Meshy's rigged character sits against
// the upload it was made from, for stage 2 (transfer.py). Dog-agnostic: reads only tasks.json, the
// upload's bake-transform.json and the GLB JSON chunks (no 3D library, no network).
//
//   node scripts/assets/meshy/rig-transform.mjs <dog> [--pose <name>] [--out <path>]
//
// --pose names the posed upload the rig came from (upload-<name>, tasks.json posed.<name>);
// without it the bind-pose upload (upload/) is used. The translation is taken from the POSITION
// bounds of the rigged mesh against the upload's bounds (Meshy keeps the mesh, re-centres it and puts
// the feet on y = 0); the residual says how well one translation explains both corners. The scale is
// the ratio of the heights, against meshy_delivery_scale in the file.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

function glbJson(path) {
  const b = readFileSync(path);
  if (b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(16) !== 0x4e4f534a) throw new Error(`${path}: not a GLB`);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
}

function positionBounds(gltf) {
  const prims = gltf.meshes.flatMap((m) => m.primitives);
  const acc = prims.map((p) => gltf.accessors[p.attributes.POSITION]);
  const min = [0, 1, 2].map((i) => Math.min(...acc.map((a) => a.min[i])));
  const max = [0, 1, 2].map((i) => Math.max(...acc.map((a) => a.max[i])));
  const triangles = prims.reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
  return { min, max, triangles };
}

const r7 = (x) => Math.round(x * 1e7) / 1e7;

function main(argv) {
  const [dogId, ...rest] = argv;
  if (!dogId) throw new Error('usage: rig-transform.mjs <dog> [--pose <name>]');
  const at = rest.indexOf('--pose');
  const pose = at >= 0 ? rest[at + 1] : null;
  const base = join(repoRoot, 'assets-source', 'meshy', dogId);
  const tasks = readJson(join(repoRoot, 'assets-source', 'meshy', 'tasks.json')).dogs[dogId];
  if (!tasks?.rig?.task_id) throw new Error(`no rig task for ${dogId} in tasks.json`);
  const up = pose ? tasks.posed?.[pose] : tasks;
  if (!up) throw new Error(`no posed.${pose} for ${dogId} in tasks.json`);
  const uploadDir = pose ? `upload-${pose}` : 'upload';
  const bakePath = join(base, uploadDir, 'bake-transform.json');
  const bake = readJson(bakePath);
  const rigPath = join(base, 'rig', 'rigged-character.glb');
  const gltf = glbJson(rigPath);
  const rig = positionBounds(gltf);
  const upMin = bake.checks.boundsGltf.min;
  const upMax = bake.checks.boundsGltf.max;
  const dMin = rig.min.map((v, i) => v - upMin[i]);
  const dMax = rig.max.map((v, i) => v - upMax[i]);
  const t = dMin.map((v, i) => (v + dMax[i]) / 2);
  const residual = Math.max(...dMin.map((v, i) => Math.abs(v - dMax[i]))) / 2;
  const scale = (rig.max[1] - rig.min[1]) / (upMax[1] - upMin[1]);
  const extras = gltf.asset?.extras ?? {};
  const skin = gltf.skins?.[0];
  const rootNode = gltf.nodes.find((n) => skin && n.children?.includes(skin.joints[0]) && !skin.joints.includes(gltf.nodes.indexOf(n)));
  const meshNode = gltf.nodes.find((n) => n.mesh !== undefined);
  const yaw = bake.transform.yawRadians;
  const deliveryScale = extras.meshy_delivery_scale ?? null;
  const out = {
    schemaVersion: 1,
    dog: dogId,
    date: new Date().toISOString().slice(0, 10),
    upload: {
      folder: uploadDir,
      bakeTransform: `assets-source/meshy/${dogId}/${uploadDir}/bake-transform.json`,
      pose: pose ?? null,
      sha256: bake.output.sha256,
    },
    meshy: {
      retextureTask: up.texture?.task_id ?? null,
      rigCheckTask: up.rigCheck?.task_id ?? null,
      rigTask: tasks.rig.task_id,
      animationType: tasks.rig.animation_type,
      heightMeters: tasks.rig.height_meters,
      skeleton: extras.meshy_skeleton ?? null,
      species: extras.meshy_skeleton_species ?? null,
      deliveryScale,
      deliveryHeightMeters: extras.meshy_delivery_height_m ?? null,
    },
    space: 'glTF: right-handed, +Y up, metres',
    uploadToRig: {
      translation: t.map(r7),
      rotation: 'none',
      scale: Math.abs(scale - 1) < 1e-5 ? 1 : scale,
      measuredScale: scale,
      scaleNote: Math.abs(scale - 1) < 1e-5
        ? `height ratio ${scale.toFixed(9)} (meshy_delivery_scale ${deliveryScale}): under 0.001% of the height, taken as 1`
        : 'Meshy fitted the model to height_meters; undo this scale too',
      maxResidualMetres: Number(residual.toPrecision(3)),
      evidence: `POSITION accessor min/max of rig/rigged-character.glb against ${uploadDir}/static.glb (boundsGltf in `
        + `bake-transform.json); ${rig.triangles} triangles in the rig mesh`,
    },
    sourceToRig: pose
      ? { formula: 'p_rig = Pose(R_y(yaw) * p_source + floorTranslation) + t, Pose and floorTranslation in uploadPose of bake-transform.json',
        yawRadians: yaw, t: t.map(r7) }
      : { formula: 'p_rig = R_y(yaw) * p_source + t', yawRadians: yaw, t: t.map(r7) },
    rigToSource: pose
      ? { formula: 'p_source = R_y(-yaw) * (Pose^-1(p_rig - t) - floorTranslation)', yawRadians: -yaw, t: t.map(r7) }
      : { formula: 'p_source = R_y(-yaw) * (p_rig - t)', yawRadians: -yaw, t: t.map(r7) },
    armature: {
      rootNode: rootNode?.name ?? null,
      rootTranslation: rootNode?.translation ?? null,
      meshNodeMatrix: meshNode?.matrix || meshNode?.translation || meshNode?.rotation || meshNode?.scale ? 'not identity' : 'identity',
      joints: skin?.joints.length ?? 0,
      jointNames: skin ? skin.joints.map((j) => gltf.nodes[j].name) : [],
    },
  };
  const o = rest.indexOf('--out');
  const path = o >= 0 ? resolve(rest[o + 1]) : join(base, 'rig', 'rig-transform.json');
  writeFileSync(path, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote ${path}: t ${JSON.stringify(out.uploadToRig.translation)}, residual ${out.uploadToRig.maxResidualMetres} m, `
    + `scale ${scale}, ${out.armature.joints} joints`);
}

try {
  main(process.argv.slice(2));
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
