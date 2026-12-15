/**
 * Measurements for the optimiser report, and the generated model manifest each dog pack imports
 * so its model size, hash and clip durations can never drift from the GLB it ships.
 */
import { sha256 } from './glb-io.mjs';
import { bindableNames, triangleCount } from './glb-steps.mjs';

/** Rendered triangles: every node instance of every mesh. */
export function countTriangles(document) {
  let total = 0;
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (mesh) for (const prim of mesh.listPrimitives()) total += triangleCount(prim);
  }
  return total;
}

/** GPU memory for every texture, decoded to RGBA8 with a full mip chain. */
export function textureMemoryBytes(document) {
  let total = 0;
  for (const texture of document.getRoot().listTextures()) {
    const [width, height] = texture.getSize() ?? [0, 0];
    total += (width * height * 4 * 4) / 3;
  }
  return Math.round(total);
}

/** Babylon plays a clip from its first to its last key, whatever channel holds them. */
export function clipSeconds(animation) {
  let start = Infinity;
  let end = -Infinity;
  for (const sampler of animation.listSamplers()) {
    const input = sampler.getInput();
    start = Math.min(start, input.getMin([])[0]);
    end = Math.max(end, input.getMax([])[0]);
  }
  return end > start ? end - start : 0;
}

export function summarize(document, bytes) {
  return {
    bytes: bytes.byteLength,
    triangles: countTriangles(document),
    textureMemoryBytes: textureMemoryBytes(document),
    textures: document.getRoot().listTextures().map((t) => `${t.getMimeType()} ${(t.getSize() ?? []).join('x')}`),
  };
}

const round6 = (value) => Math.round(value * 1e6) / 1e6;

/** `json` is the written file's own JSON chunk, so extensionsUsed is exactly what ships. */
export function modelManifest(id, bytes, json, document) {
  const hash = sha256(bytes);
  const names = bindableNames(document);
  return {
    url: `/dogs/${id}/model.glb?v=${hash.slice(0, 12)}`,
    sha256: hash,
    bytes: bytes.byteLength,
    triangles: countTriangles(document),
    extensionsUsed: [...(json.extensionsUsed ?? [])].sort(),
    animations: document.getRoot().listAnimations().map((a) => ({ name: a.getName(), seconds: round6(clipSeconds(a)) })),
    morphTargets: names.morphTarget,
    nodes: names.node,
  };
}
