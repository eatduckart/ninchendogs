/**
 * A gentle bar when a new version has been downloaded. The game never reloads by itself in
 * the middle of a visit: the player chooses Refresh, or Later to keep playing.
 */
import { RefreshCw } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';

export function UpdatePrompt() {
  const { pwa, announce, noticeRef } = useUi();
  const [later, setLater] = useState(false);
  const ready = pwa.updateReady.value;
  const showing = ready && !later;
  useEffect(() => {
    if (showing) announce(s.update.ready);
  }, [showing, announce]);
  if (!showing) return null;
  return (
    <section ref={noticeRef} class="nd-update" aria-label={s.update.ready}>
      <p>{s.update.ready}</p>
      <div class="nd-update-actions">
        <button type="button" class="nd-button" data-testid="apply-update" onClick={() => pwa.applyUpdate()}>
          <RefreshCw />
          {s.update.refresh}
        </button>
        <button type="button" class="nd-button" data-variant="quiet" data-testid="update-dismiss" onClick={() => setLater(true)}>
          {s.update.later}
        </button>
      </div>
    </section>
  );
}
