/**
 * Provisional design options waiting on review gates (D7). Gameplay reads gateValue(key):
 * the owner's decided option once recorded here, otherwise the provisional option.
 * In dev mode a per-device override lets the owner flip options on a real phone.
 * When a gate is decided, set `decided` and remove options that will never ship.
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
    options: [{ id: 'attentive', label: 'A visible "attentive" boost' }, { id: 'none', label: 'Nothing extra' }],
    provisional: 'attentive',
  },
  {
    // Both the line and the glance wait for the owner's review (portrayal contract, section 11).
    gate: 'G4', key: 'care.waterRefill', label: 'Fresh water in a full bowl',
    options: [
      { id: 'held', label: 'Water sound only (current)' },
      { id: 'caption', label: 'Sound and a short caption' },
      { id: 'glance-caption', label: 'Sound, a caption and a glance when the bowl is in view' },
    ],
    provisional: 'held',
    recommended: 'glance-caption',
  },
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
