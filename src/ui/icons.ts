/**
 * Small Lucide pictures that always sit beside words, never instead of them. House rules:
 * no paws, bones or pet clip-art (so no drumstick or ham either), nothing that reads as alarm,
 * and no sky, star or time symbols near a dog (the red-flag checklist, section 8.1).
 */
import type { LucideIcon } from 'lucide-preact';
import { Droplet, Hand, HandHeart, Soup, Volleyball } from 'lucide-preact';

/** Beside the Pet button by each dog's name. */
export const PET_ICON: LucideIcon = HandHeart;

export const CARE_ICONS = {
  food: Soup,
  water: Droplet,
  toy: Volleyball,
  call: Hand,
} as const satisfies Record<string, LucideIcon>;
