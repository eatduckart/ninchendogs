import type { RefObject } from 'preact';
import { usesLocalClock } from '../../config/gates';
import type { QualitySetting, ReducedMotionSetting } from '../../config/settings';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { BottomSheet } from '../sheet/BottomSheet';
import { AboutSection } from './AboutSection';
import { AccountSection } from './AccountSection';
import { Choices, Switch } from './controls';
import { HomeSection } from './HomeSection';
import { ProgressSection } from './ProgressSection';
import { updateSetting } from './update';
import { WardrobeSection } from './WardrobeSection';

const MOTIONS: readonly ReducedMotionSetting[] = ['system', 'on', 'off'];
const QUALITIES: readonly QualitySetting[] = ['auto', 'low', 'balanced', 'high'];

export function SettingsSheet({ onClose, returnFocus }: {
  readonly onClose: () => void;
  readonly returnFocus?: RefObject<HTMLElement>;
}) {
  return (
    <BottomSheet title={s.settings.title} closeLabel={s.settings.close} onClose={onClose} returnFocus={returnFocus}>
      <SoundSection />
      <DisplaySection />
      <HomeSection />
      <WardrobeSection />
      <ProgressSection />
      <AccountSection />
      <AboutSection />
    </BottomSheet>
  );
}

function SoundSection() {
  const { settings } = useUi();
  const { sound, dogSounds, music, volume } = settings.value;
  const percent = Math.round(volume * 100);
  return (
    <section class="nd-section">
      <h3 class="nd-subtitle">{s.settings.sound.title}</h3>
      <Switch label={s.settings.sound.effects} checked={sound} onChange={(on) => updateSetting(settings, 'sound', on)} />
      <Switch label={s.settings.sound.dogSounds} checked={dogSounds} onChange={(on) => updateSetting(settings, 'dogSounds', on)} />
      <Switch label={s.settings.sound.music} checked={music} onChange={(on) => updateSetting(settings, 'music', on)} />
      <label class="nd-range">
        <span>{s.settings.sound.volume}</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={percent}
          aria-valuetext={s.settings.sound.volumeValue(percent)}
          onInput={(event) => updateSetting(settings, 'volume', Number(event.currentTarget.value) / 100)}
        />
        <output aria-hidden="true">{s.settings.sound.volumeValue(percent)}</output>
      </label>
    </section>
  );
}

function DisplaySection() {
  const { settings, hud } = useUi();
  const { reducedMotion, quality, keepDaytime } = settings.value;
  const text = s.settings.display;
  return (
    <section class="nd-section">
      <h3 class="nd-subtitle">{text.title}</h3>
      <Choices
        legend={text.motion}
        value={reducedMotion}
        options={MOTIONS.map((id) => ({ id, label: text.motionOptions[id] }))}
        onChange={(value) => updateSetting(settings, 'reducedMotion', value)}
      />
      <Choices
        legend={text.graphics}
        value={quality}
        options={QUALITIES.map((id) => ({ id, label: text.graphicsOptions[id] }))}
        onChange={(value) => updateSetting(settings, 'quality', value)}
      />
      {usesLocalClock(hud.value.features?.['home.daylight']) && (
        <Switch label={text.keepDaytime} checked={keepDaytime} onChange={(on) => updateSetting(settings, 'keepDaytime', on)} />
      )}
    </section>
  );
}
