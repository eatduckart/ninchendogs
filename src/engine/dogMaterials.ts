/**
 * Gives an imported dog the house look: StandardMaterial + soft cel from the base colour only
 * (normal and metal-rough maps are not part of this style and are released at once), and a warm
 * outline on the big skinned surfaces. Clothing keeps its own reviewed knit shading (wardrobe.ts).
 */
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Rendering/outlineRenderer';
import { SoftCelPlugin } from './softCel';

export const DOG_OUTLINE = { color: '#62584C', width: 0.0018, minVertices: 1000 } as const;
/** Lifts the darker sides of the coat so fur reads warm in a soft room light. */
const DOG_EMISSIVE = 0.32;

export interface DogLookOptions {
  readonly coatGrade: boolean;
  /** Whether the outlined surfaces start with their outline on (the quality tier decides). */
  readonly outline: boolean;
  /** Meshes that are clothing: left with their source material for the wardrobe to dress. */
  readonly garments: ReadonlySet<string>;
}

export interface DogLook {
  readonly materials: readonly StandardMaterial[];
  /** The surfaces that carry the outline, so a quality change can turn it on and off. */
  readonly outlined: readonly AbstractMesh[];
}

/**
 * Converts every PBR material on the dog's meshes, sets outlines and shadow reception, and keeps
 * all morph targets bound (so the first blink or breath never compiles a new shader mid-frame).
 * Returns the materials it created. Call releaseUnused once the wardrobe has dressed its meshes.
 */
export function applyDogLook(scene: Scene, container: AssetContainer, options: DogLookOptions): DogLook {
  const outlined: AbstractMesh[] = [];
  const converted = new Map<PBRMaterial, StandardMaterial>();
  const outline = Color3.FromHexString(DOG_OUTLINE.color);
  for (const mesh of container.meshes) {
    mesh.isPickable = false;
    const manager = mesh.morphTargetManager;
    if (manager) {
      manager.optimizeInfluencers = false;
      manager.numMaxInfluencers = manager.numTargets;
    }
    if (!mesh.getTotalVertices()) continue;
    // Clips move the body far from its rest bounds (lying, rolling): never cull a dog by them.
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.receiveShadows = true;
    if (options.garments.has(mesh.name)) continue;
    if (mesh.getTotalVertices() > DOG_OUTLINE.minVertices) {
      mesh.renderOutline = options.outline;
      mesh.outlineWidth = DOG_OUTLINE.width;
      mesh.outlineColor = outline;
      outlined.push(mesh);
    }
    const source = mesh.material;
    if (!(source instanceof PBRMaterial)) continue;
    let material = converted.get(source);
    if (!material) {
      material = toSoftCel(scene, source, options.coatGrade);
      converted.set(source, material);
    }
    mesh.material = material;
  }
  return { materials: [...converted.values()], outlined };
}

function toSoftCel(scene: Scene, source: PBRMaterial, coatGrade: boolean): StandardMaterial {
  const material = new StandardMaterial(`${source.name} soft cel`, scene);
  material.diffuseColor = source.albedoColor.toGammaSpace();
  material.diffuseTexture = source.albedoTexture;
  material.alpha = source.alpha;
  material.alphaCutOff = source.alphaCutOff;
  material.backFaceCulling = source.backFaceCulling;
  material.transparencyMode = source.transparencyMode;
  material.useAlphaFromDiffuseTexture = source.useAlphaFromAlbedoTexture;
  material.specularColor = Color3.Black();
  material.emissiveColor = material.diffuseColor.scale(DOG_EMISSIVE);
  const texture = source.albedoTexture;
  new SoftCelPlugin(material, { linearDiffuse: !!texture && !texture.gammaSpace, coatGrade: coatGrade && !!texture });
  return material;
}

/** Frees GPU memory for maps this style never samples (normal, metal-rough) and the PBR originals. */
export function releaseUnused(container: AssetContainer): void {
  const used = new Set<BaseTexture>();
  const live = new Set(container.meshes.map((mesh: AbstractMesh) => mesh.material).filter((m) => !!m));
  for (const material of live) for (const texture of material.getActiveTextures()) used.add(texture);
  for (const material of [...container.materials]) {
    if (live.has(material)) continue;
    material.dispose(false, false);
    container.materials.splice(container.materials.indexOf(material), 1);
  }
  for (const texture of [...container.textures]) {
    if (used.has(texture)) continue;
    texture.dispose();
    container.textures.splice(container.textures.indexOf(texture), 1);
  }
}
