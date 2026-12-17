/** Plain fakes for UI tests (never imported by the app): a manual clock and memory storage. */

/** Timers that only move when a test says so. Called unbound, like the browser's. */
export class FakeClock {
  now = 0;
  private seq = 0;
  private readonly queue = new Map<number, { readonly at: number; readonly run: () => void }>();

  readonly setTimeout = (run: () => void, ms: number): number => {
    this.seq += 1;
    this.queue.set(this.seq, { at: this.now + ms, run });
    return this.seq;
  };

  readonly clearTimeout = (handle: number): void => {
    this.queue.delete(handle);
  };

  readonly read = (): number => this.now;

  get pending(): number {
    return this.queue.size;
  }

  advanceTo(t: number): void {
    for (;;) {
      let next: [number, { readonly at: number; readonly run: () => void }] | undefined;
      for (const entry of this.queue) {
        if (!next || entry[1].at < next[1].at) next = entry;
      }
      if (!next || next[1].at > t) break;
      this.queue.delete(next[0]);
      this.now = next[1].at;
      next[1].run();
    }
    this.now = t;
  }

  advanceBy(ms: number): void {
    this.advanceTo(this.now + ms);
  }
}

export class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}
