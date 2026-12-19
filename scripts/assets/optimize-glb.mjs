/**
 * Builds the phone-size model of every dog that has a recipe:
 *
 *   assets-source/dogs/<id>/recipe.json + its source GLB
 *     -> public/dogs/<id>/model.glb             served to players
 *     -> src/dogs/<id>/model.generated.json     imported by the dog's pack (url, hash, size, clips)
 *   and public/decoders/meshopt_decoder.js, the decoder the engine loads for EXT_meshopt_compression.
 *
 * Usage: node scripts/assets/optimize-glb.mjs [--out <dir>] [id ...]      (no ids: every dog)
 *
 * Adding a dog needs no change here: give it a folder with its source GLB and a recipe.json
 * ({ "source": "source/<file>.glb", "simplify": [{ "mesh": "<name>", "maxTriangles": n }] }),
 * and record the source in assets-source/dogs/SOURCES.json. A pack that has an approved finishing
 * step after quantisation declares `"finish": { "module": "src/dogs/<id>/build-<step>.mjs", "sha256": "..." }` in
 * its recipe; if a pack has a local finishing script not wired into its recipe, the build stops
 * before overwriting the shipped model.
 *
 * Steps are explicit (see glb-steps.mjs). glTF-Transform's optimize() preset is never used: it
 * simplifies, joins and flattens, which breaks skins, morph targets and the names packs bind to.
 */
import assert from 'node:assert/strict';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Logger } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { checkPackClips } from './meshy/denylist.mjs';
import registry from './meshy/dogs.json' with { type: 'json' };
import receipts from '../../assets-source/meshy/RECEIPTS.json' with { type: 'json' };
import { applyRunSupport } from './meshy/run-support.mjs';
import { levelGrip } from './meshy/level-grip.mjs';
import { shapeBreath, levelTurn } from './meshy/nap-support.mjs';
import { createIO, sha256 } from './glb-io.mjs';
import {
  bindableNames, dropMorphNormalNoise, dropUnsampledTextures, droppedNames, morphReach, simplifyMesh, sparseFloatsOnly,
  emptiedMorphs, stripExtras,
} from './glb-steps.mjs';
import { modelManifest, summarize } from './glb-summary.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SOURCE_DIR = path.join(ROOT, 'assets-source/dogs');

/** Keep only reviewed clips. Omit tracks that supply the bind transform at
 * every key: the engine sampler already supplies it when a track is absent. */
function selectClips(document, clips) {
  const selected = new Set(clips);
  if (!selected.size || selected.size !== clips.length) throw new Error('Check the clip selection.');
  for (const animation of document.getRoot().listAnimations()) {
    if (!selected.delete(animation.getName())) {
      for (const channel of animation.listChannels()) channel.dispose();
      for (const sampler of animation.listSamplers()) sampler.dispose();
      animation.dispose();
      continue;
    }
    for (const channel of animation.listChannels()) {
      const sampler = channel.getSampler();
      const path = channel.getTargetPath();
      const node = channel.getTargetNode();
      if (path === 'weights' || sampler.getInterpolation() !== 'LINEAR') continue;
      const bind = path === 'rotation' ? node.getRotation() : path === 'scale' ? node.getScale() : node.getTranslation();
      if (sampler.getOutput().getArray().every((v, i) => Math.abs(v - bind[i % bind.length]) < 1e-6)) {
        channel.dispose();
        if (!animation.listChannels().some((c) => c.getSampler() === sampler)) sampler.dispose();
      }
    }
  }
  if (selected.size) throw new Error('Check the reviewed clip names in the recipe.');
}

/** Base colour only (everything else was dropped), at most 2048 px, high-quality WebP. */
const TEXTURES = {
  encoder: sharp,
  targetFormat: 'webp',
  resize: [2048, 2048],
  slots: /^baseColorTexture$/,
  quality: 90,
  effort: 100,
};

/**
 * KHR_mesh_quantization settings that are safe for skins and morph targets:
 * - one scene-wide volume, so every skinned mesh gets the same inverse-bind correction and the
 *   shared skeleton stays one skin (a per-mesh volume would clone it once per mesh);
 * - 16-bit positions, normals and UVs (int16 storage costs the same at any depth up to 16);
 * - 8-bit weights, renormalised so every vertex's weights still sum to exactly one;
 * - morph-target positions on the same grid as the mesh; morph-target normals stay float,
 *   because a normal delta can leave the -1..1 range a normalised integer can hold.
 */
const QUANTIZE = {
  quantizationVolume: 'scene',
  quantizePosition: 16,
  quantizeNormal: 16,
  quantizeTexcoord: 16,
  quantizeWeight: 8,
  normalizeWeights: true,
  pattern: /^(POSITION|NORMAL|TEXCOORD_\d+|WEIGHTS_\d+)$/,
  patternTargets: /^POSITION$/,
};

/**
 * The production steps for one model, in memory: the recipe's triangle caps, base colour only as
 * WebP, quantisation and meshopt. Returns the base bytes (and manifest) before any pack-specific
 * recipe.finish step, without writing anything, so finishing modules and the motion capture tool
 * can build directly on the exact quantized grid. Only an explicit pack ID can select clip receipts.
 */
export async function optimizeModel(io, sourceBytes, recipe, packId, label = packId ?? 'model') {
  const document = await io.readBinary(sourceBytes);
  const clipIssues = checkPackClips({
    packId, rig: Object.hasOwn(registry.dogs, packId) ? 'meshy-quadruped-v1' : 'custom',
    modelClips: recipe.clips ?? document.getRoot().listAnimations().map((a) => a.getName()),
    recipe, libraryActions: registry.libraryActions, receipts,
  });
  if (clipIssues.length) throw new Error(`Check recipe clip origins:\n  ${clipIssues.join('\n  ')}`);
  document.setLogger(new Logger(Logger.Verbosity.WARN));
  const before = summarize(document, sourceBytes);
  if (recipe.runSupport) applyRunSupport(document, recipe.runSupport);
  if (recipe.grip) levelGrip(document, recipe.grip);
  if (recipe.napBreath) shapeBreath(document, recipe.napBreath);
  if (recipe.turnSupport) levelTurn(document, recipe.turnSupport);
  if (recipe.clips) selectClips(document, recipe.clips);
  const names = bindableNames(document);
  const reach = morphReach(document);
  const simplified = [];

  await document.transform(
    dropUnsampledTextures(),
    ...(recipe.simplify ?? []).map((entry) => simplifyMesh(MeshoptSimplifier, entry, (r) => simplified.push(r))),
    dropMorphNormalNoise(),
    prune({ keepLeaves: true }),
    dedup({ keepUniqueNames: true }),
    textureCompress({ ...TEXTURES, quality: recipe.textureQuality ?? TEXTURES.quality }),
    resample(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ ...QUANTIZE, quantizeNormal: recipe.normalBits ?? QUANTIZE.quantizeNormal }),
    sparseFloatsOnly(),
    stripExtras(),
  );
  // Lossless over the quantized data (no meshopt filters): only the bytes change. The engine
  // decodes it with public/decoders/meshopt_decoder.js, published below.
  document.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const dropped = droppedNames(names, bindableNames(document));
  if (dropped.length) throw new Error(`${label}: optimising removed names packs may bind to:\n  ${dropped.join('\n  ')}`);

  const bytes = await io.writeBinary(document);
  // Reading the output back proves it decodes, and the manifest describes exactly what ships.
  const written = await io.readBinary(bytes);
  const { json } = await io.binaryToJSON(bytes);
  const manifest = modelManifest(label, bytes, json, written);
  const emptied = emptiedMorphs(reach, morphReach(written));
  if (emptied.length) throw new Error(`${label}: these morph targets came out empty:\n  ${emptied.join('\n  ')}`);
  return { bytes, manifest, before, after: summarize(written, bytes), simplified };
}

/** Only a finishing step inside this pack can write its approved result. */
async function resolveFinishStep(root, id, recipe) {
  const packDir = path.join(root, 'src/dogs', id);
  const entries = await readdir(packDir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []; // A new pack can be built before its folder exists.
    throw error;
  });
  const local = entries.filter((entry) => entry.isFile() && /^build-.*\.mjs$/.test(entry.name));
  if (!recipe.finish && !local.length) return null;
  const moduleRel = recipe.finish?.module;
  if (!local.some(({ name }) => moduleRel === `src/dogs/${id}/${name}`)) {
    throw new Error('Declare a finishing module inside this pack in recipe.json before rebuilding.');
  }
  if (!/^[a-f0-9]{64}$/.test(recipe.finish.sha256 ?? '')) {
    throw new Error('Pin the approved output hash in recipe.finish.sha256 before rebuilding.');
  }
  const { finishModel } = await import(pathToFileURL(path.join(root, moduleRel)).href);
  if (typeof finishModel !== 'function') throw new Error('The pack finishing module needs to export finishModel.');
  return finishModel;
}

export async function buildDog(io, id, sources, options = {}) {
  const root = options.root ?? ROOT;
  const sourceDir = path.join(root, 'assets-source/dogs');
  const outRoot = options.outRoot ?? root;
  const dir = path.join(sourceDir, id);
  const recipe = JSON.parse(await readFile(path.join(dir, 'recipe.json'), 'utf8'));
  const finish = await resolveFinishStep(root, id, recipe);
  const sourceBytes = await readFile(path.join(dir, recipe.source));
  const listed = sources.find((s) => s.file === `${id}/${recipe.source}`);
  if (!listed || listed.sha256 !== sha256(sourceBytes)) {
    throw new Error(`${id}: ${recipe.source} does not match its entry in SOURCES.json.`);
  }

  const base = await optimizeModel(io, sourceBytes, recipe, id);
  let bytes = base.bytes;
  let manifest = base.manifest;
  let after = base.after;
  if (finish) {
    bytes = await finish(io, base, { sourceBytes });
    if (sha256(bytes) !== recipe.finish.sha256) {
      throw new Error('The finished model differs from the approved bytes. Both outputs are unchanged.');
    }
    const written = await io.readBinary(bytes);
    const { json } = await io.binaryToJSON(bytes);
    manifest = modelManifest(id, bytes, json, written);
    assert.deepEqual(manifest.animations, base.manifest.animations);
    assert.deepEqual(manifest.morphTargets, base.manifest.morphTargets);
    after = summarize(written, bytes);
  }

  await mkdir(path.join(outRoot, 'public/dogs', id), { recursive: true });
  await writeFile(path.join(outRoot, 'public/dogs', id, 'model.glb'), bytes);
  await mkdir(path.join(outRoot, 'src/dogs', id), { recursive: true });
  await writeFile(path.join(outRoot, 'src/dogs', id, 'model.generated.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return {
    id,
    before: base.before,
    after,
    simplified: base.simplified,
    extensionsUsed: manifest.extensionsUsed,
    finish: recipe.finish?.module ?? null,
    manifest,
  };
}

/** Copied from the same meshoptimizer that encoded the models, so decoder and data always match. */
async function publishMeshoptDecoder(outRoot = ROOT) {
  await mkdir(path.join(outRoot, 'public/decoders'), { recursive: true });
  await copyFile(
    path.join(ROOT, 'node_modules/meshoptimizer/meshopt_decoder.cjs'),
    path.join(outRoot, 'public/decoders/meshopt_decoder.js'),
  );
}

const mb = (bytes) => `${(bytes / 1048576).toFixed(2)} MB`;

function report({ id, before, after, simplified, extensionsUsed, finish }) {
  console.log(`\n${id}`);
  console.log(`  bytes           ${mb(before.bytes)} -> ${mb(after.bytes)}`);
  console.log(`  triangles       ${before.triangles} -> ${after.triangles}`);
  console.log(`  texture memory  ${mb(before.textureMemoryBytes)} -> ${mb(after.textureMemoryBytes)} (RGBA8 with mips)`);
  console.log(`  textures        ${before.textures.join(', ')} -> ${after.textures.join(', ')}`);
  for (const s of simplified) console.log(`  simplified      ${s.mesh}: ${s.before} -> ${s.after} triangles (error ${s.error.toFixed(4)})`);
  if (finish) console.log(`  finish          ${finish}`);
  console.log(`  extensions      ${extensionsUsed.join(', ')}`);
}

async function main() {
  const argv = process.argv.slice(2);
  let outRoot = ROOT;
  const requested = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') {
      if (!argv[i + 1]) throw new Error('--out needs a directory path');
      outRoot = path.resolve(argv[++i]);
    } else {
      requested.push(argv[i]);
    }
  }

  const { sources } = JSON.parse(await readFile(path.join(SOURCE_DIR, 'SOURCES.json'), 'utf8'));
  const entries = await readdir(SOURCE_DIR, { withFileTypes: true });
  const ids = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || (requested.length && !requested.includes(entry.name))) continue;
    const hasRecipe = await readFile(path.join(SOURCE_DIR, entry.name, 'recipe.json')).then(() => true, () => false);
    if (hasRecipe) ids.push(entry.name);
  }
  const unknown = requested.filter((id) => !ids.includes(id));
  if (unknown.length) throw new Error(`No recipe for: ${unknown.join(', ')}`);

  const io = await createIO();
  for (const id of ids) report(await buildDog(io, id, sources, { outRoot }));
  await publishMeshoptDecoder(outRoot);
}

// Run as a script; imported (for optimizeModel / buildDog), it does nothing on its own.
const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase() : '';
if (invoked === import.meta.url.toLowerCase()) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
