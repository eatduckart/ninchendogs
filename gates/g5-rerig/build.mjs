// Builds the G5 review page from artifacts/g5/INDEX.json: copies the screened renders and
// writes page/index.html with one evidence row per motion (today's rig beside the Meshy rig).
import fs from 'node:fs';
const root = 'C:/Users/archo/g/ninchendogs/';
const idx = JSON.parse(fs.readFileSync(root + 'artifacts/g5/INDEX.json', 'utf8'));
const out = root + 'gates/g5-rerig/page/';
fs.mkdirSync(out, { recursive: true });
const RIG = { current: "Today's rig", meshy: 'Meshy rig' };
const ORDER = ['portrait', 'idle', 'walk', 'run', 'eat', 'sit', 'lie', 'greet', 'yawn', 'jump', 'sniff', 'petted_sit', 'petted_stand', 'wag_tail', 'stretch', 'fox_sit', 'idle02', 'idle03', 'idle04'];
const TITLE = { portrait: 'Face up close', idle: 'Standing at rest', walk: 'Walk', run: 'Run', eat: 'Eating', sit: 'Sit', lie: 'Lying down', greet: 'Paws-up hello', yawn: 'Yawn', jump: 'Hop', sniff: 'Sniffing', petted_sit: 'Being petted, sitting (Meshy only)', petted_stand: 'Being petted, standing (Meshy only)', wag_tail: 'Tail wag (Meshy only)', stretch: 'Stretch (Meshy only)', fox_sit: 'Held sit (Meshy only)', idle02: 'Idle with a squat (Meshy only)', idle03: 'Short idle (Meshy only)', idle04: 'Idle with a bow (Meshy only)' };
const files = [];
function evidenceFor(dog) {
  const rows = [];
  const byMotion = {};
  for (const f of idx.files.filter((f) => f.dog === dog)) (byMotion[f.motion] ||= []).push(f);
  for (const motion of ORDER.concat(Object.keys(byMotion).filter((m) => !ORDER.includes(m)))) {
    const list = byMotion[motion];
    if (!list) continue;
    list.sort((a, b) => (a.rig === 'current' ? -1 : 1));
    const media = list.map((f) => {
      const name = (f.file || f.path).split('/').pop();
      const as = dog + '/' + name;
      fs.mkdirSync(out + dog, { recursive: true });
      fs.copyFileSync(root + 'artifacts/g5/' + dog + '/' + name, out + as);
      files.push(as);
      return { type: name.endsWith('.png') ? 'img' : 'video', src: as, label: RIG[f.rig], alt: TITLE[motion] + ', ' + RIG[f.rig] };
    });
    const missing = list.length === 1 && !TITLE[motion].includes('Meshy only') ? (list[0].rig === 'current' ? ' The Meshy version is held back for repair.' : '') : '';
    rows.push({ title: TITLE[motion] || motion, note: (list[0].lookFor || list[0].note || '') + missing, media });
  }
  return rows;
}
const gate = {
  id: 'G5', title: 'Meshy re-rig',
  cards: [
    { id: 'remy', title: 'Remy', ask: "Same mesh, fur and face on both sides; only the skeleton and motions differ. Meshy's clips dip his paws 1 to 3 cm into the floor (fixable), never blink on their own (the game blinks for them), and cannot curl his tongue.",
      evidence: evidenceFor('remy'),
      options: [
        { id: 'switch-later', label: 'Keep today\'s rig for Dec 25, switch in January', recommended: true, desc: "Dec 25 ships the motions you already approved. In January the floor contact is fixed, the petting and tail-wag clips are brought in, and you get one more look before the switch." },
        { id: 'switch-now', label: 'Switch before Dec 25', desc: 'Fix the floor contact now and switch if a second look passes. Brings the petting and tail-wag motions sooner, with less time to polish.' },
        { id: 'keep', label: 'Keep today\'s rig for good', desc: 'New motions such as petting reactions are authored by hand on his current rig in Blender instead.' },
      ] },
    { id: 'loki', title: 'Loki', ask: "His approved look is untouched on both sides. Meshy gave him a smaller skeleton than Remy's: no ear or jaw bones, so Meshy clips cannot move his ears. Carried onto it, his sit and sphinx rest crumpled the long fur under his rump and creased his flank, so those are held back, and four library clips that looked wrong on him were left out.",
      evidence: evidenceFor('loki'),
      options: [
        { id: 'keep', label: 'Keep his current rig', recommended: true, desc: 'His sit, rest, greeting, walk and run stay exactly as you approved them. New motions are authored on his own rig in Blender, using the Meshy clips only as reference.' },
        { id: 'repair', label: 'Repair and look again', desc: 'Fix the fur under his rump, the flank crease and the floor contact on the Meshy rig, then a fresh review before anything changes.' },
        { id: 'switch', label: 'Switch with what passed', desc: 'Use the Meshy rig for the clips that passed and keep the held-back motions out until they are repaired.' },
      ],
      next: '<b>Either way:</b> nothing changes in the game until you approve it, and his approved model stays the source of truth.' },
  ],
};
const json = JSON.stringify(gate, null, 1).replace(/</g, '\\u003c');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Meshy re-rig review</title>
<meta name="claude:search" content="A review page for a gentle dog-care game in development comparing two small dogs' current animation rigs with automatically rigged versions: side-by-side looping clips of walking, running, eating, sitting, greeting and close-up faces, with a choice per dog. Decisions are approved or sent back from a bar fixed to the bottom. Also called an animation comparison or rig review.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT,WONK@9..144,400..700,0..100,0..1&family=Geist:wght@400..700&display=swap">
<link rel="stylesheet" href="kit.css">
<style>.pairhero{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.pairhero figure{margin:0;display:grid;gap:4px}.pairhero img{border-radius:10px;border:6px solid var(--card)}.pairhero figcaption{font-size:14px;color:var(--muted)}</style>
</head>
<body>
<header class="band hero">
  <div class="wrap hero-grid">
    <div>
      <p class="gate-line">ninchendogs · review gate G5</p>
      <h1>Meshy re-rig</h1>
      <p class="lede">Both dogs were rigged on copies with Meshy's four-legged skeleton and given its animation library. Every clip below was checked frame by frame first; ones where a dog looked wrong were held back. Videos play as you scroll.</p>
    </div>
    <div class="pairhero">
      <figure><img src="remy/portrait__meshy.png" alt="Remy's face on the Meshy rig"><figcaption>Remy, Meshy rig</figcaption></figure>
      <figure><img src="loki/portrait__meshy.png" alt="Loki's face on the Meshy rig"><figcaption>Loki, Meshy rig</figcaption></figure>
    </div>
  </div>
</header>
<main id="cards"></main>
<footer class="bar" aria-label="Your decision">
  <div class="in">
    <div id="fb-box" hidden>
      <label class="field" for="fb-text">Feedback for Claude
        <textarea id="fb-text" placeholder="What should change, and why?"></textarea>
      </label>
    </div>
    <div class="row">
      <p class="status" id="status" role="status" aria-live="polite"></p>
      <button id="fb-toggle" type="button" aria-expanded="false" aria-controls="fb-box">Feedback</button>
      <button id="approve" class="primary" type="button">Approve</button>
      <button id="copy" class="link" type="button">Copy</button>
    </div>
  </div>
</footer>
<script id="gate" type="application/json">${json}</script>
<script src="kit.js"></script>
</body>
</html>
`;
fs.writeFileSync(out + 'index.html', html);
fs.copyFileSync(root + 'gates/kit/kit.css', out + 'kit.css');
fs.copyFileSync(root + 'gates/kit/kit.js', out + 'kit.js');
fs.writeFileSync(out + 'files.json', JSON.stringify(['index.html', 'kit.css', 'kit.js', ...files]));
console.log('files', files.length + 3);
