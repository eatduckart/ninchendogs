/**
 * An on-device look at a loaded pack, for whoever is adding a dog: is it complete, and does
 * it keep the gentle rules? Every rule comes from the pack contract in src/dogs/types.ts;
 * CI's contract test stays the gate, this is the quick view in the Dog lab.
 */
import {
  ACTION_IDS,
  BANNED_TAGS,
  MOOD_IDS,
  PHONE_BUDGET,
  REQUIRED_ACTIONS,
  resolveAction,
  type ContentTag,
  type DogPack,
} from '../dogs/types';

export interface PackCheck {
  readonly label: string;
  readonly ok: boolean;
  readonly detail: string;
}

/** Tails are never tucked (src/dogs/types.ts MoodPose). */
const TAIL_FLOOR = -0.5;

const isBanned = (tag: ContentTag): boolean => (BANNED_TAGS as readonly string[]).includes(tag);

export function packChecks(pack: DogPack): readonly PackCheck[] {
  const missing = REQUIRED_ACTIONS.filter((action) => !pack.actions[action]);
  const banned = ACTION_IDS.flatMap((action) =>
    (pack.actions[action]?.tags ?? []).filter(isBanned).map((tag) => `${action} (${tag})`),
  );
  const fallbacks = ACTION_IDS.filter((action) => !pack.actions[action]);
  const moodsMissing = MOOD_IDS.filter((mood) => !pack.moods[mood]);
  const posesOff = MOOD_IDS.filter((mood) => {
    const pose = pack.moods[mood];
    if (!pose) return false;
    const tucked = pose.tailHeight !== undefined && pose.tailHeight < TAIL_FLOOR;
    const lidsClosed = (pose.lidClose ?? 0) > 0 && mood !== 'sleepy';
    return tucked || lidsClosed;
  });
  const outfitIds = pack.outfits.map((o) => o.id);
  const outfitKnown = pack.defaultOutfit === 'seasonal' || pack.defaultOutfit === 'none' || outfitIds.includes(pack.defaultOutfit);
  const traitsOff = Object.entries(pack.personality).filter(([, v]) => !(v >= 0 && v <= 1)).map(([trait]) => trait);
  const blinks = (pack.morphs.blink ?? []).length > 0;
  const budget = pack.model.budgetAllowance ?? PHONE_BUDGET;
  const withinBudget = pack.model.bytes <= budget.bytes && pack.model.triangles <= budget.triangles;

  return [
    {
      label: 'Required actions',
      ok: missing.length === 0,
      detail: missing.length === 0 ? `all ${REQUIRED_ACTIONS.length} bound` : `still to bind: ${missing.join(', ')}`,
    },
    {
      label: 'Fallbacks',
      ok: true,
      detail:
        fallbacks.length === 0
          ? 'every action has its own clip'
          : `${fallbacks.length} borrow a clip: ${fallbacks.map((action) => `${action} → ${resolveAction(pack, action)}`).join(', ')}`,
    },
    {
      label: 'Content tags',
      ok: banned.length === 0,
      detail: banned.length === 0 ? 'every binding is gentle' : `not allowed: ${banned.join(', ')}`,
    },
    {
      label: 'Moods',
      ok: moodsMissing.length === 0,
      detail: moodsMissing.length === 0 ? `all ${MOOD_IDS.length} have a pose` : `still to pose: ${moodsMissing.join(', ')}`,
    },
    {
      label: 'Mood poses',
      ok: posesOff.length === 0,
      detail:
        posesOff.length === 0
          ? 'tails stay up, lids close only when sleepy'
          : `to soften: ${posesOff.join(', ')}`,
    },
    {
      label: 'Default outfit',
      ok: outfitKnown,
      detail: outfitKnown ? pack.defaultOutfit : `${pack.defaultOutfit} is not one of this pack's outfits`,
    },
    {
      label: 'Signs of life',
      ok: blinks,
      detail: !blinks
        ? 'still to name a blink shape'
        : `blinks; breathes through ${pack.morphs.breath ? 'its breath shape' : 'its chest bone'}`,
    },
    {
      label: 'Phone budget',
      ok: withinBudget,
      detail: `${(pack.model.bytes / 1048576).toFixed(2)} MB and ${pack.model.triangles} triangles, against `
        + `${(budget.bytes / 1048576).toFixed(2)} MB and ${budget.triangles}${pack.model.budgetAllowance ? ' (a recorded allowance)' : ''}`,
    },
    {
      label: 'Personality',
      ok: traitsOff.length === 0,
      detail: traitsOff.length === 0 ? 'every trait is within 0 to 1' : `outside 0 to 1: ${traitsOff.join(', ')}`,
    },
  ];
}
