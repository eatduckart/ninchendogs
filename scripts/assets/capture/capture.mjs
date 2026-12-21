/**
 * Motion capture: renders a dog model's animation clips exactly as the game draws them (the
 * game's own engine, cel shading, outline, room light, breathing and blinking) to H.264 MP4
 * videos and PNG stills, so motion is reviewed in the shipped look.
 *
 * Usage:
 *   node scripts/assets/capture/capture.mjs <job.json> [--port 5361] [--only shotA,shotB]
 *        [--keep-frames] [--no-video] [--software] [--headed]
 *   (or: npm run assets:capture -- <job.json> ...)
 *
 * The job format is described in scripts/assets/capture/README.md. Each run starts its own Vite
 * server on --port (5320 to 5399; default 5361, so two runs can share the machine on different
 * ports), drives installed Chrome with Playwright, steps every frame at exact times (no wall
 * clock), encodes with Blender's FFmpeg (encode_mp4.py) and writes one sidecar JSON per shot.
 * A model with "prepare" first goes through the production glTF-Transform steps
 * (optimizeModel in scripts/assets/optimize-glb.mjs, the recipe's caps) into .cache/prepared/.
 *
 * Nothing here names a dog: dogs come from the job file and the pack registry.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { createIO } from '../glb-io.mjs';
import { clipSeconds } from '../glb-summary.mjs';
import { optimizeModel } from '../optimize-glb.mjs';
import { resolveOutfitPreview } from './outfit-preview.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const CACHE = path.join(HERE, '.cache');
const BLENDER = process.env.BLENDER_EXE ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe';
const PIPELINE_FILES = [
  'optimize-glb.mjs', 'glb-steps.mjs', 'glb-summary.mjs', 'glb-io.mjs',
  'meshy/denylist.mjs', 'meshy/denied-actions.json', 'meshy/dogs.json', '../../assets-source/meshy/RECEIPTS.json',
  'patch-atlas.mjs', 'meshy/level-grip.mjs', 'meshy/run-support.mjs', 'meshy/nap-support.mjs', 'meshy/coat-fit.mjs',
].map((f) => path.join(ROOT, 'scripts/assets', f));
const FRAME_BATCH = 12;

/**
 * three-quarter: round 1's camera (render_g5.py g5Studio: 35 degrees to the dog's right, 50 mm,
 * about 9 degrees down at the dog), fitted to the dog's bounds instead of a fixed 1.2 m.
 * side: a right-side profile, nearly level, the whole body (for legs and paws).
 * portrait: round 1's portrait (85 mm, 30 degrees right, 8 degrees up, aimed just above the
 * eyes, following them in the pose) moved back to 2.2 dog heights, so head and shoulders show.
 */
const CAMERAS = {
  'three-quarter': { kind: 'three-quarter', azimuthDeg: 35, elevationDeg: 9, lensMm: 50, fill: 0.8, distanceHeights: 1.45, aimAboveEyesHeights: 0.05 },
  side: { kind: 'side', azimuthDeg: 90, elevationDeg: 4, lensMm: 50, fill: 0.86, distanceHeights: 1.45, aimAboveEyesHeights: 0.05 },
  portrait: { kind: 'portrait', azimuthDeg: 30, elevationDeg: 8, lensMm: 85, fill: 0.8, distanceHeights: 2.2, aimAboveEyesHeights: 0.05 },
};
const POSTURES = ['stand', 'sit', 'lie', 'nap', 'belly_up'];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/');
const fromRepo = (p) => (path.isAbsolute(p) ? p : path.resolve(ROOT, p));
const round = (x, digits = 6) => Math.round(x * 10 ** digits) / 10 ** digits;

function parseArgs(argv) {
  const args = { job: null, port: 5361, only: null, keepFrames: false, video: true, software: false, headed: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') args.port = Number(argv[++i]);
    else if (a === '--only') args.only = new Set(argv[++i].split(',').filter(Boolean));
    else if (a === '--keep-frames') args.keepFrames = true;
    else if (a === '--no-video') args.video = false;
    else if (a === '--software') args.software = true;
    else if (a === '--headed') args.headed = true;
    else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
    else args.job = a;
  }
  if (!args.job) throw new Error('Usage: node scripts/assets/capture/capture.mjs <job.json> [--port 5361] [--only a,b] [--keep-frames] [--no-video] [--software] [--headed]');
  if (!Number.isInteger(args.port) || args.port < 5320 || args.port > 5399) throw new Error('--port must be a whole number from 5320 to 5399.');
  return args;
}

// --- models ---------------------------------------------------------------------------------

/** The file the page loads: the job's GLB itself, or its production build from the cache. */
export async function modelFile(io, name, spec, cache = CACHE) {
  if (!spec.glb) throw new Error(`model "${name}": "glb" is missing.`);
  const source = fromRepo(spec.glb);
  const sourceBytes = await readFile(source);
  const sourceSha = sha256(sourceBytes);
  if (!spec.prepare) return { file: source, bytes: sourceBytes, sha256: sourceSha, source, sourceSha256: sourceSha, recipe: null };
  if (!spec.prepare.recipe) throw new Error(`model "${name}": "prepare" needs a "recipe" path.`);
  const recipePath = fromRepo(spec.prepare.recipe);
  const recipeText = await readFile(recipePath, 'utf8');
  const tools = await Promise.all(PIPELINE_FILES.map((f) => readFile(f)));
  // Reuse a prepared file only for the same pack and the same clip checks, regardless of shot name.
  const packId = spec.pack ?? null;
  const inputs = JSON.stringify([sourceSha, recipeText, packId]);
  const key = sha256(Buffer.concat([Buffer.from(inputs), ...tools])).slice(0, 32);
  const file = path.join(cache, 'prepared', `${key}.glb`);
  let bytes;
  if (existsSync(file)) {
    bytes = await readFile(file);
  } else {
    console.log(`[capture] ${name}: building the phone-size model with ${rel(recipePath)}`);
    ({ bytes } = await optimizeModel(io, sourceBytes, JSON.parse(recipeText), packId, name));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  return { file, bytes, sha256: sha256(bytes), source, sourceSha256: sourceSha, recipe: rel(recipePath) };
}

/** Clips (seconds), nodes with their parents, mesh nodes and morph target names, from the file. */
async function describeGlb(io, bytes) {
  const document = await io.readBinary(new Uint8Array(bytes));
  const root = document.getRoot();
  const clips = new Map(root.listAnimations().map((a) => [a.getName(), clipSeconds(a)]));
  const parent = new Map();
  for (const node of root.listNodes()) for (const child of node.listChildren()) parent.set(child.getName(), node.getName());
  const nodes = new Set(root.listNodes().map((n) => n.getName()));
  const meshNodes = new Set(root.listNodes().filter((n) => n.getMesh()).map((n) => n.getName()));
  const morphs = new Set(root.listMeshes().flatMap((m) => m.listPrimitives().flatMap((p) => p.listTargets().map((t) => t.getName()))));
  return { clips, parent, nodes, meshNodes, morphs };
}

/** The bone below `ancestor` on the way up from `node`, or null when `ancestor` is not above it. */
function childToward(parent, node, ancestor) {
  let current = node;
  while (parent.has(current)) {
    const up = parent.get(current);
    if (up === ancestor) return current;
    current = up;
  }
  return null;
}

function resolveModel(name, spec, info, glb, served) {
  const say = (text) => new Error(`model "${name}": ${text}`);
  const bones = { ...(info?.bones ?? {}), ...(spec.bones ?? {}) };
  bones.root ??= glb.nodes.has('root') ? 'root' : undefined;
  bones.head ??= glb.nodes.has('head') ? 'head' : undefined;
  const breathBone = spec.breathBone ?? null;
  if (breathBone) {
    if (!glb.nodes.has(breathBone)) throw say(`breathBone "${breathBone}" is not a node in the file.`);
    if (!spec.bones?.neck) bones.neck = childToward(glb.parent, bones.head, breathBone) ?? bones.neck;
    if (glb.parent.get(bones.neck) !== breathBone) {
      throw say(`breathBone "${breathBone}" must be the bone the neck hangs from (the engine breathes through the neck's parent); the neck "${bones.neck}" hangs from "${glb.parent.get(bones.neck)}".`);
    }
  }
  for (const role of ['root', 'neck', 'head']) {
    if (!bones[role] || !glb.nodes.has(bones[role])) throw say(`give bones.${role} (a node in the file; found "${bones[role] ?? 'nothing'}").`);
  }
  const blink = spec.blink ?? info?.blink ?? [];
  if (!blink.length) throw say('give "blink": the morph target name(s) that close the eyes.');
  for (const morph of blink) if (!glb.morphs.has(morph)) throw say(`the file has no morph target "${morph}" (blink).`);
  let breath = 'breath' in spec ? spec.breath ?? undefined : breathBone ? undefined : info?.breath;
  if (breath !== undefined && !glb.morphs.has(breath)) {
    if ('breath' in spec) throw say(`the file has no morph target "${breath}" (breath).`);
    breath = undefined;
  }
  const lids = (spec.lids ?? info?.lids ?? []).filter((m) => glb.morphs.has(m));
  const clipNames = [...glb.clips.keys()];
  const idleClip = spec.idleClip ?? (info && glb.clips.has(info.idleClip) ? info.idleClip : null)
    ?? clipNames.find((c) => /idle/i.test(c)) ?? clipNames[0];
  if (!idleClip || !glb.clips.has(idleClip)) throw say(`idleClip "${idleClip}" is not a clip in the file.`);
  const blinkCandidate = 'blinkClip' in spec ? spec.blinkClip : info?.blinkClip;
  const blinkClip = blinkCandidate && glb.clips.has(blinkCandidate) ? blinkCandidate : undefined;
  for (const node of [...(spec.showOnly ?? []), ...(spec.hide ?? [])]) {
    if (!glb.nodes.has(node)) throw say(`showOnly/hide names "${node}", which is not a node in the file.`);
  }
  return {
    name,
    url: served,
    seed: spec.seed ?? spec.pack ?? name,
    base: spec.pack,
    visualYaw: spec.visualYaw ?? info?.visualYaw ?? 0,
    heightM: spec.heightM ?? info?.heightM ?? 0.4,
    coatGrade: spec.coatGrade ?? info?.coatGrade ?? false,
    bones,
    blink,
    breath,
    lids,
    blinkClip,
    idleClip,
    outfit: spec.outfit ?? 'none',
    showOnly: spec.showOnly,
    hide: spec.hide,
    breathBone: breath === undefined ? glb.parent.get(bones.neck) : null,
  };
}

// --- shots ----------------------------------------------------------------------------------

function cameraFor(shot) {
  const base = CAMERAS[shot.camera ?? 'three-quarter'];
  if (!base) throw new Error(`shot "${shot.name}": camera must be one of ${Object.keys(CAMERAS).join(', ')}.`);
  const overrides = shot.cameraOverrides ?? {};
  for (const key of Object.keys(overrides)) if (!(key in base) || key === 'kind') throw new Error(`shot "${shot.name}": unknown camera override "${key}".`);
  return { ...base, ...overrides };
}

function floorSpeedFor(shot, info) {
  const value = shot.floorSpeed ?? 0;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string' && info?.gaits[value]) return info.gaits[value];
  throw new Error(`shot "${shot.name}": floorSpeed is metres per second, or a gait action of the model's pack (${Object.keys(info?.gaits ?? {}).join(', ') || 'none'}).`);
}

/**
 * How a clip of a sequence plays, as the game would play it (src/engine/clipTiming.ts cueFor and
 * clipMixer.ts stepMix): a loop wraps round and keeps moving while it fades out; a one-shot (a
 * 'once' action, or a posture's enter or exit) is seeked to min(elapsed, seconds), so it rests on
 * its last frame and holds that pose while the next clip blends in. In order: the entry's own
 * "loop"; a repeated clip loops; the last clip loops (nothing follows it); the model's idle clip
 * loops; the model's pack binding of that clip name; otherwise a one-shot (a clip followed by
 * another is taken as leading into it).
 */
function loopModeOf(entry, index, count, repeat, model, info) {
  if (typeof entry.loop === 'boolean') return { loop: entry.loop, from: 'job' };
  if (repeat > 1) return { loop: true, from: 'repeated' };
  if (index === count - 1) return { loop: true, from: 'last in sequence' };
  if (entry.clip === model.idleClip) return { loop: true, from: 'idle clip' };
  const packMode = info?.clipModes?.[entry.clip];
  if (packMode) return { loop: packMode === 'loop', from: 'pack binding' };
  return { loop: false, from: 'followed by another clip' };
}

/** Every clip the shot shows bound to its own action slot; the model's idle (as a loop) keeps 'idle'. */
function planShot(shot, model, glb, info, fps, actionIds, defaults) {
  const say = (text) => new Error(`shot "${shot.name}": ${text}`);
  const sequence = shot.still ? [{ clip: shot.still.clip, repeat: 1, loop: shot.still.loop }] : (shot.clips ?? []);
  if (!sequence.length) throw say('give "clips" (a sequence) or "still".');
  const pool = actionIds.filter((a) => a !== 'idle' && a !== 'blink');
  // A slot is one clip played one way: the same clip as a loop and as a one-shot needs two.
  const slotKey = (clip, loop) => `${loop ? 'loop' : 'once'}:${clip}`;
  const slotOf = new Map([[slotKey(model.idleClip, true), { action: 'idle', clip: model.idleClip, loop: true, seconds: 0 }]]);
  const segments = [];
  const clips = [];
  let start = 0;
  sequence.forEach((entry, index) => {
    const seconds = glb.clips.get(entry.clip);
    if (seconds === undefined) throw say(`the model has no clip "${entry.clip}" (it has ${[...glb.clips.keys()].join(', ')}).`);
    const repeat = entry.repeat ?? 1;
    if (!(repeat > 0)) throw say(`repeat must be above zero for "${entry.clip}".`);
    if ('loop' in entry && entry.loop !== undefined && typeof entry.loop !== 'boolean') throw say(`"loop" is true or false for "${entry.clip}".`);
    const mode = loopModeOf(entry, index, sequence.length, repeat, model, info);
    const key = slotKey(entry.clip, mode.loop);
    if (!slotOf.has(key)) {
      if (!pool.length) throw say('uses more different clips than one shot can bind.');
      slotOf.set(key, { action: pool.shift(), clip: entry.clip, loop: mode.loop, seconds });
    }
    segments.push({ action: slotOf.get(key).action, start });
    clips.push({
      clip: entry.clip, repeat, seconds: round(seconds), startS: round(start), endS: round(start + seconds * repeat),
      playedAs: mode.loop ? 'loop' : 'once (rests on its last frame)', playedAsFrom: mode.from,
    });
    start += seconds * repeat;
  });
  const posture = shot.posture ?? 'stand';
  if (!POSTURES.includes(posture)) throw say(`posture must be one of ${POSTURES.join(', ')}.`);
  const transition = shot.transition ?? defaults.transition;
  if (transition !== 'blend' && transition !== 'cut') throw say('transition is "blend" or "cut".');
  return {
    plan: {
      model,
      slots: [...slotOf.values()].filter((slot) => slot.action !== 'idle'),
      segments,
      fps,
      transition,
      floorSpeed: floorSpeedFor(shot, info),
      posture,
      mood: shot.mood ?? null,
      camera: cameraFor(shot),
      frame: null,
      wallDistanceM: shot.wallDistanceM ?? defaults.wallDistanceM,
    },
    clips,
    seconds: start,
  };
}

// --- props ----------------------------------------------------------------------------------

const PROP_TYPES = ['bowl', 'ledge', 'carry'];
const LOCATE_HOW = ['tip', 'lowest', 'pivot'];
const LEDGE_DEFAULTS = { widthM: 0.5, depthM: 0.3, material: 'linen', gapM: 0.01 };
const PROP_KEYS = {
  carry: ['type', 'toy'],
  bowl: ['type', 'position', 'atBone', 'clip', 'atSeconds', 'point', 'offset', 'food', 'foodLeft', 'foodLook'],
  ledge: ['type', 'heightM', 'distanceM', 'widthM', 'depthM', 'material', 'atBone', 'clip', 'atSeconds', 'point', 'gapM', 'clearOf'],
};
const isTriple = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
const isLength = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const roundTriple = (p) => p.map((x) => round(x, 4));

/**
 * The shot's props, each placed in the dog frame ([right, up, forward] metres, root at the
 * origin). A prop given `atBone`, `clip` and `atSeconds` is placed from a point on the dog at
 * that clip time (the clip played from its start, as a still is): the bowl's centre under the
 * muzzle tip; the ledge's top at the paw's underside and its near face `gapM` in front of the body
 * below that height (as a dog stands against a sofa: chest close, paws on the seat).
 */
async function resolveProps(shot, glb, locateAt) {
  const say = (text) => new Error(`shot "${shot.name}": ${text}`);
  if (shot.props === undefined) return { props: [], notes: [] };
  if (!Array.isArray(shot.props)) throw say('"props" is a list.');
  const props = [];
  const notes = [];
  for (const [index, spec] of shot.props.entries()) {
    const where = `props[${index}]`;
    if (!PROP_TYPES.includes(spec?.type)) throw say(`${where}: "type" is one of ${PROP_TYPES.join(', ')}.`);
    for (const key of Object.keys(spec)) if (!PROP_KEYS[spec.type].includes(key)) throw say(`${where}: unknown ${spec.type} field "${key}".`);
    if (spec.type === 'carry') {
      if (typeof spec.toy !== 'string' || !spec.toy.length) throw say(where + ' needs a toy id.');
      if (props.some(p => p.type === 'carry')) throw say('Only one toy can be held at a time.');
      const prop = { type: 'carry', toy: spec.toy };
      props.push(prop);
      notes.push(prop);
      continue;
    }
    let located = null;
    if (spec.atBone !== undefined) {
      if (!glb.nodes.has(spec.atBone)) throw say(`${where}: atBone "${spec.atBone}" is not a node in the file.`);
      const seconds = glb.clips.get(spec.clip);
      if (seconds === undefined) throw say(`${where}: give "clip" (a clip of the model) with atBone.`);
      if (!(typeof spec.atSeconds === 'number' && spec.atSeconds >= 0 && spec.atSeconds <= seconds + 1e-6)) throw say(`${where}: "atSeconds" is a clip time from 0 to ${round(seconds, 3)}.`);
      const how = spec.point ?? (spec.type === 'bowl' ? 'tip' : 'lowest');
      if (!LOCATE_HOW.includes(how)) throw say(`${where}: "point" is one of ${LOCATE_HOW.join(', ')}.`);
      const clearOf = spec.clearOf ?? 'moment';
      if (!['moment', 'clip'].includes(clearOf)) throw say(`${where}: "clearOf" is "moment" or "clip".`);
      const found = await locateAt(spec.clip, spec.atSeconds, spec.atBone, how, clearOf === 'clip' ? seconds : undefined);
      located = {
        atBone: spec.atBone, clip: spec.clip, atSeconds: spec.atSeconds, point: how, measured: roundTriple(found.point),
        bonePosition: roundTriple(found.pivot), vertices: found.vertices,
        bodyFrontBelowM: found.bodyFrontBelow === null ? null : round(found.bodyFrontBelow, 4),
        ...(spec.type === 'ledge' ? { clearOf: clearOf === 'clip' ? 'the body below the ledge top through the whole clip' : 'the body below the ledge top at that moment' } : {}),
      };
    } else if (spec.clip !== undefined || spec.atSeconds !== undefined || spec.point !== undefined || spec.clearOf !== undefined) {
      throw say(`${where}: "clip", "atSeconds", "point" and "clearOf" go with "atBone".`);
    }

    if (spec.type === 'bowl') {
      if (spec.offset !== undefined && !isTriple(spec.offset)) throw say(`${where}: "offset" is [right, up, forward] in metres.`);
      const offset = spec.offset ?? [0, 0, 0];
      let base;
      if (spec.position !== undefined) {
        if (located) throw say(`${where}: give "position" or "atBone", not both.`);
        if (!isTriple(spec.position)) throw say(`${where}: "position" is [right, up, forward] in metres, in the dog frame.`);
        base = spec.position;
      } else if (located) {
        // The bowl stands on the floor, its centre under the muzzle tip.
        base = [located.measured[0], 0, located.measured[2]];
      } else {
        throw say(`${where}: a bowl needs "position", or "atBone" with "clip" and "atSeconds".`);
      }
      const position = roundTriple(base.map((x, k) => x + offset[k]));
      const food = spec.food === undefined ? 'kibble' : spec.food;
      const foodLeft = spec.foodLeft ?? 1;
      if (!(typeof foodLeft === 'number' && foodLeft >= 0 && foodLeft <= 1)) throw say(`${where}: "foodLeft" is from 0 to 1.`);
      const foodLook = spec.foodLook ?? 'heap';
      if (!['heap', 'pieces'].includes(foodLook)) throw say(`${where}: "foodLook" is heap or pieces.`);
      props.push({ type: 'bowl', position, food, foodLeft, foodLook });
      const note = { type: 'bowl', position, food, foodLeft, foodLook, rimHeightM: 0.085 };
      if (located) Object.assign(note, { from: located, pointAboveFloorM: located.measured[1] });
      notes.push(note);
      continue;
    }

    const gapM = spec.gapM ?? LEDGE_DEFAULTS.gapM;
    if (typeof gapM !== 'number' || !Number.isFinite(gapM)) throw say(`${where}: "gapM" is metres.`);
    const heightM = spec.heightM ?? (located ? located.measured[1] : undefined);
    // Just in front of the body below the ledge's top (or of the point itself, if nothing is lower).
    const distanceM = spec.distanceM ?? (located ? (located.bodyFrontBelowM ?? located.measured[2]) + gapM : undefined);
    if (!isLength(heightM)) throw say(`${where}: a ledge needs "heightM" above zero (or "atBone" with "clip" and "atSeconds" to take it from a paw).`);
    if (typeof distanceM !== 'number' || !Number.isFinite(distanceM)) throw say(`${where}: a ledge needs "distanceM" (or "atBone" with "clip" and "atSeconds").`);
    const widthM = spec.widthM ?? LEDGE_DEFAULTS.widthM;
    const depthM = spec.depthM ?? LEDGE_DEFAULTS.depthM;
    if (!isLength(widthM) || !isLength(depthM)) throw say(`${where}: "widthM" and "depthM" are metres above zero.`);
    const ledge = { type: 'ledge', heightM: round(heightM, 4), distanceM: round(distanceM, 4), widthM, depthM, material: spec.material ?? LEDGE_DEFAULTS.material };
    props.push(ledge);
    // Positive: the point (the paw) reaches that far over the ledge's top; negative: it stops short of the near face.
    notes.push(located ? { ...ledge, gapM, from: located, pointOverLedgeM: round(located.measured[2] - ledge.distanceM, 4) } : ledge);
  }
  return { props, notes };
}

/** Blinks seen in a render: the frames where the blink shapes close the eyes at least halfway. */
function eyeSummary(closure, fps) {
  const blinks = [];
  for (let i = 0; i < closure.length; i++) {
    if (closure[i] >= 0.5 && (i === 0 || closure[i - 1] < 0.5)) blinks.push({ frame: i, seconds: round(i / fps, 3) });
  }
  let longest = 0;
  for (let i = 0, run = 0; i < closure.length; i++) {
    run = closure[i] >= 0.5 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return { peakClosure: Math.max(0, ...closure), blinks, longestClosedFrames: longest, about: 'blink-shape influence per frame (0 open, 1 closed), frames counted from the window start' };
}

// --- encoding -------------------------------------------------------------------------------

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(output) : reject(new Error(`${path.basename(command)} stopped with code ${code}:\n${output.slice(-3000)}`))));
  });
}

async function encodeAll(jobs) {
  if (!jobs.length) return;
  const list = path.join(CACHE, `encode-${process.pid}.json`);
  await mkdir(CACHE, { recursive: true });
  await writeFile(list, JSON.stringify(jobs, null, 1));
  try {
    const output = await run(BLENDER, ['--background', '--factory-startup', '--python', path.join(HERE, 'encode_mp4.py'), '--', list]);
    for (const line of output.split(/\r?\n/)) if (line.startsWith('[encode_mp4]')) console.log(line);
  } finally {
    await rm(list, { force: true });
  }
}

async function encoderSettings() {
  // The round-1 encoder, so both rounds' files compare like for like.
  const registry = JSON.parse(await readFile(path.join(ROOT, 'scripts/assets/meshy/dogs.json'), 'utf8'));
  const { crf, preset, gop } = registry.g5Studio?.encoder ?? {};
  return { crf: crf ?? 'MEDIUM', preset: preset ?? 'GOOD', gop: gop ?? 30 };
}

// --- browser --------------------------------------------------------------------------------

async function startServer(port, models) {
  const routes = new Map();
  const server = await createServer({
    configFile: false,
    root: path.join(HERE, 'page'),
    publicDir: path.join(ROOT, 'public'),
    cacheDir: path.join(ROOT, 'node_modules/.vite-dog-capture-' + port),
    logLevel: 'warn',
    clearScreen: false,
    server: {
      port,
      strictPort: true,
      host: '127.0.0.1',
      hmr: false,
      // Only the page, the game's code and its packages; models come from the route below.
      fs: { strict: true, allow: [path.join(HERE, 'page'), path.join(ROOT, 'src'), path.join(ROOT, 'node_modules'), path.join(ROOT, 'public')] },
    },
    optimizeDeps: { entries: [path.join(HERE, 'page/index.html')] },
    plugins: [{
      name: 'capture-models',
      configureServer(vite) {
        vite.middlewares.use('/capture-models/', (req, res, next) => {
          const bytes = routes.get(decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0]));
          if (!bytes) return next();
          res.setHeader('Content-Type', 'model/gltf-binary');
          res.setHeader('Content-Length', String(bytes.byteLength));
          res.end(bytes);
        });
      },
    }],
  });
  for (const [name, bytes] of models) routes.set(name, bytes);
  await server.listen();
  return server;
}

async function launchChrome(args) {
  const flags = ['--ignore-gpu-blocklist', ...(args.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
  try {
    return { browser: await chromium.launch({ channel: 'chrome', headless: !args.headed, args: flags }), name: 'chrome' };
  } catch (error) {
    console.log(`[capture] installed Chrome did not start (${String(error.message).split('\n')[0]}); trying Playwright's Chromium.`);
    return { browser: await chromium.launch({ headless: !args.headed, args: flags }), name: 'chromium' };
  }
}

// --- main -----------------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const jobPath = path.resolve(args.job);
  const job = JSON.parse(await readFile(jobPath, 'utf8'));
  if (!job.outDir) throw new Error('The job needs "outDir".');
  const outDir = fromRepo(job.outDir);
  const fps = job.fps ?? 30;
  const size = job.size ?? 720;
  const deviceScaleFactor = job.deviceScaleFactor ?? 1;
  if (!(typeof deviceScaleFactor === 'number' && Number.isFinite(deviceScaleFactor) && deviceScaleFactor >= 1)) throw new Error('deviceScaleFactor must be at least 1.');
  const quality = job.quality ?? 'balanced';
  const defaults = { transition: job.transition ?? 'blend', wallDistanceM: job.wallDistanceM ?? 1.5 };
  const shots = (job.shots ?? []).filter((s) => !args.only || args.only.has(s.name));
  if (!shots.length) throw new Error('No shots to render (check "shots" and --only).');
  const names = new Set();
  for (const shot of shots) {
    if (!shot.name || !/^[\w.-]+$/.test(shot.name)) throw new Error(`Shot names are letters, digits, "-", "_" and "." (got "${shot.name}").`);
    if (names.has(shot.name)) throw new Error(`Two shots are named "${shot.name}".`);
    names.add(shot.name);
    if (!job.models?.[shot.model]) throw new Error(`shot "${shot.name}": no model "${shot.model}" in "models".`);
  }

  const io = await createIO();
  const usedModels = new Set(shots.map((s) => s.model));
  for (const name of usedModels) if (job.models[name].frameFrom) usedModels.add(job.models[name].frameFrom);
  const files = new Map();
  for (const name of usedModels) {
    if (!job.models[name]) throw new Error(`frameFrom names "${name}", which is not in "models".`);
    const file = await modelFile(io, name, job.models[name]);
    files.set(name, { ...file, glb: await describeGlb(io, file.bytes) });
  }

  await mkdir(outDir, { recursive: true });
  const encoder = await encoderSettings();
  const served = new Map([...files.values()].map((f) => [`${f.sha256.slice(0, 16)}.glb`, f.bytes]));
  const server = await startServer(args.port, served);
  let browser;
  const stop = () => { browser?.close().catch(() => {}); server.close().catch(() => {}); };
  process.once('SIGINT', () => { stop(); process.exit(130); });
  try {
    const launched = await launchChrome(args);
    browser = launched.browser;
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor });
    const notes = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') notes.push(m.text()); });
    page.on('pageerror', (e) => notes.push(e.message));
    await page.goto(`http://127.0.0.1:${args.port}/`);
    // A cold Vite cache may replace its dependency paths during the first load.
    // Reload only the local capture page, before any shot is started.
    if (!await page.evaluate(() => globalThis.capture !== undefined)) await page.reload();
    await page.waitForFunction(() => globalThis.capture !== undefined, null, { timeout: 180_000 });
    const info = await page.evaluate((o) => globalThis.capture.setup(o), { quality, size });
    const chromeVersion = browser.version();
    console.log(`[capture] Babylon ${info.babylon}, WebGL ${info.webgl} on ${info.renderer} (${launched.name} ${chromeVersion})`);

    const packs = new Map();
    const models = new Map();
    for (const [name, file] of files) {
      const spec = job.models[name];
      let packInfo = null;
      if (spec.pack) {
        packInfo = await page.evaluate((id) => globalThis.capture.packInfo(id), spec.pack);
        if (!packInfo) throw new Error(`model "${name}": the registry has no pack "${spec.pack}".`);
      }
      packs.set(name, packInfo);
      models.set(name, resolveModel(name, spec, packInfo, file.glb, `/capture-models/${file.sha256.slice(0, 16)}.glb`));
    }
    const measures = new Map();
    const measureOf = async (name) => {
      const from = job.models[name].frameFrom ?? name;
      if (!measures.has(from)) measures.set(from, await page.evaluate((m) => globalThis.capture.measure(m), models.get(from)));
      return { from, measure: measures.get(from) };
    };

    const encodes = [];
    const pending = [];
    for (const shot of shots) {
      const model = models.get(shot.model);
      const file = files.get(shot.model);
      const { plan, clips, seconds } = planShot(shot, model, file.glb, packs.get(shot.model), fps, info.actionIds, defaults);
      const outfitPreview = resolveOutfitPreview(shot);
      if (outfitPreview) plan.outfitPreview = outfitPreview;
      const framing = await measureOf(shot.model);
      plan.frame = framing.measure;
      const locateAt = async (clip, atSeconds, bone, how, clearThrough) => {
        const probe = planShot({ name: `${shot.name} (prop placement)`, model: shot.model, camera: shot.camera, cameraOverrides: shot.cameraOverrides, posture: shot.posture, mood: shot.mood, still: { clip, atSeconds } },
          model, file.glb, packs.get(shot.model), fps, info.actionIds, defaults).plan;
        probe.frame = framing.measure;
        return page.evaluate(([p, t, b, h, c]) => globalThis.capture.locate(p, t, b, h, c ?? undefined), [probe, atSeconds, bone, how, clearThrough ?? null]);
      };
      const placed = await resolveProps(shot, file.glb, locateAt);
      // Only a shot with props carries them, so a shot without stays exactly as it was.
      if (placed.props.length) {
        plan.props = placed.props;
        for (const note of placed.notes) {
          const at = note.type === 'carry' ? note.toy : note.type === 'bowl'
            ? `centre at [${note.position.join(', ')}]`
            : `top ${note.heightM} m, near face ${note.distanceM} m ahead${note.pointOverLedgeM === undefined ? '' : `, point ${note.pointOverLedgeM} m over its near edge`}`;
          console.log(`[capture] ${shot.name}: ${note.type} ${at}${note.from ? ` (from ${note.from.atBone} in ${note.from.clip} at ${note.from.atSeconds} s, point [${note.from.measured.join(', ')}])` : ''}`);
        }
      }
      const sidecar = {
        schemaVersion: 1,
        tool: 'scripts/assets/capture/capture.mjs',
        job: path.basename(jobPath),
        shot: shot.name,
        model: {
          name: model.name,
          glb: rel(file.source),
          sourceSha256: file.sourceSha256,
          rendered: file.recipe ? 'production build of the source (optimizeModel)' : 'the file itself',
          renderedSha256: file.sha256,
          renderedBytes: file.bytes.byteLength,
          recipe: file.recipe,
          pack: model.base ?? null,
          seed: model.seed,
          visualYaw: model.visualYaw,
          coatGrade: model.coatGrade,
          bones: model.bones,
          idleClip: model.idleClip,
          blink: model.blink,
          blinkClip: model.blinkClip ?? null,
          lids: model.lids,
          breath: model.breath ? { morph: model.breath } : { bone: model.breathBone },
          outfit: model.outfit,
          showOnly: model.showOnly ?? null,
          hide: model.hide ?? null,
        },
        clips,
        fps,
        size: info.renderSize,
        cssSize: [size, size],
        deviceScaleFactor,
        transition: plan.transition,
        floorSpeedMps: plan.floorSpeed,
        posture: plan.posture,
        mood: plan.mood ?? 'neutral (no mood pose)',
        framing: { from: framing.from, boundsMin: framing.measure.min, boundsMax: framing.measure.max, eyes: framing.measure.eyes, axes: '[right, up, forward] metres in the dog frame, first idle frame' },
        render: {
          engine: 'the game engine: createDogActor (soft cel, outline, pose sampler, clip mixer, mood layer, vitals), home materials and lighting, createEngine options',
          babylon: info.babylon,
          renderer: info.renderer,
          webgl: info.webgl,
          browser: `${launched.name} ${chromeVersion}`,
          quality,
        },
        date: new Date().toISOString().slice(0, 10),
      };
      if (placed.notes.length) {
        sidecar.props = { about: '[right, up, forward] metres in the dog frame, root at the origin; framing ignores props', items: placed.notes };
      }
      if (outfitPreview) sidecar.outfitPreview = outfitPreview;

      if (shot.still) {
        const at = shot.still.atSeconds ?? 0;
        const result = await page.evaluate(([p, t]) => globalThis.capture.still(p, t), [plan, at]);
        const out = path.join(outDir, `${shot.name}.png`);
        const png = Buffer.from(result.png.split(',')[1], 'base64');
        await writeFile(out, png);
        Object.assign(sidecar, {
          kind: 'still',
          still: { clip: shot.still.clip, atSeconds: at, prerollFrames: result.prerollFrames, eyesClosed: result.eyesClosed },
          seconds: at,
          frames: 1,
          camera: result.camera,
          output: { file: path.basename(out), bytes: png.byteLength, sha256: sha256(png) },
        });
        await writeFile(path.join(outDir, `${shot.name}.json`), `${JSON.stringify(sidecar, null, 1)}\n`);
        console.log(`[capture] ${shot.name}: still at ${at} s${result.prerollFrames ? ` (rested ${result.prerollFrames} frames first so the eyes are open)` : ''}`);
        continue;
      }

      const total = Math.max(1, Math.round(seconds * fps));
      const span = shot.window ?? [0, seconds];
      const first = Math.max(0, Math.round(span[0] * fps));
      const last = Math.max(first + 1, Math.round(span[1] * fps));
      const keep = args.keepFrames || !args.video;
      const framesDir = keep ? path.join(outDir, `${shot.name}.frames`) : path.join(CACHE, 'frames', `${process.pid}-${shot.name}`);
      await rm(framesDir, { recursive: true, force: true });
      await mkdir(framesDir, { recursive: true });
      const camera = await page.evaluate((p) => globalThis.capture.startShot(p), plan);
      if (first > 0) await page.evaluate(([a, b]) => globalThis.capture.frames(a, b, false), [0, first]);
      const framePaths = [];
      const closure = [];
      for (let i = first; i < last; i += FRAME_BATCH) {
        const end = Math.min(last, i + FRAME_BATCH);
        const batch = await page.evaluate(([a, b]) => globalThis.capture.frames(a, b, true), [i, end]);
        const pngs = batch.pngs;
        closure.push(...batch.closure);
        for (let k = 0; k < pngs.length; k++) {
          const file = path.join(framesDir, `f_${String(i + k - first).padStart(5, '0')}.png`);
          await writeFile(file, Buffer.from(pngs[k].split(',')[1], 'base64'));
          framePaths.push(file);
        }
      }
      await page.evaluate(() => globalThis.capture.endShot());
      Object.assign(sidecar, {
        kind: 'video',
        seconds: round(seconds),
        sequenceFrames: total,
        window: [round(first / fps), round(last / fps)],
        frames: framePaths.length,
        eyes: eyeSummary(closure, fps),
        camera,
      });
      const out = path.join(outDir, `${shot.name}.mp4`);
      if (args.video) encodes.push({ frames: framePaths, out, size: info.renderSize[0], fps, ...encoder });
      pending.push({ sidecar, out, framesDir, keep });
      console.log(`[capture] ${shot.name}: ${framePaths.length} frames (${clips.map((c) => `${c.clip} x${c.repeat}`).join(', ')}), ${camera.kind} camera`);
    }
    if (notes.length) console.log(`[capture] page notes:\n  ${[...new Set(notes)].join('\n  ')}`);
    await browser.close();
    browser = null;

    await encodeAll(encodes);
    for (const { sidecar, out, framesDir, keep } of pending) {
      if (args.video) {
        const bytes = await readFile(out);
        sidecar.output = { file: path.basename(out), bytes: bytes.byteLength, sha256: sha256(bytes), codec: `H.264 MP4 via Blender FFmpeg (CRF ${encoder.crf}, preset ${encoder.preset}, keyframe every ${encoder.gop})` };
      } else {
        sidecar.output = { frames: rel(framesDir) };
      }
      await writeFile(path.join(outDir, `${sidecar.shot}.json`), `${JSON.stringify(sidecar, null, 1)}\n`);
      if (!keep && args.video) await rm(framesDir, { recursive: true, force: true });
    }
    const written = await Promise.all(shots.map(async (s) => {
      const file = path.join(outDir, `${s.name}.${s.still ? 'png' : args.video ? 'mp4' : 'json'}`);
      return existsSync(file) ? `${path.basename(file)} (${((await stat(file)).size / 1024).toFixed(0)} KB)` : null;
    }));
    console.log(`[capture] done: ${written.filter(Boolean).join(', ')} in ${outDir}`);
  } finally {
    stop();
  }
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase() : '';
if (invoked === import.meta.url.toLowerCase()) {
  main().catch((error) => {
    console.error(`[capture] ${error.message}`);
    process.exitCode = 1;
  });
}
