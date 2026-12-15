/**
 * Boot: the logger first, then settings, the UI, the service worker, the save, sound and the
 * game. Nothing here waits at the top level, and nothing names a dog: the roster comes from
 * src/dogs/registry.ts and every system reads packs.
 */
import { computed, effect, signal } from '@preact/signals';
import { bindAudioLifecycle, createAudio } from './audio';
import { DAYPARTS, musicUrl } from './audio/daypart';
import { BUILD, VERSION_LABEL } from './config/build';
import { loadSettings, saveSettings, type Settings } from './config/settings';
import { devTestPackRequested } from './dev/flags';
import { installLogger } from './dev/log';
import { DOG_PACKS, devPacks } from './dogs/registry';
import { MESHOPT_DECODER_URL } from './engine/loaders';
import { keepForOffline, registerServiceWorker, requestPersistentStorage, setBeforeUpdate } from './pwa';
import { deviceId } from './save/device';
import { saveSlotFor } from './save/slot';
import { openSaveStore } from './save/store';
import { SOFA_MODEL } from './scenes/home/sofa';
import { createGame } from './shell/game';
import { BOOTING_HUD } from './shell/hudModel';
import { browserDeviceHints, resolveQuality } from './shell/quality';
import { createSaveSession } from './shell/saveSession';
import { mountUi } from './ui';
import { PHONE_LANDSCAPE_QUERY } from './ui/hooks';
import type { HudModel } from './ui/types';

/** `?dev=1` turns dev mode on for this device, `?dev=0` off (D8). */
function devModeFromUrl(settings: Settings): Settings {
  const flag = new URLSearchParams(location.search).get('dev');
  return flag === '1' || flag === '0' ? { ...settings, devMode: flag === '1' } : settings;
}

function stageCanvas(): HTMLCanvasElement {
  const canvas = document.getElementById('stage');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('index.html has no canvas#stage.');
  return canvas;
}

/** A lost GPU context cannot be used again: the retry draws on a new canvas in the same place. */
function freshStageCanvas(): HTMLCanvasElement {
  const old = stageCanvas();
  const fresh = document.createElement('canvas');
  fresh.id = old.id;
  fresh.setAttribute('aria-hidden', 'true');
  old.replaceWith(fresh);
  return fresh;
}

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

async function boot(): Promise<void> {
  installLogger();

  const settings = signal(devModeFromUrl(loadSettings()));
  const hud = signal<HudModel>(BOOTING_HUD);
  const audio = createAudio(settings.peek());
  bindAudioLifecycle(audio);
  registerServiceWorker();

  const writer = { device: deviceId(), build: BUILD.sha, now: Date.now };
  const saves = openSaveStore(saveSlotFor(location.hostname, false), writer).then((store) => createSaveSession(store, writer));
  const device = browserDeviceHints();
  // Dev mode can add the dev-only test dog, to prove a new pack loads with no other change.
  const packs = () => (devTestPackRequested(settings.peek().devMode) ? devPacks() : DOG_PACKS);
  const game = createGame({
    canvas: stageCanvas,
    freshCanvas: freshStageCanvas,
    settings,
    hud,
    audio,
    saves,
    packs,
    quality: () => resolveQuality(settings.peek().quality, device),
    seed: randomSeed,
    random: Math.random,
    // Every dog in the roster (model and mark), not only those at home, the furniture and every
    // daypart's music stay playable offline from the very first visit, so choosing who's home
    // offline never waits on a download.
    onReady: () => void keepForOffline([
      ...packs().flatMap((pack) => (pack.mark ? [pack.model.url, pack.mark.url] : [pack.model.url])),
      SOFA_MODEL.url,
      MESHOPT_DECODER_URL,
      ...DAYPARTS.map((daypart) => musicUrl(daypart)),
    ]),
  });

  mountUi(document.getElementById('app') ?? document.body, { hud, settings, actions: game.actions, version: VERSION_LABEL });

  // Settings: kept on this device and applied live.
  effect(() => {
    const next = settings.value;
    saveSettings(next);
    audio.applySettings(next);
    game.applySettings(next);
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => game.applySettings(settings.peek()));

  // Dev tools load only while dev mode is on, as their own chunk; they remove themselves when it turns off.
  const devMode = computed(() => settings.value.devMode);
  effect(() => {
    if (!devMode.value) return;
    void import('./dev').then(({ openDevTools }) => openDevTools({ hooks: game.dev, settings, version: VERSION_LABEL }));
  });

  // A phone held sideways shows the rotate-back note over everything: play pauses meanwhile, so
  // no want rises while the dogs cannot be cared for, and nothing is drawn behind the note.
  const sideways = matchMedia(PHONE_LANDSCAPE_QUERY);
  game.setPaused(sideways.matches);
  sideways.addEventListener('change', () => game.setPaused(sideways.matches));

  // Layout changes: resize, rotation, fold, URL bar, and a move to a screen with another pixel ratio.
  const resize = (): void => game.resize();
  addEventListener('resize', resize);
  addEventListener('orientationchange', resize);
  visualViewport?.addEventListener('resize', resize);
  const watchPixelRatio = (): void => {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
      resize();
      watchPixelRatio();
    }, { once: true });
  };
  watchPixelRatio();

  // A phone may close a hidden tab without warning: write what is unsaved first.
  void saves.then((session) => {
    const flush = (): void => void session.real.flush();
    // Refresh into a new version only once the save is written.
    setBeforeUpdate(() => session.real.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
    addEventListener('pagehide', flush);
    // Once something has really been written, ask the browser to keep it (it decides quietly).
    let wrote = false;
    const stop = effect(() => {
      const status = session.real.status.value;
      if (status === 'saving') wrote = true;
      if (wrote && status === 'saved') {
        queueMicrotask(() => stop());
        void requestPersistentStorage();
      }
    });
  });

  game.start();
}

void boot();
