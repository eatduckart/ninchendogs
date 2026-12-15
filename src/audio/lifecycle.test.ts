import { describe, expect, it, vi } from 'vitest';
import type { GameAudio } from './engine';
import { bindAudioLifecycle } from './lifecycle';

interface Registered {
  readonly listener: (event: object) => void;
  readonly capture: boolean;
}

class FakeTarget {
  readonly listeners = new Map<string, Registered>();
  addEventListener(type: string, listener: (event: object) => void, options?: AddEventListenerOptions): void {
    this.listeners.set(type, { listener, capture: options?.capture === true });
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  fire(type: string, init: { isTrusted?: boolean; key?: string } = {}): void {
    this.listeners.get(type)?.listener({ type, isTrusted: true, ...init });
  }
}

function setup() {
  const doc = Object.assign(new FakeTarget(), { hidden: false });
  const win = Object.assign(new FakeTarget(), { document: doc });
  const audio: GameAudio = {
    unlock: vi.fn(),
    applySettings: vi.fn(),
    play: vi.fn(),
    startMusic: vi.fn(),
    stopMusic: vi.fn(),
    suspend: vi.fn(),
    resume: vi.fn(),
  };
  const unbind = bindAudioLifecycle(audio, win as unknown as Window);
  return { audio, win, doc, unbind };
}

describe('bindAudioLifecycle', () => {
  it('unlocks on the gestures phones accept, in the capture phase', () => {
    const { audio, win } = setup();
    for (const type of ['click', 'pointerup', 'touchend', 'keydown']) {
      expect(win.listeners.get(type)?.capture).toBe(true);
      win.fire(type);
    }
    expect(audio.unlock).toHaveBeenCalledTimes(4);
  });

  it('never listens to pointerdown or touchstart', () => {
    const { win } = setup();
    expect(win.listeners.has('pointerdown')).toBe(false);
    expect(win.listeners.has('touchstart')).toBe(false);
  });

  it('ignores synthetic events and the Escape key', () => {
    const { audio, win } = setup();
    win.fire('click', { isTrusted: false });
    win.fire('keydown', { key: 'Escape' });
    expect(audio.unlock).not.toHaveBeenCalled();
    win.fire('keydown', { key: 'Enter' });
    expect(audio.unlock).toHaveBeenCalledTimes(1);
  });

  it('goes quiet while the page is hidden and resumes when it is shown', () => {
    const { audio, win, doc } = setup();
    doc.hidden = true;
    doc.fire('visibilitychange');
    expect(audio.suspend).toHaveBeenCalledTimes(1);
    win.fire('pageshow');
    expect(audio.resume).not.toHaveBeenCalled();
    doc.hidden = false;
    doc.fire('visibilitychange');
    expect(audio.resume).toHaveBeenCalledTimes(1);
    win.fire('pagehide');
    expect(audio.suspend).toHaveBeenCalledTimes(2);
    win.fire('pageshow');
    expect(audio.resume).toHaveBeenCalledTimes(2);
  });

  it('removes every listener it added', () => {
    const { win, doc, unbind } = setup();
    unbind();
    expect([...win.listeners.keys()]).toEqual([]);
    expect([...doc.listeners.keys()]).toEqual([]);
  });
});
