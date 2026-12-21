// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../../config/settings';
import type { OutfitDef } from '../../dogs/types';
import { en } from '../../strings/en';
import { byTestId, click, dogChip, mountApp, readyHud, settle } from '../test-harness';
import { exportSaveCopy } from './saveFile';

type Mounted = ReturnType<typeof mountApp>;
let app: Mounted | null = null;

afterEach(() => {
  app?.unmount();
  app = null;
});

function openSettings(options: Parameters<typeof mountApp>[0] = {}): Mounted {
  app = mountApp(options);
  click(byTestId(app.host, 'open-settings'));
  return app;
}

function sheet(m: Mounted): HTMLDialogElement {
  const dialog = m.host.querySelector<HTMLDialogElement>('dialog.nd-sheet');
  if (!dialog) throw new Error('Settings sheet is not open');
  return dialog;
}

function tapVersion(m: Mounted, times: number, gapMs = 300) {
  for (let i = 0; i < times; i += 1) {
    m.clock.advanceBy(gapMs);
    click(byTestId(m.host, 'version-label'));
  }
}

describe('settings sheet', () => {
  test('opens as a modal sheet and closes back to the settings button', () => {
    const m = openSettings();
    expect(sheet(m).open).toBe(true);
    expect(sheet(m).getAttribute('aria-labelledby')).toBeTruthy();
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    expect(m.host.querySelector('dialog.nd-sheet')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
  });

  test('shows the version label', () => {
    const m = openSettings();
    expect(byTestId(m.host, 'version-label').textContent).toBe('Version 1.2.3 · test');
  });

  test.each(['local-clock', 'local-clock-lamps'] as const)('offers the daytime choice with %s room light', (choice) => {
    const m = openSettings({ hud: { ...readyHud([]), features: { 'home.daylight': 'daytime' } } });
    expect(sheet(m).textContent).not.toContain('Keep daytime');
    act(() => { m.hud.value = { ...m.hud.value, features: { 'home.daylight': choice } }; });
    const toggle = [...sheet(m).querySelectorAll<HTMLInputElement>('input[role="switch"]')]
      .find((input) => input.closest('label')?.textContent?.includes('Keep daytime'));
    expect(toggle?.checked).toBe(false);
    click(toggle!);
    expect(m.settings.value.keepDaytime).toBe(true);
  });
});

describe('seven taps on the version', () => {
  test('toggle dev mode on, say so, and tell the shell', () => {
    const m = openSettings();
    tapVersion(m, 6);
    expect(m.settings.value.devMode).toBe(false);
    tapVersion(m, 1);
    expect(m.settings.value.devMode).toBe(true);
    expect(m.devModeChanged).toHaveBeenLastCalledWith(true);
    expect(sheet(m).textContent).toContain(en.devMode.on);
  });

  test('seven more toggle it back off', () => {
    const m = openSettings({ settings: { ...DEFAULT_SETTINGS, devMode: true } });
    tapVersion(m, 7);
    expect(m.settings.value.devMode).toBe(false);
    expect(m.devModeChanged).toHaveBeenLastCalledWith(false);
    expect(sheet(m).textContent).toContain(en.devMode.off);
  });

  test('slow taps never toggle it', () => {
    const m = openSettings();
    tapVersion(m, 14, 2000);
    expect(m.settings.value.devMode).toBe(false);
    expect(m.devModeChanged).not.toHaveBeenCalled();
  });

  test('other settings are kept when dev mode changes', () => {
    const m = openSettings({ settings: { ...DEFAULT_SETTINGS, volume: 0.35, music: false } });
    tapVersion(m, 7);
    expect(m.settings.value).toEqual({ ...DEFAULT_SETTINGS, volume: 0.35, music: false, devMode: true });
  });
});

describe("who's home today", () => {
  const three = readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper'), dogChip('c', 'Basil')]);
  const tile = (m: Mounted, id: string) => byTestId(m.host, `home-${id}`) as HTMLInputElement;

  test('lists everyone and every dog in the roster, with no explanation text', () => {
    const m = openSettings({ hud: three });
    const group = tile(m, 'everyone').closest('fieldset');
    expect(tile(m, 'everyone').checked).toBe(true);
    for (const id of ['a', 'b', 'c']) expect(tile(m, id).checked).toBe(true);
    expect(group?.querySelectorAll('p')).toHaveLength(0);
    expect(group?.textContent).toBe(`${en.settings.home.title}${en.settings.home.everyone}NovaJuniperBasil`);
  });

  test('never becomes empty: at least one dog always stays ticked, and no dog tile is disabled', () => {
    const m = openSettings({ hud: three });
    click(tile(m, 'a'));
    expect(m.settings.value.whoIsHome).toEqual(['b', 'c']);
    expect(m.actions.setWhoIsHome).toHaveBeenLastCalledWith(['b', 'c']);
    click(tile(m, 'b'));
    expect(m.settings.value.whoIsHome).toEqual(['c']);
    expect(tile(m, 'c').disabled).toBe(false);
    click(tile(m, 'c'));
    expect(m.settings.value.whoIsHome).toEqual(['c']);
    expect(tile(m, 'c').checked).toBe(true);
    for (const id of ['a', 'b', 'c']) expect(tile(m, id).disabled).toBe(false);
    expect(m.actions.setWhoIsHome).toHaveBeenCalledTimes(2);
  });

  test("each dog's tile carries the dog's mark beside the name, ticked or not", () => {
    const marked = readyHud([dogChip('a', 'Nova', { mark: '/dogs/a/mark.png' }), dogChip('b', 'Juniper')]);
    const m = openSettings({ hud: marked, settings: { ...DEFAULT_SETTINGS, whoIsHome: ['b'] } });
    const label = tile(m, 'a').closest('label');
    expect(tile(m, 'a').checked).toBe(false);
    expect(label?.querySelector('.nd-mark img')?.getAttribute('src')).toBe('/dogs/a/mark.png');
    expect(label?.querySelector('.nd-mark')?.getAttribute('data-size')).toBe('small');
    expect(label?.textContent).toBe('Nova');
    expect(tile(m, 'b').closest('label')?.querySelector('.nd-mark')).toBeNull();
    expect(tile(m, 'everyone').closest('label')?.querySelector('.nd-mark')).toBeNull();
  });

  test('a mark that cannot be shown takes the others in the list with it, so no dog is shown without one beside a dog with one', () => {
    const outfits: OutfitDef[] = [{ id: 'everyday', labelKey: 'outfit.everyday', render: {} }];
    const marked = readyHud([
      dogChip('a', 'Nova', { mark: '/dogs/a/mark.png', outfits }),
      dogChip('b', 'Juniper', { mark: '/dogs/b/mark.png', outfits }),
    ]);
    const m = openSettings({ hud: marked });
    const home = tile(m, 'a').closest('fieldset')!;
    expect(home.querySelectorAll('.nd-mark')).toHaveLength(2);
    expect(sheet(m).querySelectorAll('.nd-mark')).toHaveLength(4);
    act(() => {
      home.querySelector('img[src="/dogs/b/mark.png"]')!.dispatchEvent(new Event('error'));
    });
    expect(home.querySelectorAll('.nd-mark')).toHaveLength(0);
    expect(tile(m, 'a').closest('label')?.textContent).toBe('Nova');
    expect(tile(m, 'b').closest('label')?.textContent).toBe('Juniper');
  });

  test('everyone brings every dog home again', () => {
    const m = openSettings({ hud: three, settings: { ...DEFAULT_SETTINGS, whoIsHome: ['b'] } });
    expect(tile(m, 'everyone').checked).toBe(false);
    click(tile(m, 'everyone'));
    expect(m.settings.value.whoIsHome).toBe('all');
    expect(m.actions.setWhoIsHome).toHaveBeenLastCalledWith('all');
    expect(tile(m, 'everyone').disabled).toBe(true);
  });

  test('ticking the remaining dogs one by one comes back to everyone', () => {
    const m = openSettings({ hud: three, settings: { ...DEFAULT_SETTINGS, whoIsHome: ['a'] } });
    click(tile(m, 'b'));
    expect(m.settings.value.whoIsHome).toEqual(['a', 'b']);
    click(tile(m, 'c'));
    expect(m.settings.value.whoIsHome).toBe('all');
  });
});

describe('the other settings', () => {
  test('sound effects, dog sounds and music each have a switch that writes only its own setting', () => {
    const m = openSettings();
    const switches = Array.from(sheet(m).querySelectorAll<HTMLInputElement>('input[role="switch"]'));
    expect(switches).toHaveLength(3);
    click(switches[0] as HTMLInputElement);
    expect(m.settings.value).toMatchObject({ sound: false, dogSounds: true, music: true });
    click(switches[1] as HTMLInputElement);
    expect(m.settings.value).toMatchObject({ sound: false, dogSounds: false, music: true });
    click(switches[2] as HTMLInputElement);
    expect(m.settings.value).toMatchObject({ sound: false, dogSounds: false, music: false });
  });

  test('volume moves in steps and is spoken as a percentage', () => {
    const m = openSettings();
    const slider = sheet(m).querySelector<HTMLInputElement>('input[type="range"]');
    if (!slider) throw new Error('no volume slider');
    expect(slider.getAttribute('aria-valuetext')).toBe('80%');
    act(() => {
      slider.value = '40';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(m.settings.value.volume).toBeCloseTo(0.4);
  });

  test('reduced motion follows the choice and is mirrored on the page', () => {
    const m = openSettings();
    expect(document.documentElement.dataset.motion).toBe('system');
    const on = Array.from(sheet(m).querySelectorAll('label')).find((l) => l.textContent === en.settings.display.motionOptions.on);
    click(on?.querySelector('input') as HTMLInputElement);
    expect(m.settings.value.reducedMotion).toBe('on');
    expect(document.documentElement.dataset.motion).toBe('on');
  });

  test('graphics offers auto, low, balanced and high', () => {
    const m = openSettings();
    const labels = Array.from(sheet(m).querySelectorAll('fieldset'))
      .find((f) => f.querySelector('legend')?.textContent === en.settings.display.graphics)
      ?.querySelectorAll('label');
    expect(Array.from(labels ?? []).map((l) => l.textContent)).toEqual(['Automatic', 'Low', 'Balanced', 'High']);
    const high = Array.from(labels ?? []).find((l) => l.textContent === 'High');
    click(high?.querySelector('input') as HTMLInputElement);
    expect(m.settings.value.quality).toBe('high');
  });

  test('a Wardrobe section holds the outfits, with no switch in front of it', () => {
    const outfits: OutfitDef[] = [{ id: 'everyday', labelKey: 'outfit.everyday', render: {} }];
    const m = openSettings({ hud: readyHud([dogChip('b', 'Juniper', { outfits })]) });
    const section = byTestId(sheet(m), 'settings-wardrobe');
    expect(section.querySelector('h3')?.textContent).toBe(en.outfits.title);
    expect(en.outfits.title).toBe('Wardrobe');
  });

  test('outfits appear only for dogs whose pack has them', () => {
    const outfits: OutfitDef[] = [
      { id: 'everyday', labelKey: 'outfit.everyday', render: {} },
      { id: 'christmas', labelKey: 'outfit.christmas', months: [12], render: {} },
    ];
    const m = openSettings({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper', { outfits, outfit: 'seasonal' })]) });
    const legends = Array.from(sheet(m).querySelectorAll('legend')).map((l) => l.textContent);
    expect(legends).toContain(en.outfits.forDog('Juniper'));
    expect(legends).not.toContain(en.outfits.forDog('Nova'));
    const group = Array.from(sheet(m).querySelectorAll('fieldset')).find((f) => f.querySelector('legend')?.textContent === en.outfits.forDog('Juniper'));
    const options = Array.from(group?.querySelectorAll('label') ?? []);
    expect(options.map((l) => l.textContent)).toEqual(['Follow the seasons', 'No outfit', 'Everyday', 'Christmas']);
    expect(options[0]?.querySelector('input')?.checked).toBe(true);
    click(options[3]?.querySelector('input') as HTMLInputElement);
    expect(m.actions.setOutfit).toHaveBeenCalledExactlyOnceWith('b', 'christmas');
  });

  test("each dog's outfit choice carries the dog's mark", () => {
    const outfits: OutfitDef[] = [{ id: 'everyday', labelKey: 'outfit.everyday', render: {} }];
    const m = openSettings({ hud: readyHud([dogChip('b', 'Juniper', { outfits, mark: '/dogs/b/mark.png' })]) });
    const legend = Array.from(sheet(m).querySelectorAll('legend')).find((l) => l.textContent === en.outfits.forDog('Juniper'));
    expect(legend?.querySelector('.nd-mark img')?.getAttribute('src')).toBe('/dogs/b/mark.png');
  });

  test('a manual outfit choice shows as chosen, and Follow the seasons is offered to go back', () => {
    const outfits: OutfitDef[] = [
      { id: 'everyday', labelKey: 'outfit.everyday', render: {} },
      { id: 'christmas', labelKey: 'outfit.christmas', months: [12], render: {} },
    ];
    const m = openSettings({ hud: readyHud([dogChip('b', 'Juniper', { outfits, outfit: 'everyday' })]) });
    const tiles = Array.from(byTestId(sheet(m), 'settings-wardrobe').querySelectorAll('label'));
    expect(tiles.filter((l) => l.querySelector('input')?.checked).map((l) => l.textContent)).toEqual(['Everyday']);
    click(tiles.find((l) => l.textContent === 'Follow the seasons')?.querySelector('input') as HTMLInputElement);
    expect(m.actions.setOutfit).toHaveBeenCalledExactlyOnceWith('b', 'seasonal');
  });

  test('no Wardrobe section when no pack has outfits', () => {
    const m = openSettings();
    expect(sheet(m).querySelector('[data-testid="settings-wardrobe"]')).toBeNull();
    expect(sheet(m).textContent).not.toContain(en.outfits.title);
  });

  test('the install button shows only when the browser offers an install', () => {
    const m = openSettings();
    expect(m.host.querySelector('[data-testid="install"]')).toBeNull();
    act(() => {
      m.pwa.installAvailable.value = true;
    });
    click(byTestId(m.host, 'install'));
    expect(m.pwa.promptInstall).toHaveBeenCalledOnce();
  });

  test('about and privacy are there in plain words', () => {
    const m = openSettings();
    const paragraphs = Array.from(sheet(m).querySelectorAll('p')).map((p) => p.textContent);
    for (const line of en.settings.about.privacy) expect(paragraphs).toContain(line);
    expect(sheet(m).textContent).toContain(en.settings.about.body);
    expect(sheet(m).textContent).not.toMatch(/arrives soon/);
  });

  test('sign-in and sync sits between your progress and about', () => {
    const m = openSettings();
    const titles = Array.from(sheet(m).querySelectorAll('h3')).map((h) => h.textContent);
    const at = (title: string) => titles.indexOf(title);
    expect(at(en.account.title)).toBe(at(en.settings.progress.title) + 1);
    expect(at(en.settings.about.title)).toBe(at(en.account.title) + 1);
  });
});

describe('save a copy and load a copy', () => {
  test('progress buttons keep focus and wait for the current copy', async () => {
    const m = openSettings();
    let finish!: (value: Blob) => void;
    m.actions.exportSave.mockImplementationOnce(() => new Promise<Blob>((resolve) => { finish = resolve; }));
    const save = byTestId(m.host, 'save-copy') as HTMLButtonElement;
    const load = byTestId(m.host, 'load-copy') as HTMLButtonElement;
    save.focus();
    click(save);
    expect([save, load].map((button) => [button.disabled, button.getAttribute('aria-disabled')])).toEqual([[false, 'true'], [false, 'true']]);
    expect(document.activeElement).toBe(save);
    click(save);
    await settle(() => finish(new Blob(['{}'])));
    expect(m.actions.exportSave).toHaveBeenCalledOnce();
    expect(save.getAttribute('aria-disabled')).not.toBe('true');
  });

  test('loading a copy also guards both controls against repeat taps', async () => {
    const m = openSettings();
    const input = byTestId(m.host, 'load-copy-file') as HTMLInputElement;
    const file = new File(['{}'], 'copy.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    let finish!: () => void;
    m.actions.importSave.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const load = byTestId(m.host, 'load-copy');
    load.focus();
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(document.activeElement).toBe(load);
    expect(load.getAttribute('aria-disabled')).toBe('true');
    click(byTestId(m.host, 'save-copy'));
    await settle(() => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      finish();
    });
    expect(m.actions.importSave).toHaveBeenCalledOnce();
    expect(m.actions.exportSave).not.toHaveBeenCalled();
    expect(load.getAttribute('aria-disabled')).not.toBe('true');
  });

  test('the same export helper uses the local date and can stop after an account change', async () => {
    const m = openSettings({ ios: true });
    const date = new Date(2026, 0, 4, 23, 59);
    let current = true;
    const ui = { ...m, storage: m.saveStorage };
    const pending = exportSaveCopy(ui, date, () => current);
    current = false;
    expect(await pending).toBe('cancelled');
    expect(m.saveFile).not.toHaveBeenCalled();
    current = true;
    expect(await exportSaveCopy(ui, date, () => current)).toBe('saved');
    expect(m.saveFile.mock.calls[0]?.slice(1, 3)).toEqual(['ninchendogs-2026-01-04.json', { share: true }]);
    const currentSession = m.saveFile.mock.calls[0]?.[3];
    expect(currentSession?.()).toBe(true);
    act(() => { m.account.view.value = { ...m.account.view.peek(), session: 2 }; });
    expect(currentSession?.()).toBe(false);
  });

  test('storage opening, refused storage and a late recovery give distinct guidance', async () => {
    const m = openSettings({ saveStorage: { status: 'opening', hasUnsavedChanges: true } });
    const text = en.settings.progress;
    expect(byTestId(m.host, 'storage-status').textContent).toBe(text.storageOpening);
    expect(sheet(m).querySelector('[data-testid="retry-storage"]')).toBeNull();
    act(() => {
      m.saveStorage.status.value = 'unavailable';
      m.saveStorage.unavailableReason.value = 'unavailable';
    });
    expect(byTestId(m.host, 'storage-status').textContent).toBe(text.storageUnavailable);
    m.saveStorage.retryStorage.mockResolvedValueOnce(false);
    await settle(() => byTestId(m.host, 'retry-storage').click());
    expect(sheet(m).textContent).toContain(text.retryStorageStillUnavailable);
    act(() => {
      m.saveStorage.status.value = 'saved';
      m.saveStorage.unavailableReason.value = null;
      m.saveStorage.hasUnsavedChanges.value = false;
    });
    expect(sheet(m).querySelector('[data-testid="storage-status"]')).toBeNull();
    expect(sheet(m).textContent).toContain(text.retryStorageWorked);
    expect(sheet(m).textContent).not.toContain(text.retryStorageStillUnavailable);
    act(() => {
      m.saveStorage.status.value = 'unavailable';
      m.saveStorage.unavailableReason.value = 'newer';
    });
    expect(sheet(m).textContent).not.toContain(text.retryStorageWorked);
    expect(byTestId(m.host, 'storage-status').textContent).toBe(text.storageNewer);
    expect(sheet(m).querySelector('[data-testid="retry-storage"]')).toBeNull();
  });

  for (const move of [false, true]) {
    test(move ? 'a late storage retry keeps focus where the player moved it' : 'a successful retry returns focus to Save a copy', async () => {
      const m = openSettings({ saveStorage: { status: 'unavailable', unavailableReason: 'unavailable' } });
      const retry = byTestId(m.host, 'retry-storage');
      const save = byTestId(m.host, 'save-copy');
      const load = byTestId(m.host, 'load-copy');
      let finish!: (ok: boolean) => void;
      m.saveStorage.retryStorage.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
      retry.focus();
      click(retry);
      expect(document.activeElement).toBe(retry);
      if (move) load.focus();
      await settle(() => {
        m.saveStorage.status.value = 'saved';
        m.saveStorage.unavailableReason.value = null;
        finish(true);
      });
      expect(sheet(m).querySelector('[data-testid="retry-storage"]')).toBeNull();
      expect(document.activeElement).toBe(move ? load : save);
    });
  }

  test('an opening save waits for a readable copy and offers any new progress as a visit', async () => {
    const m = openSettings({ saveStorage: { status: 'opening' } });
    const button = byTestId(m.host, 'save-copy');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await settle(() => button.click());
    const ui = { ...m, storage: m.saveStorage };
    expect(await exportSaveCopy(ui)).toBe('waitForCopy');
    expect(m.actions.exportSave).not.toHaveBeenCalled();
    expect(m.saveFile).not.toHaveBeenCalled();
    act(() => { m.saveStorage.hasUnsavedChanges.value = true; });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    expect(button.textContent).toContain(en.settings.progress.saveHere);
    await settle(() => button.click());
    expect(m.saveFile).toHaveBeenCalledOnce();
    expect(sheet(m).textContent).toContain(en.settings.progress.savedHere);
    act(() => { m.saveStorage.status.value = 'saved'; });
    await settle(() => button.click());
    expect(sheet(m).textContent).toContain(en.settings.progress.saved);
  });

  test('save a copy exports the save and hands it over as a dated file', async () => {
    const m = openSettings();
    await settle(() => byTestId(m.host, 'save-copy').click());
    expect(m.actions.exportSave).toHaveBeenCalledOnce();
    const [blob, name, options] = m.saveFile.mock.calls[0] ?? [];
    expect(blob).toBeInstanceOf(Blob);
    expect(name).toMatch(/^ninchendogs-\d{4}-\d{2}-\d{2}\.json$/);
    expect(options).toEqual({ share: false });
    expect(sheet(m).textContent).toContain(en.settings.progress.saved);
  });

  test('a save that cannot be made says so gently', async () => {
    const m = openSettings();
    m.actions.exportSave.mockRejectedValueOnce(new Error('storage closed'));
    await settle(() => byTestId(m.host, 'save-copy').click());
    expect(sheet(m).textContent).toContain(en.settings.progress.saveTrouble);
  });

  test('load a copy merges the chosen file, and says nothing is replaced', async () => {
    const m = openSettings();
    expect(sheet(m).textContent).toContain(en.settings.progress.loadNote);
    const input = byTestId(m.host, 'load-copy-file') as HTMLInputElement;
    const file = new File(['{}'], 'copy.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await settle(() => input.dispatchEvent(new Event('change', { bubbles: true })));
    expect(m.actions.importSave).toHaveBeenCalledExactlyOnceWith(file);
    expect(sheet(m).textContent).toContain(en.settings.progress.loaded);
  });

  test('an unreadable file changes nothing and says so', async () => {
    const m = openSettings();
    m.actions.importSave.mockRejectedValueOnce(new Error('not a save'));
    const input = byTestId(m.host, 'load-copy-file') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'x.json')], configurable: true });
    await settle(() => input.dispatchEvent(new Event('change', { bubbles: true })));
    expect(sheet(m).textContent).toContain(en.settings.progress.loadTrouble);
  });
});
