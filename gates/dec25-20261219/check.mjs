/**
 * Local-only smoke check for the source pages and their portable copies.
 * node gates/dec25-20261219/check.mjs [--gate g3 --gate g6]
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempDisposableSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const temporary = mkdtempDisposableSync(join(tmpdir(), 'review-check-'));
const out = join(temporary.path, 'pages');
const here = import.meta.dirname;
try {
  execFileSync(process.execPath, [join(here, 'pack.mjs'), '--out', out, ...process.argv.slice(2)], { stdio: 'inherit' });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const file of readdirSync(out)) {
      const folder = basename(file, '.html');
      for (const pagePath of [join(here, folder, 'index.html'), join(out, file)]) {
        const page = await browser.newPage({ offline: true, hasTouch: true, reducedMotion: 'reduce' });
        try {
          await check(page, pathToFileURL(pagePath).href, file);
        } finally {
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  temporary.remove();
}

async function check(page, url, file) {
  const issues = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (msg) => { if (msg.type() === 'error') issues.push(msg.text()); });
  page.on('request', (request) => {
    if (!/^(file|blob|data):/.test(request.url())) issues.push('A request went outside the local review');
  });
  // Exercise manual copy without reading or writing the system clipboard.
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto(url);
  const expected = file.startsWith('g4-') ? 3 : 1;
  assert.equal(await page.locator('.opts').count(), expected);
  assert.equal(await page.locator('.opt:has(:checked) .badge').count(), expected);
  for (const width of [1440, 884, 390, 340, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  for (const opener of await page.locator('details summary').all()) await opener.tap();
  for (const image of await page.locator('details img').all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate((element) => element.decode());
    assert(await image.getAttribute('alt'));
  }
  const options = page.locator('.opts').first().locator('input');
  await options.first().focus();
  await page.keyboard.press('ArrowRight');
  assert(await options.last().isChecked());
  const summary = page.locator('#summary');
  await page.locator('#approve').tap();
  const approved = await summary.inputValue();
  assert(approved.includes('\nApproved\n'));
  await page.locator('#copy').tap();
  assert(await summary.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length));
  const incoming = page.waitForEvent('download');
  await page.locator('#download').tap();
  const stream = await (await incoming).createReadStream();
  let downloaded = '';
  for await (const chunk of stream.setEncoding('utf8')) downloaded += chunk;
  assert.equal(downloaded, approved + '\n');
  await page.reload();
  assert.equal(await summary.inputValue(), approved);
  assert(await options.last().isChecked());
  await options.first().check();
  assert(await summary.isHidden());
  const feedback = page.locator('#fb-toggle');
  await feedback.tap();
  await feedback.tap();
  assert(await summary.isHidden());
  assert(await page.locator('#approve').isHidden());
  await page.locator('#fb-text').fill('A different option, please.');
  await feedback.tap();
  const note = await summary.inputValue();
  assert(note.includes('A different option, please.') && !note.includes('Approved'));
  await page.reload();
  assert.equal(await summary.inputValue(), note);
  await page.locator('#cancel').tap();
  await page.evaluate(() => Object.defineProperty(window, 'localStorage', { get() { throw Error('Storage off'); } }));
  await page.locator('#approve').tap();
  assert((await page.locator('#status').innerText()).includes('This tab'));
  assert((await summary.inputValue()).includes('Approved'));
  assert.deepEqual(issues, []);
  console.log(file, url.endsWith('/index.html') ? 'source' : 'portable', 'checked offline');
}
