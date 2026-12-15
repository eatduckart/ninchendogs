import { useComputed } from '@preact/signals';
import { en as s } from '../../strings/en';
import { useUi } from '../context';

/** A calm wait while both dogs load: words and a bar, never a spinner on its own. */
export function LoadingView() {
  const { hud } = useUi();
  const percent = useComputed(() => Math.round(Math.min(1, Math.max(0, hud.value.progress)) * 100));
  return (
    <main class="nd-screen" aria-busy="true">
      <p class="nd-wordmark">{s.appName}</p>
      <h1 class="nd-title">{s.loading.title}</h1>
      <div
        class="nd-progress"
        role="progressbar"
        aria-label={s.loading.title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent.value}
      >
        <div class="nd-progress-fill" style={{ width: `${percent.value}%` }} />
      </div>
      <p class="nd-helper" aria-hidden="true">{s.loading.percent(percent.value)}</p>
    </main>
  );
}
