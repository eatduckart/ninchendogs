/**
 * The room itself: the cream back wall with its arched window onto the park, side walls the
 * camera crops, the honey-oak floor, the dusty-blue rug and the sunbeam. Walls and floor run
 * well past the camera and up past the top of any screen shape, so no aspect sees outside.
 * All positions come from the layout; nothing here moves after it is built.
 */
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateRibbon } from '@babylonjs/core/Meshes/Builders/ribbonBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { HomeLayout } from './layout';
import { furniture, turnOf } from './furniture';
import type { HomeMaterials } from './materials';

export const ROOM = {
  wallHeight: 8,
  /** The floor and side walls run toward the camera this far. */
  front: 12,
  window: { depth: 0.16, frame: 0.035 },
  mullions: [-0.42, 0.42],
  /**
   * The painted park hangs this far behind the wall, sized to fill the opening from any camera
   * the fit can choose (the view through it drops a little as the camera rises).
   */
  backdrop: { gap: 0.5, size: 3.6, centreY: 1.25 },
} as const;

type Corner = readonly [number, number, number];

/** Quads with explicit normals and UVs in metres (u along `uAxis`, v up), for tiling textures. */
function quads(name: string, scene: Scene, faces: readonly (readonly Corner[])[], normal: Corner, uAxis: 'x' | 'z'): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const face of faces) {
    const base = positions.length / 3;
    for (const [x, y, z] of face) {
      positions.push(x, y, z);
      normals.push(...normal);
      uvs.push((uAxis === 'x' ? x : z) / 2, y / 2);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(mesh);
  return mesh;
}

/** Points along the window opening: up the left side, over the arch, down the right side. */
function windowOutline(opening: HomeLayout['window'], z: number, inset = 0, segments = 28): Vector3[] {
  const { halfWidth: a, sill, spring } = opening;
  const r = a - inset;
  const points = [new Vector3(-r, sill + inset, z)];
  for (let i = 0; i <= segments; i++) {
    const angle = Math.PI - (i / segments) * Math.PI;
    points.push(new Vector3(r * Math.cos(angle), spring + r * Math.sin(angle), z));
  }
  points.push(new Vector3(r, sill + inset, z));
  return points;
}

export interface RoomMeshes {
  /** Walls and window: static, never in a shadow (the sun is behind them). */
  readonly walls: readonly Mesh[];
  /** Floor, rug and baseboards: static, receive the dogs' shadows. */
  readonly floors: readonly Mesh[];
  /** Painted or translucent surfaces drawn as they are. */
  readonly decals: readonly Mesh[];
}

/** Where the rug lies and which way round. */
export function layRug(rug: Mesh, layout: HomeLayout): void {
  const { x, z } = layout.spots.rug;
  rug.position.set(x, 0.006, z);
  rug.rotation.y = turnOf(layout, 'rug');
}

export function buildRoom(scene: Scene, layout: HomeLayout, m: HomeMaterials): RoomMeshes {
  const { wallHeight: H, front } = ROOM;
  const { depth } = ROOM.window;
  const { roomHalfWidth: R, wallZ: z, window: opening } = layout;
  const { halfWidth: a, sill, spring } = opening;
  m.plaster.backFaceCulling = false;
  m.sidePlaster.backFaceCulling = false;

  // Back wall: two side panels, the panel under the sill, and a band over the arch.
  const faces: Corner[][] = [
    [[-R, 0, z], [-a, 0, z], [-a, H, z], [-R, H, z]],
    [[a, 0, z], [R, 0, z], [R, H, z], [a, H, z]],
    [[-a, 0, z], [a, 0, z], [a, sill, z], [-a, sill, z]],
  ];
  const outline = windowOutline(opening, z);
  const arch = outline.slice(1, -1);
  for (let i = 0; i < arch.length - 1; i++) {
    const p = arch[i];
    const q = arch[i + 1];
    faces.push([[p.x, p.y, z], [q.x, q.y, z], [q.x, H, z], [p.x, H, z]]);
  }
  const backWall = quads('back wall', scene, faces, [0, 0, 1], 'x');
  backWall.material = m.plaster;

  // Plaster lines the sides and arch. The sill itself covers the bottom of the opening.
  const reveal = CreateRibbon('window reveal', {
    pathArray: [outline, outline.map((p) => new Vector3(p.x, p.y, z - depth))],
    sideOrientation: Mesh.FRONTSIDE,
  }, scene);
  reveal.material = m.plaster;

  const leftWall = quads('left wall', scene, [[[-R, 0, front], [-R, 0, z], [-R, H, z], [-R, H, front]]], [1, 0, 0], 'z');
  const rightWall = quads('right wall', scene, [[[R, 0, z], [R, 0, front], [R, H, front], [R, H, z]]], [-1, 0, 0], 'z');
  leftWall.material = m.sidePlaster;
  rightWall.material = m.sidePlaster;

  // Oak frame, two mullions dividing three panes as in the cover art, and a deep sill.
  const frameZ = z - depth * 0.45;
  const tube = (name: string, path: Vector3[]): Mesh => {
    const mesh = CreateTube(name, { path, radius: ROOM.window.frame, tessellation: 10, cap: Mesh.CAP_ALL }, scene);
    mesh.material = m.frame;
    return mesh;
  };
  const frame = tube('window frame', windowOutline(opening, frameZ, ROOM.window.frame));
  const mullions = ROOM.mullions.map((x, i) => {
    const top = spring + Math.sqrt(Math.max(0, a * a - x * x)) - ROOM.window.frame;
    return tube(`window mullion ${i + 1}`, [new Vector3(x, sill - 0.02, frameZ), new Vector3(x, top, frameZ)]);
  });
  const sillBoard = CreateBox('window sill', { width: a * 2 + 0.16, height: 0.05, depth: 0.30 }, scene);
  sillBoard.position.set(0, sill - 0.025, z - 0.01);
  sillBoard.material = m.frame;

  const boards = [
    { name: 'back baseboard', size: { width: R * 2, height: 0.09, depth: 0.025 }, at: [0, 0.045, z + 0.0125] },
    { name: 'left baseboard', size: { width: 0.025, height: 0.09, depth: front - z }, at: [-R + 0.0125, 0.045, (front + z) / 2] },
    { name: 'right baseboard', size: { width: 0.025, height: 0.09, depth: front - z }, at: [R - 0.0125, 0.045, (front + z) / 2] },
  ].map(({ name, size, at }) => {
    const mesh = CreateBox(name, size, scene);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.material = m.baseboard;
    return mesh;
  });

  const floor = CreateGround('floor', { width: R * 2, height: front - z, subdivisions: 1 }, scene);
  floor.position.set(0, 0, (front + z) / 2);
  floor.material = m.floor;
  const planks = m.floor.diffuseTexture;
  if (planks instanceof Texture) {
    planks.wrapU = Texture.WRAP_ADDRESSMODE;
    planks.wrapV = Texture.WRAP_ADDRESSMODE;
    planks.uScale = R;
    planks.vScale = (front - z) / 2;
  }

  const rug = CreateGround('rug', { width: layout.rug.width, height: layout.rug.depth }, scene);
  layRug(rug, layout);
  rug.material = m.rug;

  // The park, painted, a little behind the wall: close enough to read as one sunny picture
  // from any camera height, far enough to give the window some depth.
  const decals: Mesh[] = [];
  if (m.park) {
    m.park.backFaceCulling = false;
    const { gap, size, centreY } = ROOM.backdrop;
    const park = CreatePlane('park view', { width: size, height: size }, scene);
    park.position.set(0, centreY, z - gap);
    park.material = m.park;
    decals.push(park);
  }

  const sun = layout.spots.sunbeam;
  const sunbeam = CreateGround('sunbeam', { width: 1.7, height: 1.25 }, scene);
  sunbeam.position.set(sun.x, 0.012, sun.z + 0.1);
  sunbeam.rotation.y = -0.22;
  sunbeam.material = m.sunbeam;
  decals.push(sunbeam);
  if (m.lamplight) {
    const lamp = CreateGround('lamplight patch', { width: 1.7, height: 1.25 }, scene);
    lamp.position.copyFrom(sunbeam.position);
    lamp.position.y += 0.001;
    lamp.rotation.copyFrom(sunbeam.rotation);
    lamp.material = m.lamplight;
    decals.push(lamp);
  }

  return {
    walls: [backWall, reveal, leftWall, rightWall, frame, ...mullions, sillBoard],
    floors: [...boards, floor, rug, ...furniture(scene, layout, m, 'floor')],
    decals,
  };
}
