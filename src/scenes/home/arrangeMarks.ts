/**
 * What the floor shows while the room is arranged (G15): a soft paper square on each cell a piece in
 * hand can cover, a solid frame round the place the step buttons are on, and corner marks round the
 * piece in hand where it stands. Shape tells them apart, never colour alone. Everything lies flat on
 * the floor under the dogs, keeps still and gives no light.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { ArrangeMarks } from '../../engine/types';
import { CELL_M } from '../../game/items';
import { standsAt } from './arrangement';
import { boundsOf, type Bounds } from './grid';
import type { HomeLayout } from './layout';
import { HOME_PALETTE } from './palette';

/** Above the rug and the light on the floor, below a dog's coat. */
const FLOOR_Y = 0.016;
const INSET_M = 0.02;
const LINE_M = 0.012;
const FRAME_M = 0.02;
const CORNER_M = 0.09;

type Rect = readonly [minX: number, minZ: number, maxX: number, maxZ: number];

/** Four strips just inside a rectangle. */
function frame([x0, z0, x1, z1]: Rect, w: number): Rect[] {
  return [[x0, z0, x1, z0 + w], [x0, z1 - w, x1, z1], [x0, z0 + w, x0 + w, z1 - w], [x1 - w, z0 + w, x1, z1 - w]];
}

/** An L at each corner of a rectangle, outside it, so it shows round the piece. */
function corners({ minX, minZ, maxX, maxZ }: Bounds): Rect[] {
  const g = 0.03, w = FRAME_M, l = CORNER_M;
  const [x0, z0, x1, z1] = [minX - g, minZ - g, maxX + g, maxZ + g];
  return [
    [x0, z0, x0 + l, z0 + w], [x0, z0 + w, x0 + w, z0 + l], [x1 - l, z0, x1, z0 + w], [x1 - w, z0 + w, x1, z0 + l],
    [x0, z1 - w, x0 + l, z1], [x0, z1 - l, x0 + w, z1 - w], [x1 - l, z1 - w, x1, z1], [x1 - w, z1 - l, x1, z1 - w],
  ];
}

/** Each cell of the grid that any of these footprints covers, once. */
export function cellsOf(footprints: readonly Bounds[]): Rect[] {
  const cells = new Map<string, Rect>();
  for (const { minX, minZ, maxX, maxZ } of footprints) {
    for (let x = minX; x < maxX - CELL_M / 2; x += CELL_M) for (let z = minZ; z < maxZ - CELL_M / 2; z += CELL_M) {
      cells.set(`${Math.round(x / 0.01)}:${Math.round(z / 0.01)}`, [x, z, x + CELL_M, z + CELL_M]);
    }
  }
  return [...cells.values()];
}

function flat(scene: Scene, name: string, hex: string, alpha: number, layer: number) {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.FromHexString(hex);
  material.diffuseColor = material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.alpha = alpha;
  material.zOffset = -2 - layer;
  const mesh = new Mesh(name, scene);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.alphaIndex = layer;
  mesh.setEnabled(false);
  return (rects: readonly Rect[]): void => {
    mesh.setEnabled(rects.length > 0);
    if (rects.length === 0) return;
    const y = FLOOR_Y + layer * 0.0005;
    const data = new VertexData();
    data.positions = rects.flatMap(([x0, z0, x1, z1]) => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1]);
    data.normals = rects.flatMap(() => [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
    data.indices = rects.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((n) => n + i * 4));
    data.applyToMesh(mesh, true);
    mesh.refreshBoundingInfo();
  };
}

export function buildArrangeMarks(scene: Scene) {
  const paper = flat(scene, 'arranging squares', HOME_PALETTE.markPaper, 0.5, 1);
  const lines = flat(scene, 'arranging lines', HOME_PALETTE.markInk, 0.8, 2);
  // Paper outside ink, as the controls on the room are drawn, so both show on oak, rug and sunlight.
  const outer = flat(scene, 'arranging frame paper', HOME_PALETTE.markPaper, 1, 3);
  const inner = flat(scene, 'arranging frame ink', HOME_PALETTE.markInk, 1, 4);
  let shown = '';
  return (marks: ArrangeMarks | null, layout: HomeLayout): void => {
    const held = marks?.held ? standsAt(layout, marks.held) : null;
    const key = marks ? JSON.stringify([marks, held]) : '';
    if (key === shown) return;
    shown = key;
    const cells = cellsOf((marks?.places ?? []).map((p) => boundsOf(layout, p)))
      .map(([x0, z0, x1, z1]): Rect => [x0 + INSET_M, z0 + INSET_M, x1 - INSET_M, z1 - INSET_M]);
    paper(cells);
    lines(cells.flatMap((cell) => frame(cell, LINE_M)));
    const strong: Rect[] = [];
    if (marks?.marked) {
      const { minX, minZ, maxX, maxZ } = boundsOf(layout, marks.marked);
      strong.push(...frame([minX, minZ, maxX, maxZ], FRAME_M));
    }
    if (held) strong.push(...corners(held));
    outer(strong.map(([x0, z0, x1, z1]): Rect => [x0 - 0.008, z0 - 0.008, x1 + 0.008, z1 + 0.008]));
    inner(strong);
  };
}
