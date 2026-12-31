import { describe, expect, it } from 'vitest';

/** The sim, its tests, placement data and the scene helpers it runs to judge a toss. */
const sources = Object.entries(import.meta.glob<string>([
  './*.ts', '../scenes/home/camera.ts', '../scenes/home/layout.ts', '../scenes/home/roomSize.ts', '../game/items.ts',
  '../scenes/home/arrangement.ts', '../scenes/home/grid.ts', '../scenes/home/furnish.ts',
], { query: '?raw', import: 'default', eager: true }))
  .map(([file, text]) => ({ file: file.startsWith('./') ? file.slice(2) : file, text }));

/** Patterns are assembled from pieces so this file never matches itself. */
const banned = (parts: readonly string[], flags = ''): RegExp => new RegExp(parts.join(''), flags);

describe('src/sim stays pure and deterministic', () => {
  it('scans the sim and the camera and layout math used by tosses', () => {
    expect(sources.map((s) => s.file)).toEqual(expect.arrayContaining([
      'world.ts', 'brain.ts', 'body.ts', 'world.test.ts', '../scenes/home/camera.ts', '../scenes/home/layout.ts', '../scenes/home/roomSize.ts', '../game/items.ts',
      '../scenes/home/arrangement.ts', '../scenes/home/grid.ts', '../scenes/home/furnish.ts',
    ]));
  });

  it.each([
    ['a wall clock', banned(['\\bDa', 'te\\b'])],
    ['performance timing', banned(['perfor', 'mance\\s*\\.\\s*now'])],
    ['unseeded randomness', banned(['Math\\s*\\.\\s*ran', 'dom'])],
    ['timers', banned(['\\b(set', 'Timeout|set', 'Interval|requestAnimation', 'Frame)\\b'])],
    ['the DOM or browser storage', banned(['\\b(docu', 'ment|local', 'Storage|navi', 'gator)\\b'])],
    ['Babylon or the UI', banned(["from '(@baby", 'lonjs|pre', 'act)'])],
  ])('uses no %s', (_, pattern) => {
    expect(sources.filter((s) => pattern.test(s.text)).map((s) => s.file)).toEqual([]);
  });

  it('never names a specific dog: behaviour comes only from pack data', () => {
    const names = banned(['\\b(re', 'my|lo', 'ki)\\b'], 'i');
    expect(sources.filter((s) => names.test(s.text)).map((s) => s.file)).toEqual([]);
  });
});
