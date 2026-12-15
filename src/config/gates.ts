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
    gate: 'G2', key: 'home.camera', label: 'Home camera',
    options: [{ id: 'diorama', label: 'Fixed diorama' }, { id: 'close', label: 'Closer, follows the dogs' }],
    provisional: 'diorama',
  },
  {
    // Decided 2026-12-15 (the owner's pick): the dogs show their wants; chips show names only.
    gate: 'G3', key: 'hud.status', label: 'How wants show',
    options: [{ id: 'none', label: 'Nothing on screen; the dogs show it' }],
    provisional: 'none',
    decided: 'none',
  },
  {
    gate: 'G3', key: 'hud.care', label: 'Care controls',
    options: [{ id: 'tray', label: 'Large labelled buttons' }, { id: 'drawer', label: 'One button that opens a tray' }],
    provisional: 'tray',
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
