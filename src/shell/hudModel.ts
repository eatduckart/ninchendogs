/**
 * Builds the HudModel the UI renders from the simulation and the save. Pure, and careful to
 * hand back the very same objects when nothing a player could see has changed, so the HUD does
 * not re-render with every frame.
 */
import type { DogId, DogPack, OutfitChoice } from '../dogs/types';
import { ITEM_IDS, TOY_IDS, type ToyId } from '../game/ids';
import { noticeableWant } from '../sim/wants';
import type { World } from '../sim/types';
import type { DogChip, HudModel } from '../ui/types';

/** Attentive is shown as a mark past a threshold; finer steps than this are invisible. */
const ATTENTIVE_STEP = 0.05;

export const BOOTING_HUD: HudModel = { phase: 'booting', progress: 0, dogs: [], pendingToys: [], roster: [], closeUp: null, waterLevel: null, caption: null, careMoments: 0 };

const quantise = (value: number): number => Math.round(value / ATTENTIVE_STEP) * ATTENTIVE_STEP;

/**
 * One chip per dog at home, in roster order. The home screen shows none of it (G3); the mood and
 * want reach only the screen-reader description of each dog's focus-only Pet button.
 */
export function chipsFor(
  world: World,
  packs: ReadonlyMap<DogId, DogPack>,
  outfitOf: (pack: DogPack) => OutfitChoice,
): DogChip[] {
  return world.order.flatMap((id) => {
    const dog = world.dogs[id];
    const pack = packs.get(id);
    if (!dog || !pack) return [];
    return [{
      id,
      name: pack.name,
      mark: pack.mark?.url ?? null,
      mood: dog.mood,
      want: noticeableWant(dog),
      attentive: quantise(dog.attentive),
      outfit: outfitOf(pack),
      outfits: pack.outfits,
      holding: dog.holding,
    }];
  });
}

/** Choices still waiting for the camera, the next sim step or a clear spot, in picker order. */
export function pendingToysFor(world: Pick<World, 'toys'>, pending: (toy: ToyId) => boolean): ToyId[] {
  return TOY_IDS.filter((toy) => !world.toys[toy]?.heldBy && (pending(toy) || !!world.toys[toy]?.asked));
}

function sameChip(a: DogChip, b: DogChip): boolean {
  return a.id === b.id && a.name === b.name && a.mark === b.mark && a.mood === b.mood && a.want === b.want
    && a.attentive === b.attentive && a.outfit === b.outfit && a.outfits === b.outfits
    && (a.holding ?? null) === (b.holding ?? null);
}

export function sameChips(a: readonly DogChip[], b: readonly DogChip[]): boolean {
  return a.length === b.length && a.every((chip, i) => sameChip(chip, b[i]));
}

/** `hud` with `patch` applied, or `hud` itself when the patch changes nothing visible. */
export function patchHud(hud: HudModel, patch: Partial<HudModel>): HudModel {
  const dogs = patch.dogs && !sameChips(patch.dogs, hud.dogs) ? patch.dogs : hud.dogs;
  const roster = patch.roster && !sameRoster(patch.roster, hud.roster) ? patch.roster : hud.roster;
  const pendingToys = patch.pendingToys && (patch.pendingToys.length !== hud.pendingToys?.length
    || patch.pendingToys.some((toy, i) => toy !== hud.pendingToys?.[i])) ? patch.pendingToys : hud.pendingToys;
  const next: HudModel = {
    phase: patch.phase ?? hud.phase,
    features: patch.features ?? hud.features,
    shop: patch.shop === undefined || sameShop(patch.shop, hud.shop) ? hud.shop : patch.shop,
    // Absent reads as false, and an absent view as none.
    canArrange: patch.canArrange === undefined || patch.canArrange === (hud.canArrange ?? false) ? hud.canArrange : patch.canArrange,
    arranging: patch.arranging === undefined || sameArranging(patch.arranging, hud.arranging) ? hud.arranging : patch.arranging,
    closeUp: patch.closeUp === undefined ? hud.closeUp : patch.closeUp,
    waterLevel: patch.waterLevel === undefined ? hud.waterLevel : patch.waterLevel,
    progress: patch.progress ?? hud.progress,
    caption: patch.caption === undefined ? hud.caption : patch.caption,
    dogs,
    pendingToys,
    tossViewActive: patch.tossViewActive ?? hud.tossViewActive,
    roster,
    careMoments: patch.careMoments ?? hud.careMoments,
  };
  const same = next.phase === hud.phase && next.progress === hud.progress && next.caption === hud.caption
    && next.features === hud.features && next.shop === hud.shop
    && next.canArrange === hud.canArrange && next.arranging === hud.arranging
    && next.closeUp === hud.closeUp && next.waterLevel === hud.waterLevel
    && next.dogs === hud.dogs && next.roster === hud.roster && next.careMoments === hud.careMoments
    && next.pendingToys === hud.pendingToys && next.tossViewActive === hud.tossViewActive;
  return same ? hud : next;
}

function sameShop(a: HudModel['shop'], b: HudModel['shop']): boolean {
  return a === b || (!!a && !!b && a.visit === b.visit && a.balance === b.balance
    && ITEM_IDS.every((id) => a.owned[id] === b.owned[id]));
}

/** Plain data in a fixed order, so equal text is an equal view. */
function sameArranging(a: HudModel['arranging'], b: HudModel['arranging']): boolean {
  return (a ?? null) === (b ?? null) || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));
}

function sameRoster(a: HudModel['roster'], b: HudModel['roster']): boolean {
  return a.length === b.length && a.every((dog, i) => dog.id === b[i].id && dog.name === b[i].name && dog.mark === b[i].mark);
}
