/**
 * Panel state that outlives a tab switch or closing the panel, for the rest of this page
 * session. A reload starts fresh, as the sim does.
 */
import { signal } from '@preact/signals';
import type { DogId } from '../dogs/types';

/** The element the dev tools render into; anything inside it is the panel's own. */
export const DEV_ROOT_ID = 'dev-tools';

export const TAB_IDS = ['build', 'perf', 'state', 'lab', 'gates', 'save', 'log', 'layout'] as const;
export type TabId = (typeof TAB_IDS)[number];

export const activeTab = signal<TabId>('build');

export const overlays = signal<{ readonly safeArea: boolean; readonly tapTargets: boolean }>({
  safeArea: false,
  tapTargets: false,
});

/** The last speed the panel set; the sim starts each page session at 1. */
export const timeScale = signal(1);

/**
 * Whether this session writes the sandbox save. The panel refreshes it right after its own
 * changes and once a second for any other, so the Dev button always says where saves go.
 */
export const sandboxInUse = signal(false);

/** The dog picked in the Dog lab; null picks the first pack. */
export const labDog = signal<DogId | null>(null);

/** Gate switches changed since this page loaded: they apply on the next load. */
export const changedGates = signal<ReadonlySet<string>>(new Set());
