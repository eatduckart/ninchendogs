/**
 * Reduce an atlas with many small, independently unwrapped triangles. Ordinary
 * seam locking can leave more seams than the entire triangle budget. Collapsing
 * straight across seams instead draws long streaks across unrelated patches.
 * Keep the geometric simplification, then sample one source patch per face.
 */
export function simplifyAtlas(prim, simplifier, positions, source, budget, { lockBelow, lockMorph }) {
  const normal = prim.getAttribute('NORMAL')?.getArray();
  const uv = prim.getAttribute('TEXCOORD_0');
  if (!(normal instanceof Float32Array) || !uv || prim.getAttribute('TEXCOORD_1')) {
    throw new Error('Patch sampling expects float normals and one atlas.');
  }
  const count = positions.length / 3;
  const morph = prim.listTargets().find((target) => target.getName() === lockMorph.name);
  const offsets = morph?.getAttribute('POSITION')?.getArray();
  if (!offsets) throw new Error('Check the protected morph in the atlas recipe.');
  const locks = Uint8Array.from({ length: count }, (_, i) => {
    const motion = Math.hypot(offsets[3 * i], offsets[3 * i + 1], offsets[3 * i + 2]);
    const fixed = lockBelow.some(({ axis, value }) => positions[3 * i + axis] <= value);
    return Number(motion > lockMorph.threshold || fixed);
  });
  const [faces, error] = simplifier.simplifyWithAttributes(
    source, positions, 3, normal, 3, [0.03, 0.03, 0.03], locks,
    3 * budget, 1, ['Permissive', 'LockBorder', 'PreserveFolds'],
  );

  // Match coincident corners across atlas seams. Each surviving triangle
  // shares at least one corner with a source face. Check those neighbours,
  // keeping winding, and prefer similar normals at ridges. Exact matches
  // retain their original UVs.
  const point = simplifier.generatePositionRemap(positions, 3);
  const corners = Array.from({ length: count }, () => []);
  for (let i = 0; i < source.length; i++) corners[point[source[i]]].push(i);
  function distance(a, b) {
    let sum = 0;
    for (let i = 0; i < 3; i++) {
      const delta = positions[a * 3 + i] - positions[b * 3 + i];
      const turn = normal[a * 3 + i] - normal[b * 3 + i];
      sum += delta * delta + 0.00003 * turn * turn;
    }
    return sum;
  }

  const rows = new Map();
  const shape = [];
  const texture = [];
  const indices = new Uint32Array(faces.length);
  for (let i = 0; i < faces.length; i += 3) {
    let closest = Infinity;
    let patch;
    for (let k = 0; k < 3; k++) {
      for (const corner of corners[point[faces[i + k]]]) {
        const start = corner - corner % 3;
        const offset = corner % 3 + 3 - k;
        const a = source[start + offset % 3];
        const b = source[start + (offset + 1) % 3];
        const c = source[start + (offset + 2) % 3];
        const score = distance(faces[i], a) + distance(faces[i + 1], b) + distance(faces[i + 2], c);
        if (score < closest) {
          closest = score;
          patch = [a, b, c];
        }
      }
    }
    for (let k = 0; k < 3; k++) {
      const vertex = faces[i + k];
      const key = vertex * count + patch[k];
      if (!rows.has(key)) {
        rows.set(key, shape.length);
        shape.push(vertex);
        texture.push(patch[k]);
      }
      indices[i + k] = rows.get(key);
    }
  }

  // Split only the vertices that need different atlas coordinates. Every
  // skin, position, normal and morph value comes from the same retained corner.
  for (const part of [prim, ...prim.listTargets()]) {
    for (const attr of part.listAttributes()) {
      const table = attr === uv ? texture : shape;
      const data = attr.getArray();
      const size = attr.getElementSize();
      const result = new data.constructor(table.length * size);
      for (let i = 0; i < table.length; i++) {
        for (let j = 0; j < size; j++) result[i * size + j] = data[table[i] * size + j];
      }
      part.swap(attr, attr.clone().setArray(result));
    }
  }
  return [indices, error];
}
