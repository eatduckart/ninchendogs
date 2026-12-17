/**
 * The toys: a felt ball, the purple rubber chicken, a two-colour rope and a plush macaron. Each
 * toy's origin is where a dog holds it, crosswise in the mouth, so a held toy simply follows the
 * dog's grip node.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';
import { createSoftCelMaterial } from '../../engine/softCel';
import type { ToyId } from '../../game/ids';
import type { HomeMaterials } from './materials';
import { pickSupport } from './toyHandoff';

export interface Toy {
  readonly root: TransformNode;
  /** Height of the origin above the floor when the toy rests. */
  readonly restHeight: number;
  readonly meshes: readonly Mesh[];
  /** A few points of its surface, in its own space, sampled once so its lowest point is cheap to find (toyHandoff). */
  readonly support: readonly Vector3[];
}

type Built = Omit<Toy, 'support'>;

/**
 * Bakes a toy's parts (built around the origin) into one mesh per material under its root, so a
 * many-part toy costs a few draw calls rather than one per part.
 */
function finish(root: TransformNode, parts: Mesh[]): Mesh[] {
  const byMaterial = new Map<unknown, Mesh[]>();
  for (const part of parts) byMaterial.set(part.material, [...(byMaterial.get(part.material) ?? []), part]);
  return [...byMaterial.values()].map((group) => {
    const material = group[0].material;
    const mesh = group.length > 1 ? Mesh.MergeMeshes(group, true, true) ?? group[0] : group[0];
    mesh.name = `${root.name}: ${material?.name ?? 'part'}`;
    mesh.material = material;
    mesh.parent = root;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  });
}

function ball(scene: Scene, m: HomeMaterials): Built {
  const root = new TransformNode('toy ball', scene);
  const felt = CreateSphere('ball', { diameter: 0.07, segments: 16 }, scene);
  felt.material = m.ball;
  const seams = [0, Math.PI / 2].map((turn, i) => {
    const seam = CreateTorus(`ball seam ${i + 1}`, { diameter: 0.0705, thickness: 0.004, tessellation: 32 }, scene);
    seam.rotation.set(Math.PI / 2, turn, 0.5);
    seam.material = m.ballSeam;
    return seam;
  });
  return { root, restHeight: 0.035, meshes: finish(root, [felt, ...seams]) };
}

/**
 * The purple rubber chicken, about 21 cm long: orange open beak, red comb and wattle, yellow
 * and teal dots. Origin is the narrow neck grip; +X points toward the feet, -X toward the head.
 */
function chicken(scene: Scene): Built {
  const root = new TransformNode('toy purple chicken', scene);
  const material = (name: string, hex: string): StandardMaterial => createSoftCelMaterial(scene, `chicken ${name}`, hex, 0.22);
  const purple = material('purple rubber', '#754A81');
  const beak = material('orange beak', '#CC8A3A');
  const dark = material('eyes', '#322638');
  const red = material('red comb', '#A43D3E');
  const yellow = material('yellow dots', '#BBAD4D');
  const teal = material('teal dots', '#639184');
  const parts: Mesh[] = [];
  const part = (name: string, size: readonly [number, number, number], at: readonly [number, number, number], surface = purple): void => {
    const mesh = CreateSphere(`chicken ${name}`, { diameter: 1, segments: 10 }, scene);
    mesh.scaling.set(...size);
    mesh.position.set(...at);
    mesh.material = surface;
    parts.push(mesh);
  };
  part('body', [0.092, 0.041, 0.039], [0.049, -0.016, 0]);
  part('neck', [0.043, 0.02, 0.022], [-0.006, -0.001, 0]);
  part('head', [0.036, 0.036, 0.032], [-0.035, 0.003, 0]);
  part('upper beak', [0.028, 0.01, 0.025], [-0.054, 0.004, -0.006], beak);
  part('open beak', [0.023, 0.007, 0.021], [-0.055, -0.003, -0.007], dark);
  part('lower beak', [0.025, 0.008, 0.023], [-0.053, -0.01, -0.006], beak);
  part('comb', [0.025, 0.013, 0.011], [-0.034, 0.025, 0.001], red);
  part('wattle', [0.013, 0.014, 0.012], [-0.027, -0.02, -0.007], red);
  for (const side of [-1, 1]) {
    part(`wing ${side}`, [0.047, 0.022, 0.007], [0.05, -0.013, side * 0.017]);
    part(`leg ${side}`, [0.032, 0.01, 0.01], [0.105, -0.015, side * 0.012]);
    part(`foot ${side}`, [0.024, 0.01, 0.017], [0.122, -0.02, side * 0.012]);
    part(`eye ${side}`, [0.007, 0.008, 0.003], [-0.04, 0.01, side * 0.016], dark);
    part(`yellow dot ${side}`, [0.008, 0.009, 0.003], [0.027, -0.013, side * 0.019], yellow);
    part(`teal dot ${side}`, [0.007, 0.008, 0.003], [0.065, -0.022, side * 0.017], teal);
  }
  const meshes = finish(root, parts);
  root.computeWorldMatrix(true);
  const restHeight = -root.getHierarchyBoundingVectors(true).min.y;
  return { root, restHeight, meshes };
}

/** Two strands twisted together between two knots; origin at the middle. */
function rope(scene: Scene, m: HomeMaterials): Built {
  const root = new TransformNode('toy rope', scene);
  const strands = [m.ropeCream, m.ropeBlue].map((surface, strand) => {
    const path: Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const x = -0.11 + (i / 40) * 0.22;
      const twist = (i / 40) * Math.PI * 6 + strand * Math.PI;
      path.push(new Vector3(x, Math.sin(twist) * 0.007, Math.cos(twist) * 0.007));
    }
    const mesh = CreateTube(`rope strand ${strand + 1}`, { path, radius: 0.0085, tessellation: 8, cap: Mesh.CAP_ALL }, scene);
    mesh.material = surface;
    return mesh;
  });
  const knots = [-0.115, 0.115].map((x, i) => {
    const knot = CreateSphere(`rope knot ${i + 1}`, { diameter: 0.048, segments: 10 }, scene);
    knot.position.x = x;
    knot.scaling.set(0.8, 1, 1);
    knot.material = i ? m.ropeBlue : m.ropeCream;
    return knot;
  });
  return { root, restHeight: 0.024, meshes: finish(root, [...strands, ...knots]) };
}

/** Soft pastel plush colours for the macaron: shells, the piped seam round each shell, the filling. */
export const MACARON_COLOURS = { shell: '#E6BCC5', piping: '#D7A6B1', filling: '#F3E7D4' } as const;

/**
 * A plush ball shaped like a macaron, about 9 cm across and 6.6 cm tall: two domed shells with a
 * soft piped seam at each rim and a cream filling between. Held flat in the mouth like a biscuit;
 * origin at its middle.
 */
function macaron(scene: Scene): Built {
  const root = new TransformNode('toy macaron', scene);
  const plush = (name: string, hex: string): StandardMaterial => createSoftCelMaterial(scene, `macaron ${name}`, hex, 0.16);
  const shell = plush('shell', MACARON_COLOURS.shell);
  const piping = plush('piping', MACARON_COLOURS.piping);
  const filling = plush('filling', MACARON_COLOURS.filling);
  // The upper shell's outline, from the top of the dome round to just under its rim.
  const dome = [[0, 0.033], [0.014, 0.0322], [0.026, 0.0295], [0.035, 0.0245], [0.0415, 0.0185], [0.045, 0.0125], [0.0445, 0.0085], [0.04, 0.0065], [0, 0.0065]]
    .map(([r, y]) => new Vector3(r, y, 0));
  const shells = [1, -1].map((side) => {
    const mesh = CreateLathe(`macaron shell ${side > 0 ? 'top' : 'bottom'}`, { shape: dome, tessellation: 36, sideOrientation: Mesh.DOUBLESIDE }, scene);
    if (side < 0) {
      mesh.scaling.y = -1;
      mesh.bakeCurrentTransformIntoVertices();
    }
    mesh.material = shell;
    return mesh;
  });
  const seams = [1, -1].map((side) => {
    const seam = CreateTorus(`macaron seam ${side > 0 ? 'top' : 'bottom'}`, { diameter: 0.084, thickness: 0.0075, tessellation: 36 }, scene);
    seam.position.y = side * 0.0085;
    seam.material = piping;
    return seam;
  });
  const middle = CreateCylinder('macaron filling', { diameter: 0.078, height: 0.014, tessellation: 36 }, scene);
  middle.material = filling;
  return { root, restHeight: 0.033, meshes: finish(root, [...shells, ...seams, middle]) };
}

/** Samples a just-built toy's surface (its root still at the origin, unturned) into support points. */
function withSupport(toy: Built): Toy {
  toy.root.computeWorldMatrix(true);
  const points: Vector3[] = [];
  for (const mesh of toy.meshes) {
    const world = mesh.computeWorldMatrix(true);
    const coords = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
    for (let i = 0; i + 2 < coords.length; i += 3) points.push(Vector3.TransformCoordinatesFromFloatsToRef(coords[i], coords[i + 1], coords[i + 2], world, new Vector3()));
  }
  return { ...toy, support: pickSupport(points) };
}

export function buildToys(scene: Scene, m: HomeMaterials): ReadonlyMap<ToyId, Toy> {
  return new Map<ToyId, Toy>([
    ['ball', withSupport(ball(scene, m))],
    ['purple-chicken', withSupport(chicken(scene))],
    ['rope', withSupport(rope(scene, m))],
    ['macaron', withSupport(macaron(scene))],
  ]);
}
