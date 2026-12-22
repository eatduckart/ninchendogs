/**
 * Shared vocabulary for food, toys, places, wants and room items. Every list is append-only:
 * saves, packs and tests key on these ids, so never rename or remove one.
 */

export const FOOD_IDS = ['kibble', 'salmon', 'chicken', 'biscuit'] as const;
export type FoodId = (typeof FOOD_IDS)[number];

/** `macaron` is a plush ball shaped like a macaron. */
export const TOY_IDS = ['ball', 'purple-chicken', 'rope', 'macaron'] as const;
export type ToyId = (typeof TOY_IDS)[number];

/** Named places in the home. Beds are numbered, never named after a dog. `sofa` is the couch. */
export const SPOT_IDS = [
  'food-bowl', 'water-bowl', 'rug', 'bed-1', 'bed-2', 'sunbeam', 'window', 'toy-basket', 'sofa',
] as const;
export type SpotId = (typeof SPOT_IDS)[number];

/**
 * Gentle wants, never needs (guardrail 2). Each is shown warmly ("ready for a snack")
 * and only ever reaches a mild level. `tidy` is for washing (January).
 */
export const WANT_IDS = ['snack', 'drink', 'attention', 'play', 'rest', 'tidy'] as const;
export type WantId = (typeof WANT_IDS)[number];

/** Pieces from the shop. The original furniture keeps its spot ids. */
export const ITEM_IDS = ['linen-box', 'book-stack', 'low-shelf', 'striped-runner', 'round-weave'] as const;
export type ItemId = (typeof ITEM_IDS)[number];

export const isFoodId = (v: unknown): v is FoodId => (FOOD_IDS as readonly unknown[]).includes(v);
export const isToyId = (v: unknown): v is ToyId => (TOY_IDS as readonly unknown[]).includes(v);
export const isSpotId = (v: unknown): v is SpotId => (SPOT_IDS as readonly unknown[]).includes(v);
export const isWantId = (v: unknown): v is WantId => (WANT_IDS as readonly unknown[]).includes(v);
export const isItemId = (v: unknown): v is ItemId => (ITEM_IDS as readonly unknown[]).includes(v);
