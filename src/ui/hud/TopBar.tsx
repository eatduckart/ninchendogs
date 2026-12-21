import { Settings } from 'lucide-preact';
import type { Ref } from 'preact';
import { en as s } from '../../strings/en';
import { SceneGlyphButton } from './SceneGlyphButton';

export function TopBar({ onOpenSettings, settingsButton, iconsOnly }: {
  readonly onOpenSettings: () => void;
  readonly settingsButton: Ref<HTMLButtonElement>;
  readonly iconsOnly: boolean;
}) {
  return (
    <header class="nd-topbar">
      <h1 class="nd-wordmark">{s.appName}</h1>
      {iconsOnly ? (
        <SceneGlyphButton
          icon={Settings}
          label={s.hud.openSettings}
          buttonRef={settingsButton}
          testId="open-settings"
          aria-haspopup="dialog"
          onClick={onOpenSettings}
        />
      ) : (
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
      )}
    </header>
  );
}
