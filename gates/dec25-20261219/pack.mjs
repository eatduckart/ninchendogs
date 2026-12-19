/**
 * Optional offline handoff. Run from the checkout with a new output directory:
 * node gates/dec25-20261219/pack.mjs --out <new-directory> [--gate g3 --gate g6]
 * The originals also open directly from disk. Only images explicitly listed in the
 * screened round are included. The single-file editions need no app, server or account.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { out: { type: 'string' }, gate: { type: 'string', multiple: true } } });
const rounds = new Map([['g3', 'g3-wardrobe'], ['g4', 'g4-care'], ['g6', 'g6-offer']]);
const requested = new Set(values.gate ?? rounds.keys());
for (const id of requested) if (!rounds.has(id)) throw new Error('Choose g3, g4 or g6.');
if (!values.out) throw new Error('Choose a fresh folder with --out.');
const dir = import.meta.dirname;
const text = (file) => readFileSync(join(dir, file), 'utf8').replaceAll('\r\n', '\n');
const data = (file) => readFileSync(join(dir, file)).toString('base64');
const hash = (source) => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'";

function font(family, cut) {
  const base = '../../node_modules/@fontsource-variable/' + family.toLowerCase();
  const file = base + '/files/' + family.toLowerCase() + '-latin-' + cut + '-normal.woff2';
  return [
    '/* ' + text(base + '/LICENSE').replaceAll('*/', '* /') + ' */',
    '@font-face{font-family:"' + family + '";font-weight:100 900;font-display:swap;',
    'src:url(data:font/woff2;base64,' + data(file) + ') format("woff2")}',
  ].join('\n');
}

// Keep the stock renderer and leave the hosted database and footer out of the portable file.
const kit = text('../kit/kit.js');
const footer = kit.indexOf('// Footer: always visible.');
if (footer < 0) throw new Error('Review the kit footer before building this round.');
// The renderer calls dirty() on edits. The local reply panel handles both input and change.
const cards = kit.slice(0, footer) + 'function dirty() {}\n}\n';
const replies = text('review.js');
const styles = [font('Fraunces', 'full'), font('Geist', 'wght'), text('../kit/kit.css'), text('review.css')].join('\n');
const policy = [
  "default-src 'none'", 'style-src ' + hash(styles), 'script-src ' + hash(replies) + ' ' + hash(cards),
  'font-src data:', 'img-src data:', "connect-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ');

function portable(folder) {
  const root = folder + '/';
  const source = text(root + 'index.html');
  const edition = source
    .replace(/<meta http-equiv="Content-Security-Policy".*?>/, () => '<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    .replace(/<link rel="stylesheet".*?>\s*<link rel="stylesheet".*?>/, () => '<style>' + styles + '</style>')
    .replace(/<script src="[^"]+\/review\.js".*?><\/script>/, () => '<script>' + replies + '</script>\n<script>' + cards + '</script>')
    .replace(/"src":\s*"([a-z-]+\.png)"/g, (_, name) => {
      const bytes = readFileSync(join(dir, root, name));
      if (bytes.toString('ascii', 1, 4) !== 'PNG') throw new Error('Check the local image for ' + name + '.');
      return '"src": "data:image/png;base64,' + bytes.toString('base64') + '"';
    });
  if (!edition.includes('<style>') || !edition.includes('<script>') || /<script src=|<link rel="stylesheet"/.test(edition)) {
    throw new Error('Check the offline styles and scripts for ' + folder + '.');
  }
  return edition;
}

const files = [...requested].map((id) => {
  const folder = rounds.get(id);
  return [folder + '.html', portable(folder)];
});
const out = resolve(values.out);
mkdirSync(out);
for (const [name, html] of files) {
  writeFileSync(join(out, name), html, { flag: 'wx' });
  console.log(name);
}
