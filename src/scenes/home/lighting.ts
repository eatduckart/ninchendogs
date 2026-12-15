/**
 * Room light: a warm hemispheric fill and one sun through the window with a single 1024 shadow
 * map. Low quality turns the map off and shows a soft disc under each dog instead.
 */
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { ShadowCasters } from '../../engine/dogActor';
import { QUALITY_PROFILES, SHADOW_MAP_SIZE } from '../../engine/quality';
import type { Quality } from '../../engine/types';
import type { HomeMaterials } from './materials';

export interface HomeLighting extends ShadowCasters {
  setQuality(quality: Quality): void;
  /** A soft disc under `follow` (on the floor, or the seat it rests on), shown only while the shadow map is off. */
  addBlob(follow: TransformNode, radius: number): void;
  /** Keeps blobs under the things they follow; call once per frame. */
  update(): void;
}

export function createHomeLighting(scene: Scene, materials: HomeMaterials, quality: Quality): HomeLighting {
  const fill = new HemisphericLight('room fill', new Vector3(0.15, 1, 0.45), scene);
  fill.intensity = 0.74;
  fill.diffuse = Color3.FromHexString('#FFF8EC');
  fill.groundColor = Color3.FromHexString('#C8AD8C');
  fill.specular = Color3.Black();

  // Sunlight comes in through the window, from behind and a little to the left, so shadows
  // fall toward the player where they help read where each dog stands.
  const sun = new DirectionalLight('window sun', new Vector3(0.35, -0.78, 0.52), scene);
  sun.position = new Vector3(-2.5, 6, -5);
  sun.intensity = 0.6;
  sun.diffuse = Color3.FromHexString('#FFF0D4');
  sun.specular = Color3.Black();
  sun.autoCalcShadowZBounds = true;

  const generator = new ShadowGenerator(SHADOW_MAP_SIZE, sun);
  generator.usePercentageCloserFiltering = true;
  generator.bias = 0.002;
  generator.normalBias = 0.02;
  generator.setDarkness(0.38);

  const blobs: { mesh: Mesh; follow: TransformNode }[] = [];
  let mode: 'map' | 'blob' = 'map';
  const apply = (next: Quality): void => {
    const profile = QUALITY_PROFILES[next];
    mode = profile.shadows;
    sun.shadowEnabled = mode === 'map';
    generator.filteringQuality = profile.shadowFilter === 'medium' ? ShadowGenerator.QUALITY_MEDIUM : ShadowGenerator.QUALITY_LOW;
    for (const blob of blobs) blob.mesh.setEnabled(mode === 'blob' && blob.follow.isEnabled());
  };
  apply(quality);

  return {
    add(mesh: AbstractMesh) {
      generator.addShadowCaster(mesh, false);
    },
    remove(mesh: AbstractMesh) {
      generator.removeShadowCaster(mesh, false);
    },
    setQuality: apply,
    addBlob(follow, radius) {
      const mesh = CreateGround(`soft shadow under ${follow.name}`, { width: radius * 2, height: radius * 2 }, scene);
      mesh.material = materials.blob;
      mesh.isPickable = false;
      mesh.setEnabled(false);
      blobs.push({ mesh, follow });
    },
    update() {
      if (mode !== 'blob') return;
      for (const { mesh, follow } of blobs) {
        const shown = follow.isEnabled();
        mesh.setEnabled(shown);
        if (!shown) continue;
        const at = follow.getAbsolutePosition();
        mesh.position.set(at.x, at.y + 0.008, at.z);
      }
    },
  };
}
