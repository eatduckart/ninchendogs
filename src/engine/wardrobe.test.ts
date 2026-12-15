import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import type { OutfitDef, OutfitRender } from '../dogs/types';
import { createWardrobe, garmentNames, resolveOutfit } from './wardrobe';

const outfit = (id: string, months: number[] | undefined, render: OutfitRender = {}): OutfitDef => ({
  id, labelKey: `outfit.${id}`, months, render,
});
const everyday = outfit('everyday', undefined, { garments: ['knit'], show: ['fitted coat'], hide: ['natural coat'], palette: { material: 'knit source', uOffset: 0.0625, uScale: 0.125 } });
const winter = outfit('winter', [1, 2], { garments: ['knit'], show: ['fitted coat'], hide: ['natural coat'], palette: { material: 'knit source', uOffset: 0.3125, uScale: 0.125 } });
const festive = outfit('festive', [12], { garments: ['knit'], show: ['fitted coat'], hide: ['natural coat'], palette: { material: 'knit source', uOffset: 0.5625, uScale: 0.125 } });
const outfits = [everyday, winter, festive];

describe('which outfit shows', () => {
  it('follows the calendar for "seasonal", with the year-round outfit otherwise', () => {
    expect(resolveOutfit(outfits, 'seasonal', new Date(2026, 11, 15))?.id).toBe('festive');
    expect(resolveOutfit(outfits, 'seasonal', new Date(2027, 0, 3))?.id).toBe('winter');
    expect(resolveOutfit(outfits, 'seasonal', new Date(2027, 6, 1))?.id).toBe('everyday');
  });

  it('lets a manual choice win over the season, and "none" mean the pack\'s own bare look', () => {
    expect(resolveOutfit(outfits, 'everyday', new Date(2026, 11, 25))?.id).toBe('everyday');
    expect(resolveOutfit(outfits, 'none', new Date(2026, 11, 25))).toBeNull();
    const bare = outfit('none', undefined, { show: ['natural coat'], hide: ['fitted coat', 'knit'] });
    expect(resolveOutfit([bare, ...outfits], 'none', new Date(2026, 11, 25))).toBe(bare);
    // The bare look is never a season's outfit.
    expect(resolveOutfit([bare, everyday], 'seasonal', new Date(2027, 6, 1))?.id).toBe('everyday');
  });

  it('falls back to the season for a choice this dog does not have, and to nothing without outfits', () => {
    expect(resolveOutfit(outfits, 'retired-scarf', new Date(2026, 11, 25))?.id).toBe('festive');
    expect(resolveOutfit([], 'seasonal', new Date())).toBeNull();
  });
});

describe('outfit render data', () => {
  it('collects every garment of every outfit', () => {
    expect(garmentNames(outfits)).toEqual(new Set(['knit']));
  });
});

describe('wardrobe on meshes', () => {
  let engine: NullEngine | null = null;
  afterEach(() => engine?.dispose());

  it('shows the garment and fitted coat when worn, the natural coat when bare, and picks the palette', () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const knit = CreateBox('knit', {}, scene);
    const fitted = CreateBox('fitted coat', {}, scene);
    const natural = CreateBox('natural coat', {}, scene);
    const source = new PBRMaterial('knit source', scene);
    source.albedoTexture = new Texture('data:knit', scene);
    knit.material = source;
    knit.renderOutline = true;

    const wardrobe = createWardrobe(scene, [knit, fitted, natural], outfits);
    expect(knit.material).toBeInstanceOf(StandardMaterial);
    expect(knit.renderOutline).toBe(false);

    wardrobe.wear(festive);
    expect([knit.isEnabled(false), fitted.isEnabled(false), natural.isEnabled(false)]).toEqual([true, true, false]);
    const texture = (knit.material as StandardMaterial).diffuseTexture as Texture;
    expect(texture.uOffset).toBe(0.5625);

    wardrobe.wear(null);
    expect([knit.isEnabled(false), fitted.isEnabled(false), natural.isEnabled(false)]).toEqual([false, false, true]);

    wardrobe.wear(everyday);
    expect(texture.uOffset).toBe(0.0625);
    expect(texture.uScale).toBe(0.125);

    // A pack's own bare look shows exactly what it lists, and the atlas returns to its authored tile.
    wardrobe.wear(outfit('none', undefined, { show: ['natural coat'], hide: ['fitted coat', 'knit'] }));
    expect([knit.isEnabled(false), fitted.isEnabled(false), natural.isEnabled(false)]).toEqual([false, false, true]);
    expect(texture.uOffset).toBe(0);
    expect(texture.uScale).toBe(1);
  });
});
