/**
 * The dev tools root: a small Dev button (bottom-left, inside the safe area), the tabbed
 * panel it opens, and any layout overlays. The panel is a non-modal dialog so the dogs stay
 * visible and playable while it is open.
 */
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState, useErrorBoundary } from 'preact/hooks';
import { readSandbox } from './cheats';
import { useLiftClear } from './lift';
import { SafeAreaOverlay, TapTargetOverlay } from './overlays';
import { activeTab, overlays, sandboxInUse, TAB_IDS, type TabId } from './state';
import { BuildTab } from './tabs/BuildTab';
import { DogLabTab } from './tabs/DogLabTab';
import { GatesTab } from './tabs/GatesTab';
import { LayoutTab } from './tabs/LayoutTab';
import { LogTab } from './tabs/LogTab';
import { PerfTab } from './tabs/PerfTab';
import { SaveTab } from './tabs/SaveTab';
import { StateTab } from './tabs/StateTab';
import type { DevToolsDeps } from './types';

const TAB_LABELS: Readonly<Record<TabId, string>> = {
  build: 'Build',
  perf: 'Perf',
  state: 'State',
  lab: 'Dog lab',
  gates: 'Gates',
  save: 'Save',
  log: 'Log',
  layout: 'Layout',
};

function renderTab(tab: TabId, { hooks, settings, version, account }: DevToolsDeps): JSX.Element {
  switch (tab) {
    case 'build':
      return <BuildTab version={version} />;
    case 'perf':
      return <PerfTab hooks={hooks} settings={settings} />;
    case 'state':
      return <StateTab hooks={hooks} />;
    case 'lab':
      return <DogLabTab hooks={hooks} />;
    case 'gates':
      return <GatesTab hooks={hooks} />;
    case 'save':
      return <SaveTab hooks={hooks} account={account} />;
    case 'log':
      return <LogTab version={version} />;
    case 'layout':
      return <LayoutTab />;
  }
}

/** One tab drawing badly must not take the panel (or the game) with it. */
function TabBoundary({ children }: { readonly children: ComponentChildren }) {
  const [error, reset] = useErrorBoundary((caught: unknown) => console.warn('A dev panel tab could not draw.', caught));
  if (error) {
    return (
      <>
        <p class="dev-note">This tab could not draw. The Log tab has the details.</p>
        <button type="button" class="dev-btn" onClick={reset}>
          Try again
        </button>
      </>
    );
  }
  return <>{children}</>;
}

/** Arrow keys, Home and End move between tabs (the WAI tabs pattern). */
function nextTab(current: TabId, key: string): TabId | null {
  const i = TAB_IDS.indexOf(current);
  const last = TAB_IDS.length - 1;
  const index =
    key === 'ArrowRight' ? (i + 1) % TAB_IDS.length
    : key === 'ArrowLeft' ? (i + last) % TAB_IDS.length
    : key === 'Home' ? 0
    : key === 'End' ? last
    : -1;
  return index < 0 ? null : TAB_IDS[index];
}

export function DevTools(deps: DevToolsDeps) {
  const { hooks } = deps;
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<TabId, HTMLButtonElement>());
  const tab = activeTab.value;
  const shown = overlays.value;

  useLiftClear(toggleRef);

  // Each tab starts at its top, not where the previous one was scrolled to.
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [tab]);

  // The shell may change slots too (a retried load, a reset), so the panel checks every second.
  useEffect(() => {
    const sync = () => {
      sandboxInUse.value = readSandbox(hooks);
    };
    sync();
    const id = setInterval(sync, 1000);
    return () => clearInterval(id);
  }, [hooks]);

  useEffect(() => {
    if (open) tabRefs.current.get(activeTab.peek())?.focus();
  }, [open]);

  const close = (): void => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  const onTabKey = (event: JSX.TargetedKeyboardEvent<HTMLDivElement>): void => {
    const next = nextTab(tab, event.key);
    if (!next) return;
    event.preventDefault();
    activeTab.value = next;
    tabRefs.current.get(next)?.focus();
  };

  const onPanelKey = (event: JSX.TargetedKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
  };

  return (
    <>
      {shown.safeArea && <SafeAreaOverlay />}
      {shown.tapTargets && <TapTargetOverlay />}
      {open && (
        <div class="dev-panel" id="dev-panel" role="dialog" aria-label="Developer tools" data-testid="dev-panel" onKeyDown={onPanelKey}>
          <div class="dev-head">
            <div class="dev-tabs" role="tablist" aria-label="Developer tools sections" onKeyDown={onTabKey}>
              {TAB_IDS.map((id) => (
                <button
                  type="button"
                  role="tab"
                  class="dev-tab"
                  key={id}
                  id={`dev-tab-${id}`}
                  data-testid={`dev-tab-${id}`}
                  aria-selected={id === tab}
                  aria-controls="dev-tabpanel"
                  tabIndex={id === tab ? 0 : -1}
                  ref={(el) => {
                    if (el) tabRefs.current.set(id, el);
                    else tabRefs.current.delete(id);
                  }}
                  onClick={() => {
                    activeTab.value = id;
                  }}
                >
                  {TAB_LABELS[id]}
                </button>
              ))}
            </div>
            <button type="button" class="dev-btn" onClick={close}>
              Close
            </button>
          </div>
          <div
            class="dev-body"
            id="dev-tabpanel"
            role="tabpanel"
            aria-labelledby={`dev-tab-${tab}`}
            tabIndex={0}
            ref={bodyRef}
          >
            <TabBoundary key={tab}>{renderTab(tab, deps)}</TabBoundary>
          </div>
        </div>
      )}
      <button
        type="button"
        class="dev-toggle"
        ref={toggleRef}
        data-testid="dev-toggle"
        aria-expanded={open}
        aria-controls={open ? 'dev-panel' : undefined}
        onClick={() => setOpen((was) => !was)}
      >
        {sandboxInUse.value ? 'Dev · sandbox' : 'Dev'}
      </button>
    </>
  );
}
