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
import type { SaveStatus, SaveUnavailableReason } from '../save/store';
import { App } from './App';
import type { StorageUi } from './deps';
import type { MediaQueryLike, UiEnv } from './env';
import type { PwaApi } from './pwa';
import { FakeClock, MemoryStorage } from './test-fakes';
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
  return { phase: 'ready', progress: 1, dogs, roster: dogs.map(({ id, name, mark }) => ({ id, name, mark })), closeUp: null, waterLevel: null, caption: null, careMoments: 0, ...extra };
}

/** Fake actions, each a spy. */
export function fakeActions() {
  const actions = {
    serveFood: vi.fn<GameActions['serveFood']>(),
    serveWater: vi.fn<GameActions['serveWater']>(),
    tossToy: vi.fn<GameActions['tossToy']>(),
    call: vi.fn<GameActions['call']>(),
    enterCloseUp: vi.fn<GameActions['enterCloseUp']>(),
    leaveCloseUp: vi.fn<GameActions['leaveCloseUp']>(),
    pet: vi.fn<GameActions['pet']>(),
    setOutfit: vi.fn<GameActions['setOutfit']>(),
    buyPiece: vi.fn<GameActions['buyPiece']>(() => false),
    arrange: vi.fn<GameActions['arrange']>(),
    setWhoIsHome: vi.fn<GameActions['setWhoIsHome']>(),
    careOpened: vi.fn<GameActions['careOpened']>(),
    choosingToy: vi.fn<GameActions['choosingToy']>(),
    exportSave: vi.fn<GameActions['exportSave']>(async () => new Blob(['{}'], { type: 'application/json' })),
    importSave: vi.fn<GameActions['importSave']>(async () => {}),
    retryLoad: vi.fn<GameActions['retryLoad']>(),
  } satisfies GameActions;
  return { actions };
}

export function fakePwa(platform: { readonly ios?: boolean; readonly standalone?: boolean } = {}) {
  return {
    updateReady: signal(false),
    installAvailable: signal(false),
    applyUpdate: vi.fn<PwaApi['applyUpdate']>(async () => ({ status: 'applied' })),
    promptInstall: vi.fn<PwaApi['promptInstall']>(async () => 'accepted'),
    isStandalone: () => platform.standalone ?? false,
    isIos: () => platform.ios ?? false,
  } satisfies PwaApi;
}

export function fakeStorage(initial: {
  readonly status?: SaveStatus;
  readonly unavailableReason?: SaveUnavailableReason | null;
  readonly hasUnsavedChanges?: boolean;
  readonly writeFailed?: boolean;
} = {}) {
  const status = signal<SaveStatus>(initial.status ?? 'saved');
  const unavailableReason = signal<SaveUnavailableReason | null>(initial.unavailableReason ?? null);
  const hasUnsavedChanges = signal<boolean>(initial.hasUnsavedChanges ?? false);
  const writeFailed = signal<boolean>(initial.writeFailed ?? false);
  return {
    status,
    unavailableReason,
    hasUnsavedChanges,
    writeFailed,
    retryStorage: vi.fn<StorageUi['retryStorage']>(async () => true),
  };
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
  readonly saveStorage?: Parameters<typeof fakeStorage>[0];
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
  const { actions } = fakeActions();
  const pwa = fakePwa({ ios: options.ios });
  const devModeChanged = vi.fn<(on: boolean) => void>();
  const account = fakeAccount(options.account);
  const saveStorage = fakeStorage(options.saveStorage);
  act(() => {
    render(
      <App
        host={host}
        hud={hud}
        settings={settings}
        actions={actions}
        version="1.2.3 · test"
        devModeChanged={devModeChanged}
        account={account}
        storage={saveStorage}
        pwa={pwa}
        env={env}
      />,
      host,
    );
  });
  return {
    host, hud, settings, actions, pwa, env, clock, storage, saveStorage, media, saveFile, devModeChanged, account,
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
