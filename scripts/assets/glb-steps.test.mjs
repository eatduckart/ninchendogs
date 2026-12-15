import { Document, NodeIO } from '@gltf-transform/core';
import { KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  bindableNames, dropMorphNormalNoise, dropUnsampledTextures, droppedNames, morphReach, simplifyMesh, sparseFloatsOnly,
  emptiedMorphs, stripExtras,
} from './glb-steps.mjs';

const SIDE = 16;

/**
 * A gently curved grid whose UVs, skin data and morph deltas are all functions of each vertex's
 * x, so any vertex left over after compaction can be checked against its own position.
 */
function gridDocument() {
  const document = new Document();
  const buffer = document.createBuffer();
  const count = SIDE * SIDE;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const joints = new Uint8Array(count * 4);
  const weights = new Float32Array(count * 4);
  const deltaPosition = new Float32Array(count * 3);
  const deltaNormal = new Float32Array(count * 3);
  for (let z = 0; z < SIDE; z++) {
    for (let x = 0; x < SIDE; x++) {
      const i = z * SIDE + x;
      const px = x / (SIDE - 1);
      const pz = z / (SIDE - 1);
      position.set([px, 0.05 * Math.sin(px * Math.PI), pz], i * 3);
      normal.set([0, 1, 0], i * 3);
      uv.set([px, pz], i * 2);
      joints.set([px < 0.5 ? 0 : 1, 2, 0, 0], i * 4);
      weights.set([1 - px / 2, px / 2, 0, 0], i * 4);
      deltaPosition.set([0, 0.01 * px, 0], i * 3);
      deltaNormal.set([0.1 * px, 0, 0], i * 3);
    }
  }
  const indices = [];
  for (let z = 0; z < SIDE - 1; z++) {
    for (let x = 0; x < SIDE - 1; x++) {
      const i = z * SIDE + x;
      indices.push(i, i + SIDE, i + 1, i + 1, i + SIDE, i + SIDE + 1);
    }
  }
  const accessor = (type, array) => document.createAccessor().setBuffer(buffer).setType(type).setArray(array);
  const target = document.createPrimitiveTarget('Blink')
    .setAttribute('POSITION', accessor('VEC3', deltaPosition))
    .setAttribute('NORMAL', accessor('VEC3', deltaNormal));
  const prim = document.createPrimitive()
    .setIndices(accessor('SCALAR', new Uint32Array(indices)))
    .setAttribute('POSITION', accessor('VEC3', position))
    .setAttribute('NORMAL', accessor('VEC3', normal))
    .setAttribute('TEXCOORD_0', accessor('VEC2', uv))
    .setAttribute('JOINTS_0', accessor('VEC4', joints))
    .setAttribute('WEIGHTS_0', accessor('VEC4', weights))
    .addTarget(target);
  const mesh = document.createMesh('Cloth').addPrimitive(prim);
  document.createScene().addChild(document.createNode('Cloth').setMesh(mesh));
  return { document, prim };
}

const element = (accessor, i) => accessor.getElement(i, []);
const close = (a, b) => Math.abs(a - b) < 1e-5;

describe('simplifyMesh', () => {
  it('meets the triangle budget by dropping triangles, never by moving vertices', async () => {
    const { document, prim } = gridDocument();
    const results = [];
    await document.transform(simplifyMesh(MeshoptSimplifier, { mesh: 'Cloth', maxTriangles: 150 }, (r) => results.push(r)));

    expect(results).toEqual([expect.objectContaining({ mesh: 'Cloth', before: 450 })]);
    expect(prim.getIndices().getCount() / 3).toBeLessThanOrEqual(150);
    const vertices = prim.getAttribute('POSITION').getCount();
    expect(vertices).toBeLessThan(SIDE * SIDE);
    for (const accessor of [...prim.listAttributes(), ...prim.listTargets().flatMap((t) => t.listAttributes())]) {
      expect(accessor.getCount()).toBe(vertices);
    }
  });

  it('remaps skin weights and morph targets with the vertices they belong to', async () => {
    const { document, prim } = gridDocument();
    await document.transform(simplifyMesh(MeshoptSimplifier, { mesh: 'Cloth', maxTriangles: 150 }));
    const target = prim.listTargets()[0];
    for (let i = 0; i < prim.getAttribute('POSITION').getCount(); i++) {
      const [px] = element(prim.getAttribute('POSITION'), i);
      expect(close(element(prim.getAttribute('TEXCOORD_0'), i)[0], px)).toBe(true);
      expect(element(prim.getAttribute('JOINTS_0'), i)[0]).toBe(px < 0.5 ? 0 : 1);
      expect(close(element(prim.getAttribute('WEIGHTS_0'), i)[0], 1 - px / 2)).toBe(true);
      expect(close(element(target.getAttribute('POSITION'), i)[1], 0.01 * px)).toBe(true);
      expect(close(element(target.getAttribute('NORMAL'), i)[0], 0.1 * px)).toBe(true);
    }
  });

  it('keeps every border vertex, so openings keep their outline', async () => {
    const { document, prim } = gridDocument();
    await document.transform(simplifyMesh(MeshoptSimplifier, { mesh: 'Cloth', maxTriangles: 150 }));
    const kept = new Set();
    const position = prim.getAttribute('POSITION');
    for (let i = 0; i < position.getCount(); i++) {
      const [x, , z] = element(position, i);
      kept.add(`${Math.round(x * (SIDE - 1))},${Math.round(z * (SIDE - 1))}`);
    }
    for (let k = 0; k < SIDE; k++) {
      for (const key of [`${k},0`, `${k},${SIDE - 1}`, `0,${k}`, `${SIDE - 1},${k}`]) expect(kept.has(key)).toBe(true);
    }
  });

  it('refuses a mesh it cannot find', async () => {
    const { document } = gridDocument();
    await expect(document.transform(simplifyMesh(MeshoptSimplifier, { mesh: 'Missing', maxTriangles: 10 })))
      .rejects.toThrow(/no mesh or node named "Missing"/);
  });
});

describe('dropUnsampledTextures', () => {
  it('drops every texture but base colour, folding metal and roughness into the factors', async () => {
    const document = new Document();
    const png = (rgb) => sharp({ create: { width: 4, height: 4, channels: 3, background: rgb } }).png().toBuffer();
    const texture = async (name, rgb) => document.createTexture(name).setMimeType('image/png').setImage(new Uint8Array(await png(rgb)));
    const specular = document.createExtension(KHRMaterialsSpecular);
    const material = document.createMaterial('Coat')
      .setBaseColorTexture(await texture('albedo', { r: 200, g: 150, b: 100 }))
      .setNormalTexture(await texture('normal', { r: 128, g: 128, b: 255 }))
      .setMetallicRoughnessTexture(await texture('metalRough', { r: 0, g: 204, b: 0 }))
      .setMetallicFactor(1)
      .setRoughnessFactor(1)
      .setExtension('KHR_materials_specular', specular.createSpecular());

    await document.transform(dropUnsampledTextures());

    expect(material.getBaseColorTexture()?.getName()).toBe('albedo');
    expect(material.getNormalTexture()).toBeNull();
    expect(material.getMetallicRoughnessTexture()).toBeNull();
    expect(material.getMetallicFactor()).toBe(0);
    expect(material.getRoughnessFactor()).toBeCloseTo(0.8, 5);
    expect(document.getRoot().listExtensionsUsed().map((e) => e.extensionName)).toEqual([]);
  });
});

describe('dropMorphNormalNoise', () => {
  it('zeroes only deltas too small to see', async () => {
    const { document, prim } = gridDocument();
    const normals = prim.listTargets()[0].getAttribute('NORMAL');
    normals.setElement(0, [1e-5, 0, 0]).setElement(1, [0.5, 0, 0]);
    await document.transform(dropMorphNormalNoise());
    expect(element(normals, 0)).toEqual([0, 0, 0]);
    expect(element(normals, 1)).toEqual([0.5, 0, 0]);
  });
});

describe('sparseFloatsOnly', () => {
  it('keeps quantized morphs dense and moving, and stores mostly-zero floats sparsely', async () => {
    const { document, prim } = gridDocument();
    const target = prim.listTargets()[0];
    const buffer = document.getRoot().listBuffers()[0];
    // One vertex moves: an ideal sparse candidate, which the writer would zero if it were sparse.
    const quantized = new Int16Array(SIDE * SIDE * 3);
    quantized[4] = 12000;
    target.setAttribute('POSITION', document.createAccessor().setBuffer(buffer).setType('VEC3')
      .setArray(quantized).setNormalized(true).setSparse(true));
    const floats = new Float32Array(SIDE * SIDE * 3);
    floats[3] = 0.25;
    target.setAttribute('NORMAL', document.createAccessor().setBuffer(buffer).setType('VEC3').setArray(floats));

    await document.transform(sparseFloatsOnly());
    expect(target.getAttribute('POSITION').getSparse()).toBe(false);
    expect(target.getAttribute('NORMAL').getSparse()).toBe(true);

    const io = new NodeIO();
    const read = await io.readBinary(await io.writeBinary(document));
    const readTarget = read.getRoot().listMeshes()[0].listPrimitives()[0].listTargets()[0];
    expect(element(readTarget.getAttribute('POSITION'), 1)[1]).toBeCloseTo(12000 / 32767, 4);
    expect(element(readTarget.getAttribute('NORMAL'), 1)[0]).toBe(0.25);
  });
});

describe('emptiedMorphs', () => {
  it('names morph targets that moved the mesh before and hold no movement after', () => {
    const { document } = gridDocument();
    expect(morphReach(document).get('Cloth: Blink')).toBeCloseTo(0.01, 6);
    const before = new Map([['Coat: Blink', 0.01], ['Coat: Noise', 1e-6], ['Coat: Breath', 0.02]]);
    const after = new Map([['Coat: Blink', 0], ['Coat: Noise', 0], ['Coat: Breath', 0.3]]);
    expect(emptiedMorphs(before, after)).toEqual(['Coat: Blink']);
  });
});

describe('stripExtras', () => {
  it('removes every extras field but keeps morph-target names where Babylon reads them', async () => {
    const { document } = gridDocument();
    document.getRoot().setExtras({ note: 'authoring path' });
    for (const node of document.getRoot().listNodes()) node.setExtras({ source: 'authoring path' });
    for (const mesh of document.getRoot().listMeshes()) mesh.setExtras({ targetNames: ['Blink'], approval: 'A6' });
    Object.assign(document.getRoot().getAsset(), { copyright: 'authoring note', extras: { path: 'authoring path' } });

    await document.transform(stripExtras());
    const io = new NodeIO();
    const { json } = await io.binaryToJSON(await io.writeBinary(document));

    expect(json.extras).toBeUndefined();
    expect(json.nodes.every((node) => node.extras === undefined)).toBe(true);
    expect(json.meshes[0].extras).toEqual({ targetNames: ['Blink'] });
    expect(Object.keys(json.asset).sort()).toEqual(['generator', 'version']);
  });
});

describe('droppedNames', () => {
  it('reports names that a step removed, by kind', () => {
    const { document } = gridDocument();
    const before = bindableNames(document);
    expect(before.morphTarget).toEqual(['Blink']);
    document.getRoot().listNodes()[0].setName('Renamed');
    expect(droppedNames(before, bindableNames(document))).toEqual(['node: Cloth']);
  });
});
