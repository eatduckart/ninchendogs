/**
 * Gate switches: flip provisional design options on this device (D7). Gameplay reads
 * gateValue() as it boots, so a change applies on the next load. The home camera (G2) also
 * changes at once when the home is on screen, so its framings can be compared side by side, and
 * a line beside it reads how tall each dog stands on screen right now.
 */
import { useEffect, useState } from 'preact/hooks';
import { GATE_SWITCHES, gateValue, setGateOverride, type GateSwitch } from '../../config/gates';
import { cameraModeFrom, type DogFraming } from '../../engine/types';
import { note } from '../log';
import { changedGates } from '../state';
import type { DevHooks } from '../types';
import { Note, Section } from '../ui';

/** The switch the running home can apply without a reload. */
const LIVE_CAMERA_KEY = 'home.camera';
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

/** The option the game uses with no override: the decided one, else the recommended one. */
const defaultOption = (sw: GateSwitch): string => sw.decided ?? sw.provisional;

export function GatesTab({ hooks }: { readonly hooks?: DevHooks }) {
  // Overrides live in localStorage, so a counter re-reads them after each change.
  const [, setVersion] = useState(0);
  const [appliedNow, setAppliedNow] = useState<ReadonlySet<string>>(new Set());

  const choose = (sw: GateSwitch, option: string | null): void => {
    const chosen = option ?? defaultOption(sw);
    // Choosing the default clears the override instead of storing a copy of it.
    setGateOverride(sw.key, chosen === defaultOption(sw) ? null : chosen);
    changedGates.value = new Set([...changedGates.value, sw.key]);
    const view = sw.key === LIVE_CAMERA_KEY ? hooks?.view() : null;
    view?.setCamera(cameraModeFrom(chosen));
    setAppliedNow((keys) => {
      const next = new Set(keys);
      if (view) next.add(sw.key);
      else next.delete(sw.key);
      return next;
    });
    note(`Gate ${sw.key} set to ${chosen} (dev panel; ${view ? 'applied now' : 'applies on reload'})`);
    setVersion((v) => v + 1);
  };

  const overridden = GATE_SWITCHES.filter((sw) => gateValue(sw.key, true) !== defaultOption(sw));

  return (
    <>
      <Section title="Gate switches">
        <Note>
          Changes apply on reload (the home camera at once), on this device only, and only while dev mode is on.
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
              {!changedGates.value.has(sw.key) ? '.' : appliedNow.has(sw.key) ? '. Changed: applied now.' : '. Changed: reload to apply.'}
            </p>
            {sw.key === LIVE_CAMERA_KEY && hooks && <FramingReadout hooks={hooks} />}
          </fieldset>
        );
      })}
    </>
  );
}
