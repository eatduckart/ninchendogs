/** Code-built garden behind the glass: one vertex-coloured landscape and one curved sky. */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { createSoftCelMaterial } from '../../engine/softCel';
import type { ParkPalette } from './daylight';
import { OUTSIDE_LOOKS, OUTSIDE_RECIPES, type GardenColour, type GardenPath, type GardenSolid, type OutsideLook } from './outsideRecipes';
import { PARK_PALETTE } from './palette';

export { OUTSIDE_LOOKS, type OutsideLook };
export const GARDEN_GROUND_Y = -0.23;
const SKY_RADIUS = 24;
/** Beyond the garden beds the landscape falls gently toward the distant buildings. */
const terrainY = (depth: number): number => GARDEN_GROUND_Y - 0.34 * Math.max(0, depth - 4);

type ColourTable = Readonly<Record<GardenColour, Color3>>;
const hex = Color3.FromHexString;
const blend = (a: string, b: string, share: number): Color3 => Color3.Lerp(hex(a), hex(b), share);

function colours(p: ParkPalette, windowLight: number): ColourTable {
  return {
    lawn: hex(p.lawn), lawnShade: hex(p.lawnShade), path: hex(p.path), pathEdge: hex(p.pathEdge), trunk: hex(p.trunk),
    buildingWindow: hex(p.buildingWindow), 'window-lit': blend(p.buildingWindow, '#F5CE92', windowLight),
    stone: blend(p.horizon, p.buildingWindow, 0.52), stoneShade: blend(p.buildingWindow, p.pathEdge, 0.45),
    roof: blend(p.building[1], p.pathEdge, 0.55), planter: blend(p.path, p.pathEdge, 0.35),
    'leaf-0': hex(p.leaf[0]), 'leaf-1': hex(p.leaf[1]), 'leaf-2': hex(p.leaf[2]), 'leaf-3': hex(p.leaf[3]), 'leaf-4': hex(p.leaf[4]),
    'flower-0': hex(p.hydrangea[0]), 'flower-1': hex(p.hydrangea[1]), 'flower-2': hex(p.hydrangea[2]),
    'flower-3': hex(p.hydrangea[3]), 'flower-4': hex(p.hydrangea[4]),
    'building-0': hex(p.building[0]), 'building-1': hex(p.building[1]), 'building-2': hex(p.building[2]),
  };
}

function faceMesh(name: string, scene: Scene, positions: number[], indices: number[]): Mesh {
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals, { useRightHandedSystem: scene.useRightHandedSystem });
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = new Array(positions.length / 3 * 2).fill(0);
  data.applyToMesh(mesh);
  return mesh;
}

/** A low hipped silhouette, made of roof faces with separate normals at their edges. */
function gable(name: string, scene: Scene): Mesh {
  const lf = [-0.5, -0.5, 0.5], rf = [0.5, -0.5, 0.5], cf = [0, 0.5, 0.5];
  const lb = [-0.5, -0.5, -0.5], rb = [0.5, -0.5, -0.5], cb = [0, 0.5, -0.5];
  const faces = [[lf, cf, rf], [rb, cb, lb], [lf, lb, cb, cf], [rf, cf, cb, rb], [lf, rf, rb, lb]];
  const positions: number[] = [], indices: number[] = [];
  for (const face of faces) {
    const start = positions.length / 3;
    positions.push(...face.flat());
    indices.push(start, start + 1, start + 2);
    if (face.length === 4) indices.push(start, start + 2, start + 3);
  }
  return faceMesh(name, scene, positions, indices);
}

function pathMesh(scene: Scene, name: string, wallZ: number, piece: GardenPath): Mesh {
  const positions: number[] = [], indices: number[] = [];
  // Include the terrain's bend on each ribbon so the paving stays on its surface.
  const points = piece.points.flatMap((point, i) => {
    const prev = piece.points[i - 1];
    if (!prev || prev[1] >= 4 || point[1] <= 4) return [point];
    const t = (4 - prev[1]) / (point[1] - prev[1]);
    return [[prev[0] + (point[0] - prev[0]) * t, 4, prev[2] + (point[2] - prev[2]) * t] as const, point];
  });
  for (const [i, [x, depth, width]] of points.entries()) {
    positions.push(x - width / 2, terrainY(depth) + piece.elevation, wallZ - depth,
      x + width / 2, terrainY(depth) + piece.elevation, wallZ - depth);
    const k = i * 2;
    if (i > 0) indices.push(k - 2, k - 1, k + 1, k - 2, k + 1, k);
  }
  return faceMesh(name, scene, positions, indices);
}

function solidMesh(scene: Scene, name: string, wallZ: number, piece: GardenSolid): Mesh {
  let mesh: Mesh;
  switch (piece.kind) {
    case 'box': mesh = CreateBox(name, { size: 1 }, scene); break;
    case 'cylinder': mesh = CreateCylinder(name, { diameterTop: 0.84, diameterBottom: 1, height: 1, tessellation: piece.sides ?? 8 }, scene); break;
    case 'crown': mesh = CreateIcoSphere(name, { radius: 0.5, subdivisions: piece.sides ?? 1, flat: true }, scene); break;
    case 'gable': mesh = gable(name, scene); break;
  }
  mesh.position.set(piece.at[0], terrainY(piece.at[2]) + piece.at[1], wallZ - piece.at[2]);
  mesh.scaling.set(...piece.size);
  mesh.rotation.y = piece.yaw ?? 0;
  return mesh;
}

function colourArray(roles: readonly GardenColour[], table: ColourTable): Float32Array {
  const out = new Float32Array(roles.length * 4);
  for (let i = 0; i < roles.length; i++) {
    const c = table[roles[i]];
    out.set([c.r, c.g, c.b, 1], i * 4);
  }
  return out;
}

export interface OutsideGarden {
  readonly garden: Mesh;
  readonly sky: Mesh;
  /** Updates the colour buffers of the already built geometry. */
  setPalette(palette: ParkPalette, windowLight: number): void;
}

export function buildOutside(scene: Scene, wallZ: number, look: OutsideLook): OutsideGarden {
  const parts: Mesh[] = [];
  const roles: GardenColour[] = [];
  const initial = colours(PARK_PALETTE, 0);
  const prefix = `garden-${look}`;
  const add = (mesh: Mesh, role: GardenColour): void => {
    const pieceRoles: GardenColour[] = new Array(mesh.getTotalVertices()).fill(role);
    roles.push(...pieceRoles);
    mesh.setVerticesData(VertexBuffer.ColorKind, colourArray(pieceRoles, initial));
    parts.push(mesh);
  };

  const wide = 2 * SKY_RADIUS + 6;
  const lawn = pathMesh(scene, `${prefix}-ground`, wallZ, {
    id: 'ground', kind: 'ribbon', points: [[0, 0.04, wide], [0, 4, wide], [0, 10, wide], [0, SKY_RADIUS + 8, wide]],
    elevation: 0, colour: 'lawn',
  });
  add(lawn, 'lawn');
  for (const piece of OUTSIDE_RECIPES[look]()) {
    const name = `${prefix}-${piece.id}`;
    add(piece.kind === 'ribbon' ? pathMesh(scene, name, wallZ, piece) : solidMesh(scene, name, wallZ, piece), piece.colour);
  }
  const garden = Mesh.MergeMeshes(parts, true, true);
  if (!garden || garden.getTotalVertices() !== roles.length) throw new Error('The garden geometry is not ready.');
  garden.name = prefix;
  garden.setVerticesData(VertexBuffer.ColorKind, colourArray(roles, initial), true);
  const gardenMaterial = createSoftCelMaterial(scene, `${prefix} colours`, '#FFFFFF', 0.02);
  gardenMaterial.backFaceCulling = false;
  garden.material = gardenMaterial;
  garden.isPickable = false;
  garden.receiveShadows = false;
  garden.freezeWorldMatrix();

  // A broad curved sky encloses the viewing space, including the lowest camera fit. The
  // lower garden ground reaches beyond it, so there is no uncovered horizontal sight line.
  const sky = CreateSphere('curved garden sky', { diameter: SKY_RADIUS * 2, segments: 12, sideOrientation: Mesh.BACKSIDE }, scene);
  sky.position.set(0, GARDEN_GROUND_Y, wallZ - 3);
  const skyData = new Float32Array(sky.getTotalVertices() * 4);
  const skyPositions = sky.getVerticesData(VertexBuffer.PositionKind)!;
  const setSky = (palette: ParkPalette): void => {
    const horizon = hex(palette.horizon), haze = hex(palette.skyHaze), top = hex(palette.skyTop);
    for (let i = 0; i < sky.getTotalVertices(); i++) {
      const y = Math.max(0, skyPositions[i * 3 + 1]);
      const c = y <= 1.5 ? Color3.Lerp(horizon, haze, y / 1.5) : Color3.Lerp(haze, top, Math.min(1, (y - 1.5) / 5.5));
      skyData.set([c.r, c.g, c.b, 1], i * 4);
    }
  };
  setSky(PARK_PALETTE);
  sky.setVerticesData(VertexBuffer.ColorKind, skyData, true);
  const skyMaterial = new StandardMaterial('garden sky colours', scene);
  skyMaterial.disableLighting = true;
  skyMaterial.emissiveColor = Color3.White();
  skyMaterial.specularColor = Color3.Black();
  sky.material = skyMaterial;
  sky.isPickable = false;
  sky.receiveShadows = false;
  sky.freezeWorldMatrix();

  // Neither lamp lights the room or the dogs. The room's light likewise excludes the garden.
  const fill = new HemisphericLight('garden fill', new Vector3(0.1, 1, -0.25), scene);
  fill.intensity = 0.82;
  fill.diffuse = Color3.FromHexString('#FFF8EC');
  fill.groundColor = Color3.FromHexString('#B6B89F');
  fill.specular = Color3.Black();
  fill.includedOnlyMeshes = [garden];
  const key = new DirectionalLight('garden light', new Vector3(0.45, -0.68, -0.45), scene);
  key.intensity = 0.37;
  key.diffuse = Color3.FromHexString('#FFF2DA');
  key.specular = Color3.Black();
  key.includedOnlyMeshes = [garden];

  return {
    garden, sky,
    setPalette(palette, windowLight) {
      garden.updateVerticesData(VertexBuffer.ColorKind, colourArray(roles, colours(palette, windowLight)));
      setSky(palette);
      sky.updateVerticesData(VertexBuffer.ColorKind, skyData);
    },
  };
}
