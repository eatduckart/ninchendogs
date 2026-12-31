/**
 * Boot: the logger first, then settings, the UI, the service worker, the save, sound and the
 * game. Nothing here waits at the top level, and nothing names a dog: the roster comes from
 * src/dogs/registry.ts and every system reads packs. Sign-in and cloud sync (src/account) start
 * only after the home is on screen, and Firebase loads only as its own chunk, when sign-in is
 * offered, tapped or this device was signed in before.
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import { createAccount } from './account/account';
import { relayPageVisibility } from './account/pageVisibility';
import { bindAudioLifecycle, createAudio } from './audio';
import { DAYPARTS, musicUrl } from './audio/daypart';
import { BUILD, VERSION_LABEL } from './config/build';
import { loadSettings, saveSettings, type Settings } from './config/settings';
import { enterDevMode } from './dev/enter';
import { devTestPackRequested, sessionRandomness } from './dev/flags';
import { installLogger } from './dev/log';
import { startWithReleaseSet } from './dev/releaseSet';
import { DOG_PACKS, devPacks } from './dogs/registry';
import { isStandalone, keepForOffline, registerServiceWorker, requestPersistentStorage, setBeforeUpdate } from './pwa';
import { deviceId } from './save/device';
import { cloudSlotFor } from './save/slot';
import { openSaveStore, type SaveStatus, type SaveUnavailableReason } from './save/store';
import { savedRoom } from './shell/arranging';
import { createGame } from './shell/game';
import { BOOTING_HUD } from './shell/hudModel';
import { browserDeviceHints, resolveQuality } from './shell/quality';
import { createSaveSession, watchSaveProgress, type SaveSession } from './shell/saveSession';
import { mountUi, type StorageUi } from './ui';
import { PHONE_LANDSCAPE_QUERY } from './ui/hooks';
import type { HudModel } from './ui/types';

/** `?dev=1` turns dev mode on for this device, with the January set the first time away from the family site, and `?dev=0` off (D8). */
function devModeFromUrl(settings: Settings): Settings {
  const flag = new URLSearchParams(location.search).get('dev');
  if (flag === '1' && !settings.devMode) startWithReleaseSet(location.hostname);
  return flag === '1' || flag === '0' ? { ...settings, devMode: flag === '1' } : settings;
}

/** Takes the dev flag out of the address, so a choice made by the version taps outlives a reload. */
function forgetDevFlag(): void {
  const url = new URL(location.href);
  url.searchParams.delete('dev');
  history.replaceState(history.state, '', url);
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

type SafeStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Web storage, or null where the browser refuses it (private modes, storage switched off). */
function safeStore(get: () => Storage): SafeStore | null {
  try {
    return get();
  } catch {
    return null;
  }
}

function copyToClipboard(text: string): Promise<boolean> {
  try {
    return navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
  } catch {
    return Promise.resolve(false);
  }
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
  // The device slot and the cloud slot are the same: a preview never touches the real save.
  const slot = cloudSlotFor(location.hostname);
  const saves = openSaveStore(slot, writer).then((store) => createSaveSession(store, writer));
  let session: SaveSession | undefined;
  void saves.then((opened) => { session = opened; });
  // Reflects device storage immediately: starts in 'opening' until the store resolves, then tracks real storage.
  const storageStatus = signal<SaveStatus>('opening');
  const storageUnavailable = signal<SaveUnavailableReason | null>(null);
  const storageUnsaved = signal<boolean>(false);
  const storageWriteFailed = signal<boolean>(false);
  const storage: StorageUi = {
    status: storageStatus,
    unavailableReason: storageUnavailable,
    hasUnsavedChanges: storageUnsaved,
    writeFailed: storageWriteFailed,
    async retryStorage() {
      return (await saves).real.retryStorage();
    },
  };
  // Refresh into a new version only once the latest change is confirmed durable on this device.
  setBeforeUpdate(async (timeoutMs) => (await saves).flushDurable(timeoutMs));
  const device = browserDeviceHints();
  // Dev mode can add the dev-only test dog, to prove a new pack loads with no other change.
  const packs = () => (devTestPackRequested(settings.peek().devMode) ? devPacks() : DOG_PACKS);
  // A dev-mode ?seed= replays the same session (motion audits); otherwise every session is fresh.
  const randomness = sessionRandomness(settings.peek().devMode, location.search, { seed: randomSeed, random: Math.random });
  const game = createGame({
    canvas: stageCanvas,
    freshCanvas: freshStageCanvas,
    settings,
    hud,
    audio,
    saves,
    arrangement: () => {
      const store = session?.active();
      return store && store.walletBalance() !== null ? savedRoom(store.current()) : undefined;
    },
    packs,
    quality: () => resolveQuality(settings.peek().quality, device),
    seed: randomness.seed,
    random: randomness.random,
    // The worker installs the full roster with the shell. Only music and any optional
    // development packs need a first-visit copy in the runtime caches.
    onReady: () => {
      void keepForOffline([
        ...packs().filter((pack) => !DOG_PACKS.includes(pack))
          .flatMap((pack) => (pack.mark ? [pack.model.url, pack.mark.url] : [pack.model.url])),
        ...DAYPARTS.map((daypart) => musicUrl(daypart)),
      ]);
      // A device that was signed in restores its session (or finishes a return from Google's
      // page) now, in the background; a guest loads nothing.
      account.resume();
    },
  });
  // Sign-in and cloud sync. Creating it does no I/O; the game's onReady resumes a session.
  const account = createAccount({
    hostname: location.hostname,
    origin: location.origin,
    search: location.search,
    devBuild: import.meta.env.DEV,
    emulatorEnv: import.meta.env.VITE_NINCHENDOGS_EMULATORS === '1',
    devMode: () => settings.peek().devMode,
    standalone: isStandalone,
    userAgent: navigator.userAgent,
    local: safeStore(() => localStorage),
    session: safeStore(() => sessionStorage),
    saves,
    writer,
    slot,
    load: (options) => import('./account/firebase').then((m) => m.createFirebaseClient(options)),
    onPulled: () => game.progressArrived(),
    setTimeout: (run, ms) => window.setTimeout(run, ms),
    clearTimeout: (handle) => window.clearTimeout(handle),
    clipboard: copyToClipboard,
  });

  mountUi(document.getElementById('app') ?? document.body, { hud, settings, actions: game.actions, version: VERSION_LABEL, account: account.api, storage });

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
  let wasOn = devMode.peek();
  effect(() => {
    const entered = devMode.value && !wasOn;
    wasOn = devMode.value;
    if (!devMode.value) return;
    const open = (): void => {
      void import('./dev').then(({ openDevTools }) => openDevTools({ hooks: game.dev, settings, version: VERSION_LABEL, account: account.dev }));
    };
    if (!entered) return open();
    // This effect follows dev mode alone, not the save that is read on the way in.
    untracked(() => void enterDevMode({
      hostname: location.hostname, hooks: game.dev, stillOn: () => devMode.peek(), open,
      reload: () => {
        forgetDevFlag();
        location.reload();
      },
    }));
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
    // Hidden: write the device save first, then sync what changed (best effort; the page may be
    // frozen mid-way, and the next visit catches up). Visible: pull what other devices added.
    relayPageVisibility(document, () => session.real.flush(), (hidden) => account.pageVisibility(hidden));
    addEventListener('pagehide', flush);
    watchSaveProgress(session, () => game.progressArrived());
    // Mirror the real store's status into the UI signals, and ask for persistent storage once a
    // real write has completed (the browser decides quietly).
    let wrote = false;
    let persistedRequested = false;
    effect(() => {
      const status = session.real.status.value;
      storageStatus.value = status;
      storageUnavailable.value = session.real.unavailableReason.value;
      storageUnsaved.value = session.real.hasUnsavedChanges.value;
      storageWriteFailed.value = session.real.writeFailed.value;
      if (status === 'saving') wrote = true;
      if (!persistedRequested && wrote && status === 'saved') {
        persistedRequested = true;
        void requestPersistentStorage();
      }
    });
  });

  addEventListener('online', () => account.online());

  game.start();
}

void boot();
