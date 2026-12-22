// Review-gate kit. Reads the gate definition from <script id="gate" type="application/json">,
// renders choice cards and sheet cards, and saves the owner's decision to the artifact's
// database (decisions/<gate id>) so Claude can read it back. Copy is the fallback.
{
  const gate = JSON.parse(document.getElementById('gate').textContent);
  const $ = (sel, root = document) => root.querySelector(sel);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v; // static, authored gate content only
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null) n.append(kid);
    return n;
  };

  const state = { choices: {}, fields: {}, feedback: '' };
  let io = null; // shared IntersectionObserver for evidence videos
  for (const c of gate.cards) {
    if (c.options) state.choices[c.id] = (c.options.find((o) => o.recommended) || c.options[0]).id;
    for (const f of c.fields || []) state.fields[c.id + '.' + f.id] = f.value || '';
  }

  const main = $('#cards');
  for (const c of gate.cards) {
    const sec = el('section', { class: 'band section', id: 'card-' + c.id },
      el('div', { class: 'wrap' },
        el('h2', {}, c.title),
        c.ask ? el('p', { class: 'ask' }, c.ask) : null,
        c.evidence ? evidence(c) : null,
        c.sheet ? sheet(c) : null,
        c.options ? options(c) : null,
        c.fields && !c.sheet ? fields(c) : null,
        c.next ? el('p', { class: 'next', html: c.next }) : null));
    main.append(sec);
  }

  // Side-by-side media (videos play only while on screen, muted and looping).
  function evidence(c) {
    const box = el('div', { class: 'evidence' });
    for (const m of c.evidence) {
      const grid = el('div', { class: 'ev-grid' + (m.media.length === 1 ? ' one' : '') });
      for (const v of m.media) {
        let media;
        if (v.type === 'img') media = el('img', { src: v.src, alt: v.alt || '', loading: 'lazy' });
        else {
          media = el('video', { src: v.src, preload: 'metadata', 'aria-label': v.alt || v.label });
          media.muted = true; media.loop = true; media.playsInline = true;
          watch(media);
        }
        grid.append(el('figure', {}, media, el('figcaption', {}, v.label)));
      }
      box.append(el('div', { class: 'ev' }, el('h3', {}, m.title), m.note ? el('p', { class: 'desc' }, m.note) : null, grid));
    }
    return box;
  }
  function watch(video) {
    if (!('IntersectionObserver' in window)) { video.controls = true; return; }
    io = io || new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting && !matchMedia('(prefers-reduced-motion: reduce)').matches) e.target.play().catch(() => { e.target.controls = true; });
        else e.target.pause();
      }
    }, { threshold: 0.4 });
    io.observe(video);
  }

  function sheet(c) {
    const list = el('ul', { class: 'traits' });
    for (const t of c.sheet.traits) list.append(el('li', {}, el('b', {}, t[0]), el('span', {}, t[1])));
    const right = el('div', {}, list, c.fields ? fields(c) : null);
    const pic = el('div', { class: 'portrait' }, el('img', { src: c.sheet.img, alt: c.sheet.alt, loading: 'lazy' }));
    return el('div', { class: 'sheet' }, pic, right);
  }

  function fields(c) {
    const box = el('div', { class: 'fields' });
    for (const f of c.fields) {
      const id = 'f-' + c.id + '-' + f.id;
      const input = f.multiline
        ? el('textarea', { id, placeholder: f.placeholder || '' })
        : el('input', { id, type: 'text', placeholder: f.placeholder || '', autocomplete: 'off' });
      input.value = state.fields[c.id + '.' + f.id];
      input.addEventListener('input', () => { state.fields[c.id + '.' + f.id] = input.value; dirty(); });
      box.append(el('label', { class: 'field', for: id }, f.label, f.hint ? el('span', { class: 'hint' }, f.hint) : null, input));
    }
    return box;
  }

  function options(c) {
    const box = el('div', { class: 'opts', role: 'radiogroup', 'aria-label': c.title });
    for (const o of c.options) {
      const id = 'o-' + c.id + '-' + o.id;
      const input = el('input', { type: 'radio', name: 'c-' + c.id, id, value: o.id });
      if (state.choices[c.id] === o.id) input.checked = true;
      input.addEventListener('change', () => { state.choices[c.id] = o.id; dirty(); });
      const pros = o.pros && o.pros.length ? el('ul', {}, ...o.pros.map((p) => el('li', {}, p))) : null;
      box.append(el('label', { class: 'opt', for: id }, input,
        o.visual ? el('div', { class: 'vis', html: o.visual }) : null,
        el('div', { class: 'head' }, el('h3', {}, o.label), el('span', { class: 'tick', 'aria-hidden': 'true' })),
        o.recommended ? el('span', {}, el('span', { class: 'badge' }, 'Recommended')) : null,
        el('p', { class: 'desc' }, o.desc), pros));
    }
    return box;
  }

  // Footer: always visible.
  const status = $('#status');
  const fbBox = $('#fb-box');
  const fbText = $('#fb-text');
  const fbButton = $('#fb-toggle');
  const syncFbButton = () => { fbButton.textContent = fbBox.hidden ? 'Feedback' : (state.feedback.trim() ? 'Send feedback' : 'Close feedback'); };
  fbText.addEventListener('input', () => { state.feedback = fbText.value; syncFbButton(); dirty(); });
  // First press opens the box; with text in it the same button sends; empty, it closes.
  fbButton.addEventListener('click', () => {
    if (!fbBox.hidden && state.feedback.trim()) { save('feedback'); return; }
    fbBox.hidden = !fbBox.hidden;
    fbButton.setAttribute('aria-expanded', String(!fbBox.hidden));
    syncFbButton();
    if (!fbBox.hidden) fbText.focus();
  });
  let saved = null;
  function setStatus(text, strong) {
    status.textContent = '';
    if (strong) status.append(el('b', {}, strong), ' ');
    status.append(text);
  }
  function dirty() {
    if (saved) setStatus('Unsaved changes since your last save.', 'Edited.');
  }

  function summary(kind) {
    const lines = [gate.id + ' ' + gate.title + ': ' + kind];
    for (const c of gate.cards) {
      if (c.options) {
        const o = c.options.find((x) => x.id === state.choices[c.id]);
        lines.push('- ' + c.title + ': ' + (o ? o.label : '?'));
      }
      for (const f of c.fields || []) {
        const v = state.fields[c.id + '.' + f.id];
        if (v && v !== (f.value || '')) lines.push('- ' + c.title + ', ' + f.label + ': ' + v);
      }
    }
    if (state.feedback.trim()) lines.push('Feedback: ' + state.feedback.trim());
    return lines.join('\n');
  }

  let db = null;
  let busy = false;
  async function save(kind) {
    if (kind === 'feedback' && !state.feedback.trim()) {
      fbBox.hidden = false; fbButton.setAttribute('aria-expanded', 'true'); syncFbButton(); fbText.focus();
      setStatus('Write your feedback first, then send it.', 'Almost.');
      return;
    }
    if (!db) { setStatus('Saving is not available here. Use Copy and paste it into the chat.', 'Not saved.'); return; }
    if (busy) return;
    busy = true;
    const body = { gate: gate.id, status: kind === 'approve' ? 'approved' : 'feedback', choices: { ...state.choices }, fields: { ...state.fields }, feedback: state.feedback, savedAt: new Date().toLocaleString(), summary: summary(kind === 'approve' ? 'approved' : 'feedback') };
    try {
      await db.doc('decisions/' + gate.id.toLowerCase()).set(body);
      saved = body;
      setStatus(kind === 'approve' ? 'Approved and saved. The builders are told within about half an hour. A change saved here later reaches them at the next batch.' : 'Feedback saved. Claude is told within about half an hour and redraws in the next batch.', 'Saved.');
    } catch (e) {
      setStatus('Could not save (' + ((e && e.code) || 'error') + '). Use Copy and paste it into the chat.', 'Not saved.');
    } finally { busy = false; }
  }
  $('#approve').addEventListener('click', () => save('approve'));
  $('#copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(summary(saved ? saved.status : 'draft')); setStatus('Copied. Paste it into the chat.', 'Copied.'); }
    catch { setStatus('Copy was blocked here. Select the text in your feedback box instead.', 'Not copied.'); }
  });

  function restore(d) {
    if (!d) return;
    Object.assign(state.choices, d.choices || {});
    Object.assign(state.fields, d.fields || {});
    state.feedback = typeof d.feedback === 'string' ? d.feedback : '';
    for (const c of gate.cards) {
      if (c.options) { const r = document.getElementById('o-' + c.id + '-' + state.choices[c.id]); if (r) r.checked = true; }
      for (const f of c.fields || []) { const n = document.getElementById('f-' + c.id + '-' + f.id); if (n) n.value = state.fields[c.id + '.' + f.id] || ''; }
    }
    fbText.value = state.feedback;
    if (state.feedback.trim()) { fbBox.hidden = false; fbButton.setAttribute('aria-expanded', 'true'); }
    syncFbButton();
    saved = d;
    setStatus((d.status === 'approved' ? 'Approved' : 'Feedback saved') + ' on ' + (d.savedAt || 'an earlier visit') + '. You can change it and save again.', 'Saved.');
  }

  setStatus('Starts on the recommended choices.', gate.cards.length + (gate.cards.length === 1 ? ' card.' : ' cards.'));
  if (window.claude && typeof window.claude.use === 'function') {
    window.claude.use('db').then(async (handle) => {
      db = handle;
      if (!db) return;
      const timer = setTimeout(() => setStatus('Still connecting to saving. You can keep going.', 'Connecting.'), 10000);
      try { const snap = await db.doc('decisions/' + gate.id.toLowerCase()).get(); clearTimeout(timer); if (snap.exists) restore(snap.data()); }
      catch { clearTimeout(timer); }
    }, () => {});
  }
}
