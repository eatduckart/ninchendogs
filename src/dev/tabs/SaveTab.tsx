/**
 * The save this session writes: which slot, the sandbox, a JSON view and a raw export, and
 * sign-in and cloud sync (CloudSection).
 * The export is a debugging copy, deliberately not the importable "save a copy" format,
 * so a sandbox save can never be imported into the real one by mistake.
 */
import { useState } from 'preact/hooks';
import { gateValue } from '../../config/gates';
import { saveSlotFor } from '../../save/slot';
import { en } from '../../strings/en';
import { readSandbox } from '../cheats';
import { copyText, downloadText, fileStamp } from '../files';
import { note } from '../log';
import { sandboxInUse } from '../state';
import type { AccountDevHooks, DevHooks } from '../types';
import { attempt, messageOf, Note, Rows, Section, Status } from '../ui';
import { CloudSection } from './CloudSection';

function pretty(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}

export function SaveTab({ hooks, account }: { readonly hooks: DevHooks; readonly account: AccountDevHooks }) {
  const [json, setJson] = useState(() => attempt(() => hooks.saveJson()));
  const [status, setStatus] = useState('');

  const inSandbox = sandboxInUse.value;
  const sample = attempt(() => inSandbox ? hooks.sandboxWallet() : null);
  const wallet = sample.ok && sample.value;
  // The same rule the shell uses to pick the slot, so this always names the slot in use.
  const slot = saveSlotFor(location.hostname, inSandbox);
  const text = json.ok ? pretty(json.value) : '';

  const refresh = (): void => {
    sandboxInUse.value = readSandbox(hooks);
    setJson(attempt(() => hooks.saveJson()));
  };

  const act = (done: string, work: () => void | boolean): void => {
    try {
      const message = work() === false ? en.sandboxWallet.unchanged : done;
      setStatus(message);
      note(`${message} (dev panel)`);
    } catch (error) {
      setStatus(`That did not finish: ${messageOf(error)}`);
    }
    refresh();
  };

  return (
    <>
      <Section title="Save">
        <Rows
          rows={[
            ['Slot', slot],
            ['Sandbox', inSandbox ? 'in use: cheats and progress stay in the sandbox' : 'not in use'],
          ]}
        />
        <div class="dev-actions">
          {inSandbox ? (
            <button type="button" class="dev-btn" onClick={() => act('The sandbox save was reset.', () => hooks.resetSandbox())}>
              Reset the sandbox
            </button>
          ) : (
            <button type="button" class="dev-btn" onClick={() => act('Moved to the sandbox save.', () => hooks.enterSandbox())}>
              Move to the sandbox
            </button>
          )}
          {inSandbox && gateValue('home.arrange', true) === 'on' && (
            <button
              type="button"
              class="dev-btn"
              data-testid="dev-pieces"
              onClick={() => act('One more of each piece is in the sandbox.', () => hooks.tryPieces())}
            >
              Add one of each piece
            </button>
          )}
          <button type="button" class="dev-btn" onClick={refresh}>
            Refresh
          </button>
          <button
            type="button"
            class="dev-btn"
            disabled={!json.ok}
            onClick={() => void copyText(text).then((ok) => setStatus(ok ? 'Copied the save.' : 'Copying was not allowed; select the text below instead.'))}
          >
            Copy
          </button>
          <button
            type="button"
            class="dev-btn"
            disabled={!json.ok}
            onClick={() => {
              downloadText(`ninchendogs-dev-${slot}-${fileStamp(new Date())}.json`, text);
              setStatus('Exported the raw save as a file.');
            }}
          >
            Export
          </button>
        </div>
        <Status text={status} />
        <Note>Cheats move this session to the sandbox save first, so they never reach the real save.</Note>
        <Note>The export here is a raw debugging copy, not the importable copy that Settings makes.</Note>
      </Section>
      {wallet && (
        <Section title={en.sandboxWallet.title}>
          <div data-testid="dev-wallet">
            <Rows rows={[[en.sandboxWallet.earned, wallet.earned], [en.sandboxWallet.available, wallet.available]]} />
            <Note>{en.sandboxWallet.note}</Note>
            <div class="dev-actions">
              <button
                type="button"
                class="dev-btn"
                data-testid="dev-wallet-meal"
                onClick={() => act(en.sandboxWallet.tried, () => hooks.tryWalletMeal())}
              >
                {en.sandboxWallet.sample}
              </button>
            </div>
          </div>
        </Section>
      )}
      <CloudSection account={account} />
      <Section title="JSON">
        {json.ok ? (
          <pre class="dev-pre" tabIndex={0} aria-label="Save as JSON">
            {text}
          </pre>
        ) : (
          <Note>The save is not readable yet ({json.message}).</Note>
        )}
      </Section>
    </>
  );
}
