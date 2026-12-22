import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import PlainReport, { plainError } from './plain-report.mjs';

/** Stands in for anything only the page knows: a name, an address, a caption. */
const PRIVATE = 'Biscuit-the-example';
let root;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'plain-report-'));
  mkdirSync(join(root, 'e2e'));
  writeFileSync(join(root, 'e2e/room.spec.ts'), `one\n  await expect(note).toBeVisible();\nthree\n`);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const at = (line) => `    at ${join(root, 'e2e/room.spec.ts')}:${line}:9`;
const unmet = () => ({
  message: `\u001b[31mError: expect(locator).toBeVisible() failed\u001b[39m\n\nLocator: getByText('${PRIVATE}')\nReceived: "${PRIVATE}"\n  - locator resolved to <button data-testid="dog-pet-${PRIVATE}">Pet ${PRIVATE}</button>\n- button "Pet ${PRIVATE}" [ref=e8]`,
  stack: `Error: ${PRIVATE}\n    at file:///other/${PRIVATE}.js:1:2\n    at http://127.0.0.1/dogs/${PRIVATE}/model.glb:1:2\n${at(2)}`,
});
const testCase = (over = {}) => ({
  title: 'the room opens', location: { file: join(root, 'e2e/room.spec.ts'), line: 1 }, retries: 0,
  parent: { project: () => ({ name: 'phone' }) }, outcome: () => 'unexpected', ...over,
});

it('says what kind of ending it was and where, and copies nothing from the message', () => {
  const lines = plainError(unmet(), root);
  expect(lines).toEqual(['an expectation was not met', 'at e2e/room.spec.ts:2: await expect(note).toBeVisible();']);
});

it('copies a bare number, and no other value', () => {
  expect(plainError({ message: 'Error: expect(received).toBe(expected)\n\nExpected: >= 2\nReceived:    1' }, root)[0])
    .toBe('an expectation was not met, expected >= 2, received 1');
  expect(plainError({ message: `expect(received).toBe(expected)\n\nExpected: "${PRIVATE}"\nReceived: 3 ${PRIVATE}` }, root))
    .toEqual(['an expectation was not met']);
});

it('keeps a thrown value and a page message to itself', () => {
  expect(plainError({ value: `'${PRIVATE}'` }, root)).toEqual(['a step did not finish']);
  expect(plainError({ message: `page.evaluate: TypeError: http://127.0.0.1/dogs/${PRIVATE}/model.glb` }, root)).toEqual(['a step did not finish']);
  expect(plainError({ message: 'Test timeout of 5000ms exceeded.' }, root)).toEqual(['the case ran out of time']);
});

it('writes the log and the file as the run goes, with only the notes a case marked', () => {
  let log = '';
  const report = new PlainReport({ outputFile: 'out/run.txt', notes: 'night: ', root, write: (text) => { log += text; } });
  const one = testCase();
  report.onBegin({}, { allTests: () => [one] });
  report.onTestBegin(one, { retry: 0 });
  expect(readFileSync(join(root, 'out/run.txt'), 'utf8')).toBe('1 cases\n- the room opens (phone, e2e/room.spec.ts:1)\n');
  report.onStdOut(`[${PRIVATE}] loaded\nnight: 2 cou`);
  report.onStdOut(Buffer.from('nted\n'));
  report.onTestEnd(one, { status: 'failed', retry: 0, duration: 1234, errors: [unmet()], attachments: [{ name: PRIVATE }] });
  report.onError({ message: PRIVATE });
  report.onEnd();
  const kept = readFileSync(join(root, 'out/run.txt'), 'utf8');
  expect(kept).toBe([
    '1 cases',
    '- the room opens (phone, e2e/room.spec.ts:1)',
    '  - 2 counted',
    '  - did not pass after 1.2 s',
    '  - an expectation was not met',
    '    - at e2e/room.spec.ts:2: await expect(note).toBeVisible();',
    '- Outside a case: a step did not finish',
    'In all: 1 did not pass',
    '',
  ].join('\n'));
  expect(log.replace(/^::error.*\n/gm, '')).toBe(kept);
  expect(log + kept).not.toContain(PRIVATE);
});

it('without a file or notes it only writes the log', () => {
  let log = '';
  const report = new PlainReport({ root, write: (text) => { log += text; } });
  report.onStdOut(`night: ${PRIVATE}\n`);
  report.onEnd();
  expect(log).toBe('In all: nothing ran\n');
});
