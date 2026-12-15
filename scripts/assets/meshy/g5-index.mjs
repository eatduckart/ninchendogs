#!/usr/bin/env node
// G5 review folder: promote screened renders and write artifacts/g5/INDEX.json.
//
//   node scripts/assets/meshy/g5-index.mjs promote <stagingRoot>
//       Copies every render that artifacts/g5/screening.json marks "keep" from <stagingRoot>/<dog>/
//       into artifacts/g5/<dog>/ (file + sidecar JSON, SHA-256 checked). A render marked "held" is
//       never copied, and is removed from the review folder if an earlier run left it there. A staged
//       render with no verdict stops the run: everything must be looked at first.
//   node scripts/assets/meshy/g5-index.mjs index
//       Writes artifacts/g5/INDEX.json from the review folder's sidecars, the screening verdicts and
//       the registry (each motion's one-sentence 'look'). Re-hashes every file and flags any MP4 over
//       the size budget.
//
// Nothing here names a dog: dogs, motions and rigs come from dogs.json and the sidecars.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const G5 = join(ROOT, 'artifacts', 'g5');
const SCREENING = join(G5, 'screening.json');
const MAX_MP4_BYTES = 1.5 * 1024 * 1024;

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, 1) + '\n');
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const rel = (p) => relative(ROOT, p).split('\\').join('/');
const stemOf = (r) => `${r.motion}__${r.rig}`;
const extOf = (r) => (r.motion === 'portrait' ? '.png' : '.mp4');
const keyOf = (r) => `${r.dog}/${stemOf(r)}`;

function verdicts() {
  if (!existsSync(SCREENING)) throw new Error(`no ${rel(SCREENING)}: screen the renders first`);
  const s = readJson(SCREENING);
  const map = new Map();
  for (const r of s.renders) {
    if (!['keep', 'held'].includes(r.verdict)) throw new Error(`${keyOf(r)}: verdict must be keep or held`);
    if (r.verdict === 'held' && !r.reason) throw new Error(`${keyOf(r)}: a held render needs a reason in words`);
    if (map.has(keyOf(r))) throw new Error(`${keyOf(r)} listed twice`);
    map.set(keyOf(r), r);
  }
  return { screening: s, map };
}

function promote(staging) {
  const { map } = verdicts();
  let copied = 0;
  for (const dog of readdirSync(staging)) {
    const dir = join(staging, dog);
    if (!statSync(dir).isDirectory()) continue;
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
      const side = readJson(join(dir, f));
      if (!side.motion || !side.rig) continue;
      const v = map.get(keyOf({ dog, ...side }));
      if (!v) throw new Error(`${dog}/${f}: staged but not screened`);
      const name = stemOf(side) + extOf(side);
      const outDir = join(G5, dog);
      if (v.verdict === 'held') {
        for (const n of [name, stemOf(side) + '.json']) if (existsSync(join(outDir, n))) rmSync(join(outDir, n));
        continue;
      }
      const src = join(dir, name);
      if (sha256(src) !== side.sha256) throw new Error(`${dog}/${name}: does not match its sidecar hash`);
      mkdirSync(outDir, { recursive: true });
      copyFileSync(src, join(outDir, name));
      writeJson(join(outDir, stemOf(side) + '.json'), { ...side, file: rel(join(outDir, name)) });
      copied++;
    }
  }
  console.log(`promoted ${copied} renders into ${rel(G5)}`);
}

// One sentence per prop: what it is and which dog's motions show it (from the registry).
function propsLine(cfg) {
  const props = Object.entries(cfg.g5Studio.props ?? {}).filter(([, v]) => v && typeof v === 'object');
  if (!props.length) return undefined;
  return props.map(([name, v]) => {
    const uses = Object.entries(cfg.dogs).flatMap(([id, d]) => (d.g5?.motions ?? [])
      .filter((m) => (m.props ?? []).includes(name)).map((m) => `${id} ${m.motion}`));
    return `${name}: a ${v.label ?? v.shape} (${v.colourHex}), ${Math.round(v.outerDiameterMeters * 1000)} mm across and ${Math.round(v.heightMeters * 1000)} mm tall, on the floor under the muzzle where it is lowest in that render (both rigs), in ${uses.length ? uses.join(', ') : 'no motion yet'}`;
  }).join('; ');
}

function index() {
  const cfg = readJson(join(HERE, 'dogs.json'));
  const st = cfg.g5Studio;
  const { screening, map } = verdicts();
  const files = [];
  const problems = [];
  for (const [dogId, dog] of Object.entries(cfg.dogs)) {
    if (!dog.g5) continue;
    const dir = join(G5, dogId);
    if (!existsSync(dir)) continue;
    const looks = Object.fromEntries(dog.g5.motions.map((m) => [m.motion, m]));
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
      const side = readJson(join(dir, f));
      if (!side.motion || !side.rig) continue;
      const v = map.get(keyOf({ dog: dogId, ...side }));
      if (!v || v.verdict !== 'keep') { problems.push(`${dogId}/${f}: in the review folder without a keep verdict`); continue; }
      const path = join(dir, stemOf(side) + extOf(side));
      const bytes = statSync(path).size;
      const hash = sha256(path);
      if (hash !== side.sha256) problems.push(`${rel(path)}: hash differs from its sidecar`);
      if (extOf(side) === '.mp4' && bytes > MAX_MP4_BYTES) problems.push(`${rel(path)}: ${bytes} B is over the 1.5 MB budget`);
      const motion = looks[side.motion];
      const entry = {
        file: rel(path), dog: dogId, motion: side.motion, rig: side.rig,
        kind: extOf(side) === '.mp4' ? 'video' : 'still',
        seconds: side.seconds ?? null,
        lookFor: side.motion === 'portrait' ? dog.g5.portraitLook : motion?.look,
        screeningNote: v.note ?? null,
        source: side.motion === 'portrait' ? { clip: side.clip, atSeconds: side.atSeconds } : { clips: side.clips, window: side.window ?? null },
        model: side.model,
        bytes, sha256: hash,
      };
      if (side.lowestPointMm) entry.lowestPointMm = side.lowestPointMm;
      if (side.eyelids) entry.eyelids = side.eyelids;
      if (side.props) entry.props = side.props;
      files.push(entry);
    }
  }
  const byKey = new Map(files.map((e) => [`${e.dog}/${e.motion}/${e.rig}`, e]));
  const pairs = [];
  for (const e of files) {
    if (e.rig !== 'current') continue;
    const other = byKey.get(`${e.dog}/${e.motion}/meshy`);
    if (other) pairs.push({ dog: e.dog, motion: e.motion, current: e.file, meshy: other.file });
  }
  const heldBack = screening.renders.filter((r) => r.verdict === 'held')
    .map((r) => ({ dog: r.dog, motion: r.motion, rig: r.rig, reason: r.reason }));
  const index = {
    schemaVersion: 1,
    gate: 'G5',
    date: screening.date,
    about: 'Comparison renders for gate G5: each dog on its current (approved game) rig and on the Meshy rig, in one neutral studio. Pairs share identical framing. Clips play in place, as the game plays them; the floor is y = 0 and nothing was moved to hide floor contact, so lowestPointMm is the raw clip (negative = below the floor). Every file here was screened by eye; anything that looked wrong is listed under heldBack, described in words, and is not in this folder.',
    setup: {
      renderer: 'Blender 5.3 Eevee, scripts/assets/meshy/render_g5.py (registry: scripts/assets/meshy/dogs.json g5Studio and each dog\'s g5 block)',
      size: [st.size, st.size], fps: st.fps, maxSeconds: st.maxSeconds,
      video: `H.264 in MP4 (Blender FFmpeg, CRF ${st.encoder.crf}, preset ${st.encoder.preset}, keyframe every ${st.encoder.gop} frames)`,
      floor: st.floorHex, backdrop: st.backdropHex,
      light: 'soft warm three-point: key, fill and rim suns with wide angles, plus a low warm ambient',
      camera: `three-quarter front, ${st.camera.azimuth} degrees to the dog's right, ${st.camera.lens} mm lens, ${st.camera.distanceMeters} m from the dog for every dog (true relative size), height = the dog's eyes + ${st.camera.aboveEyesFraction} x its height`,
      props: propsLine(cfg),
      portrait: `${st.portrait.lens} mm lens, ${st.portrait.azimuth} degrees to the dog's right, ${st.portrait.elevation} degrees above the eyes, ${st.portrait.distanceHeights} dog heights away, following the eyes`,
      screening: screening.method,
    },
    files,
    pairs,
    heldBack,
    notRendered: screening.notRendered ?? [],
    problems,
  };
  writeJson(join(G5, 'INDEX.json'), index);
  console.log(`INDEX.json: ${files.length} files, ${pairs.length} pairs, ${heldBack.length} held back, ${problems.length} problems`);
  for (const p of problems) console.log('  problem: ' + p);
  if (problems.length) process.exitCode = 1;
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'promote' && arg) promote(resolve(arg));
else if (cmd === 'index') index();
else {
  console.error('usage: g5-index.mjs promote <stagingRoot> | index');
  process.exitCode = 2;
}
