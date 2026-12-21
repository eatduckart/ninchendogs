/** One little brown bird with a solid body and two wings, built from simple shapes. */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { createSoftCelMaterial } from '../../engine/softCel';
import type { BirdMoment } from './birdSchedule';

type Triple = readonly [number, number, number];

export function buildGardenBird(scene: Scene, shadowMaterial?: Material) {
  const root = new TransformNode('bird-garden', scene);
  const material = createSoftCelMaterial(scene, 'garden bird colours', '#FFFFFF', 0.04);
  const coloured = (mesh: Mesh, colour: string, at: Triple, size: Triple): Mesh => {
    const c = Color3.FromHexString(colour);
    mesh.setVerticesData(VertexBuffer.ColorKind, Array.from({ length: mesh.getTotalVertices() }, () => [c.r, c.g, c.b, 1]).flat());
    mesh.position.set(...at);
    mesh.scaling.set(...size);
    mesh.isPickable = false;
    mesh.receiveShadows = false;
    return mesh;
  };
  const oval = (name: string, colour: string, at: Triple, size: Triple, subdivisions = 1): Mesh =>
    coloured(CreateIcoSphere(name, { radius: 0.5, subdivisions, flat: false }, scene), colour, at, size);
  const cylinder = (name: string, colour: string, at: Triple, size: Triple, top = 1): Mesh =>
    coloured(CreateCylinder(name, { diameterTop: top, diameterBottom: 1, height: 1, tessellation: 5 }, scene), colour, at, size);

  const beak = cylinder('small beak', '#776143', [0.079, 0.104, 0], [0.013, 0.022, 0.013], 0);
  beak.rotation.z = -Math.PI / 2;
  const parts = [
    oval('brown body', '#9D7751', [0, 0.065, 0], [0.103, 0.071, 0.057], 2),
    oval('warm chest', '#B99B77', [0.027, 0.058, 0], [0.060, 0.057, 0.052]),
    oval('brown neck', '#A58462', [0.038, 0.084, 0], [0.046, 0.048, 0.038], 2),
    oval('brown head', '#A58462', [0.052, 0.104, 0], [0.047, 0.044, 0.042], 2),
    oval('short tail', '#77593E', [-0.068, 0.071, 0], [0.064, 0.013, 0.029]),
    beak,
  ];
  const feet: Mesh[] = [];
  for (const side of [-1, 1]) {
    parts.push(oval('bright eye', '#46372A', [0.064, 0.111, side * 0.019], [0.007, 0.007, 0.007]));
    feet.push(cylinder('little leg', '#8F7452', [0.013, 0.021, side * 0.014], [0.007, 0.038, 0.007]));
    const foot = oval('perching foot', '#8F7452', [0.018, 0.004, side * 0.014], [0.026, 0.008, 0.012]);
    feet.push(foot);
  }
  const body = Mesh.MergeMeshes(parts, true, true);
  const footMesh = Mesh.MergeMeshes(feet, true, true);
  if (!body || !footMesh) throw new Error('The little bird geometry is not ready.');
  body.name = 'garden bird body';
  body.material = material;
  body.isPickable = false;
  body.receiveShadows = false;
  body.parent = root;
  footMesh.name = 'garden bird feet';
  footMesh.material = material;
  footMesh.isPickable = false;
  footMesh.receiveShadows = false;
  footMesh.parent = root;

  const wings = ([-1, 1] as const).map((side) => {
    const pivot = new TransformNode('garden bird wing joint', scene);
    pivot.position.set(-0.007, 0.080, side * 0.015);
    pivot.parent = root;
    const mesh = coloured(CreateCylinder('brown folded wing', { diameterTop: 1, diameterBottom: 0.35, height: 1, tessellation: 6 }, scene),
      '#755A40', [-0.014, -0.023, 0], [0.060, 0.066, 0.016]);
    mesh.material = material;
    mesh.parent = pivot;
    return { side, pivot };
  });
  const shadow = shadowMaterial ? CreateGround('garden bird contact shadow', { width: 0.16, height: 0.07 }, scene) : null;
  if (shadow) {
    shadow.material = shadowMaterial!;
    shadow.isPickable = false;
    shadow.receiveShadows = false;
    shadow.visibility = 0.55;
    shadow.setEnabled(false);
  }
  root.setEnabled(false);

  return {
    root,
    show(moment: BirdMoment | null, perch: { readonly y: number; readonly z: number }): void {
      root.setEnabled(moment !== null);
      shadow?.setEnabled(!!moment && !moment.flying);
      if (!moment) return;
      root.position.set(moment.x, perch.y, perch.z - moment.depthOffset);
      root.rotation.y = moment.direction === 1 ? 0 : Math.PI;
      // Feet tuck during the level flight, then meet the existing sill as the bird settles.
      footMesh.position.y = 0.020 * Math.min(1, moment.depthOffset / 0.10);
      shadow?.position.set(moment.x, perch.y + 0.003, perch.z + 0.014);
      for (const { side, pivot } of wings) {
        pivot.rotation.x = moment.flying ? -side * moment.wingAngle : 0;
      }
    },
  };
}
