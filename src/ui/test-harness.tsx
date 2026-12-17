/**
 * Shared fakes for the UI tests (never imported by the app): a switchable media query, and an
 * <App> mounted with a manual clock, memory storage, fake actions and a fake PWA module.
 * Dog names here are stand-ins, never the names of real dog packs.
 */
import { signal, type Signal } from '@preact/signals';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import { App } from './App';
import type { MediaQueryLike, UiEnv } from './env';
import type { PwaApi } from './pwa';
import { FakeClock, MemoryStorage } from './test-fakes';
import type { DogId } from '../dogs/types';
import type { AccountApi, AccountView, DogChip, GameActions, HudModel } from './types';

/** A media query a test can flip; listeners hear a change event like the real thing. */
export class FakeMediaQuery extends EventTarget {
  constructor(public matches = false) {
    super();
  }
  set(matches: boolean): void {
    this.matches = matches;
    this.dispatchEvent(new Event('change'));
  }
}

export function dogChip(id: string, name: string, extra: Partial<DogChip> = {}): DogChip {
  return { id, name, mark: null, mood: 'content', want: null, attentive: 0, outfit: 'seasonal', outfits: [], ...extra };
}

export function readyHud(dogs: readonly DogChip[], extra: Partial<HudModel> = {}): HudModel {
  return { phase: 'ready', progress: 1, dogs, roster: dogs.map(({ id, name, mark }) => ({ id, name, mark })), caption: null, careMoments: 0, ...extra };
}

/** Fake actions, plus `tapDog` and `tapFloor`: taps in the scene, as the shell reports them. */
export function fakeActions() {
  const watchers = new Set<(dog: DogId | null) => boolean | void>();
  const actions = {
    serveFood: vi.fn<GameActions['serveFood']>(),
    serveWater: vi.fn<GameActions['serveWater']>(),
    tossToy: vi.fn<GameActions['tossToy']>(),
    call: vi.fn<GameActions['call']>(),
    pet: vi.fn<GameActions['pet']>(),
    setOutfit: vi.fn<GameActions['setOutfit']>(),
    setWhoIsHome: vi.fn<GameActions['setWhoIsHome']>(),
    careOpened: vi.fn<GameActions['careOpened']>(),
    watchSceneTaps: vi.fn<GameActions['watchSceneTaps']>((onTap) => {
      watchers.add(onTap);
      return () => watchers.delete(onTap);
    }),
    exportSave: vi.fn<GameActions['exportSave']>(async () => new Blob(['{}'], { type: 'application/json' })),
    importSave: vi.fn<GameActions['importSave']>(async () => {}),
    retryLoad: vi.fn<GameActions['retryLoad']>(),
  } satisfies GameActions;
  return {
    actions,
    tapDog(dog: DogId): void {
      for (const onTap of watchers) onTap(dog);
    },
    /** A tap on the floor (or the wall); true when a watcher used it only to put something away. */
    tapFloor(): boolean {
      let putAway = false;
      for (const onTap of watchers) if (onTap(null) === true) putAway = true;
      return putAway;
    },
    watching: (): number => watchers.size,
  };
}

export function fakePwa(platform: { readonly ios?: boolean; readonly standalone?: boolean } = {}) {
  return {
    updateReady: signal(false),
    installAvailable: signal(false),
    applyUpdate: vi.fn<PwaApi['applyUpdate']>(),
    promptInstall: vi.fn<PwaApi['promptInstall']>(async () => 'accepted'),
    isStandalone: () => platform.standalone ?? false,
    isIos: () => platform.ios ?? false,
  } satisfies PwaApi;
}

/** A signed-out account with every action a spy; `view` is a signal the test can set. */
export function fakeAccount(view: Partial<AccountView> = {}) {
  const state = signal<AccountView>({
    status: 'signed-out',
    unavailable: null,
    returning: false,
    slow: false,
    label: null,
    sync: 'off',
    busy: false,
    deleteStep: null,
    notice: null,
    ...view,
  });
  return {
    view: state,
    prepare: vi.fn<AccountApi['prepare']>(),
    signIn: vi.fn<AccountApi['signIn']>(),
    cancelSignIn: vi.fn<AccountApi['cancelSignIn']>(),
    signOut: vi.fn<AccountApi['signOut']>(async () => {}),
    deleteCloudSave: vi.fn<AccountApi['deleteCloudSave']>(async () => {}),
    deleteAccount: vi.fn<AccountApi['deleteAccount']>(async () => {}),
    confirmWithGoogle: vi.fn<AccountApi['confirmWithGoogle']>(),
    keepAccount: vi.fn<AccountApi['keepAccount']>(),
    copyLink: vi.fn<AccountApi['copyLink']>(async () => true),
    clearNotice: vi.fn<AccountApi['clearNotice']>(),
  } satisfies AccountApi;
}

export interface MountOptions {
  readonly hud?: HudModel;
  readonly settings?: Settings;
  readonly storage?: MemoryStorage;
  readonly sideways?: boolean;
  readonly ios?: boolean;
  readonly account?: Partial<AccountView>;
}

export function mountApp(options: MountOptions = {}) {
  const host = document.createElement('div');
  host.id = 'app';
  document.body.append(host);
  const clock = new FakeClock();
  const storage = options.storage ?? new MemoryStorage();
  const media = new FakeMediaQuery(options.sideways ?? false);
  const saveFile = vi.fn<UiEnv['saveFile']>(async () => 'saved');
  const env: UiEnv = {
    storage,
    matchMedia: () => media as unknown as MediaQueryLike,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    now: clock.read,
    saveFile,
  };
  const hud: Signal<HudModel> = signal(options.hud ?? readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]));
  const settings = signal<Settings>(options.settings ?? DEFAULT_SETTINGS);
  const { actions, tapDog, tapFloor, watching } = fakeActions();
  const pwa = fakePwa({ ios: options.ios });
  const devModeChanged = vi.fn<(on: boolean) => void>();
  const account = fakeAccount(options.account);
  act(() => {
    render(
      <App host={host} hud={hud} settings={settings} actions={actions} version="1.2.3 · test" devModeChanged={devModeChanged} account={account} pwa={pwa} env={env} />,
      host,
    );
  });
  return {
    host, hud, settings, actions, pwa, env, clock, storage, media, saveFile, devModeChanged, account, watching,
    /** A tap on a dog in the scene, inside act() so the card it opens is drawn. */
    tapDog(dog: DogId) {
      act(() => tapDog(dog));
    },
    /** A tap on the floor or a prop in the scene; true when it only put something away (an open card). */
    tapFloor(): boolean {
      let putAway = false;
      act(() => {
        putAway = tapFloor();
      });
      return putAway;
    },
    /** Moves the manual clock inside act(), so any re-render it causes is flushed. */
    advance(ms: number) {
      act(() => clock.advanceBy(ms));
    },
    unmount() {
      act(() => render(null, host));
      host.remove();
    },
  };
}

export function byTestId(root: ParentNode, id: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!el) throw new Error(`No element with data-testid="${id}"`);
  return el;
}

export function click(el: Element): void {
  act(() => {
    (el as HTMLElement).click();
  });
}

/** Runs `start`, then lets every promise it set going finish before the DOM is checked. */
export async function settle(start: () => void): Promise<void> {
  await act(async () => {
    start();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
