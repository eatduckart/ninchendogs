/**
 * Systems read packs, never dog names: no source file outside src/dogs/ may mention a registered
 * dog's id or name, in code or in comments. That covers the game, the asset and setup scripts,
 * the end-to-end and rules tests, and the root config files; pack-like data (such as the Meshy
 * pipeline's dogs.json) and the docs are not code and may name the dogs. Words are matched whole
 * and case-insensitively, and the parts of identifiers count as words (camelCase, snake_case,
 * kebab-case), so a dog's name cannot hide inside a variable either.
 */
import { describe, expect, it } from 'vitest';
import { devPacks } from './registry';

const SOURCES = import.meta.glob<string>([
  '../**/*.{ts,tsx,css}', '!./**',
  '../../scripts/**/*.{js,mjs,ts,py,sh}',
  '../../e2e/**/*.ts',
  '../../tests/**/*.ts',
  '../../*.{ts,js,html}',
], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** A glob key (relative to this folder) as a path from the repository root. */
const repoPath = (file: string): string => (file.startsWith('../../') ? file.slice(6) : `src/${file.slice(3)}`);

/** Lower-case words of a line, splitting identifiers at case changes, digits and separators. */
function words(text: string): string[] {
  return text
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter(Boolean);
}

const containsRun = (haystack: readonly string[], needle: readonly string[]) =>
  haystack.some((_, start) => needle.every((word, offset) => haystack[start + offset] === word));

/** Each dog's id and name, once per distinct word sequence (an id often is its name in lower case). */
const PHRASES = [...new Map(devPacks().flatMap((pack) => [pack.id, pack.name])
  .map((text) => [words(text).join(' '), { text, words: words(text) }])).values()];

describe('dog names stay inside src/dogs', () => {
  it('splits identifiers into words', () => {
    expect(words('fooBar BAZ_QUX quux-corge HTTPServer item2go')).toEqual(
      ['foo', 'bar', 'baz', 'qux', 'quux', 'corge', 'http', 'server', 'item', '2', 'go'],
    );
  });

  it('scans the source tree, the scripts, the other tests and the root config', () => {
    const files = Object.keys(SOURCES).map(repoPath);
    for (const prefix of ['src/', 'scripts/', 'e2e/', 'tests/']) expect(files.some((file) => file.startsWith(prefix)), prefix).toBe(true);
    expect(files).toContain('vite.config.ts');
    // Python asset scripts are scanned when present; the scan must not depend on any existing.
    expect(PHRASES.length).toBeGreaterThan(0);
  });

  it('finds no dog id or name in any other source file', () => {
    const hits: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      text.split('\n').forEach((line, index) => {
        const lineWords = words(line);
        for (const phrase of PHRASES) {
          if (containsRun(lineWords, phrase.words)) hits.push(`${repoPath(file)}:${index + 1} mentions "${phrase.text}"`);
        }
      });
    }
    expect(hits).toEqual([]);
  });
});
