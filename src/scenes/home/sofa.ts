/**
 * The sofa against the left wall: the earlier game's sofa (public/props/sofa.glb, built as its
 * RECEIPT.json records), fitted into the layout's sofa box with its seat facing the room and drawn
 * in the room's soft cel style. Its seat is the layout's sofa perch, where a dog curls up.
 */
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { ShadowCasters } from '../../engine/dogActor';
import { loadModelContainer } from '../../engine/loadModel';
import type { Vec3 } from '../../engine/pickGeometry';
import { SoftCelPlugin } from '../../engine/softCel';
import type { HomeLayout } from './layout';

/** The shipped file. The `v` query is the start of its SHA-256, so caches never serve an old sofa. */
export const SOFA_MODEL = {
  url: `${import.meta.env.BASE_URL}props/sofa.glb?v=6461079f49a1`,
  sha256: '6461079f49a1065b1c6e05b4a11bf4cf0c534463b9ea5b2534cdfb60be072da3',
  bytes: 139_228,
} as const;

/** Keeps the sofa's shaded side warm, like the room's other painted surfaces. */
const SOFA_EMISSIVE = 0.12;

export interface Sofa {
  readonly root: TransformNode;
  readonly meshes: readonly AbstractMesh[];
  /** The box it fills in the room, for picking. */
  readonly min: Vec3;
  readonly max: Vec3;
}

function toSoftCel(scene: Scene, source: PBRMaterial): StandardMaterial {
  const material = new StandardMaterial(`${source.name} soft cel`, scene);
  material.diffuseColor = source.albedoColor.toGammaSpace();
  material.diffuseTexture = source.albedoTexture;
  material.specularColor = Color3.Black();
  material.emissiveColor = material.diffuseColor.scale(SOFA_EMISSIVE);
  const texture = source.albedoTexture;
  new SoftCelPlugin(material, { linearDiffuse: !!texture && !texture.gammaSpace });
  return material;
}

/** Converts every material, then frees the originals and any map this style never samples. */
function restyle(scene: Scene, container: AssetContainer): void {
  const converted = new Map<PBRMaterial, StandardMaterial>();
  for (const mesh of container.meshes) {
    const source = mesh.material;
    if (!(source instanceof PBRMaterial)) continue;
    let material = converted.get(source);
    if (!material) {
      material = toSoftCel(scene, source);
      converted.set(source, material);
    }
    mesh.material = material;
  }
  const used = new Set(container.meshes.flatMap((mesh) => mesh.material?.getActiveTextures() ?? []));
  for (const material of [...converted.keys()]) {
    material.dispose(false, false);
    container.materials.splice(container.materials.indexOf(material), 1);
  }
  for (const texture of [...container.textures]) {
    if (used.has(texture)) continue;
    texture.dispose();
    container.textures.splice(container.textures.indexOf(texture), 1);
  }
}

/**
 * Builds the sofa from its GLB bytes and stands it in the room. The model's seat faces its -Z and
 * its length runs along X; it is scaled into the sofa box (length along the room's z, depth along
 * x) and turned so the seat faces +X, away from the left wall.
 */
export async function placeSofa(
  scene: Scene, bytes: ArrayBufferView, signal: AbortSignal, shadows: ShadowCasters, box: HomeLayout['sofa'],
): Promise<Sofa> {
  const container = await loadModelContainer(scene, bytes, signal);
  for (const item of [...container.cameras, ...container.lights]) item.dispose();
  container.cameras.length = 0;
  container.lights.length = 0;
  restyle(scene, container);
  container.addAllToScene();

  const root = new TransformNode('sofa', scene);
  const visual = new TransformNode('sofa model', scene);
  visual.parent = root;
  for (const node of container.rootNodes) node.parent = visual;
  const bounds = visual.getHierarchyBoundingVectors(true);
  const size = bounds.max.subtract(bounds.min);
  const scale = { x: box.length / size.x, y: box.height / size.y, z: box.depth / size.z };
  visual.scaling.set(scale.x, scale.y, scale.z);
  visual.position.set(
    -((bounds.min.x + bounds.max.x) / 2) * scale.x,
    -bounds.min.y * scale.y,
    -((bounds.min.z + bounds.max.z) / 2) * scale.z,
  );
  // Model -Z (the seat's front) turns to room +X; model X (its length) to room +Z.
  root.rotation.y = -Math.PI / 2;
  root.position.set(box.centre.x, 0, box.centre.z);

  const meshes = container.meshes.filter((mesh) => mesh.getTotalVertices() > 0);
  for (const mesh of container.meshes) {
    mesh.isPickable = false;
    mesh.computeWorldMatrix(true);
    mesh.freezeWorldMatrix();
  }
  for (const mesh of meshes) {
    mesh.receiveShadows = true;
    shadows.add(mesh);
  }
  const placed = root.getHierarchyBoundingVectors(true);
  return {
    root,
    meshes,
    min: { x: placed.min.x, y: placed.min.y, z: placed.min.z },
    max: { x: placed.max.x, y: placed.max.y, z: placed.max.z },
  };
}
