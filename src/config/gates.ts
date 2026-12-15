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
    // Open: three framings built side by side so the owner can compare them on a phone. Follow is
    // the one used until G2 is decided, because it is the only near framing that keeps both dogs
    // in view wherever they go; close is fixed, so on a portrait phone it cuts the room's sides
    // (the sofa's seat, the beds, a dog walking by the walls) and is there to compare.
    gate: 'G2', key: 'home.camera', label: 'Home camera',
    options: [
      { id: 'wide', label: 'Wide: the whole room, fixed' },
      { id: 'close', label: 'Close: nearer and lower, fixed; on a phone the sides of the room are cut' },
      { id: 'follow', label: 'Follow: gently keeps every dog in view' },
    ],
    provisional: 'follow',
  },
  {
    // Decided 2026-12-15 (the owner's pick): nothing on screen; the dogs show what they would
    // like through how they behave, with an occasional soft caption, and a tap opens a dog's card.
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
