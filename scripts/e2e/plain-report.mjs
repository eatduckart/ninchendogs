/**
 * A browser run told in plain text, for the job log and for the one file a job may keep. The
 * repository is public, and what Playwright writes about a case that did not pass can quote the
 * page: a locator's own message, its page copy (error-context.md), a trace, a picture. This reporter
 * writes only what the repository already shows: the case, how it ended, the lines of our own test
 * files it had reached, plain numbers, and the notes a case chose to print. Nothing else of a
 * message is ever copied.
 *
 *   reporter: [['./scripts/e2e/plain-report.mjs', { outputFile: 'dev-dist/run.txt', notes: 'night: ' }]]
 *
 * The file grows as the run goes, so a run that is stopped still leaves it, with the case under way last.
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';

// eslint-disable-next-line no-control-regex -- terminal colours
const COLOURS = /\u001b\[[0-9;]*m/g;
const FRAME = /^\s*at .*?\(?((?:[A-Za-z]:)?[^():]+):(\d+):\d+\)?$/;
/** A value is copied only when it is a bare number or one of these words. */
const PLAIN = /^(Expected|Received)[^:\n]*:\s+((?:[<>]=? )?-?\d+(?:\.\d+)?|true|false|null|undefined)$/;

/** What kind of ending it was, in our own words. */
function kindOf(message) {
  if (/^Test timeout of \d+ms exceeded/.test(message)) return 'the case ran out of time';
  if (/expect\(|Expected|toBe|toHave/.test(message)) return 'an expectation was not met';
  if (/Timeout \d+ms exceeded/.test(message)) return 'a step ran out of time';
  if (/Target (page|closed)|has been closed|crashed/.test(message)) return 'the page closed early';
  return 'a step did not finish';
}

/** Our own lines in an error, the innermost first: `{ file, line, source }`. */
export function linesOf(error, root) {
  const stack = String(error.stack ?? '').replace(COLOURS, '');
  const frames = stack.split('\n').flatMap((text) => {
    const frame = FRAME.exec(text);
    return frame ? [{ file: frame[1], line: Number(frame[2]) }] : [];
  });
  if (error.location) frames.unshift(error.location);
  const seen = new Set();
  return frames.flatMap(({ file, line }) => {
    const path = relative(root, resolve(root, file)).split(sep).join('/');
    const at = `${path}:${line}`;
    if (!path.startsWith('e2e/') || seen.has(at)) return [];
    seen.add(at);
    let source = '';
    try {
      source = (readFileSync(resolve(root, path), 'utf8').split(/\r?\n/)[line - 1] ?? '').trim();
    } catch {
      // The place alone still says where to look.
    }
    return [{ file: path, line, source }];
  });
}

/** An error in plain lines: its kind, any bare numbers, and where in our files it was. */
export function plainError(error, root) {
  const message = String(error.message ?? error.value ?? '').replace(COLOURS, '').replace(/^Error: /, '');
  const values = message.split('\n').flatMap((text) => {
    const value = PLAIN.exec(text.trim());
    return value ? [`${value[1].toLowerCase()} ${value[2]}`] : [];
  });
  return [
    [kindOf(message), ...values.slice(0, 2)].join(', '),
    ...linesOf(error, root).map(({ file, line, source }) => `at ${file}:${line}${source && `: ${source}`}`),
  ];
}

const ENDINGS = { passed: 'passed', failed: 'did not pass', timedOut: 'did not pass', skipped: 'left out', interrupted: 'stopped part way' };

export default class PlainReport {
  constructor({ outputFile, notes, write = (text) => process.stdout.write(text), root = process.cwd() } = {}) {
    this.root = root;
    this.write = write;
    this.notes = notes;
    this.file = outputFile && resolve(root, outputFile);
    this.half = '';
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, '');
  }

  say(line) {
    this.write(`${line}\n`);
    if (this.file) appendFileSync(this.file, `${line}\n`);
  }

  onBegin(_config, suite) {
    this.suite = suite;
    this.say(`${suite.allTests().length} cases`);
  }

  onTestBegin(test, result) {
    const project = test.parent.project()?.name;
    const again = result.retry > 0 ? `, try ${result.retry + 1}` : '';
    this.say(`- ${test.title} (${[project, `${this.place(test.location)}${again}`].filter(Boolean).join(', ')})`);
  }

  /** Only whole lines a case marked as notes. Anything else printed stays out. */
  onStdOut(chunk) {
    if (!this.notes) return;
    const lines = (this.half + String(chunk)).split('\n');
    this.half = lines.pop() ?? '';
    for (const line of lines) if (line.startsWith(this.notes)) this.say(`  - ${line.slice(this.notes.length).trim()}`);
  }

  onTestEnd(test, result) {
    this.say(`  - ${ENDINGS[result.status] ?? 'ended'} after ${(result.duration / 1000).toFixed(1)} s`);
    if (result.status === 'skipped') return;
    for (const error of result.errors) {
      const [what, ...where] = plainError(error, this.root);
      this.say(`  - ${what}`);
      for (const line of where) this.say(`    - ${line}`);
      const spot = linesOf(error, this.root)[0];
      if (process.env.GITHUB_ACTIONS && spot && result.retry === test.retries) {
        this.write(`::error file=${spot.file},line=${spot.line},title=${test.title.replace(/[%\r\n:,]/g, ' ')}::${what}\n`);
      }
    }
  }

  /** Something outside any case, such as a file that does not load. */
  onError(error) {
    const [what, ...where] = plainError(error, this.root);
    this.say(`- Outside a case: ${what}`);
    for (const line of where) this.say(`  - ${line}`);
  }

  onEnd() {
    const count = {};
    for (const test of this.suite?.allTests() ?? []) {
      const ending = { expected: 'passed', unexpected: 'did not pass', flaky: 'passed on a later try', skipped: 'left out or not reached' }[test.outcome()];
      count[ending] = (count[ending] ?? 0) + 1;
    }
    this.say(`In all: ${Object.entries(count).map(([ending, n]) => `${n} ${ending}`).join(', ') || 'nothing ran'}`);
  }

  place({ file, line }) {
    return `${relative(this.root, file).split(sep).join('/')}:${line}`;
  }

  printsToStdio() {
    return true;
  }
}
