/** Two small wall-mounted ceramic shades with low, warm, diffuse wall light. */
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { createSoftCelMaterial } from '../../engine/softCel';
import type { HomeLayout } from './layout';

export const SIDE_LAMP_ID = 'lamp-wall';

/** A pair of fixtures, within the narrow plaster strips beside the arch. */
export function buildSideLamps(scene: Scene, layout: HomeLayout, walls: readonly Mesh[]) {
  const shade = createSoftCelMaterial(scene, 'lamp ceramic', '#E7D2AA', 0.05);
  const metal = createSoftCelMaterial(scene, 'lamp brushed brass', '#9A7955');
  const rim = createSoftCelMaterial(scene, 'lamp rim', '#C4A579');
  const finishes = [shade, metal, rim];
  const parts: Mesh[][] = finishes.map(() => []);
  const lights: PointLight[] = [];

  for (const side of [-1, 1]) {
    const x = side * (layout.roomHalfWidth + layout.window.halfWidth) / 2;
    const sill = layout.window.sill;
    const mount = (finish: number, label: string, y: number, z: number, height: number, top: number, bottom = top) => {
      const part = CreateCylinder(label, { height, diameterTop: top, diameterBottom: bottom, tessellation: 12 }, scene);
      part.position.set(x, sill + y, layout.wallZ + z);
      part.material = finishes[finish];
      parts[finish].push(part);
      return part;
    };
    const plate = mount(1, 'wall plate', 0.62, 0.014, 0.028, 0.16);
    plate.rotation.x = Math.PI / 2;
    const arm = mount(1, 'support', 0.62, 0.073, 0.118, 0.035);
    arm.rotation.x = Math.PI / 2;
    mount(1, 'upright', 0.67, 0.125, 0.13, 0.035);
    const ceramic = mount(0, 'shade', 0.815, 0.128, 0.22, 0.16, 0.30);
    ceramic.scaling.z = 0.64;
    const bottom = mount(2, 'lower shade edge', 0.708, 0.128, 0.014, 0.302);
    bottom.scaling.z = 0.64;
    const top = mount(2, 'upper shade edge', 0.926, 0.128, 0.014, 0.162);
    top.scaling.z = 0.64;

    // The nearby plaster catches the soft light. The room's existing warm side key
    // lights the dogs and floor, with its own shadows and no added highlight.
    const light = new PointLight(`${SIDE_LAMP_ID}-${side}-light`, new Vector3(x, sill + 0.62, layout.wallZ + 0.22), scene);
    light.diffuse = Color3.FromHexString('#FFD8A2');
    light.specular = Color3.Black();
    light.range = 0.90;
    light.shadowEnabled = false;
    light.includedOnlyMeshes = [...walls];
    light.intensity = 0;
    lights.push(light);
  }

  const meshes = parts.map((group, i) => {
    const mesh = Mesh.MergeMeshes(group, true, true)!;
    mesh.name = `${SIDE_LAMP_ID}-${finishes[i].name}`;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    return mesh;
  });
  return {
    meshes,
    lights,
    setAmount(amount: number): void {
      for (const light of lights) light.intensity = 0.15 * amount;
    },
  };
}
