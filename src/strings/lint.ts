/**
 * The gentle-copy rules every player-facing line obeys (guardrails 1 and 2, the house rules).
 * Pure, so any test that produces text can run it. Used by tests only; it never ships.
 */

/**
 * Words and phrases that never appear. The guardrail list, then neighbours of it that
 * would carry the same weight. Each also matches its common endings (s, ed, ing, ...).
 */
export const BANNED_WORDS: readonly string[] = [
  'death', 'died', 'passed', 'gone', 'miss', 'sick', 'ill', 'hurt', 'pain', 'sad', 'lonely',
  'hungry', 'starving', 'famished', 'thirsty', 'filthy', 'dirty', 'neglect', 'abandon',
  'punish', 'scold', 'bad dog', 'lose', 'lost', 'fail', 'streak', 'hurry', 'come back',
  "don't forget",
  'comes back', 'do not forget', 'dead', 'die', 'dies', 'dying', 'passing', 'pass away', 'memorial', 'in memory',
  'rest in peace', 'heaven', 'goodbye', 'farewell', 'losing', 'loneliness', 'alone', 'hunger',
  'starve', 'thirst', 'hurried', 'urgent', 'scared', 'afraid', 'fear', 'frighten', 'unwell',
  'injur', 'wound', 'limp', 'cower', 'vet', 'flea', 'storm', 'fight', 'cry', 'tears', 'guilt',
  'shame', 'naughty',
];

const ENDINGS = '(?:s|es|d|ed|ing|y|ly|ment|ness|ful|ure)?';
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Letters on either side mean a different word ("dismiss" is not "miss"). */
const bannedPatterns = BANNED_WORDS.map((word) => ({
  word,
  pattern: new RegExp(`(?<![\\p{L}'])${escape(word)}${ENDINGS}(?![\\p{L}])`, 'iu'),
}));

const FIRST_PERSON = /(?<![\p{L}'])(?:i|me|my|mine|myself|i'm|i've|i'll|i'd)(?![\p{L}'])/iu;
const ALL_CAPS = /(?<![\p{L}])\p{Lu}{2,}(?![\p{L}])/u;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|️/u;
const EXCLAMATION = /[!¡]/;

export interface LintProblem {
  readonly rule: 'banned word' | 'first person' | 'all caps' | 'emoji' | 'exclamation' | 'spacing';
  readonly detail: string;
}

export function lintText(text: string): LintProblem[] {
  const plain = text.replace(/[‘’]/g, "'");
  const problems: LintProblem[] = [];
  for (const { word, pattern } of bannedPatterns) {
    const found = pattern.exec(plain);
    if (found) problems.push({ rule: 'banned word', detail: `${found[0]} (${word})` });
  }
  const checks = [
    ['first person', FIRST_PERSON],
    ['all caps', ALL_CAPS],
    ['emoji', EMOJI],
    ['exclamation', EXCLAMATION],
  ] as const;
  for (const [rule, pattern] of checks) {
    const found = pattern.exec(plain);
    if (found) problems.push({ rule, detail: found[0] });
  }
  if (plain.trim() !== plain || plain.includes('  ') || plain.length === 0) {
    problems.push({ rule: 'spacing', detail: JSON.stringify(text) });
  }
  return problems;
}

export interface FoundString {
  readonly path: string;
  readonly text: string;
}

/** A stand-in name for templates; deliberately not the name of any dog pack. */
export const SAMPLE_NAME = 'Nova';

/**
 * Every string in a strings tree, with its path. Template functions are called with a
 * sample argument in each position, so their fixed wording is checked too.
 */
export function collectStrings(value: unknown, path = ''): FoundString[] {
  if (typeof value === 'string') return [{ path, text: value }];
  if (typeof value === 'function') {
    const args = Array.from({ length: value.length }, () => SAMPLE_NAME);
    return collectStrings((value as (...a: string[]) => unknown)(...args), `${path}()`);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => collectStrings(inner, path ? `${path}.${key}` : key));
  }
  return [];
}
