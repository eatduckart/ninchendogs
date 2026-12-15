/**
 * The roster: the only place that lists dogs. Systems take packs from here and never ask which
 * dog they hold.
 *
 * Adding a dog:
 *   1. assets-source/dogs/<id>/ with its source GLB and recipe.json (listed in SOURCES.json);
 *   2. `npm run assets:dogs -- <id>` writes public/dogs/<id>/model.glb and
 *      src/dogs/<id>/model.generated.json;
 *   3. src/dogs/<id>/pack.ts exporting `pack: DogPack`;
 *   4. import it below and add it to DOG_PACKS. `npm run check:packs` then checks it against
 *      its model, the gentle content rules and the phone budget, and builds it in the engine.
 */
import { pack as loki } from './loki/pack';
import { pack as remy } from './remy/pack';
import { pack as testPip } from './test-pip/pack';
import type { DogId, DogPack } from './types';

/** Every dog players meet, in roster order (the order chips and settings list them). */
export const DOG_PACKS: readonly DogPack[] = Object.freeze([remy, loki]);

/** Developer-only dogs, never shown outside dev mode. */
const DEV_ONLY_PACKS: readonly DogPack[] = Object.freeze([testPip]);

/** The roster plus developer-only test dogs. Use only when dev mode is on. */
export function devPacks(): readonly DogPack[] {
  return [...DOG_PACKS, ...DEV_ONLY_PACKS];
}

export function packById(id: DogId, packs: readonly DogPack[] = DOG_PACKS): DogPack | undefined {
  return packs.find((pack) => pack.id === id);
}

/**
 * Who is home this session, in roster order. Unknown ids (a dog no longer listed, a dev-only
 * dog outside dev mode) are ignored, and a choice that leaves nobody falls back to everyone,
 * so the home is never empty.
 */
export function rosterFor(whoIsHome: 'all' | readonly DogId[], packs: readonly DogPack[] = DOG_PACKS): readonly DogPack[] {
  if (whoIsHome === 'all') return packs;
  const chosen = packs.filter((pack) => whoIsHome.includes(pack.id));
  return chosen.length > 0 ? chosen : packs;
}
