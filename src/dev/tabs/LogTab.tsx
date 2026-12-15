/** The boot logger's entries, newest first, with Copy for bug reports. */
import { useEffect, useState } from 'preact/hooks';
import { BUILD } from '../../config/build';
import { copyText } from '../files';
import { clear, dropped, entries, LOG_CAPACITY, subscribe, type LogEntry } from '../log';
import { formatLog } from '../logText';
import { Note, Rows, Section, Status } from '../ui';

function useLog(): readonly LogEntry[] {
  const [list, setList] = useState(entries);
  useEffect(() => {
    setList(entries()); // anything logged between the first render and subscribing
    return subscribe(() => setList(entries()));
  }, []);
  return list;
}

export function LogTab({ version }: { readonly version: string }) {
  const list = useLog();
  const [status, setStatus] = useState('');

  const copy = async (): Promise<void> => {
    const header = [`ninchendogs ${version} (${BUILD.channel}, built ${BUILD.time})`, location.href, navigator.userAgent];
    const ok = await copyText(formatLog(list, header));
    setStatus(ok ? `Copied ${list.length} entries.` : 'Copying was not allowed here.');
  };

  return (
    <>
      <Section title="Log">
        <Rows
          rows={[
            ['Entries', `${list.length} of ${LOG_CAPACITY}`],
            ['Older entries not kept', String(dropped())],
          ]}
        />
        <div class="dev-actions">
          <button type="button" class="dev-btn" onClick={() => void copy()}>
            Copy
          </button>
          <button
            type="button"
            class="dev-btn"
            onClick={() => {
              clear();
              setStatus('The log is clear.');
            }}
          >
            Clear
          </button>
        </div>
        <Status text={status} />
      </Section>
      {list.length === 0 ? (
        <Note>Nothing logged yet. Warnings, errors and dev panel notes appear here.</Note>
      ) : (
        <ol class="dev-log">
          {[...list].reverse().map((entry) => (
            <li
              class="dev-log-entry"
              key={`${entry.at}-${entry.level}-${entry.source}-${entry.message}`}
              data-level={entry.level}
            >
              <span class="dev-log-meta">
                {new Date(entry.at).toLocaleTimeString()} · {entry.level} · {entry.source}
                {entry.count > 1 ? ` · ×${entry.count}` : ''}
              </span>
              <span class="dev-log-text">{entry.message}</span>
              {entry.detail && (
                <details class="dev-details">
                  <summary>Details</summary>
                  <pre class="dev-pre">{entry.detail}</pre>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
