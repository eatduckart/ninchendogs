/** Fitting studies for wardrobe stills, sampled from the posed coat. No runtime garments. */
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { createSoftCelMaterial } from '../../../../src/engine/softCel';

type Point = [number, number, number];
export type CoatTriangle = readonly [Point, Point, Point];
export interface OutfitPreview {
  readonly piece: 'ear-bow' | 'back-kerchief';
  readonly season: string;
  readonly colours: { readonly cloth: string; readonly trim: string };
}

/** Choose the outward surface near the upper rear of the posed ear, clear of the eye. */
export function bowAnchor(pivot: Point, ear: readonly Point[], height: number): Point {
  const near = ear.filter(([x, y, z]) => Math.hypot(x - pivot[0], y - pivot[1], z - pivot[2]) < height * 0.19);
  if (!near.length) throw new Error('The upper ear surface is not ready for fitting.');
  const zMiddle = (Math.min(...near.map((p) => p[2])) + Math.max(...near.map((p) => p[2]))) / 2 + height * 0.035;
  const score = (p: Point): number => p[0] - 2 * Math.abs(p[2] - zMiddle) - 1.3 * Math.abs(p[1] - pivot[1] - height * 0.025);
  const best = near.reduce((a, b) => score(a) >= score(b) ? a : b);
  return [best[0] + height * 0.020, best[1], best[2] + height * 0.010];
}

/** Vertical intersection with the actual posed coat triangles, plus fabric clearance. */
export function clothSurface(coat: readonly CoatTriangle[], x: number, z: number, clearance: number): number | null {
  let top: number | null = null;
  for (const [a, b, c] of coat) {
    const abX = b[0] - a[0], abZ = b[2] - a[2];
    const acX = c[0] - a[0], acZ = c[2] - a[2];
    const det = abX * acZ - acX * abZ;
    if (Math.abs(det) < 1e-10) continue;
    const dx = x - a[0], dz = z - a[2];
    const u = (dx * acZ - acX * dz) / det;
    const v = (abX * dz - dx * abZ) / det;
    if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue;
    const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]) + clearance;
    top = Math.max(top ?? -Infinity, y);
  }
  return top;
}

function surface(scene: Scene, name: string, points: readonly Vector3[], indices: number[]): Mesh {
  const mesh = new Mesh(name, scene);
  const positions = points.flatMap((p) => p.asArray());
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals, { useRightHandedSystem: scene.useRightHandedSystem });
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.applyToMesh(mesh);
  return mesh;
}

/** A pair of soft folded ribbon loops and a fabric knot, with no band around the neck. */
export function buildBow(scene: Scene, preview: OutfitPreview, anchor: Point, height: number, toWorld: (p: Point) => Vector3): TransformNode {
  const root = new TransformNode('preview ear bow', scene);
  const cloth = createSoftCelMaterial(scene, 'preview bow cloth', preview.colours.cloth);
  const trim = createSoftCelMaterial(scene, 'preview bow knot', preview.colours.trim);
  cloth.backFaceCulling = false;
  // The bow faces outward and forward from the ear. A small portion of the knot sits in the coat.
  const point = (u: number, v: number, w: number): Vector3 => toWorld([
    anchor[0] + height * (0.52 * u + 0.82 * w * 0.8),
    anchor[1] + height * v * 0.86,
    anchor[2] + height * (-0.74 * u + 0.57 * w),
  ]);
  for (const side of [-1, 1]) {
    const points: Vector3[] = [];
    const indices: number[] = [];
    // Four rings from the pinch to the curved outer fold.
    const rings = [[0.008, 0.010, 0.008], [0.037, 0.038, 0.013], [0.078, 0.047, 0.017], [0.086, 0.032, 0.009]];
    const segments = 16;
    for (const [u, ry, rz] of rings) {
      for (let i = 0; i < segments; i++) {
        const a = 2 * Math.PI * i / segments;
        points.push(point(side * u, ry * Math.cos(a) + u * 0.16, rz * Math.sin(a)));
      }
    }
    for (let row = 0; row < rings.length - 1; row++) {
      for (let i = 0; i < segments; i++) {
        const a = row * segments + i;
        const b = row * segments + (i + 1) % segments;
        indices.push(a, b, a + segments, b, b + segments, a + segments);
      }
    }
    const end = (rings.length - 1) * segments;
    const cap = points.length;
    points.push(point(side * 0.088, 0.014, 0));
    for (let i = 0; i < segments; i++) indices.push(end + i, end + (i + 1) % segments, cap);
    if (side > 0) indices.reverse();
    const wing = surface(scene, 'preview ribbon fold', points, indices);
    wing.material = cloth;
    wing.parent = root;
  }
  const knot = CreateSphere('preview fabric knot', { diameter: 1, segments: 16 }, scene);
  knot.position.copyFrom(point(0, 0, 0.013));
  knot.scaling.set(height * 0.042, height * 0.051, height * 0.042);
  knot.material = trim;
  knot.parent = root;
  return root;
}

/** A triangular piece lying on the upper back, draped over the shoulders with a contrasting hem. */
export function buildKerchief(scene: Scene, preview: OutfitPreview, coat: readonly CoatTriangle[], shoulder: Point, height: number, toWorld: (p: Point) => Vector3): TransformNode {
  const root = new TransformNode('preview back kerchief', scene);
  const cloth = createSoftCelMaterial(scene, 'preview kerchief cloth', preview.colours.cloth);
  const trim = createSoftCelMaterial(scene, 'preview kerchief hem', preview.colours.trim);
  cloth.backFaceCulling = trim.backFaceCulling = false;
  const clearance = height * 0.016;
  // Keep the piece behind the neck and clear of the ears, with its tip well before the tail.
  const front = shoulder[2] - height * 0.25;
  const length = height * 0.28;
  const width = height * 0.20;
  const backCoat = coat.filter((triangle) => triangle.every((p) => p[1] < height * 0.73 && p[2] < front + height * 0.04));
  const rows = 26;
  const columns = 24;
  const points: Vector3[] = [];
  const bodyIndices: number[] = [];
  const hemIndices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const z = front - t * length;
    const extent = width * (1 - t * 0.93);
    const edges = [-1, 1].map((side) => {
      let distance = extent;
      while (distance > 0 && clothSurface(backCoat, shoulder[0] + side * distance, z, clearance) === null) distance -= height * 0.005;
      return shoulder[0] + side * Math.max(0, distance);
    });
    for (let column = 0; column <= columns; column++) {
      const x = edges[0] + (edges[1] - edges[0]) * column / columns;
      const y = clothSurface(backCoat, x, z, clearance);
      if (y === null) throw new Error('The back surface is not ready for fitting.');
      // Follow the envelope of the small curls so fabric bridges the dips between them.
      const radius = height * 0.012;
      const envelope = Math.max(y, ...[[x - radius, z], [x + radius, z], [x, z - radius], [x, z + radius]]
        .map(([px, pz]) => clothSurface(backCoat, px, pz, clearance) ?? y));
      points.push(toWorld([x, envelope, z]));
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      const indices = column < 2 || column >= columns - 2 || row < 2 || row === rows - 1 ? hemIndices : bodyIndices;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const fabric = surface(scene, 'preview draped fabric', points, bodyIndices);
  fabric.material = cloth;
  fabric.parent = root;
  const border = surface(scene, 'preview fabric hem', points, hemIndices);
  border.material = trim;
  border.parent = root;
  return root;
}
