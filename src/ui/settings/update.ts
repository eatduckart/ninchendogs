import type { Signal } from '@preact/signals';
import type { Settings } from '../../config/settings';

/** Settings are replaced, never mutated, so the shell's effects see every change. */
export function updateSetting<K extends keyof Settings>(settings: Signal<Settings>, key: K, value: Settings[K]): void {
  if (settings.value[key] === value) return;
  settings.value = { ...settings.value, [key]: value };
}
