/**
 * Provisional design options waiting on review gates (D7). Gameplay reads gateValue(key):
 * the owner's decided option once recorded here, otherwise the recommended provisional
 * option. In dev mode a per-device override lets the owner flip options on a real phone.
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
  /** The recommended option, used until the gate is decided. */
  readonly provisional: string;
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
    // Open: three framings built side by side so the owner can compare them on a phone. Wide, the
    // gate's recommended fixed diorama, is the one used until G2 is decided; follow moves gently
    // to keep every dog in view at a nearer framing; close is fixed, so on a portrait phone it cuts
    // the room's sides (the sofa's seat, the beds, a dog walking by the walls) and is there to compare.
    gate: 'G2', key: 'home.camera', label: 'Home camera',
    options: [
      { id: 'wide', label: 'Wide: the whole room, fixed' },
      { id: 'close', label: 'Close: nearer and lower, fixed; on a phone the sides of the room are cut' },
      { id: 'follow', label: 'Follow: gently keeps every dog in view' },
    ],
    provisional: 'wide',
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
    // Open (G8, expressions): the frame audits found faces drawn pitched below level from the high home
    // camera, so the brow covered the eyes, and a begging dog's head held at the edge of its turn. Level,
    // recommended: the face is lifted toward the line to the camera in head-up clips (riding on the clip's
    // own motion), it reaches up to 24 degrees to meet the player, and a lying dog looking at something
    // lifts its head to level. Before: the gaze as it was, to compare on a phone. Applies on reload.
    gate: 'G8', key: 'dogs.faceLevel', label: 'How the dogs carry their faces',
    options: [
      { id: 'level', label: 'Level: faces kept up where the eyes can be seen' },
      { id: 'before', label: 'Before: the gaze as it was' },
    ],
    provisional: 'level',
  },
  {
    gate: 'G4', key: 'care.boost', label: 'What good care gives',
    options: [{ id: 'attentive', label: 'A visible "attentive" boost' }, { id: 'none', label: 'Nothing extra' }],
    provisional: 'attentive',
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
