import { Settings } from 'lucide-preact';
import type { Ref } from 'preact';
import { en as s } from '../../strings/en';

export function TopBar({ onOpenSettings, settingsButton }: {
  readonly onOpenSettings: () => void;
  readonly settingsButton: Ref<HTMLButtonElement>;
}) {
  return (
    <header class="nd-topbar">
      <h1 class="nd-wordmark">{s.appName}</h1>
      <button
        ref={settingsButton}
        type="button"
        class="nd-icon-button"
        data-testid="open-settings"
        aria-haspopup="dialog"
        onClick={onOpenSettings}
      >
        <Settings />
        <span>{s.hud.openSettings}</span>
      </button>
    </header>
  );
}
