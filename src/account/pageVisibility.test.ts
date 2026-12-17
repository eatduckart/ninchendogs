import { describe, expect, it, vi } from 'vitest';
import { relayPageVisibility, type VisibilitySource } from './pageVisibility';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

class FakeDocument implements VisibilitySource {
  visibilityState: DocumentVisibilityState = 'visible';
  private readonly listeners: (() => void)[] = [];
  addEventListener(_type: 'visibilitychange', listener: () => void): void {
    this.listeners.push(listener);
  }
  set(state: DocumentVisibilityState): void {
    this.visibilityState = state;
    for (const listener of this.listeners) listener();
  }
}

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('relayPageVisibility', () => {
  it('writes the device save first, then says the page is hidden', async () => {
    const doc = new FakeDocument();
    const write = deferred();
    const flush = vi.fn(() => write.promise);
    const onChange = vi.fn();
    relayPageVisibility(doc, flush, onChange);
    doc.set('hidden');
    expect(flush).toHaveBeenCalledOnce();
    expect(onChange).not.toHaveBeenCalled();
    write.resolve();
    await flushPromises();
    expect(onChange.mock.calls).toEqual([[true]]);
    doc.set('visible');
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('drops a late "hidden" when the page is back on screen before the write settles', async () => {
    const doc = new FakeDocument();
    const write = deferred();
    const onChange = vi.fn();
    relayPageVisibility(doc, () => write.promise, onChange);
    doc.set('hidden');
    doc.set('visible');
    write.resolve();
    await flushPromises();
    // The last word is "visible": the sync checks stay on while the page is on screen.
    expect(onChange.mock.calls).toEqual([[false]]);
  });

  it('still says hidden when the page went away again before the first write settled', async () => {
    const doc = new FakeDocument();
    const first = deferred();
    const second = deferred();
    const writes = [first.promise, second.promise];
    const onChange = vi.fn();
    relayPageVisibility(doc, () => writes.shift() ?? Promise.resolve(), onChange);
    doc.set('hidden');
    doc.set('visible');
    doc.set('hidden');
    first.resolve();
    second.resolve();
    await flushPromises();
    expect(onChange.mock.calls.at(-1)).toEqual([true]);
  });
});
