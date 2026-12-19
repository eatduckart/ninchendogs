import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Document } from '@gltf-transform/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createIO, sha256 } from './glb-io.mjs';
import { buildDog, optimizeModel } from './optimize-glb.mjs';
import { loadDeniedActions } from './meshy/denylist.mjs';

const tempDirs = [];
async function makeTempDir() {
  const dir = await mkdtemp(path.join(tmpdir(), 'ninchendogs-opt-guard-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length) await rm(tempDirs.pop(), { recursive: true, force: true });
});

async function minimalGlbBytes(io) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const pos = doc.createAccessor().setBuffer(buffer).setType('VEC3')
    .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
  const nrm = doc.createAccessor().setBuffer(buffer).setType('VEC3')
    .setArray(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]));
  const idx = doc.createAccessor().setBuffer(buffer).setType('SCALAR')
    .setArray(new Uint16Array([0, 1, 2]));
  const prim = doc.createPrimitive()
    .setIndices(idx)
    .setAttribute('POSITION', pos)
    .setAttribute('NORMAL', nrm);
  const mesh = doc.createMesh('Body').addPrimitive(prim);
  doc.createScene().addChild(doc.createNode('Body').setMesh(mesh));
  return io.writeBinary(doc);
}

async function samplePack() {
  const root = await makeTempDir();
  const outRoot = await makeTempDir();
  const io = await createIO();
  const sourceBytes = await minimalGlbBytes(io);
  const source = 'source/base.glb';
  const module = 'src/dogs/sample/build-fit.mjs';
  const base = path.join(root, 'assets-source/dogs/sample');
  const glb = path.join(outRoot, 'public/dogs/sample/model.glb');
  const manifest = path.join(outRoot, 'src/dogs/sample/model.generated.json');
  for (const folder of [path.join(base, 'source'), path.join(root, 'src/dogs/sample'), path.dirname(glb), path.dirname(manifest)]) {
    await mkdir(folder, { recursive: true });
  }
  await writeFile(path.join(base, source), sourceBytes);
  await writeFile(path.join(root, module), 'export function finishModel(_io, _base, { sourceBytes }) { return sourceBytes; }');
  const recipe = (finish) => writeFile(path.join(base, 'recipe.json'), JSON.stringify({ source, finish }));
  const sources = [{ file: 'sample/' + source, sha256: sha256(sourceBytes) }];
  return { root, outRoot, io, sourceBytes, module, sources, recipe, glb, manifest };
}

const rootPath = 'assets-source/dogs';
const recipes = readdirSync(rootPath, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name: id }) => ({ id, recipe: JSON.parse(readFileSync(path.join(rootPath, id, 'recipe.json'), 'utf8')) }))
  .filter(({ recipe }) => recipe.finish);

describe('model rebuild safeguards', () => {
  // CI checks out LFS pointers only. With full sources locally, replay the actual recipe into a fresh directory.
  for (const { id, recipe } of recipes) {
    const hasSource = statSync(path.join(rootPath, id, recipe.source)).size > 256;
    it.skipIf(!hasSource)('reproduces the approved finished model and manifest byte for byte', async () => {
      const outRoot = await makeTempDir();
      const { sources } = JSON.parse(await readFile(path.join(rootPath, 'SOURCES.json'), 'utf8'));
      await buildDog(await createIO(), id, sources, { outRoot });
      for (const file of [`public/dogs/${id}/model.glb`, `src/dogs/${id}/model.generated.json`]) {
        const expected = await readFile(file);
        expect((await readFile(path.join(outRoot, file))).equals(expected)).toBe(true);
      }
    }, 90_000);
  }

  it('runs the selected pack step and writes a manifest derived from the finished bytes', async () => {
    const fixture = await samplePack();
    const { io, root, outRoot, sources, sourceBytes, module } = fixture;
    const hash = sha256(sourceBytes);
    await fixture.recipe({ module, sha256: hash });
    const result = await buildDog(io, 'sample', sources, { root, outRoot });
    expect(result.finish).toBe(module);
    const manifest = JSON.parse(await readFile(fixture.manifest, 'utf8'));
    expect(manifest.sha256).toBe(hash);
    expect(manifest.nodes).toEqual(['Body']);
    expect(sha256(await readFile(fixture.glb))).toBe(hash);
  });

  it('keeps both approved files intact when the finishing step is absent, elsewhere or returns different bytes', async () => {
    const fixture = await samplePack();
    const { io, root, outRoot, sources, module, glb, manifest } = fixture;
    await writeFile(glb, 'approved model');
    await writeFile(manifest, 'approved manifest');
    for (const [finish, reason] of [
      [undefined, /module inside this pack/],
      [{ module: '../outside.mjs' }, /module inside this pack/],
      [{ module: 'src/dogs/other/build-fit.mjs' }, /module inside this pack/],
      [{ module }, /approved output hash/],
      [{ module, sha256: '0'.repeat(64) }, /differs from the approved bytes/],
    ]) {
      await fixture.recipe(finish);
      await expect(buildDog(io, 'sample', sources, { root, outRoot })).rejects.toThrow(reason);
      expect(await readFile(glb, 'utf8')).toBe('approved model');
      expect(await readFile(manifest, 'utf8')).toBe('approved manifest');
    }
  });

  it('refuses recipes whose clips or clipSources reference an excluded Meshy action ID', async () => {
    const io = await createIO();
    const sourceBytes = await minimalGlbBytes(io);

    for (const id of loadDeniedActions().ids) {
      await expect(optimizeModel(io, sourceBytes, { clips: [`meshy_${id}`] }, 'sample'))
        .rejects.toThrow(/excluded action/);
      await expect(optimizeModel(io, sourceBytes, {
        clips: ['gentle_hop'],
        clipSources: { gentle_hop: { kind: 'meshy', actionId: id, receipt: 'clips/hop.glb' } },
      }, 'sample')).rejects.toThrow(/excluded list/);
    }
    await expect(optimizeModel(io, sourceBytes, {
      clips: ['gentle_hop'],
      clipSources: { gentle_hop: { kind: 'meshy', actionId: 1096, receipt: 'clips/other.glb' } },
    }, 'sample')).rejects.toThrow(/matching source receipt/);
  });
});
