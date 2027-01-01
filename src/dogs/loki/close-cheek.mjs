/**
 * Closes one small opening in both coats, on the cheek below the eye. The source model has it: a ring of
 * ten open edges along a fold, through which a dark sweater could show as the head rises.
 *
 * Three of the ring's ten points are tips: each is the far corner of a single coat triangle that reaches
 * over the opening. The other seven go round it, and five small triangles between them close it. The
 * tips keep the triangles they have; a second one in the same place would add nothing.
 *
 * The patch uses the coat's own points, with their shading, weights and shapes, wherever they belong to
 * the piece of the coat picture that the cheek is painted in. A point that only belongs to another piece
 * gets a copy, which differs from it only in where it reads the picture. Nothing that was there before
 * changes. Called by build-lids.mjs, the finishing step in this pack's recipe.
 */
import assert from 'node:assert/strict';

const COATS = ['Loki20_Coat', 'Loki_NaturalCoat'];
const RING = 10;
/** The ring's points that are the far corner of a single coat triangle. */
const TIPS = 3;
/** The piece of the coat picture that the cheek around the fold is painted in, in fractions of the atlas. */
const PIECE = { u: [0.93, 0.95], v: [0.42, 0.445] };

/** Points that lie in exactly one place, whatever piece of the picture they belong to. */
function weld(position) {
  const places = new Map();
  return Array.from({ length: position.getCount() }, (_, i) => {
    const key = position.getElement(i, []).join();
    if (!places.has(key)) places.set(key, places.size);
    return places.get(key);
  });
}

/**
 * Walks the one open ring of ten, in the order of the coat's own triangles. Each step gives the place, the
 * coat's own point there on the triangle beside the opening, and whether that place is a tip.
 */
function findRing(primitive, point) {
  const index = primitive.getIndices();
  const edges = new Map(), uses = new Map();
  for (let i = 0; i < index.getCount(); i += 3) {
    const own = [0, 1, 2].map((k) => index.getScalar(i + k)), t = own.map((p) => point[p]);
    if (new Set(t).size < 3) continue;
    for (const p of t) uses.set(p, (uses.get(p) ?? 0) + 1);
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      const key = `${Math.min(a, b)} ${Math.max(a, b)}`;
      edges.set(key, [...(edges.get(key) ?? []), [a, b, own[k]]]);
    }
  }
  const next = new Map();
  for (const sides of edges.values()) {
    if (sides.length !== 1) continue;
    const [[a, b, own]] = sides;
    next.set(a, [...(next.get(a) ?? []), { b, own }]);
  }
  const rings = [];
  const seen = new Set();
  for (const start of next.keys()) {
    const ring = [];
    for (let at = start; !seen.has(at) && next.get(at)?.length === 1; at = next.get(at)[0].b) {
      seen.add(at);
      ring.push({ place: at, own: next.get(at)[0].own, tip: uses.get(at) === 1 });
    }
    if (ring.length === RING && next.get(ring.at(-1).place)[0].b === start) rings.push(ring);
  }
  assert.equal(rings.length, 1, 'Check the opening: the coat has changed.');
  return rings[0];
}

const minus = (a, b) => a.map((v, i) => v - b[i]);
const area = (a, b, c) => {
  const [x, y, z] = minus(b, a), [p, q, r] = minus(c, a);
  return Math.hypot(y * r - z * q, z * p - x * r, x * q - y * p) / 2;
};

/** The smallest surface between the ring's points, so that it lies in the fold and not across it. */
function span(places) {
  const n = places.length;
  const best = Array.from({ length: n }, () => Array(n).fill(0));
  const split = Array.from({ length: n }, () => Array(n).fill(0));
  for (let width = 2; width < n; width++) {
    for (let i = 0; i + width < n; i++) {
      const j = i + width;
      best[i][j] = Infinity;
      for (let k = i + 1; k < j; k++) {
        const total = best[i][k] + best[k][j] + area(places[i], places[k], places[j]);
        if (total < best[i][j]) {
          best[i][j] = total;
          split[i][j] = k;
        }
      }
    }
  }
  const triangles = [];
  const take = (i, j) => {
    if (j - i < 2) return;
    const k = split[i][j];
    triangles.push([i, k, j]);
    take(i, k);
    take(k, j);
  };
  take(0, n - 1);
  return triangles;
}

/** Least squares: value = c . [x, y, z, 1] over the given points, kept calm where they are nearly flat. */
function fitLinear(points, values) {
  const centre = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
  const rows = points.map((p) => [...minus(p, centre), 1]);
  const m = Array.from({ length: 4 }, (_, i) => [
    ...Array.from({ length: 4 }, (_, j) => rows.reduce((sum, r) => sum + r[i] * r[j], 0)),
    rows.reduce((sum, r, n) => sum + r[i] * values[n], 0),
  ]);
  const scale = Math.max(m[0][0], m[1][1], m[2][2]);
  for (let i = 0; i < 3; i++) m[i][i] += scale * 1e-2;
  for (let i = 0; i < 4; i++) {
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      for (let c = i; c < 5; c++) m[r][c] -= f * m[i][c];
    }
  }
  return (p) => [...minus(p, centre), 1].reduce((sum, v, i) => sum + v * m[i][4] / m[i][i], 0);
}

/** Appends copies of whole points, in every attribute and every shape. Each list of numbers once. */
function copyPoints(primitive, from) {
  const lists = new Set([primitive, ...primitive.listTargets()].flatMap((part) => part.listAttributes()));
  for (const list of lists) {
    const size = list.getElementSize(), before = list.getArray();
    const after = new before.constructor(before.length + from.length * size);
    after.set(before);
    from.forEach((i, n) => after.set(before.subarray(i * size, (i + 1) * size), before.length + n * size));
    list.setArray(after);
  }
}

export function closeCheek(doc) {
  for (const name of COATS) {
    const [primitive] = doc.getRoot().listNodes().find((node) => node.getName() === name).getMesh().listPrimitives();
    const position = primitive.getAttribute('POSITION'), picture = primitive.getAttribute('TEXCOORD_0'), index = primitive.getIndices();
    const point = weld(position);
    const ring = findRing(primitive, point).filter((step) => !step.tip);
    assert.equal(ring.length, RING - TIPS, 'Check the opening: the coat has changed.');
    const count = position.getCount();
    const inPiece = (i) => {
      const [u, v] = picture.getElement(i, []);
      return u > PIECE.u[0] && u < PIECE.u[1] && v > PIECE.v[0] && v < PIECE.v[1];
    };
    // Several of the coat's points can lie in one place. The one on the triangle beside the opening goes
    // first, both for use as it is and as the one a copy is taken from.
    const beside = ring.map(({ place, own }) => [own, ...point.flatMap((q, i) => (q === place && i !== own ? [i] : []))]);
    const chosen = beside.map((all) => all.find(inPiece));
    const outside = ring.flatMap((_, n) => (chosen[n] === undefined ? [n] : []));
    assert.equal(outside.length, 1, 'Check the coat picture around the opening.');

    const places = beside.map(([i]) => position.getElement(i, []));
    const inside = chosen.flatMap((i, n) => (i === undefined ? [] : [n]));
    const [u, v] = [0, 1].map((axis) => fitLinear(inside.map((n) => places[n]), inside.map((n) => picture.getElement(chosen[n], [])[axis])));
    copyPoints(primitive, outside.map((n) => beside[n][0]));
    outside.forEach((n, k) => {
      chosen[n] = count + k;
      picture.setElement(count + k, [u(places[n]), v(places[n])]);
      assert(inPiece(count + k), 'Check the coat picture around the opening.');
    });

    // The ring runs the way of the triangles beside it, so the patch turns the other way round.
    const patch = span(places).flatMap(([a, b, c]) => [chosen[a], chosen[c], chosen[b]]);
    const before = index.getArray();
    const after = new before.constructor(before.length + patch.length);
    after.set(before);
    after.set(patch, before.length);
    index.setArray(after);
  }
}
