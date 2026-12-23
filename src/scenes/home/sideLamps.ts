/** Ceramic shades at the arch and on the two side walls. */
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { createSoftCelMaterial } from '../../engine/softCel';
import type { HomeLayout } from './layout';

export const SIDE_LAMP_ID = 'lamp-wall';

interface LampSurfaces {
  readonly plaster: readonly Mesh[];
  readonly floor: readonly Mesh[];
  readonly outside: readonly Mesh[];
}

export function buildSideLamps(scene: Scene, layout: HomeLayout, surfaces: LampSurfaces) {
  const shade = createSoftCelMaterial(scene, 'lamp ceramic', '#E7D2AA', 0.05);
  const metal = createSoftCelMaterial(scene, 'lamp brushed brass', '#9A7955');
  const rim = createSoftCelMaterial(scene, 'lamp rim', '#C4A579');
  const finishes = [shade, metal, rim];
  const parts: Mesh[][] = finishes.map(() => []);
  const fixtures: { light: PointLight; strength: number }[] = [];

  function fixture(side: number, arch: boolean) {
    const sill = layout.window.sill;
    const at = (y: number, depth: number) => arch
      ? new Vector3(side * (layout.roomHalfWidth + layout.window.halfWidth) / 2, sill + y, layout.wallZ + depth)
      : new Vector3(side * (layout.roomHalfWidth - depth), sill + y, layout.floor.maxZ + 1.1);
    const mount = (finish: number, label: string, y: number, depth: number, height: number, top: number, bottom = top) => {
      const part = CreateCylinder(label, { height, diameterTop: top, diameterBottom: bottom, tessellation: 12 }, scene);
      part.position.copyFrom(at(y, depth));
      if (!arch) part.rotation.y = -side * Math.PI / 2;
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

    // The light sits inside the wide opening, near the lower edge of the shade.
    const light = new PointLight(`${SIDE_LAMP_ID}-${arch ? 'arch' : 'side'}-${side}`, at(0.72, 0.21), scene);
    light.diffuse = Color3.FromHexString(arch ? '#FFD9A1' : '#FFE6C8');
    light.specular = Color3.Black();
    light.range = arch ? 3.6 : 5.8;
    light.shadowEnabled = false;
    // The arch pair pools on the plaster and floor. The forward pair reaches the
    // moving subjects, keeping their four light slots even while daylight blends.
    if (arch) light.includedOnlyMeshes = [...surfaces.plaster, ...surfaces.floor];
    else light.excludedMeshes = [...surfaces.outside, ...surfaces.plaster];
    light.intensity = 0;
    fixtures.push({ light, strength: arch ? 0.65 : 0.82 });
  }

  for (const side of [-1, 1]) {
    fixture(side, true);
    fixture(side, false);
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
    lights: fixtures.map(({ light }) => light),
    setAmount(amount: number): void {
      shade.emissiveColor.copyFrom(shade.diffuseColor).scaleInPlace(0.05 + 0.74 * amount);
      rim.emissiveColor.copyFrom(rim.diffuseColor).scaleInPlace(0.035 + 0.32 * amount);
      for (const { light, strength } of fixtures) light.intensity = strength * amount;
    },
  };
}
