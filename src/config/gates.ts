/**
 * Provisional design options waiting on review gates (D7). Gameplay reads gateValue(key):
 * the owner's decided option once recorded here, otherwise the provisional option.
 * In dev mode a per-device override lets the owner flip options on a real phone.
 * For the Dec 24 release, keep the comparisons through the January clean-up.
 */
export interface GateOption {
  readonly id: string;
  readonly label: string;
}

export interface GateSwitch {
  readonly gate: string;
  readonly key: string;
  readonly label: string;
  readonly options: readonly GateOption[];
  /** The default until the gate is decided, including holds for the owner's review. */
  readonly provisional: string;
  /** An option to compare while the ordinary build keeps its current behaviour. */
  readonly recommended?: string;
  readonly decided?: string;
}

/** D32. Keep today's option first. Only an answer in the builder inbox sets decided. */
export const RELEASE_SWITCHES = [
  {
    gate: 'G20', key: 'home.closeUp', label: 'Close-up view',
    options: [
      { id: 'room', label: 'Stay in the room' },
      { id: 'close-up', label: 'Come closer' },
      { id: 'close-up-expressions', label: 'Come closer with new expressions' },
    ],
    provisional: 'room', recommended: 'close-up',
  },
  {
    gate: 'G21', key: 'hud.sceneControls', label: 'Controls in the room',
    options: [
      { id: 'plates', label: 'Solid plates' },
      { id: 'plain', label: 'Plain icons' },
      { id: 'outline', label: 'Outlined icons' },
      { id: 'outline-scrim', label: 'Outlined icons with soft shading behind them' },
    ],
    provisional: 'plates', recommended: 'outline',
    decided: 'outline',
  },
  {
    gate: 'G22', key: 'move.toys', label: 'Toys on the floor',
    options: [
      { id: 'walk-round', label: 'Walk around toys' },
      { id: 'walk-on', label: 'Step over toys' },
    ],
    provisional: 'walk-round', recommended: 'walk-on',
  },
  {
    gate: 'G22', key: 'move.sideBySide', label: 'Walking side by side',
    options: [
      { id: 'today', label: 'Usual space' },
      { id: 'closer', label: 'A little closer' },
    ],
    provisional: 'today', recommended: 'closer',
  },
  {
    gate: 'G22', key: 'rest.beds', label: 'Choosing a bed',
    options: [
      { id: 'favourites', label: 'Favourite spots' },
      { id: 'beds-in-turn', label: 'Beds in turn' },
    ],
    provisional: 'favourites', recommended: 'beds-in-turn',
  },
  {
    gate: 'G23', key: 'care.waterBowl', label: 'Water in the bowl',
    options: [
      { id: 'steady', label: 'Usual drinking pace' },
      { id: 'lively', label: 'More frequent refills' },
    ],
    provisional: 'steady', recommended: 'lively',
  },
  {
    gate: 'G24', key: 'play.dragToss', label: 'Throwing a toy',
    options: [
      { id: 'button', label: 'Use the Toy button' },
      { id: 'drag', label: 'Use the button or drag a toy' },
    ],
    provisional: 'button', recommended: 'drag',
    decided: 'drag',
  },
  {
    gate: 'G24', key: 'play.tossFeel', label: 'How a toy lands',
    options: [
      { id: 'today', label: 'Usual timing' },
      { id: 'steady', label: 'Steadier arc' },
    ],
    provisional: 'today', recommended: 'steady',
  },
  {
    gate: 'G24', key: 'play.fetchPractice', label: 'Fetch practice',
    options: [
      { id: 'today', label: 'Usual play' },
      { id: 'practice', label: 'Learn through play' },
    ],
    provisional: 'today', recommended: 'practice',
  },
  {
    gate: 'G25', key: 'care.foodLook', label: 'Food in the bowl',
    options: [
      { id: 'heap', label: 'A small heap' },
      { id: 'pieces', label: 'Individual pieces' },
    ],
    provisional: 'heap', recommended: 'pieces',
    decided: 'pieces',
  },
  {
    gate: 'G25', key: 'care.pour', label: 'Serving food',
    options: [
      { id: 'instant', label: 'Serve at once' },
      { id: 'pour', label: 'Pour into the bowl' },
    ],
    provisional: 'instant', recommended: 'pour',
    decided: 'pour',
  },
  {
    gate: 'G26', key: 'home.outside', label: 'Garden view',
    options: [
      { id: 'painted', label: 'Painted garden' },
      { id: 'pocket-park', label: 'Pocket park' },
      { id: 'cottage-garden', label: 'Cottage garden' },
      { id: 'courtyard', label: 'Quiet courtyard' },
    ],
    provisional: 'painted', recommended: 'pocket-park',
    decided: 'pocket-park',
  },
  {
    gate: 'G26', key: 'home.outsideLife', label: 'Garden visitors',
    options: [
      { id: 'still', label: 'Still garden' },
      { id: 'bird', label: 'A visiting bird' },
    ],
    provisional: 'still', recommended: 'bird',
  },
  {
    gate: 'G26', key: 'home.daylight', label: 'Light in the room',
    options: [
      { id: 'daytime', label: 'Daytime' },
      { id: 'local-clock', label: 'Follow local time' },
      { id: 'local-clock-lamps', label: 'Follow local time, with side lamps' },
    ],
    provisional: 'daytime', recommended: 'local-clock',
    decided: 'local-clock',
  },
  {
    gate: 'G14', key: 'economy.wallet', label: 'Wallet',
    options: [
      { id: 'off', label: 'Off' },
      { id: 'on', label: 'On' },
    ],
    provisional: 'off', recommended: 'on',
  },
  {
    gate: 'G14', key: 'economy.shop', label: 'Shop',
    options: [
      { id: 'off', label: 'Off' },
      { id: 'on', label: 'On' },
    ],
    provisional: 'off', recommended: 'on',
  },
  {
    gate: 'G15', key: 'home.room', label: 'Room size',
    options: [
      { id: 'today', label: 'Usual room' },
      { id: 'wider', label: 'Wider room' },
    ],
    provisional: 'today', recommended: 'wider',
  },
  {
    gate: 'G15', key: 'home.arrange', label: 'Arranging the room',
    options: [
      { id: 'off', label: 'Off' },
      { id: 'on', label: 'On' },
    ],
    provisional: 'off', recommended: 'on',
  },
  {
    gate: 'G29', key: 'captions.variety', label: 'Caption wording',
    options: [
      { id: 'today', label: 'Current wording' },
      { id: 'varied', label: 'More varied wording' },
    ],
    provisional: 'today', recommended: 'varied',
  },
  {
    gate: 'G30', key: 'home.roomWag', label: 'After a long stroke',
    options: [
      { id: 'today', label: 'Usual response' },
      { id: 'wag', label: 'A small wag' },
    ],
    provisional: 'today', recommended: 'wag',
  },
] as const satisfies readonly GateSwitch[];

/** A view and its worlds share these choices. A missing choice keeps today's play. */
export type GameFeatures = {
  readonly [S in (typeof RELEASE_SWITCHES)[number] as S['key']]?: S['options'][number]['id'];
};

/** Both local-time choices use the same clock and Keep daytime preference. */
export function usesLocalClock(choice: GameFeatures['home.daylight']): boolean {
  return choice === 'local-clock' || choice === 'local-clock-lamps';
}

export const GATE_SWITCHES: readonly GateSwitch[] = [
  {
    // G1 is decided, but how the build reads two of the owner's words waits on the owner's
    // confirmation (the portrayal contract, 4.1): the shy look at something new, and mischief while teasing
    // with a toy or skipping off in play. Until then those moments read with the moods approved
    // before G1 (curious about something new, playful in play) and nothing makes a dog shy.
    gate: 'G1', key: 'dogs.newMoods', label: 'Shy and mischievous moments',
    options: [
      { id: 'held', label: 'Held: something new reads as curious, teasing play as playful' },
      { id: 'proposed', label: 'Proposed: a brief shy look at something new, mischievous while teasing' },
    ],
    provisional: 'held',
  },
  {
    // G1: the lines for the paws-up greeting, lap rest, play-flee and the touching nap wait on the
    // owner's read of the copy (docs/DECISIONS.md, G1). Until then those moments pass without a line.
    gate: 'G1', key: 'captions.newHabits', label: 'New habit lines',
    options: [
      { id: 'held', label: 'Held: no line yet for the paws-up greeting, lap rest, play-flee or touching nap' },
      { id: 'shown', label: 'Shown: a line for each of those moments' },
    ],
    provisional: 'held',
  },
  {
    // Decided 2026-12-17 (the owner's pick): Follow, which gently keeps every dog in view and,
    // with reduced motion on, holds one still framing of the whole floor. Wide and Close are gone.
    gate: 'G2', key: 'home.camera', label: 'Home camera',
    options: [{ id: 'follow', label: 'Follow: gently keeps every dog in view' }],
    provisional: 'follow',
    decided: 'follow',
  },
  {
    // The G2 follow-up (2026-12-18): the follow view shows little open floor, so about one toss in
    // four to five found no clear spot. Widen: while the player chooses a toy and while it flies,
    // the camera eases out to the whole floor at its calm pace, the toss is judged in that view
    // (waiting a moment for the camera if it is still on its way), and the follow resumes once the
    // toy is down. Stay: the camera holds the follow view it has as the toy is tossed.
    // Decided 2026-12-19 (the owner's pick): Widen. Stay is kept on purpose: the review page told
    // the owner they could flip between the two later in dev mode, under Gates.
    gate: 'G2', key: 'home.tossView', label: 'View while a toy is tossed',
    options: [
      { id: 'widen', label: 'Widen: the camera eases out to the whole floor for a toss' },
      { id: 'stay', label: 'Stay: the camera holds the follow view it has' },
      { id: 'nearer', label: 'Nearer view (same as Widen for now)' },
    ],
    provisional: 'widen',
    decided: 'widen',
  },
  {
    // Decided 2026-12-15 (the owner's pick): nothing on screen; the dogs show what they would
    // like through how they behave, with an occasional soft caption. Changed 2026-12-17 at the
    // owner's word: a tap on a dog opens nothing either; the dog notices the player in the world.
    gate: 'G3', key: 'hud.status', label: 'How wants show',
    options: [{ id: 'none', label: 'Nothing on screen; the dogs show it' }],
    provisional: 'none',
    decided: 'none',
  },
  {
    // Decided 2026-12-15 (the owner's pick): one Care button opening Food, Water, Toy and Call.
    gate: 'G3', key: 'hud.care', label: 'Care controls',
    options: [{ id: 'drawer', label: 'One Care button that opens Food, Water, Toy and Call' }],
    provisional: 'drawer',
    decided: 'drawer',
  },
  {
    gate: 'G4', key: 'care.boost', label: 'What good care gives',
    options: [{ id: 'attentive', label: 'A brighter look' }],
    provisional: 'attentive',
    decided: 'attentive',
  },
  {
    gate: 'G4', key: 'care.waterRefill', label: 'Fresh water in a full bowl',
    options: [{ id: 'glance-caption', label: 'A glance and a caption' }],
    provisional: 'glance-caption',
    decided: 'glance-caption',
  },
  ...RELEASE_SWITCHES,
];

const OVERRIDE_KEY = 'ninchendogs.gates.v1';

function readOverrides(): Record<string, string> {
  try {
    const text = typeof localStorage === 'undefined' ? null : localStorage.getItem(OVERRIDE_KEY);
    const parsed: unknown = text ? JSON.parse(text) : {};
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Whether this device has ever stored a choice. Going back to today counts: it leaves an empty list. Unreadable storage counts too. */
export function gatesEverChosen(): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(OVERRIDE_KEY) !== null;
  } catch {
    return true;
  }
}

/** The option in force for a gate switch. Overrides apply only when devMode is true. */
export function gateValue(key: string, devMode: boolean): string {
  const sw = GATE_SWITCHES.find((g) => g.key === key);
  if (!sw) throw new Error(`Unknown gate switch: ${key}`);
  if (devMode) {
    const override = readOverrides()[key];
    if (override && sw.options.some((o) => o.id === override)) return override;
  }
  return sw.decided ?? sw.provisional;
}

export function setGateOverride(key: string, option: string | null): void {
  try {
    const all = readOverrides();
    if (option === null) delete all[key];
    else all[key] = option;
    localStorage.setItem(OVERRIDE_KEY, JSON.stringify(all));
  } catch {
    // Storage unavailable: the override simply does not persist.
  }
}
