import { describe, expect, it } from 'vitest';
import { clear, createLogger, entries, installLogger, LOG_CAPACITY, MAX_TEXT, type LoggerTargets } from './log';
import { formatEntry, formatLog } from './logText';

/** A console stand-in that remembers what passed through it. */
function fakeConsole() {
  const passed: { readonly level: 'warn' | 'error'; readonly args: readonly unknown[] }[] = [];
  const target: LoggerTargets['console'] = {
    warn: (...args: unknown[]) => {
      passed.push({ level: 'warn', args });
    },
    error: (...args: unknown[]) => {
      passed.push({ level: 'error', args });
    },
  };
  return { target, passed };
}

/** An Event carrying the extra fields a browser would set (ErrorEvent, PromiseRejectionEvent). */
function eventWith(type: string, fields: Record<string, unknown>): Event {
  return Object.assign(new Event(type), fields);
}

describe('ring buffer', () => {
  it('keeps only the newest entries, oldest first, and counts the ones it let go', () => {
    const logger = createLogger(3);
    for (const line of ['one', 'two', 'three', 'four', 'five']) logger.note(line);
    expect(logger.entries().map((e) => e.message)).toEqual(['three', 'four', 'five']);
    expect(logger.dropped()).toBe(2);
  });

  it('holds LOG_CAPACITY entries by default', () => {
    const logger = createLogger();
    for (let i = 0; i < LOG_CAPACITY + 25; i += 1) logger.note(`line ${i}`);
    const list = logger.entries();
    expect(list).toHaveLength(LOG_CAPACITY);
    expect(list[0]?.message).toBe('line 25');
    expect(list.at(-1)?.message).toBe(`line ${LOG_CAPACITY + 24}`);
  });

  it('folds identical lines in a row into one entry with a count', () => {
    let clock = 1000;
    const logger = createLogger(3);
    const uninstall = logger.install({ console: fakeConsole().target, events: null, now: () => clock });
    for (let i = 0; i < 50; i += 1) {
      clock += 16;
      logger.note('same line');
    }
    logger.note('another line');
    uninstall();
    const list = logger.entries();
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ message: 'same line', count: 50, at: 1016, lastAt: 1800 });
    expect(list[1]).toMatchObject({ message: 'another line', count: 1 });
    expect(logger.dropped()).toBe(0);
  });

  it('does not fold lines that differ in level', () => {
    const fake = fakeConsole();
    const logger = createLogger(5);
    const uninstall = logger.install({ console: fake.target, events: null });
    fake.target.warn('same words');
    fake.target.error('same words');
    uninstall();
    expect(logger.entries().map((e) => e.level)).toEqual(['warn', 'error']);
  });

  it('clear empties the buffer and the dropped count', () => {
    const logger = createLogger(2);
    for (const line of ['a', 'b', 'c']) logger.note(line);
    logger.clear();
    expect(logger.entries()).toEqual([]);
    expect(logger.dropped()).toBe(0);
    logger.note('d');
    expect(logger.entries().map((e) => e.message)).toEqual(['d']);
  });

  it('cuts long messages so a logged blob cannot hold on to memory', () => {
    const logger = createLogger(2);
    logger.note('x'.repeat(MAX_TEXT * 3));
    expect(logger.entries()[0]?.message.length).toBe(MAX_TEXT + 1);
  });

  it('returns the same snapshot until something changes', () => {
    const logger = createLogger(4);
    logger.note('a');
    const first = logger.entries();
    expect(logger.entries()).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    logger.note('b');
    expect(logger.entries()).not.toBe(first);
  });

  it('tells subscribers once per burst, after the current step', async () => {
    const logger = createLogger(10);
    let calls = 0;
    const unsubscribe = logger.subscribe(() => {
      calls += 1;
    });
    logger.note('a');
    logger.note('b');
    logger.note('c');
    expect(calls).toBe(0);
    await Promise.resolve();
    expect(calls).toBe(1);
    unsubscribe();
    logger.note('d');
    await Promise.resolve();
    expect(calls).toBe(1);
  });
});

describe('capture', () => {
  it('records console.warn and console.error and still passes every call through', () => {
    const fake = fakeConsole();
    const logger = createLogger(10);
    const uninstall = logger.install({ console: fake.target, events: null, now: () => 5 });
    const problem = new TypeError('the bowl id was unknown');
    fake.target.warn('A gentle warning', { count: 2 });
    fake.target.error('Something did not load', problem);
    uninstall();

    expect(fake.passed).toEqual([
      { level: 'warn', args: ['A gentle warning', { count: 2 }] },
      { level: 'error', args: ['Something did not load', problem] },
    ]);
    const [warn, error] = logger.entries();
    expect(warn).toMatchObject({ level: 'warn', source: 'console', message: 'A gentle warning {"count":2}', detail: null, at: 5 });
    expect(error).toMatchObject({ level: 'error', source: 'console', message: 'Something did not load TypeError: the bowl id was unknown' });
    expect(error?.detail).toContain('the bowl id was unknown');
  });

  it('records uncaught errors and unhandled rejections from the window', () => {
    const events = new EventTarget();
    const logger = createLogger(10);
    const uninstall = logger.install({ console: fakeConsole().target, events });
    const thrown = new Error('render step did not finish');
    events.dispatchEvent(eventWith('error', { message: 'Uncaught Error: render step did not finish', error: thrown, filename: '/src/main.ts', lineno: 3, colno: 9 }));
    events.dispatchEvent(eventWith('error', { message: 'Script error.', error: null, filename: 'https://example.test/x.js', lineno: 1, colno: 2 }));
    events.dispatchEvent(eventWith('unhandledrejection', { reason: new RangeError('volume out of range') }));
    events.dispatchEvent(eventWith('unhandledrejection', { reason: 'plain reason' }));
    uninstall();

    expect(logger.entries().map((e) => [e.source, e.message])).toEqual([
      ['error', 'Uncaught Error: render step did not finish'],
      ['error', 'Script error.'],
      ['rejection', 'RangeError: volume out of range'],
      ['rejection', 'plain reason'],
    ]);
    expect(logger.entries()[0]?.detail).toContain('render step did not finish');
    expect(logger.entries()[1]?.detail).toBe('https://example.test/x.js:1:2');
    expect(logger.entries().every((e) => e.level === 'error')).toBe(true);
  });

  it('records resources that did not load (plain error events from elements)', () => {
    // Resource errors do not bubble; the logger listens in the capture phase to see them.
    class FakeImage extends EventTarget {
      readonly tagName = 'IMG';
      readonly src = '/dogs/example/poster.webp';
    }
    const image = new FakeImage();
    const logger = createLogger(4);
    const uninstall = logger.install({ console: fakeConsole().target, events: image });
    image.dispatchEvent(new Event('error'));
    uninstall();
    expect(logger.entries()[0]).toMatchObject({ message: 'A resource did not load (img)', detail: '/dogs/example/poster.webp' });
  });

  it('describes values without walking huge or cyclic object graphs', () => {
    const fake = fakeConsole();
    const logger = createLogger(10);
    const uninstall = logger.install({ console: fake.target, events: null });
    const cyclic: Record<string, unknown> = { name: 'loop' };
    cyclic.self = cyclic;
    class Scene {
      readonly meshes = new Array(10_000).fill({ vertices: new Array(100).fill(0) });
    }
    const huge = { items: Array.from({ length: 10_000 }, (_, i) => ({ i })) };
    fake.target.warn(cyclic);
    fake.target.warn(new Scene());
    fake.target.warn(huge);
    fake.target.warn(undefined, null, 3, 4n, Symbol('cue'), function namedFunction() {});
    uninstall();

    const [first, second, third, fourth] = logger.entries().map((e) => e.message);
    expect(first).toBe('{"name":"loop","self":"[seen]"}');
    expect(second).toBe('[Scene]');
    expect(third?.length).toBeLessThanOrEqual(MAX_TEXT + 1);
    expect(fourth).toBe('undefined null 3 4 Symbol(cue) [function namedFunction]');
  });

  it('never throws into the code that logged, even for values that resist inspection', () => {
    const fake = fakeConsole();
    const logger = createLogger(4);
    const uninstall = logger.install({ console: fake.target, events: null });
    const stubborn = new Proxy(
      {},
      {
        getPrototypeOf: () => {
          throw new Error('no peeking');
        },
      },
    );
    expect(() => fake.target.warn(stubborn)).not.toThrow();
    uninstall();
    expect(fake.passed).toHaveLength(1); // still passed through to the real console
    expect(logger.entries()).toHaveLength(0); // the line is skipped rather than half-recorded
  });

  it('installs once, and uninstalling restores the console and stops listening', () => {
    const fake = fakeConsole();
    const { warn, error } = fake.target;
    const events = new EventTarget();
    const logger = createLogger(10);
    const first = logger.install({ console: fake.target, events });
    const second = logger.install({ console: fake.target, events });
    expect(second).toBe(first);
    fake.target.warn('once');
    expect(logger.entries()).toHaveLength(1); // not recorded twice
    first();
    expect(fake.target.warn).toBe(warn);
    expect(fake.target.error).toBe(error);
    events.dispatchEvent(eventWith('unhandledrejection', { reason: 'after uninstall' }));
    fake.target.warn('after uninstall');
    expect(logger.entries()).toHaveLength(1);
  });

  it('leaves a wrapper added after it in place when uninstalled', () => {
    const fake = fakeConsole();
    const logger = createLogger(4);
    const uninstall = logger.install({ console: fake.target, events: null });
    const later = (...args: unknown[]) => fake.passed.push({ level: 'warn', args });
    fake.target.warn = later;
    uninstall();
    expect(fake.target.warn).toBe(later);
  });

  it('the boot exports share one logger', () => {
    const fake = fakeConsole();
    const uninstall = installLogger({ console: fake.target, events: null });
    clear();
    fake.target.error('seen by the dev panel');
    uninstall();
    expect(entries().map((e) => e.message)).toEqual(['seen by the dev panel']);
    clear();
    expect(entries()).toEqual([]);
  });
});

describe('copy text', () => {
  it('writes one line per entry with repeats and indented details, after a header', () => {
    const logger = createLogger(4);
    const fake = fakeConsole();
    let clock = Date.UTC(2026, 11, 15, 9, 30);
    const uninstall = logger.install({ console: fake.target, events: null, now: () => clock });
    fake.target.warn('soft warning');
    clock += 1000;
    fake.target.warn('soft warning');
    fake.target.error(new Error('first\nsecond'));
    uninstall();

    const [repeated, withDetail] = logger.entries();
    expect(formatEntry(repeated!)).toBe('2026-12-15T09:30:00.000Z warn console x2 (last 2026-12-15T09:30:01.000Z): soft warning');
    // The stack follows the message, every line indented under it.
    expect(formatEntry(withDetail!).startsWith('2026-12-15T09:30:01.000Z error console: Error: first\nsecond\n  Error: first\n  second')).toBe(true);
    expect(formatLog(logger.entries(), ['build line']).split('\n').slice(0, 3)).toEqual(['build line', '', formatEntry(repeated!)]);
    expect(formatLog([], ['build line'])).toBe('build line\n\n(no entries)');
  });
});
