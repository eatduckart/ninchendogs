/**
 * Layout overlays drawn over the whole app. They never take pointer input, so the game
 * stays fully playable while they show.
 */
import { useEffect } from 'preact/hooks';
import { DEV_ROOT_ID } from './state';
import { scanTapTargets, type TapBox } from './tapTargets';
import { usePoll } from './ui';
import { readSafeArea, type Insets } from './viewport';

/** Overlays redraw on resize and once a second, which catches sheets opening and closing. */
function useLive<T>(read: () => T): T {
  const [value, refresh] = usePoll(read, 1000);
  useEffect(() => {
    window.addEventListener('resize', refresh);
    return () => window.removeEventListener('resize', refresh);
  }, [refresh]);
  return value;
}

const readInsets = (): Insets => readSafeArea(document);

export function SafeAreaOverlay() {
  const insets = useLive(readInsets);
  return (
    <div class="dev-safe" aria-hidden="true">
      <span class="dev-safe-label">
        safe area: top {insets.top}, right {insets.right}, bottom {insets.bottom}, left {insets.left}
      </span>
    </div>
  );
}

/** The dev tools' own controls are skipped: the overlay checks the game's UI. */
const readTargets = (): readonly TapBox[] => {
  const devRoot = document.getElementById(DEV_ROOT_ID);
  return scanTapTargets(document, { width: window.innerWidth, height: window.innerHeight }, (el) => devRoot?.contains(el) ?? false);
};

export function TapTargetOverlay() {
  const boxes = useLive(readTargets);
  return (
    <div class="dev-taps" aria-hidden="true">
      {boxes.map((box, i) => (
        <div
          class="dev-tap"
          key={i}
          data-small={box.small ? '' : undefined}
          style={{ left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` }}
        >
          {box.small && (
            <span class="dev-tap-label">
              {Math.round(box.width)}×{Math.round(box.height)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
