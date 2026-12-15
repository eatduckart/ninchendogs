/**
 * Outfits. Which outfit shows is resolved from the player's choice and the date ("seasonal"
 * follows the calendar; a manual choice wins). How it shows is read only from OutfitDef.render
 * (see OutfitRender in src/dogs/types.ts), so a new dog's clothes are pack data, never engine
 * code:
 *   garments  the clothing: shown while worn, given the reviewed knit shading and no outline
 *   show      other nodes shown only while this outfit is worn (a fitted coat under it)
 *   hide      nodes hidden while it is worn (the full natural coat)
 *   palette   the tile of a palette atlas the named material's base-colour texture shows
 * With nothing worn and no 'none' outfit, every garment and `show` node of every outfit is hidden
 * and every `hide` node is shown.
 */
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import type { OutfitChoice, OutfitDef } from '../dogs/types';

/**
 * Manual choice wins; "none" is the pack's own 'none' outfit when it describes one (else nothing
 * worn); "seasonal", or a choice this dog does not have, picks the outfit for this month, else the
 * year-round one.
 */
export function resolveOutfit(outfits: readonly OutfitDef[], choice: OutfitChoice, now: Date): OutfitDef | null {
  if (choice === 'none') return outfits.find((o) => o.id === 'none') ?? null;
  if (choice !== 'seasonal') {
    const chosen = outfits.find((o) => o.id === choice);
    if (chosen) return chosen;
  }
  const month = now.getMonth() + 1;
  const dressed = outfits.filter((o) => o.id !== 'none');
  return dressed.find((o) => o.months?.includes(month)) ?? dressed.find((o) => !o.months?.length) ?? null;
}

export function garmentNames(outfits: readonly OutfitDef[]): Set<string> {
  return new Set(outfits.flatMap((o) => o.render.garments ?? []));
}

export interface Wardrobe {
  wear(outfit: OutfitDef | null): void;
  dispose(): void;
}

interface TileState {
  uScale: number;
  uOffset: number;
  vScale: number;
  vOffset: number;
}

export function createWardrobe(scene: Scene, meshes: readonly AbstractMesh[], outfits: readonly OutfitDef[]): Wardrobe {
  const byName = new Map(meshes.map((m) => [m.name, m]));
  const find = (list: readonly string[] | undefined): AbstractMesh[] => (list ?? []).flatMap((name) => byName.get(name) ?? []);
  const renders = outfits.map((o) => o.render);
  const wornOnly = new Set(find(renders.flatMap((r) => [...(r.garments ?? []), ...(r.show ?? [])])));
  const bareOnly = new Set(find(renders.flatMap((r) => r.hide ?? [])));

  // The knit keeps the reviewed cloth shading: no soft cel, no outline (its binding is
  // authored geometry; a second line would thicken it), visible from inside the cuffs.
  const knits = new Map<unknown, StandardMaterial>();
  /** Palette atlases by the name of the material they came from, with their authored tile. */
  const atlases = new Map<string, { texture: Texture; authored: TileState }>();
  for (const mesh of new Set(find(renders.flatMap((r) => r.garments ?? [])))) {
    const source = mesh.material;
    let knit = knits.get(source);
    if (!knit) {
      knit = new StandardMaterial(`${source?.name ?? mesh.name} knit`, scene);
      knit.diffuseColor = Color3.White();
      knit.emissiveColor = Color3.White().scale(0.2);
      knit.specularColor = Color3.Black();
      knit.backFaceCulling = false;
      const texture = source instanceof PBRMaterial ? source.albedoTexture : null;
      if (texture instanceof Texture) {
        texture.wrapU = Texture.CLAMP_ADDRESSMODE;
        texture.anisotropicFilteringLevel = 4;
        knit.diffuseTexture = texture;
        if (source) {
          atlases.set(source.name, {
            texture,
            authored: { uScale: texture.uScale, uOffset: texture.uOffset, vScale: texture.vScale, vOffset: texture.vOffset },
          });
        }
      }
      knits.set(source, knit);
    }
    mesh.material = knit;
    mesh.renderOutline = false;
  }

  return {
    wear(outfit) {
      for (const mesh of wornOnly) mesh.setEnabled(false);
      for (const mesh of bareOnly) mesh.setEnabled(true);
      const render = outfit?.render;
      for (const { texture, authored } of atlases.values()) Object.assign(texture, authored);
      if (!render) return;
      for (const mesh of find([...(render.garments ?? []), ...(render.show ?? [])])) mesh.setEnabled(true);
      for (const mesh of find(render.hide)) mesh.setEnabled(false);
      const atlas = render.palette ? atlases.get(render.palette.material) : undefined;
      if (atlas && render.palette) {
        const { uOffset, uScale, vOffset, vScale } = render.palette;
        Object.assign(atlas.texture, {
          uOffset,
          uScale,
          vOffset: vOffset ?? atlas.authored.vOffset,
          vScale: vScale ?? atlas.authored.vScale,
        });
      }
    },
    dispose() {
      for (const knit of knits.values()) knit.dispose(false, false);
    },
  };
}
