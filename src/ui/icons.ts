/**
 * Small Lucide pictures with labels. Only controls on the room can use icons alone (G21).
 * No paws, bones or pet clip-art (so no drumstick or ham either), nothing that reads as alarm,
 * and no sky, star or time symbols near a dog (the red-flag checklist, section 8.1).
 */
import type { LucideIcon } from 'lucide-preact';
import { Armchair, ChevronLeft, Droplet, Hand, HandHeart, HandHelping, Package, RotateCw, ShoppingBag, Soup, Volleyball } from 'lucide-preact';
import { h } from 'preact';

/** Beside the focus-only Pet button for each dog. */
export const PET_ICON: LucideIcon = HandHeart;

/** On the Care button and beside its first-run hint for the scene icon options. */
export const CARE_OPEN_ICON: LucideIcon = props =>
  h(HandHelping, props,
    // Only the paper layer has a fill. Close the palm between the two open curves there.
    h('path', { stroke: 'none', d: 'M3 14 11 11 15 11 14 13 7 18Z' }),
  );

/** Inside the Care drawer; Call also sits beside the focus-only Call button for each dog. */
export const CARE_ICONS = {
  food: Soup,
  water: Droplet,
  toy: Volleyball,
  call: Hand,
  shop: ShoppingBag,
} as const satisfies Record<string, LucideIcon>;

/** Arranging the room: its entry in the Care drawer, then the steps in its tray. */
export const ARRANGE_ICONS = {
  open: Armchair,
  back: ChevronLeft,
  turn: RotateCw,
  putAway: Package,
} as const satisfies Record<string, LucideIcon>;
