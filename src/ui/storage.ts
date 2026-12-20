/**
 * Which first-run cards this device has already shown: per device, never synced. Stored as
 * a JSON list of ids under one versioned key. Absent, blocked or malformed storage degrades
 * to "once per page load"; it never throws into the UI.
 */
export const HINTS_KEY = 'ninchendogs.hints.v1';

export interface OnceStore {
  has(id: string): boolean;
  add(id: string): void;
}

function readIds(storage: Pick<Storage, 'getItem'> | null, key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(key) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function createOnceStore(storage: Pick<Storage, 'getItem' | 'setItem'> | null, key = HINTS_KEY): OnceStore {
  const seen = new Set<string>();
  const refresh = () => {
    for (const stored of readIds(storage, key)) seen.add(stored);
  };
  return {
    has(id) {
      // Another tab can show the card while this one is waiting for a quiet moment.
      if (!seen.has(id)) refresh();
      return seen.has(id);
    },
    add(id) {
      if (seen.has(id)) return;
      seen.add(id);
      // Joined with what is stored now: two stores over one key (the first-run hints and the
      // sign-in card) never write each other's ids away.
      refresh();
      try {
        storage?.setItem(key, JSON.stringify([...seen]));
      } catch {
        // Not remembered past this page load; the card still shows only once now.
      }
    },
  };
}
