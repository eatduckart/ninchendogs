/**
 * Gate switches: flip provisional design options on this device (D7). Gameplay reads
 * gateValue() as it boots, so a change applies on the next load.
 */
import { useState } from 'preact/hooks';
import { GATE_SWITCHES, gateValue, setGateOverride, type GateSwitch } from '../../config/gates';
import { note } from '../log';
import { changedGates } from '../state';
import { Note, Section } from '../ui';

/** The option the game uses with no override: the decided one, else the recommended one. */
const defaultOption = (sw: GateSwitch): string => sw.decided ?? sw.provisional;

export function GatesTab() {
  // Overrides live in localStorage, so a counter re-reads them after each change.
  const [, setVersion] = useState(0);

  const choose = (sw: GateSwitch, option: string | null): void => {
    // Choosing the default clears the override instead of storing a copy of it.
    setGateOverride(sw.key, option === null || option === defaultOption(sw) ? null : option);
    changedGates.value = new Set([...changedGates.value, sw.key]);
    note(`Gate ${sw.key} set to ${option ?? defaultOption(sw)} (dev panel; applies on reload)`);
    setVersion((v) => v + 1);
  };

  const overridden = GATE_SWITCHES.filter((sw) => gateValue(sw.key, true) !== defaultOption(sw));

  return (
    <>
      <Section title="Gate switches">
        <Note>Changes apply on reload, on this device only, and only while dev mode is on.</Note>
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
        const fallback = defaultOption(sw);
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
                  {option.id === fallback ? (sw.decided ? ' (decided)' : ' (recommended)') : ''}
                </span>
              </label>
            ))}
            <p class="dev-note">
              Key {sw.key}
              {changedGates.value.has(sw.key) ? '. Changed: reload to apply.' : '.'}
            </p>
          </fieldset>
        );
      })}
    </>
  );
}
