/**
 * Small Lucide pictures that always sit beside words, never instead of them. House rules:
 * no paws, bones or pet clip-art (so no drumstick or ham either), nothing that reads as alarm,
 * and no sky, star or time symbols near a dog (the red-flag checklist, section 8.1).
 */
import type { LucideIcon } from 'lucide-preact';
import { Droplet, Hand, HandHeart, HandHelping, Soup, Volleyball } from 'lucide-preact';

/** Beside the focus-only Pet button for each dog. */
export const PET_ICON: LucideIcon = HandHeart;

/** Beside the one Care button at the bottom of the home. */
export const CARE_OPEN_ICON: LucideIcon = HandHelping;

/** Inside the Care drawer; Call also sits beside the focus-only Call button for each dog. */
export const CARE_ICONS = {
  food: Soup,
  water: Droplet,
  toy: Volleyball,
  call: Hand,
} as const satisfies Record<string, LucideIcon>;
