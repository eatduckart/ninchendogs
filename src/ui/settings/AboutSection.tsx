/**
 * About, the privacy note, the Install button (only when the browser offers one) and the
 * version label. Seven quick taps on the version toggle dev mode on this device (D8).
 */
import { SquarePlus } from 'lucide-preact';
import { useId, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { InstallSteps } from '../hints/InstallHelp';
import { onEscape } from './accountParts';
import { createTapCounter } from './devTaps';
import { updateSetting } from './update';

export function AboutSection() {
  const { settings, version, devModeChanged, pwa, env, account } = useUi();
  const view = account.view.value;
  const guestOnly = view.unavailable === 'guest-only';
  const privacy = guestOnly ? s.settings.about.guestPrivacy : s.settings.about.privacy;
  const [tap] = useState(() => createTapCounter(env.now));
  const [notice, setNotice] = useState('');

  const onVersionTap = () => {
    if (!tap()) return;
    const on = !settings.value.devMode;
    updateSetting(settings, 'devMode', on);
    devModeChanged?.(on);
    setNotice(on ? s.devMode.on : s.devMode.off);
  };

  return (
    <section class="nd-section">
      <h3 class="nd-subtitle">{s.settings.about.title}</h3>
      <p>{s.settings.about.body}</p>
      <h4 class="nd-minor">{s.settings.about.privacyTitle}</h4>
      {privacy.map((line) => <p key={line}>{line}</p>)}
      {guestOnly && view.status === 'signed-in' && <p>{s.settings.about.restoredPrivacy}</p>}
      {pwa.isIos() && !pwa.isStandalone() ? <HomeScreenHelp /> : pwa.installAvailable.value && (
        <button type="button" class="nd-button" data-variant="outline" data-testid="install" onClick={() => void pwa.promptInstall()}>
          <SquarePlus />
          {s.settings.install}
        </button>
      )}
      <button type="button" class="nd-version" data-testid="version-label" onClick={onVersionTap}>
        {s.settings.about.version(version)}
      </button>
      <p class="nd-status" role="status">{notice}</p>
    </section>
  );
}

/** Safari has no native install prompt. Keep the instructions available after the first visit. */
function HomeScreenHelp() {
  const [open, setOpen] = useState(false);
  const stepsId = useId();
  return (
    <>
      <button
        type="button"
        class="nd-button"
        data-variant="outline"
        data-testid="install-help-open"
        aria-expanded={open}
        aria-controls={open ? stepsId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={open ? onEscape(() => setOpen(false)) : undefined}
      >
        <SquarePlus aria-hidden="true" />
        {s.installHelp.title}
      </button>
      {open && <div id={stepsId}><InstallSteps /></div>}
    </>
  );
}
