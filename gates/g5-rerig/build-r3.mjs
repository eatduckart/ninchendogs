// Builds the G5 round 3 review page from artifacts/g5c/<dog>/index.json: every row shown is a
// screened render from the in-engine capture tool, today's rig beside the round 2 Meshy rig.
import fs from 'node:fs';
const root = 'C:/Users/archo/g/ninchendogs/';
const out = root + 'gates/g5-rerig/page-r3/';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const files = [];
const LABEL = { today: "Today's rig", round3: 'Meshy rig, round 3' };
const CAM = { side: ' (from the side)' };
// Owner-facing words per dog and motion. A motion missing here is not shown.
const WORDS = JSON.parse(fs.readFileSync(root + 'gates/g5-rerig/words-r3.json', 'utf8'));
function rowsFor(dog) {
  const idx = JSON.parse(fs.readFileSync(root + `artifacts/g5c/${dog}/index.json`, 'utf8'));
  const byKey = new Map(idx.rows.map((r) => [r.motion + '|' + r.camera, r]));
  const rows = [];
  for (const [key, w] of Object.entries(WORDS[dog].rows)) {
    const r = byKey.get(key);
    if (!r && !w.files) continue;
    if (!r) { const media = w.files.map((f) => { const name = f.as; fs.mkdirSync(out + dog, { recursive: true }); fs.copyFileSync(f.src, out + dog + "/" + name); files.push(dog + "/" + name); return { type: "video", src: dog + "/" + name, label: f.label, alt: w.title + ", " + f.label }; }); rows.push({ title: w.title + (w.view ? " (" + w.view + ")" : ""), note: w.note, media }); continue; }
    const media = [];
    for (const side of ['today', 'round3']) {
      const f = r[side] && r[side].file;
      if (!f || !fs.existsSync(root + f)) continue;
      const name = f.split('/').pop();
      fs.mkdirSync(out + dog, { recursive: true });
      fs.copyFileSync(root + f, out + dog + '/' + name);
      files.push(dog + '/' + name);
      media.push({ type: name.endsWith('.png') ? 'img' : 'video', src: dog + '/' + name, label: LABEL[side], alt: w.title + ', ' + LABEL[side] });
    }
    if (media.length) rows.push({ title: w.title + (w.view ? ' (' + w.view + ')' : ''), note: w.note, media });
  }
  return rows;
}
const gate = {
  id: 'G5', title: 'Meshy re-rig, round 3',
  cards: WORDS.cards.map((c) => ({ ...c, evidence: WORDS[c.id] ? rowsFor(c.id) : [] })),
};
const json = JSON.stringify(gate, null, 1).replace(/</g, '\\u003c');
const html = fs.readFileSync(root + 'gates/g5-rerig/template-r3.html', 'utf8').replace('__GATE__', json);
fs.writeFileSync(out + 'index.html', html);
for (const k of ['kit.css', 'kit.js']) fs.copyFileSync(root + 'gates/kit/' + k, out + k);
fs.copyFileSync(root + 'artifacts/g5c/remy/portrait__round3.png', out + 'hero-remy.png');
fs.copyFileSync(root + 'artifacts/g5c/loki/portrait__round3.png', out + 'hero-loki.png');
const all = ['index.html', 'kit.css', 'kit.js', 'hero-remy.png', 'hero-loki.png', ...new Set(files)];
fs.writeFileSync(out + 'files.json', JSON.stringify(all.map((a) => ({ as: a, path: (out + a).replace(/\//g, '\\') }))));
console.log('rows', gate.cards.map((c) => c.id + ':' + c.evidence.length).join(' '), 'files', all.length);
