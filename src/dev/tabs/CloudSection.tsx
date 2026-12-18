/**
 * Sign-in and cloud sync as the dev Save tab shows them: where sign-in stands, which host,
 * flow and online slot this page uses, and the last sync. Nothing here is a full user id, a
 * name or an email: the account hooks hand over a masked label and the first characters of
 * the id only.
 */
import { useState } from 'preact/hooks';
import type { SignInFlow } from '../../config/firebase';
import { note } from '../log';
import type { AccountDevHooks, AccountDevInfo, SyncReport } from '../types';
import { attempt, Note, Rows, Section, Status, usePoll } from '../ui';

const FLOWS: readonly (readonly [SignInFlow | null, string])[] = [
  [null, 'Automatic'],
  ['popup', 'Popup'],
  ['redirect', 'Redirect'],
];

function lastSync(last: SyncReport | null): string {
  if (!last) return 'none yet';
  const parts = [last.result, new Date(last.at).toISOString(), last.reason];
  if (last.code) parts.push(last.code);
  return parts.join(' · ');
}

function rowsFor(info: AccountDevInfo) {
  return [
    ['Sign-in', info.status],
    ['Account', info.label ?? '–'],
    ['User id', info.uid ?? '–'],
    ['Providers', info.providers.length > 0 ? info.providers.join(', ') : '–'],
    ['Host', info.host],
    ['Auth domain', info.authDomain],
    ['Flow', info.forcedFlow ? `${info.flow} (forced)` : info.flow],
    ['Emulators', info.emulators ? 'on' : 'off'],
    ['Online slot', info.cloudSlot],
    ['Sync', info.sync],
    ['Last sync', lastSync(info.last)],
    ['Online rev / device rev', `${info.last?.cloudRev ?? '–'} / ${info.last?.deviceRev ?? '–'}`],
  ] as const;
}

export function CloudSection({ account }: { readonly account: AccountDevHooks }) {
  const [info, refresh] = usePoll(() => attempt(() => account.info()), 1000);
  const [status, setStatus] = useState('');

  const syncNow = (): void => {
    account.syncNow();
    setStatus('Asked for a sync now.');
    note('Asked for a sync now (dev panel)');
    refresh();
  };

  const force = (flow: SignInFlow | null, label: string): void => {
    account.setForcedFlow(flow);
    setStatus(`Sign-in flow: ${label.toLowerCase()}.`);
    refresh();
  };

  if (!info.ok) {
    return (
      <Section title="Cloud">
        <Note>Sign-in is not readable yet ({info.message}).</Note>
      </Section>
    );
  }
  const forced = info.value.forcedFlow;
  return (
    <Section title="Cloud">
      <Rows rows={rowsFor(info.value)} />
      <div class="dev-actions">
        <button type="button" class="dev-btn" data-testid="dev-sync-now" disabled={info.value.status !== 'signed-in'} onClick={syncNow}>
          Sync now
        </button>
      </div>
      <div class="dev-actions" role="group" aria-label="Sign-in flow">
        {FLOWS.map(([flow, label]) => (
          <button type="button" class="dev-btn" key={label} aria-pressed={forced === flow} onClick={() => force(flow, label)}>
            {label}
          </button>
        ))}
      </div>
      <Status text={status} />
      <Note>Sync uses the real save only; the sandbox never leaves this device.</Note>
      <Note>The forced flow applies on this device while dev mode is on.</Note>
    </Section>
  );
}
