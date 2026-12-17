/**
 * Live sim state for every dog at home, the sim clock, and gentle editors. Every edit is a
 * cheat, so it runs only after the session has moved to the sandbox save (runCheat).
 */
import { useState } from 'preact/hooks';
import { MOOD_IDS, type DogId, type MoodId } from '../../dogs/types';
import { WANT_IDS, type WantId } from '../../game/ids';
import { WANT_CAP, type DogState } from '../../sim/types';
import { allWants, clampAttentive, readSandbox, runCheat, withWant } from '../cheats';
import { note } from '../log';
import { sandboxInUse, timeScale } from '../state';
import type { DevHooks } from '../types';
import { attempt, Bar, messageOf, Note, num, Rows, Section, Status, usePoll } from '../ui';

const SPEEDS = [0.5, 1, 2, 4, 8] as const;
const SKIPS: readonly (readonly [seconds: number, label: string])[] = [
  [60, '+1 minute'],
  [600, '+10 minutes'],
  [3600, '+1 hour'],
];

const isMood = (value: string): value is MoodId => (MOOD_IDS as readonly string[]).includes(value);

type Cheat = (done: string, change: () => void) => void;

export function StateTab({ hooks }: { readonly hooks: DevHooks }) {
  const [world, refresh] = usePoll(() => attempt(() => hooks.world()), 500);
  const [status, setStatus] = useState('');
  const packs = attempt(() => hooks.packs());
  const names = new Map(packs.ok ? packs.value.map((p) => [p.id, p.name] as const) : []);

  const cheat: Cheat = (done, change) => {
    try {
      if (runCheat(hooks, change)) {
        note(`${done} (dev panel, sandbox save)`);
        setStatus(`${done}.`);
      } else {
        setStatus('The sandbox save is not available, so nothing changed.');
      }
    } catch (error) {
      setStatus(`That change did not apply: ${messageOf(error)}`);
    }
    sandboxInUse.value = readSandbox(hooks);
    refresh();
  };

  /** Edits start from the newest state, not the last poll, so nothing else is undone. */
  const latest = (id: DogId): DogState | undefined => {
    const read = attempt(() => hooks.world().dogs[id]);
    return read.ok ? read.value : undefined;
  };

  const setSpeed = (scale: number): void => {
    if (scale === timeScale.value) return;
    cheat(`Sim speed set to ${scale}×`, () => {
      hooks.setTimeScale(scale);
      timeScale.value = scale;
    });
  };

  if (!world.ok) return <Note>The sim is not running yet ({world.message}).</Note>;
  const w = world.value;

  return (
    <>
      <Status text={status} />
      <Section title="Clock">
        <Rows
          rows={[
            ['Sim time', `${num(w.t, 1)} s`],
            ['Tick', String(w.tick)],
            ['Speed', `${timeScale.value}×`],
          ]}
        />
        <div class="dev-actions" role="group" aria-label="Sim speed">
          {SPEEDS.map((scale) => (
            <button
              type="button"
              class="dev-btn"
              key={scale}
              aria-pressed={timeScale.value === scale}
              onClick={() => setSpeed(scale)}
            >
              {scale}×
            </button>
          ))}
        </div>
        <div class="dev-actions" role="group" aria-label="Skip ahead">
          {SKIPS.map(([seconds, label]) => (
            <button
              type="button"
              class="dev-btn"
              key={seconds}
              onClick={() => cheat(`Skipped ahead ${label.slice(1)}`, () => hooks.skipSeconds(seconds))}
            >
              {label}
            </button>
          ))}
        </div>
        <Note>Skipping counts as active play, so wants may rise to their gentle cap. Time away is unaffected.</Note>
      </Section>
      <Section title="Bowls">
        <Rows
          rows={[
            ['Food', w.bowls.food ? `${w.bowls.food}, ${num(w.bowls.foodLeft)} left` : 'empty'],
            ['Water', num(w.bowls.water)],
          ]}
        />
      </Section>
      {w.order.map((id) => {
        const dog = w.dogs[id];
        return dog ? <DogPanel key={id} dog={dog} name={names.get(id) ?? id} cheat={cheat} latest={latest} hooks={hooks} /> : null;
      })}
    </>
  );
}

function DogPanel({
  dog,
  name,
  cheat,
  latest,
  hooks,
}: {
  readonly dog: DogState;
  readonly name: string;
  readonly cheat: Cheat;
  readonly latest: (id: DogId) => DogState | undefined;
  readonly hooks: DevHooks;
}) {
  const setWant = (want: WantId, level: number): void => {
    cheat(level > 0 ? `Set ${want} to ready for ${name}` : `Cleared ${want} for ${name}`, () => {
      hooks.patchDog(dog.id, { wants: withWant(latest(dog.id)?.wants ?? dog.wants, want, level) });
    });
  };

  return (
    <Section title={name}>
      <Rows
        rows={[
          ['Action', dog.posturePhase ? `${dog.action} (${dog.posturePhase})` : dog.action],
          ['Posture', dog.posture],
          ['Mood', dog.mood],
          ['Position', `${num(dog.pos.x)}, ${num(dog.pos.z)} facing ${num((dog.heading * 180) / Math.PI, 0)}°`],
          ['Speed', `${num(dog.speed)} m/s`],
          ['Holding', dog.holding ?? 'nothing'],
          ['Being petted', dog.petting ? dog.petting.region : 'no'],
        ]}
      />
      <h4 class="dev-h4">Wants (gentle cap {num(WANT_CAP)})</h4>
      <ul class="dev-list">
        {WANT_IDS.map((want) => {
          const value = dog.wants[want] ?? 0;
          const ready = value > 0;
          return (
            <li class="dev-meter-row" key={want}>
              <span class="dev-meter-name">{want}</span>
              <Bar label={`${want} for ${name}`} value={value} max={WANT_CAP} />
              <span class="dev-num">{num(value)}</span>
              <button
                type="button"
                class="dev-btn"
                aria-label={`${ready ? 'Clear' : 'Set ready'}: ${want} for ${name}`}
                onClick={() => setWant(want, ready ? 0 : WANT_CAP)}
              >
                {ready ? 'Clear' : 'Ready'}
              </button>
            </li>
          );
        })}
      </ul>
      <div class="dev-actions">
        <button
          type="button"
          class="dev-btn"
          onClick={() => cheat(`All wants set to ready for ${name}`, () => hooks.patchDog(dog.id, { wants: allWants(WANT_CAP) }))}
        >
          All ready
        </button>
        <button
          type="button"
          class="dev-btn"
          onClick={() => cheat(`Wants cleared for ${name}`, () => hooks.patchDog(dog.id, { wants: allWants(0) }))}
        >
          Clear wants
        </button>
      </div>
      <h4 class="dev-h4">Attentive</h4>
      <div class="dev-meter-row">
        <span class="dev-meter-name">boost</span>
        <Bar label={`Attentive for ${name}`} value={dog.attentive} max={1} />
        <span class="dev-num">{num(dog.attentive)}</span>
      </div>
      <div class="dev-actions">
        <button
          type="button"
          class="dev-btn"
          onClick={() => cheat(`Attentive set to full for ${name}`, () => hooks.patchDog(dog.id, { attentive: clampAttentive(1) }))}
        >
          Full
        </button>
        <button
          type="button"
          class="dev-btn"
          onClick={() => cheat(`Attentive cleared for ${name}`, () => hooks.patchDog(dog.id, { attentive: clampAttentive(0) }))}
        >
          Clear
        </button>
      </div>
      <label class="dev-field">
        <span>Mood</span>
        <select
          class="dev-select"
          value={dog.mood}
          onChange={(event) => {
            const mood = event.currentTarget.value;
            if (isMood(mood) && mood !== dog.mood) {
              cheat(`Mood set to ${mood} for ${name}`, () => hooks.patchDog(dog.id, { mood }));
            }
          }}
        >
          {MOOD_IDS.map((mood) => (
            <option key={mood} value={mood}>
              {mood}
            </option>
          ))}
        </select>
      </label>
    </Section>
  );
}
