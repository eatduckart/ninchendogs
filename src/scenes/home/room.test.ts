import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest';
import { HOME } from './layout';
import { createHomeMaterials, type HomeMaterials } from './materials';
import { buildRoom, ROOM, type RoomMeshes } from './room';
import { silentCanvas } from './silentCanvas';

function vertices(mesh: Mesh): Vector3[] {
  const world = mesh.computeWorldMatrix(true);
  const xyz = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  return Array.from({ length: xyz.length / 3 }, (_, i) => Vector3.TransformCoordinates(Vector3.FromArray(xyz, 3 * i), world));
}

function triangles(mesh: Mesh): Vector3[][] {
  const points = vertices(mesh);
  const indices = mesh.getIndices()!;
  const faces = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]];
    // A tube cap can have several vertices at its centre. Count faces with area only.
    if (Vector3.Cross(b.subtract(a), c.subtract(a)).lengthSquared() > 1e-16) faces.push([a, b, c]);
  }
  return faces;
}

function bounds(mesh: Mesh) {
  const points = vertices(mesh);
  return { min: points.reduce((a, b) => Vector3.Minimize(a, b)), max: points.reduce((a, b) => Vector3.Maximize(a, b)) };
}

/** Clip one face to a half-space. A sloping face may approach the sill between vertices. */
function clip(points: Vector3[], axis: 'x' | 'y' | 'z', edge: number, sign: 1 | -1): Vector3[] {
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const inside = (a[axis] - edge) * sign >= 0;
    if (inside) result.push(a);
    if (inside !== ((b[axis] - edge) * sign >= 0)) {
      result.push(Vector3.Lerp(a, b, (edge - a[axis]) / (b[axis] - a[axis])));
    }
  }
  return result;
}

function areaNearTop(face: Vector3[], min: Vector3, max: Vector3): number {
  let points = clip(clip(face, 'y', max.y - 0.003, 1), 'y', max.y + 0.003, -1);
  for (const axis of ['x', 'z'] as const) {
    points = clip(clip(points, axis, min[axis], 1), axis, max[axis], -1);
  }
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    twice += p.x * q.z - p.z * q.x;
  }
  return Math.abs(twice) / 2;
}

describe('the oak floor and window', () => {
  let engine: NullEngine;
  let materials: HomeMaterials;
  let room: RoomMeshes;
  let sill: Mesh;
  let floor: Mesh;

  beforeAll(() => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    materials = createHomeMaterials(scene);
    room = buildRoom(scene, HOME, materials);
    const boards = room.floors.filter((mesh) => mesh.material === materials.floor);
    expect(boards).toHaveLength(1);
    floor = boards[0];
    sill = room.walls.find((m) => m.name === 'window sill')!;
  });
  afterAll(() => engine.dispose());

  it('builds side walls, window and rug from the supplied floor plan', () => {
    const scene = new Scene(engine);
    try {
      const m = createHomeMaterials(scene);
      const layout = {
        ...HOME, roomHalfWidth: 1.95,
        window: { halfWidth: 1, sill: 0.51, spring: 1.25 }, rug: { width: 1.4, depth: 1.1 },
      };
      const built = buildRoom(scene, layout, m);
      const boards = bounds(built.floors.find((mesh) => mesh.material === m.floor)!);
      expect(boards.min.x).toBeCloseTo(-layout.roomHalfWidth, 5);
      expect(boards.max.x).toBeCloseTo(layout.roomHalfWidth, 5);
      const rug = bounds(built.floors.find((mesh) => mesh.material === m.rug)!);
      expect(rug.max.x - rug.min.x).toBeCloseTo(layout.rug.width, 5);
      expect(rug.max.z - rug.min.z).toBeCloseTo(layout.rug.depth, 5);
      expect(bounds(built.walls.find((mesh) => mesh.name === 'window sill')!).max.y).toBeCloseTo(layout.window.sill, 5);
      const arch = bounds(built.walls.find((mesh) => mesh.name === 'window frame')!);
      expect(arch.max.y).toBeCloseTo(layout.window.spring + layout.window.halfWidth, 2);
    } finally {
      scene.dispose();
    }
  });

  it('turns the rug with its placed footprint', () => {
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const m = createHomeMaterials(scene);
      const placed = [{ piece: 'rug', copy: 1, cell: { x: 0, z: 0 }, turns: 1 }] as const;
      const built = buildRoom(scene, { ...HOME, placed }, m);
      const rug = built.floors.find((mesh) => mesh.material === m.rug)!;
      expect(rug.rotation.y).toBeCloseTo(Math.PI / 2);
      const { min, max } = bounds(rug);
      expect(max.x - min.x).toBeCloseTo(HOME.rug.depth, 5);
      expect(max.z - min.z).toBeCloseTo(HOME.rug.width, 5);
    } finally {
      scene.dispose();
    }
  });

  it('fits a single floor between both side walls from the back wall to the front', () => {
    const { min, max } = bounds(floor);
    expect(min.x).toBeCloseTo(-HOME.roomHalfWidth, 5);
    expect(max.x).toBeCloseTo(HOME.roomHalfWidth, 5);
    expect(min.z).toBeCloseTo(HOME.wallZ, 5);
    expect(max.z).toBeCloseTo(ROOM.front, 5);
  });

  it('repeats the two-metre plank tile along both full spans of the floor', () => {
    const texture = materials.floor.diffuseTexture;
    assert(texture instanceof Texture);
    const uv = floor.getVerticesData(VertexBuffer.UVKind)!;
    const { min, max } = bounds(floor);
    for (const [i, scale, wrap, span] of [
      [0, texture.uScale, texture.wrapU, max.x - min.x],
      [1, texture.vScale, texture.wrapV, max.z - min.z],
    ]) {
      const coords = Array.from(uv).filter((_, k) => k % 2 === i).map((v) => v * scale);
      expect(Math.max(...coords) - Math.min(...coords)).toBeCloseTo(span / 2, 5);
      expect(Math.max(...coords)).toBeGreaterThan(1);
      expect.soft(wrap).toBe(Texture.WRAP_ADDRESSMODE);
    }
  });

  it('covers the opening and the full depth of the reveal with the sill', () => {
    const { min, max } = bounds(sill);
    expect(max.y).toBeCloseTo(HOME.window.sill, 5);
    expect(min.x).toBeLessThan(-HOME.window.halfWidth);
    expect(max.x).toBeGreaterThan(HOME.window.halfWidth);
    expect(min.z).toBeLessThanOrEqual(HOME.wallZ - ROOM.window.depth + 1e-6);
    expect(max.z).toBeCloseTo(HOME.wallZ + 0.14, 5);
  });

  it('sets the foot of each mullion two centimetres into the sill', () => {
    const { min, max } = bounds(sill);
    const mullions = room.walls.filter((m) => m.name.startsWith('window mullion '));
    expect(mullions).toHaveLength(ROOM.mullions.length);
    for (const m of mullions) {
      const foot = bounds(m).min.y;
      expect(foot).toBeGreaterThan(min.y);
      expect(foot).toBeCloseTo(max.y - 0.02, 5);
      for (const p of vertices(m).filter((v) => v.y < foot + 1e-5)) {
        expect(p.x).toBeGreaterThan(min.x);
        expect(p.x).toBeLessThan(max.x);
        expect(p.z).toBeGreaterThan(min.z);
        expect(p.z).toBeLessThan(max.z);
      }
    }
  });

  it('gives the sill top a clear surface within three millimetres', () => {
    const { min, max } = bounds(sill);
    for (const mesh of room.walls) {
      if (mesh === sill) continue;
      const areas = triangles(mesh).map((t) => areaNearTop(t, min, max));
      expect(Math.max(...areas), mesh.name).toBeLessThanOrEqual(0.0001); // 1 cm²
    }
  });

  it('draws each face of a wall or window mesh once, in either winding', () => {
    const key = (p: Vector3) => p.asArray().map((v) => Math.round(v * 1e6)).join(',');
    for (const mesh of room.walls) {
      const faces = triangles(mesh).map((f) => f.map(key).sort().join('|'));
      expect(faces.length, mesh.name).toBeGreaterThan(0);
      expect(new Set(faces).size, mesh.name).toBe(faces.length);
    }
  });
});
