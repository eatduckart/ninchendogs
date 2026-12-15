/**
 * Soft cel shading: a gentle five-band light response layered on StandardMaterial, so it keeps
 * StandardMaterial's shadows, textures and cheap shaders on phones. Silhouettes stay rounded;
 * only the light steps softly. Shared by the dogs and the home diorama so both read as one picture.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';

export interface SoftCelOptions {
  /**
   * The base colour texture is sampled from an sRGB GPU texture, so its samples are already
   * linear; StandardMaterial's diffuse stage expects gamma-encoded colour, so convert back.
   */
  readonly linearDiffuse?: boolean;
  /** Lifts mid-tone fur toward the soft coat values of the approved renders; dark eyes and nose stay dark. */
  readonly coatGrade?: boolean;
}

export class SoftCelPlugin extends MaterialPluginBase {
  private readonly linearDiffuse: boolean;
  private readonly coatGrade: boolean;

  constructor(material: Material, options: SoftCelOptions = {}) {
    super(material, 'SoftCel', 180, { SOFTCEL_LINEAR_DIFFUSE: false, SOFTCEL_COAT_GRADE: false }, true, true);
    this.linearDiffuse = options.linearDiffuse ?? false;
    this.coatGrade = options.coatGrade ?? false;
  }

  override getClassName(): string {
    return 'SoftCelPlugin';
  }

  // Babylon keys compiled effects by their defines before injecting plugin code, so both
  // variations are declared: a generated texture can never reuse a graded shader by accident.
  override prepareDefines(defines: MaterialDefines): void {
    defines.SOFTCEL_LINEAR_DIFFUSE = this.linearDiffuse;
    defines.SOFTCEL_COAT_GRADE = this.coatGrade;
  }

  override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        #ifdef SOFTCEL_LINEAR_DIFFUSE
        baseColor.rgb = toGammaSpace(baseColor.rgb);
        #endif
        #ifdef SOFTCEL_COAT_GRADE
        float softCelCoatMask = smoothstep(0.16, 0.38, dot(baseColor.rgb, vec3(0.3333)));
        baseColor.rgb = mix(baseColor.rgb, pow(max(baseColor.rgb, vec3(0.0)), vec3(0.62)), softCelCoatMask);
        #endif
      `,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        float softCelLuma = max(max(color.r, color.g), color.b);
        float softCelBand = floor(softCelLuma * 5.0 + 0.5) / 5.0;
        color.rgb *= mix(1.0, softCelBand / max(softCelLuma, 0.001), 0.23);
      `,
    };
  }
}

/**
 * A flat-coloured soft cel surface for hand-built props. A whisper of emissive keeps shadowed
 * sides warm instead of grey, matching the painted look of the cover art.
 */
export function createSoftCelMaterial(scene: Scene, name: string, hex: string, emissive = 0.035): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = Color3.FromHexString(hex);
  material.specularColor = Color3.Black();
  material.emissiveColor = material.diffuseColor.scale(emissive);
  new SoftCelPlugin(material);
  return material;
}
