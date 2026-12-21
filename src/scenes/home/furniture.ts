/** Five provisional G14 pieces. The scene batches them with the room's existing materials. */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { PIECES, isItemId, type PieceId } from '../../game/items';
import { centreOf } from './grid';
import type { HomeLayout } from './layout';
import type { HomeMaterials } from './materials';

export function turnOf(layout: HomeLayout, id: PieceId): number {
  return (layout.placed?.find((p) => p.piece === id)?.turns ?? 0) * Math.PI / 2;
}

export function furniture(scene: Scene, layout: HomeLayout, m: HomeMaterials, role: 'floor' | 'caster'): Mesh[] {
  const meshes: Mesh[] = [];
  for (const p of layout.placed ?? []) {
    if (!isItemId(p.piece)) continue;
    if (PIECES[p.piece].blocksWalking !== (role === 'caster')) continue;
    const at = centreOf(layout, p);
    const angle = p.turns * Math.PI / 2;
    const name = `piece-${p.piece}-${p.copy}`;
    const add = (part: Mesh, material: HomeMaterials['linen'], x: number, y: number, z: number) => {
      part.rotation.y = angle;
      part.position.set(at.x + x * Math.cos(angle) + z * Math.sin(angle), y, at.z + z * Math.cos(angle) - x * Math.sin(angle));
      part.material = material;
      meshes.push(part);
    };
    const box = (material: HomeMaterials['linen'], w: number, h: number, d: number, x: number, y: number, z: number) =>
      add(CreateBox(name, { width: w, height: h, depth: d }, scene), material, x, y, z);
    switch (p.piece) {
      case 'linen-box':
        box(m.linen, 0.254, 0.15, 0.212, 0, 0.075, 0);
        box(m.chambray, 0.268, 0.03, 0.226, 0, 0.165, 0);
        box(m.frame, 0.077, 0.02, 0.01, 0, 0.11, 0.11);
        break;
      case 'book-stack':
        for (const [i, cloth] of [m.sageDark, m.chambray, m.sage].entries()) {
          const w = 0.25 - 0.016 * i, x = i === 1 ? 0.01 : 0;
          const y = i * (0.13 / 3);
          box(cloth, w, 0.13 / 3, 0.188, x, y + 0.13 / 6, 0);
          box(m.cushion, w - 0.018, 0.023, 0.004, x, y + 0.02, 0.095);
        }
        break;
      case 'low-shelf':
        for (const y of [0.012, 0.248]) box(m.frame, 0.558, 0.024, 0.26, 0, y, 0);
        for (const x of [-0.26, 0, 0.26]) box(m.frame, 0.022, 0.212, 0.24, x, 0.13, 0);
        box(m.sageDark, 0.49, 0.212, 0.012, 0, 0.13, -0.118);
        for (const [i, cloth] of [m.linen, m.chambray, m.sage].entries()) {
          const h = 0.18 - i * 0.018;
          box(cloth, 0.042, h, 0.166, -0.226 + i * 0.044, 0.024 + h / 2, 0.01);
        }
        break;
      case 'striped-runner':
        box(m.linen, 0.568, 0.004, 0.268, 0, 0.002, 0);
        for (const side of [-1, 1]) {
          box(m.chambray, 0.028, 0.001, 0.268, side * 0.238, 0.0045, 0);
          box(m.sage, 0.012, 0.001, 0.268, side * 0.205, 0.0045, 0);
        }
        break;
      case 'round-weave':
        for (const [i, fibre] of [m.sage, m.linen, m.sage].entries()) {
          const height = 0.004 + 0.001 * i;
          add(CreateCylinder(name, { diameter: 0.28 - 0.042 * i, height, tessellation: 24 }, scene), fibre, 0, height / 2, 0);
        }
        break;
    }
  }
  return meshes;
}
