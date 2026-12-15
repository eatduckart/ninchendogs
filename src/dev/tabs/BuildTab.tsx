/** Build identity, the service worker, and cache tools. */
import { useEffect, useState } from 'preact/hooks';
import { BUILD } from '../../config/build';
import { isLiveHost, isPreviewHost } from '../../config/firebase';
import { clearCaches, serviceWorkerInfo, updateReady } from '../../pwa';
import { messageOf, Note, Rows, Section, Status } from '../ui';

type WorkerInfo = Awaited<ReturnType<typeof serviceWorkerInfo>>;

export function BuildTab({ version }: { readonly version: string }) {
  const [worker, setWorker] = useState<WorkerInfo | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async (): Promise<void> => {
    try {
      setWorker(await serviceWorkerInfo());
    } catch (error) {
      setWorker({ state: `not available (${messageOf(error)})`, scope: null });
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const run = async (work: () => Promise<string>): Promise<void> => {
    setBusy(true);
    try {
      setStatus(await work());
    } catch (error) {
      setStatus(`That did not finish: ${messageOf(error)}`);
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  return (
    <>
      <Section title="Build">
        <Rows
          rows={[
            ['Version', version],
            ['Commit', BUILD.sha],
            ['Built', localTime(BUILD.time)],
            ['Channel', BUILD.channel],
            ['Host', `${location.host} (${hostKind(location.hostname)})`],
            ['Browser', navigator.userAgent],
          ]}
        />
      </Section>
      <Section title="Service worker">
        <Rows
          rows={[
            ['State', worker?.state ?? 'checking…'],
            ['Scope', worker?.scope ?? '–'],
            ['Update waiting for the player', updateReady.value ? 'yes' : 'no'],
          ]}
        />
        <div class="dev-actions">
          <button type="button" class="dev-btn" disabled={busy} onClick={() => void run(checkForUpdate)}>
            Check for update
          </button>
          <button
            type="button"
            class="dev-btn"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await clearCaches();
                return 'Caches cleared. The next reload fetches fresh files.';
              })
            }
          >
            Clear caches
          </button>
          <button type="button" class="dev-btn" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
        <Status text={status} />
        <Note>An update found here waits for the usual update prompt; nothing reloads mid-session.</Note>
      </Section>
    </>
  );
}

/** Asks the browser to look for a new service worker now, instead of at the next visit. */
async function checkForUpdate(): Promise<string> {
  if (!('serviceWorker' in navigator)) return 'Service workers are not available in this browser.';
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return 'No service worker is registered yet (development builds have none).';
  await registration.update();
  if (registration.waiting) return 'An update is ready and waits for the player to choose it.';
  if (registration.installing) return 'An update is downloading.';
  return 'This is the newest build.';
}

function hostKind(hostname: string): string {
  if (isLiveHost(hostname)) return 'live';
  if (isPreviewHost(hostname)) return 'preview';
  return 'local or other';
}

function localTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}
