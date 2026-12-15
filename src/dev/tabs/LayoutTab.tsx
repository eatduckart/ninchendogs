/** Layout checks for real devices: overlay toggles and live viewport numbers. */
import { useEffect } from 'preact/hooks';
import { overlays } from '../state';
import { MIN_TAP_PX } from '../tapTargets';
import { Note, Rows, Section, usePoll } from '../ui';
import { readSafeArea, viewportRows } from '../viewport';

const readRows = () => viewportRows(window, readSafeArea(document));

/** Re-reads on every resize, fold, rotation and pinch, plus once a second for the rest. */
function useViewportRows() {
  const [rows, refresh] = usePoll(readRows, 1000);
  useEffect(() => {
    const vv = window.visualViewport;
    window.addEventListener('resize', refresh);
    window.addEventListener('orientationchange', refresh);
    vv?.addEventListener('resize', refresh);
    vv?.addEventListener('scroll', refresh);
    return () => {
      window.removeEventListener('resize', refresh);
      window.removeEventListener('orientationchange', refresh);
      vv?.removeEventListener('resize', refresh);
      vv?.removeEventListener('scroll', refresh);
    };
  }, [refresh]);
  return rows;
}

export function LayoutTab() {
  const rows = useViewportRows();
  const shown = overlays.value;
  return (
    <>
      <Section title="Overlays">
        <label class="dev-check">
          <input
            type="checkbox"
            checked={shown.safeArea}
            onChange={(event) => {
              overlays.value = { ...overlays.value, safeArea: event.currentTarget.checked };
            }}
          />
          <span>Safe-area edges</span>
        </label>
        <label class="dev-check">
          <input
            type="checkbox"
            checked={shown.tapTargets}
            onChange={(event) => {
              overlays.value = { ...overlays.value, tapTargets: event.currentTarget.checked };
            }}
          />
          <span>{MIN_TAP_PX} px tap targets</span>
        </label>
        <Note>
          Overlays stay on while the panel is closed. Targets under {MIN_TAP_PX} px get a dashed outline and their size;
          the rest a thin solid one.
        </Note>
      </Section>
      <Section title="Viewport">
        <Rows rows={rows} />
      </Section>
    </>
  );
}
