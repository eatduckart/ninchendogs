/**
 * Explicit optimisation steps for rigged dog models. Each step is a glTF-Transform transform
 * (an async function of the Document). The optimize() preset is deliberately never used: it
 * simplifies, joins and flattens, which breaks skins, morph targets and the names packs bind to.
 */
import { Primitive } from '@gltf-transform/core';
import { compactPrimitive, sparse } from '@gltf-transform/functions';
import sharp from 'sharp';
import { simplifyAtlas } from './patch-atlas.mjs';

/**
 * The game's soft-cel shading samples base colour only, so every other texture only adds bytes.
 * A metal/roughness texture is folded into its factors first, so a PBR viewer still sees the
 * same matte surface instead of a bare metallicFactor of 1.
 */
export function dropUnsampledTextures() {
  return async function dropUnsampledTextures(document) {
    const root = document.getRoot();
    for (const material of root.listMaterials()) {
      const metalRough = material.getMetallicRoughnessTexture();
      if (metalRough) await foldMetalRoughness(material, metalRough);
      material
        .setNormalTexture(null)
        .setMetallicRoughnessTexture(null)
        .setOcclusionTexture(null)
        .setEmissiveTexture(null);
    }
    // Material extensions (specular, sheen, clearcoat, ...) are never read by the engine either.
    for (const extension of [...root.listExtensionsUsed()]) {
      if (extension.extensionName.startsWith('KHR_materials_')) extension.dispose();
    }
  };
}

async function foldMetalRoughness(material, texture) {
  const { channels } = await sharp(texture.getImage()).stats();
  // glTF packs roughness in green and metalness in blue.
  const roughness = (channels[1] ?? channels[0]).mean / 255;
  const metalness = (channels[2] ?? channels[0]).mean / 255;
  material.setRoughnessFactor(material.getRoughnessFactor() * roughness);
  material.setMetallicFactor(material.getMetallicFactor() * metalness);
}

/**
 * Lowers one mesh to at most `maxTriangles` by simplifying its index buffer only: no vertex is
 * moved or blended. The vertices are then compacted, and every attribute and every morph-target
 * attribute is remapped with the same table, so skin weights and morphs stay exactly as authored.
 * Borders stay locked so openings (neckline, cuffs, hem) keep their outline.
 */
export function simplifyMesh(simplifier, { mesh: name, maxTriangles, atlas }, onResult = () => {}) {
  return async function simplifyMesh(document) {
    await simplifier.ready;
    const mesh = findMesh(document, name);
    const primitives = mesh.listPrimitives();
    const total = primitives.reduce((sum, prim) => sum + triangleCount(prim), 0);
    for (const prim of primitives) {
      // A multi-primitive mesh shares its budget in proportion to each part's size.
      const budget = Math.floor((maxTriangles * triangleCount(prim)) / total);
      onResult({ mesh: name, ...simplifyPrimitiveIndices(document, prim, simplifier, budget, atlas) });
    }
  };
}

function simplifyPrimitiveIndices(document, prim, simplifier, maxTriangles, atlas) {
  const indices = prim.getIndices();
  if (prim.getMode() !== Primitive.Mode.TRIANGLES || !indices) {
    throw new Error('simplifyMesh: only indexed triangle meshes can be simplified.');
  }
  const before = indices.getCount() / 3;
  if (before <= maxTriangles) return { before, after: before, error: 0 };

  const source = Uint32Array.from(indices.getArray());
  const positions = floatElements(prim.getAttribute('POSITION'));
  const shading = atlas ? null : shadingAttributes(prim);
  const flags = ['LockBorder'];
  // No error ceiling: the triangle budget decides how far to go.
  const [kept, error] = atlas
    ? simplifyAtlas(prim, simplifier, positions, source, maxTriangles, atlas)
    : shading.stride > 0
    ? simplifier.simplifyWithAttributes(source, positions, 3, shading.values, shading.stride, shading.weights, null, maxTriangles * 3, 1, flags)
    : simplifier.simplify(source, positions, 3, maxTriangles * 3, 1, flags);
  const after = kept.length / 3;
  if (after > maxTriangles) {
    throw new Error(`simplifyMesh: stopped at ${after} triangles, over the ${maxTriangles} budget (locked borders limit it).`);
  }

  prim.setIndices(document.createAccessor().setType('SCALAR').setBuffer(indices.getBuffer()).setArray(kept));
  if (indices.listParents().length === 1) indices.dispose();
  if (!atlas) compactPrimitive(prim);
  return { before, after, error };
}

/** Normals and UVs guide the simplifier, so shading and texture stripes stay where they were. */
function shadingAttributes(prim) {
  const parts = [['NORMAL', 0.5], ['TEXCOORD_0', 1]]
    .map(([semantic, weight]) => ({ accessor: prim.getAttribute(semantic), weight }))
    .filter((part) => part.accessor);
  const count = prim.getAttribute('POSITION').getCount();
  const stride = parts.reduce((sum, part) => sum + part.accessor.getElementSize(), 0);
  const values = new Float32Array(count * stride);
  const weights = [];
  let offset = 0;
  for (const { accessor, weight } of parts) {
    const size = accessor.getElementSize();
    const data = floatElements(accessor);
    for (let v = 0; v < count; v++) {
      for (let c = 0; c < size; c++) values[v * stride + offset + c] = data[v * size + c];
    }
    for (let c = 0; c < size; c++) weights.push(weight);
    offset += size;
  }
  return { values, stride, weights };
}

/** Accessor values as floats, de-normalising quantized data. */
function floatElements(accessor) {
  const array = accessor.getArray();
  if (array instanceof Float32Array) return array;
  const size = accessor.getElementSize();
  const out = new Float32Array(accessor.getCount() * size);
  const element = [];
  for (let i = 0; i < accessor.getCount(); i++) out.set(accessor.getElement(i, element), i * size);
  return out;
}

function findMesh(document, name) {
  const root = document.getRoot();
  const mesh = root.listMeshes().find((m) => m.getName() === name)
    ?? root.listNodes().find((n) => n.getName() === name)?.getMesh();
  if (!mesh) throw new Error(`simplifyMesh: no mesh or node named "${name}".`);
  return mesh;
}

/**
 * Zeroes morph-target normal deltas shorter than `epsilon` (1e-3 is about 0.06 degrees). Exporters
 * leave rounding noise on vertices a morph never moves; no shading can show it, but it defeats
 * sparse storage (most of one dog's morph data was noise below 1e-4).
 */
export function dropMorphNormalNoise(epsilon = 1e-3) {
  return function dropMorphNormalNoise(document) {
    for (const mesh of document.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        for (const target of prim.listTargets()) {
          const array = target.getAttribute('NORMAL')?.getArray();
          if (!(array instanceof Float32Array)) continue;
          for (let i = 0; i < array.length; i += 3) {
            if (Math.hypot(array[i], array[i + 1], array[i + 2]) < epsilon) array.fill(0, i, i + 3);
          }
        }
      }
    }
  };
}

/**
 * Sparse storage for mostly-zero float data (morph-normal deltas, constant animation tracks) only.
 * glTF-Transform 4.5 writes sparse values through de-normalised floats, so a sparse quantized
 * (normalised integer) accessor would ship as all zeros and its morph would never move. Those
 * stay dense, where meshopt compresses their zero runs instead.
 */
export function sparseFloatsOnly(ratio = 1 / 3) {
  return async function sparseFloatsOnly(document) {
    await sparse({ ratio })(document);
    for (const accessor of document.getRoot().listAccessors()) {
      if (accessor.getNormalized()) accessor.setSparse(false);
    }
  };
}

export function triangleCount(prim) {
  if (prim.getMode() !== Primitive.Mode.TRIANGLES) return 0;
  const indices = prim.getIndices();
  return (indices ? indices.getCount() : prim.getAttribute('POSITION').getCount()) / 3;
}

/**
 * Removes every extras field and authoring note in the asset header (old exports carried
 * authoring metadata). Morph-target names survive: glTF-Transform rewrites
 * mesh.extras.targetNames from the targets on write, and that is where Babylon reads them.
 */
export function stripExtras() {
  return function stripExtras(document) {
    const properties = new Set([document.getRoot()]);
    for (const edge of document.getGraph().listEdges()) {
      properties.add(edge.getParent());
      properties.add(edge.getChild());
    }
    for (const property of properties) {
      if (typeof property.setExtras === 'function') property.setExtras({});
    }
    const asset = document.getRoot().getAsset();
    for (const key of Object.keys(asset)) {
      if (key !== 'version' && key !== 'minVersion') delete asset[key];
    }
  };
}

/** Every name a pack can bind to, by kind. */
export function bindableNames(document) {
  const root = document.getRoot();
  const targets = root.listMeshes().flatMap((mesh) =>
    mesh.listPrimitives().flatMap((prim) => prim.listTargets().map((target) => target.getName())));
  return {
    node: root.listNodes().map((n) => n.getName()),
    mesh: root.listMeshes().map((m) => m.getName()),
    material: root.listMaterials().map((m) => m.getName()),
    animation: root.listAnimations().map((a) => a.getName()),
    morphTarget: [...new Set(targets)],
  };
}

/** The largest position change each morph target makes, keyed "mesh: target". */
export function morphReach(document) {
  const reach = new Map();
  for (const mesh of document.getRoot().listMeshes()) {
    for (const target of mesh.listPrimitives().flatMap((prim) => prim.listTargets())) {
      const deltas = target.getAttribute('POSITION');
      const element = [];
      let largest = 0;
      for (let i = 0; i < (deltas?.getCount() ?? 0); i++) {
        for (const value of deltas.getElement(i, element)) largest = Math.max(largest, Math.abs(value));
      }
      const key = `${mesh.getName()}: ${target.getName()}`;
      reach.set(key, Math.max(reach.get(key) ?? 0, largest));
    }
  }
  return reach;
}

/**
 * Morph targets that moved their mesh before a step (by more than `minimum`, well above
 * quantization steps) and hold no movement after it, so the blink, lid or breath they carry
 * would no longer show.
 */
export function emptiedMorphs(before, after, minimum = 1e-4) {
  return [...before].filter(([key, reach]) => reach > minimum && !(after.get(key) > 0)).map(([key]) => key);
}

/** Names present before a step but gone after it, as "kind: name". */
export function droppedNames(before, after) {
  return Object.entries(before).flatMap(([kind, names]) => {
    const kept = new Set(after[kind]);
    return names.filter((name) => !kept.has(name)).map((name) => `${kind}: ${name}`);
  });
}
