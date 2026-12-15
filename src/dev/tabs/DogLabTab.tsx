/**
 * Dog lab: preview any pack's actions, expressions and outfits through view.debug; the dog
 * then carries on as usual. Everything here reads DogPack data, so a new pack shows
 * up with no changes to this file. Lab previews touch the view only and are never saved.
 */
import { useState } from 'preact/hooks';
import { ACTION_IDS, MOOD_IDS, resolveAction, type DogPack } from '../../dogs/types';
import type { GameView } from '../../engine/types';
import { devTestPackRequested, setDevTestPackRequested } from '../flags';
import { packChecks } from '../packCheck';
import { labDog } from '../state';
import type { DevHooks } from '../types';
import { attempt, Bar, messageOf, Note, num, Rows, Section, Status, usePoll } from '../ui';

export function DogLabTab({ hooks }: { readonly hooks: DevHooks }) {
  const packs = attempt(() => hooks.packs());
  const [viewRead] = usePoll(() => attempt(() => hooks.view()), 1000);
  const [status, setStatus] = useState('');

  const list = packs.ok ? packs.value : [];
  const pack = list.find((p) => p.id === labDog.value) ?? list[0];
  const view = viewRead.ok ? viewRead.value : null;

  const preview = (done: string, use: (view: GameView) => void): void => {
    if (!view) return;
    try {
      use(view);
      setStatus(`${done}.`);
    } catch (error) {
      setStatus(`That preview did not apply: ${messageOf(error)}`);
    }
  };

  if (!pack) {
    return (
      <>
        <Note>No dog packs are loaded yet{packs.ok ? '' : ` (${packs.message})`}.</Note>
        <TestPackSection onStatus={setStatus} />
        <Status text={status} />
      </>
    );
  }

  return (
    <>
      <Section title="Dog">
        <div class="dev-actions" role="radiogroup" aria-label="Dog">
          {list.map((p) => (
            <button
              type="button"
              role="radio"
              class="dev-btn"
              key={p.id}
              aria-checked={p.id === pack.id}
              onClick={() => {
                labDog.value = p.id;
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
        <Status text={status} />
        {!view && <Note>The view is not ready yet, so previews wait.</Note>}
      </Section>
      <Section title="Actions">
        <div class="dev-grid">
          {ACTION_IDS.map((action) => {
            const binding = pack.actions[action];
            return (
              <button
                type="button"
                class="dev-btn dev-btn-stack"
                key={action}
                disabled={!view}
                onClick={() => preview(`Playing ${action} for ${pack.name}`, (v) => v.debug.play(pack.id, action))}
              >
                <span>{action}</span>
                <span class="dev-sub">{binding ? binding.kind : `shows ${resolveAction(pack, action)}`}</span>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Expression">
        <div class="dev-grid">
          {MOOD_IDS.map((mood) => (
            <button
              type="button"
              class="dev-btn"
              key={mood}
              disabled={!view}
              onClick={() => preview(`Showing ${mood} for ${pack.name}`, (v) => v.debug.mood(pack.id, mood))}
            >
              {mood}
            </button>
          ))}
        </div>
        <div class="dev-actions">
          <button
            type="button"
            class="dev-btn"
            disabled={!view}
            onClick={() => preview(`${pack.name} carries on as usual`, (v) => v.debug.resume(pack.id))}
          >
            Usual behaviour
          </button>
        </div>
        <Note>Usual behaviour ends the preview; the dog carries on as before.</Note>
      </Section>
      <Section title="Outfit">
        <div class="dev-actions">
          {['seasonal', 'none', ...pack.outfits.map((o) => o.id)].map((choice) => (
            <button
              type="button"
              class="dev-btn"
              key={choice}
              disabled={!view}
              onClick={() => preview(`Outfit ${choice} for ${pack.name}`, (v) => v.setOutfit(pack.id, choice, new Date()))}
            >
              {choice}
            </button>
          ))}
        </div>
        <Note>Pack default: {pack.defaultOutfit}. A lab outfit is a preview and is not saved.</Note>
      </Section>
      <Section title="Pack">
        <PackFacts pack={pack} />
        <ul class="dev-list">
          {packChecks(pack).map((check) => (
            <li class="dev-verdict" key={check.label} data-ok={check.ok ? 'true' : 'false'}>
              <span class="dev-verdict-mark">{check.ok ? 'ok' : 'needs a look'}</span>
              <span>
                <strong>{check.label}</strong>: {check.detail}
              </span>
            </li>
          ))}
        </ul>
        <Note>The pack contract test in CI is the real gate; this is a quick look on the device.</Note>
      </Section>
      <Section title="Personality">
        <ul class="dev-list">
          {Object.entries(pack.personality).map(([trait, value]) => (
            <li class="dev-meter-row" key={trait}>
              <span class="dev-meter-name">{trait}</span>
              <Bar label={`${trait} for ${pack.name}`} value={value} max={1} />
              <span class="dev-num">{num(value)}</span>
            </li>
          ))}
        </ul>
      </Section>
      <TestPackSection onStatus={setStatus} />
    </>
  );
}

function TestPackSection({ onStatus }: { readonly onStatus: (text: string) => void }) {
  const [requested, setRequested] = useState(() => devTestPackRequested(true));
  return (
    <Section title="Test pack">
      <label class="dev-check">
        <input
          type="checkbox"
          checked={requested}
          onChange={(event) => {
            const on = event.currentTarget.checked;
            if (setDevTestPackRequested(on)) setRequested(on);
            else onStatus('This browser would not store that choice.');
          }}
        />
        <span>Add the dev test pack on the next load</span>
      </label>
      <div class="dev-actions">
        <button type="button" class="dev-btn" onClick={() => location.reload()}>
          Reload now
        </button>
      </div>
      <Note>It proves a new dog loads from its pack alone. If any dog cannot load, the calm retry shows for everyone.</Note>
    </Section>
  );
}

function PackFacts({ pack }: { readonly pack: DogPack }) {
  const { model, preferences: likes } = pack;
  const bound = ACTION_IDS.filter((action) => pack.actions[action]).length;
  return (
    <Rows
      rows={[
        ['Pack id', pack.id],
        ['Rig', model.rig],
        ['Model', `${num(model.bytes / 1_048_576, 1)} MB, ${model.triangles.toLocaleString()} triangles`],
        ['Height', `${num(model.heightM)} m`],
        ['Walk speed', `${num(pack.walkSpeed)} m/s, radius ${num(pack.radius)} m`],
        ['Actions bound', `${bound} of ${ACTION_IDS.length}`],
        ['Food', `favourite ${likes.favouriteFood}, ordinary ${likes.ordinaryFood}`],
        ['Toy and nap spot', `${likes.favouriteToy}, ${likes.napSpot}${likes.sunbeamLover ? ', likes the sunbeam' : ''}`],
        ['Owner review', pack.gentle ? 'every asset and change passes the owner gate' : 'standard'],
      ]}
    />
  );
}
