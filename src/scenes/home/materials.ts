/**
 * The diorama's materials and painted textures, created once per scene and shared, so that
 * static meshes can be merged by material into a handful of draw calls.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { createSoftCelMaterial } from '../../engine/softCel';
import { paintBlob, paintLamplight, paintPark, paintPlanks, paintPlaster, paintRug, paintSunbeam, paintWicker, type Paint } from './paint';
import { HOME_PALETTE as P } from './palette';

export function paintedTexture(scene: Scene, name: string, size: number, paint: Paint, options: { mipmaps?: boolean; alpha?: boolean } = {}): DynamicTexture {
  const texture = new DynamicTexture(name, { width: size, height: size }, scene, options.mipmaps ?? true);
  paint(texture.getContext() as unknown as CanvasRenderingContext2D, size, size);
  texture.update();
  texture.hasAlpha = options.alpha ?? false;
  texture.anisotropicFilteringLevel = 4;
  return texture;
}

/** A surface that shows its texture as painted, unaffected by the room's lights (the view outside, light on the floor). */
function unlit(scene: Scene, name: string, texture: Texture, alpha: boolean): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseTexture = texture;
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.specularColor = Color3.Black();
  if (alpha) {
    material.useAlphaFromDiffuseTexture = true;
    material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
    material.disableDepthWrite = true;
    material.zOffset = -2;
  }
  return material;
}

export type HomeMaterials = ReturnType<typeof createHomeMaterials>;

export function createHomeMaterials(scene: Scene, localClock = false, paintedPark = true) {
  const textured = (name: string, hex: string, texture: Texture, emissive = 0.035): StandardMaterial => {
    const material = createSoftCelMaterial(scene, name, hex, emissive);
    material.diffuseTexture = texture;
    return material;
  };
  const plaster = paintedTexture(scene, 'plaster grain', 512, paintPlaster);
  const planks = paintedTexture(scene, 'oak planks', 1024, paintPlanks);
  const wicker = paintedTexture(scene, 'wicker weave', 256, paintWicker);
  const sunbeam = paintedTexture(scene, 'sunbeam', 512, paintSunbeam, { alpha: true });
  const blob = paintedTexture(scene, 'soft contact shadow', 128, paintBlob, { mipmaps: false, alpha: true });
  const park = paintedPark ? paintedTexture(scene, 'park view', 1024, paintPark) : undefined;
  const lamplight = localClock ? unlit(scene, 'lamplight patch', paintedTexture(scene, 'lamplight patch', 256, paintLamplight, { alpha: true }), true) : undefined;
  if (lamplight) lamplight.alpha = 0;
  return {
    plaster: textured('plaster', P.plaster, plaster, 0.24),
    sidePlaster: textured('side plaster', P.plasterShade, plaster, 0.14),
    floor: textured('honey oak floor', P.oak, planks, 0.05),
    rug: textured('dusty blue rug', '#FFFFFF', paintedTexture(scene, 'rug weave', 512, paintRug), 0.04),
    frame: createSoftCelMaterial(scene, 'window oak', P.frame, 0.05),
    baseboard: createSoftCelMaterial(scene, 'baseboard', P.baseboard, 0.05),
    linen: createSoftCelMaterial(scene, 'linen', P.linen),
    chambray: createSoftCelMaterial(scene, 'chambray', P.chambray),
    sage: createSoftCelMaterial(scene, 'sage', P.sage),
    sageDark: createSoftCelMaterial(scene, 'deep sage', P.sageDark),
    cushion: createSoftCelMaterial(scene, 'cushion', P.cushion),
    foodBowl: createSoftCelMaterial(scene, 'food bowl glaze', P.foodBowl),
    waterBowl: createSoftCelMaterial(scene, 'water bowl glaze', P.waterBowl),
    bowlInside: createSoftCelMaterial(scene, 'bowl inside', P.bowlInside),
    water: createSoftCelMaterial(scene, 'water', P.water, 0.25),
    food: createSoftCelMaterial(scene, 'food', '#9C6C47', 0.08),
    wicker: textured('wicker', '#FFFFFF', wicker),
    wickerDark: createSoftCelMaterial(scene, 'wicker rim', P.wickerDark),
    ball: createSoftCelMaterial(scene, 'ball felt', P.ball, 0.08),
    ballSeam: createSoftCelMaterial(scene, 'ball seam', P.ballSeam, 0.08),
    ropeCream: createSoftCelMaterial(scene, 'rope cream', P.ropeCream, 0.06),
    ropeBlue: createSoftCelMaterial(scene, 'rope blue', P.ropeBlue, 0.06),
    park: park ? unlit(scene, 'park view', park, false) : undefined,
    sunbeam: unlit(scene, 'sunbeam', sunbeam, true),
    lamplight,
    blob: unlit(scene, 'soft contact shadow', blob, true),
  };
}
