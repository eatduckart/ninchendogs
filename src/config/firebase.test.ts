import { describe, expect, it } from 'vitest';
import { EMULATOR_SESSION_KEY, authDomainFor, emulatorsRequested, isLocalHost, signInFlowFor, signInHostFor } from './firebase';

const PREVIEW = 'ninchendogs--pr12-branch-abc123.web.app';

function memory(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('signInHostFor', () => {
  it.each([
    ['ninchendogs.com', 'live'],
    ['www.ninchendogs.com', 'live'],
    ['ninchendogs.web.app', 'live'],
    ['ninchendogs.firebaseapp.com', 'live'],
    [PREVIEW, 'preview'],
    ['ninchendogs--pr12-branch-abc123.firebaseapp.com', 'preview'],
    ['localhost', 'local'],
    ['127.0.0.1', 'local'],
    ['192.168.1.20', 'local'],
    ['example.com', 'local'],
  ])('%s is %s', (host, kind) => {
    expect(signInHostFor(host)).toBe(kind);
  });

  it('knows this machine', () => {
    expect(isLocalHost('localhost')).toBe(true);
    expect(isLocalHost('127.0.0.1')).toBe(true);
    expect(isLocalHost('[::1]')).toBe(true);
    expect(isLocalHost('game.localhost')).toBe(true);
    expect(isLocalHost('192.168.1.20')).toBe(false);
    expect(isLocalHost('localhost.example.com')).toBe(false);
  });
});

describe('emulatorsRequested', () => {
  it('is never on for a live or preview host, whatever is asked', () => {
    for (const hostname of ['ninchendogs.com', 'ninchendogs.web.app', PREVIEW]) {
      const session = memory();
      session.setItem(EMULATOR_SESSION_KEY, '1');
      expect(emulatorsRequested({ hostname, search: '?emulators=1', devBuild: true, session, envFlag: true })).toBe(false);
    }
  });

  it('is off on this machine unless asked', () => {
    expect(emulatorsRequested({ hostname: '127.0.0.1', search: '', devBuild: false, session: memory() })).toBe(false);
    expect(emulatorsRequested({ hostname: 'localhost', search: '', devBuild: true, session: memory() })).toBe(false);
  });

  it('turns on with ?emulators=1, stays on for the tab, and ?emulators=0 clears it', () => {
    const session = memory();
    expect(emulatorsRequested({ hostname: '127.0.0.1', search: '?emulators=1', devBuild: false, session })).toBe(true);
    expect(emulatorsRequested({ hostname: '127.0.0.1', search: '', devBuild: false, session })).toBe(true);
    expect(emulatorsRequested({ hostname: '127.0.0.1', search: '?emulators=0', devBuild: false, session })).toBe(false);
    expect(emulatorsRequested({ hostname: '127.0.0.1', search: '', devBuild: false, session })).toBe(false);
  });

  it("follows the dev build's env flag, never a production build's", () => {
    expect(emulatorsRequested({ hostname: 'localhost', search: '', devBuild: true, session: null, envFlag: true })).toBe(true);
    expect(emulatorsRequested({ hostname: 'localhost', search: '', devBuild: false, session: null, envFlag: true })).toBe(false);
  });

  it('allows a LAN address only for the dev server', () => {
    expect(emulatorsRequested({ hostname: '192.168.1.20', search: '?emulators=1', devBuild: true, session: null })).toBe(true);
    expect(emulatorsRequested({ hostname: '192.168.1.20', search: '?emulators=1', devBuild: false, session: null })).toBe(false);
    expect(emulatorsRequested({ hostname: 'example.com', search: '?emulators=1', devBuild: true, session: null })).toBe(false);
  });

  it('still works when storage is switched off', () => {
    const off = {
      getItem: () => {
        throw new Error('storage is switched off');
      },
      setItem: () => {
        throw new Error('storage is switched off');
      },
      removeItem: () => {
        throw new Error('storage is switched off');
      },
    };
    expect(emulatorsRequested({ hostname: 'localhost', search: '?emulators=1', devBuild: false, session: off })).toBe(true);
    expect(emulatorsRequested({ hostname: 'localhost', search: '', devBuild: false, session: off })).toBe(false);
  });
});

describe('signInFlowFor', () => {
  it('redirects only in the installed app on our own auth host', () => {
    expect(signInFlowFor({ hostname: 'ninchendogs.com', standalone: true, forced: null })).toBe('redirect');
    expect(signInFlowFor({ hostname: 'ninchendogs.web.app', standalone: true, forced: null })).toBe('redirect');
    expect(authDomainFor(PREVIEW)).not.toBe(PREVIEW);
    expect(signInFlowFor({ hostname: PREVIEW, standalone: true, forced: null })).toBe('popup');
    expect(signInFlowFor({ hostname: 'www.ninchendogs.com', standalone: true, forced: null })).toBe('popup');
  });

  it('uses a popup in a browser tab', () => {
    expect(signInFlowFor({ hostname: 'ninchendogs.com', standalone: false, forced: null })).toBe('popup');
    expect(signInFlowFor({ hostname: 'localhost', standalone: false, forced: null })).toBe('popup');
  });

  it('lets a forced choice win', () => {
    expect(signInFlowFor({ hostname: 'ninchendogs.com', standalone: true, forced: 'popup' })).toBe('popup');
    expect(signInFlowFor({ hostname: PREVIEW, standalone: false, forced: 'redirect' })).toBe('redirect');
  });
});
