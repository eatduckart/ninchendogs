/**
 * Gate switches: flip provisional design options on this device (D7). Gameplay reads
 * gateValue() as it boots, so a change applies on the next load. Beside the home camera (G2), a
 * line reads how tall each dog stands on screen right now.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { GATE_SWITCHES, gateValue, setGateOverride, type GateSwitch } from '../../config/gates';
import type { DogFraming } from '../../engine/types';
import { note } from '../log';
import { RELEASE_SET } from '../releaseSet';
import { changedGates } from '../state';
import type { DevHooks } from '../types';
import { Note, Section, Status } from '../ui';

/** The switch the on-screen size line sits beside. */
const FRAMING_KEY = 'home.camera';
/** How often the on-screen size line is measured (it poses every dog's mesh on the CPU). */
const FRAMING_READ_MS = 1000;

/** How tall each dog at home stands on screen now, in CSS px; also carried as data for captures. */
function FramingReadout({ hooks }: { readonly hooks: DevHooks }) {
  const [rows, setRows] = useState<readonly DogFraming[]>([]);
  useEffect(() => {
    const read = (): void => setRows(hooks.view()?.debug.framing() ?? []);
    read();
    const id = setInterval(read, FRAMING_READ_MS);
    return () => clearInterval(id);
  }, [hooks]);
  if (rows.length === 0) return null;
  const nameOf = (id: string): string => hooks.packs().find((pack) => pack.id === id)?.name ?? id;
  return (
    <p class="dev-note" data-testid="dev-dog-framing" data-framing={JSON.stringify(rows)}>
      On screen now: {rows.map((row) => `${nameOf(row.dog)} about ${Math.round(row.heightPx)} px tall`).join(', ')}.
    </p>
  );
}

/** The option used without an override, including any hold for review. */
const defaultOption = (sw: GateSwitch): string => sw.decided ?? sw.provisional;

type Choices = Readonly<Partial<Record<string, string>>>;

/** Whether every switch reads as it would with these choices alone, whatever is stored. */
const deviceMatches = (choices: Choices): boolean =>
  GATE_SWITCHES.every((sw) => gateValue(sw.key, true) === (choices[sw.key] ?? defaultOption(sw)));

/** Today's game, the January set, or anything else. */
export function stateOfDevice(): 'today' | 'set' | 'mix' {
  if (deviceMatches({})) return 'today';
  return deviceMatches(RELEASE_SET) ? 'set' : 'mix';
}

/** Once every part of the set is decided, both buttons lead to the same game. */
const setIsToday = (): boolean => GATE_SWITCHES.every((sw) => {
  const part = (RELEASE_SET as Choices)[sw.key];
  return part === undefined || part === defaultOption(sw);
});

/** What the tab says while a tap of the two buttons is worked on. */
const TAP_TEXT = {
  refused: 'This device could not keep that change, so the game was not reloaded.',
  waiting: 'Waiting for the save. Then the game reloads.',
  write: 'The choice is kept, but the latest change is not on this device yet. A reload now would leave it out. This line changes once it is there.',
  visit: 'The choice is kept. This visit is not being saved on this device, so a reload would leave its latest changes out. Save a copy, in Settings, keeps them.',
  saved: 'The latest change is on this device now. Tap Reload now to apply the choice.',
} as const;

const STATE_TEXT = {
  today: "This device is set to today's game.",
  set: 'This device is set to the January set.',
  mix: "This device is set to a mix: neither today's game nor the January set.",
} as const;

/** Clears every override, then stores these choices. */
function storeChoices(choices: Choices): void {
  for (const sw of GATE_SWITCHES) setGateOverride(sw.key, null);
  for (const sw of GATE_SWITCHES) {
    const option = choices[sw.key];
    if (option && option !== defaultOption(sw)) setGateOverride(sw.key, option);
  }
}

/**
 * Moves the device to exactly these choices. setGateOverride stays quiet when storage refuses a
 * write, so the switches are read back: false means the device did not keep them all, and the
 * earlier choices are put back.
 */
export function applyChoices(choices: Choices): boolean {
  const before = Object.fromEntries(GATE_SWITCHES.map((sw) => [sw.key, gateValue(sw.key, true)]));
  storeChoices(choices);
  if (deviceMatches(choices)) return true;
  storeChoices(before);
  return false;
}

export function GatesTab({ hooks }: { readonly hooks?: DevHooks }) {
  // Overrides live in localStorage, so a counter re-reads them after each change.
  const [, setVersion] = useState(0);
  const [tap, setTap] = useState<'refused' | 'waiting' | 'unsaved' | null>(null);
  /** Counts the taps and choices, so only the latest one can reload the game. */
  const latest = useRef(0);

  const choose = (sw: GateSwitch, option: string | null): void => {
    const chosen = option ?? defaultOption(sw);
    // Choosing the default clears the override instead of storing a copy of it.
    setGateOverride(sw.key, chosen === defaultOption(sw) ? null : chosen);
    changedGates.value = new Set([...changedGates.value, sw.key]);
    note(`Gate ${sw.key} set to ${chosen} (dev panel; applies on reload)`);
    latest.current += 1;
    setTap(null);
    setVersion((v) => v + 1);
  };

  /** Moves the whole device to these choices and reloads, or says calmly that it could not. */
  const chooseAll = (choices: Choices, name: string): void => {
    const before = GATE_SWITCHES.map((sw) => gateValue(sw.key, true));
    const kept = applyChoices(choices);
    const changed = GATE_SWITCHES.filter((sw, i) => gateValue(sw.key, true) !== before[i]);
    changedGates.value = new Set([...changedGates.value, ...changed.map((sw) => sw.key)]);
    note(kept ? `Gates set to ${name} (dev panel)` : `Gates not set to ${name}: this device did not keep the change`);
    const turn = latest.current += 1;
    setTap(kept ? 'waiting' : 'refused');
    setVersion((v) => v + 1);
    if (!kept) return;
    // The second before a tap can still be on its way to the device.
    void (hooks?.saveKept() ?? Promise.resolve(true)).then((saved) => {
      if (turn !== latest.current) return;
      note(saved ? 'Reloading for the choices in Gates' : 'The game was not reloaded: the latest change to the save is not on this device');
      if (saved) location.reload();
      else setTap('unsaved');
    });
  };

  const overridden = GATE_SWITCHES.filter((sw) => gateValue(sw.key, true) !== defaultOption(sw));

  return (
    <>
      <Section title="January set">
        <Note>The shop with its wallet, arranging the room, the wider room, and coming closer to a dog, all at once.</Note>
        {setIsToday() && (
          <Note>All of it is part of today's game now. To see the home without the shop, the usual room, or petting in the room, choose Off, Usual room or Stay in the room below.</Note>
        )}
        <p class="dev-note" data-testid="dev-release-state">
          {STATE_TEXT[stateOfDevice()]}
          {hooks && !hooks.playsChoices() && ' The game on screen plays other choices until it is reloaded.'}
        </p>
        <Status text={tap === null ? '' : TAP_TEXT[tap === 'unsaved' ? hooks?.saveWaits() ?? 'saved' : tap]} />
        <div class="dev-actions">
          <button type="button" class="dev-btn" onClick={() => chooseAll(RELEASE_SET, 'the January set')}>
            Try the January set
          </button>
          <button type="button" class="dev-btn" onClick={() => chooseAll({}, "today's game")}>
            Back to today
          </button>
        </div>
        <Note>
          Each button clears every choice below, then the game reloads by itself to apply it. What you have earned,
          bought and placed is in your save. Back to today keeps all of it{setIsToday() ? '' : ', and the set shows it again'}. The sandbox is not kept: a reload always starts
          without it.
        </Note>
      </Section>
      <Section title="Gate switches">
        <Note>
          Changes apply on reload, on this device only, and only while dev mode is on.
        </Note>
        <div class="dev-actions">
          <button type="button" class="dev-btn" onClick={() => location.reload()}>
            Reload now
          </button>
          <button
            type="button"
            class="dev-btn"
            disabled={overridden.length === 0}
            onClick={() => overridden.forEach((sw) => choose(sw, null))}
          >
            Use every default
          </button>
        </div>
      </Section>
      {GATE_SWITCHES.map((sw) => {
        const current = gateValue(sw.key, true);
        const marked = sw.decided ?? sw.recommended ?? sw.provisional;
        return (
          <fieldset class="dev-fieldset" key={sw.key}>
            <legend class="dev-h">
              {sw.gate}: {sw.label}
            </legend>
            {sw.options.map((option) => (
              <label class="dev-check" key={option.id}>
                <input
                  type="radio"
                  name={`dev-gate-${sw.key}`}
                  value={option.id}
                  checked={current === option.id}
                  onChange={() => choose(sw, option.id)}
                />
                <span>
                  {option.label}
                  {option.id === marked ? (sw.decided ? ' (decided)' : ' (recommended)') : ''}
                </span>
              </label>
            ))}
            <p class="dev-note">
              Key {sw.key}
              {changedGates.value.has(sw.key) ? '. Changed: reload to apply.' : '.'}
            </p>
            {sw.key === FRAMING_KEY && hooks && <FramingReadout hooks={hooks} />}
          </fieldset>
        );
      })}
    </>
  );
}
