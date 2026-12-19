/* The kit renders the questions. This round keeps replies on the device, with a text
 * copy that also works when a local file cannot use persistent storage or the clipboard. */
(() => {
  const gate = JSON.parse(document.getElementById('gate').textContent);
  const key = 'ninchendogs.review.' + gate.id + '.' + gate.round;
  const footer = document.getElementById('reply');
  footer.innerHTML = [
    '<div class="wrap">',
    '  <h2>Your reply</h2>',
    '  <p>Approve the selected choices or suggest a change. Nothing is sent automatically.</p>',
    '  <div id="fb-box" hidden>',
    '    <label for="fb-text">What would you like to see in another round?</label>',
    '    <textarea id="fb-text" rows="3"></textarea>',
    '  </div>',
    '  <div class="buttons">',
    '    <button type="button" class="primary" id="approve">Approve</button>',
    '    <button type="button" id="fb-toggle" aria-controls="fb-box" aria-expanded="false">Feedback</button>',
    '    <button type="button" id="cancel" hidden>Back to choices</button>',
    '  </div>',
    '  <p class="status" id="status" role="status"></p>',
    '  <div id="record" hidden>',
    '    <label for="summary">Copy this reply into the chat when ready.</label>',
    '    <textarea id="summary" rows="5" readonly></textarea>',
    '    <div class="buttons">',
    '      <button type="button" id="copy">Copy reply</button>',
    '      <button type="button" id="download">Download text</button>',
    '    </div>',
    '    <p class="status" id="copy-status" role="status"></p>',
    '  </div>',
    '</div>',
  ].join('\n');

  const byId = (id) => document.getElementById(id);
  const feedback = byId('fb-text');
  const summary = byId('summary');
  const record = byId('record');
  const status = byId('status');
  const notice = byId('copy-status');
  const toggle = byId('fb-toggle');
  const radio = (card, option) => byId('o-' + card.id + '-' + option.id);
  const field = (card, item) => byId('f-' + card.id + '-' + item.id);

  function showFeedback(open) {
    byId('fb-box').hidden = !open;
    byId('approve').hidden = open;
    byId('cancel').hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('primary', open);
    toggle.textContent = open ? 'Save feedback' : 'Feedback';
  }

  function dirty() {
    record.hidden = true;
    summary.value = '';
    notice.textContent = '';
    status.textContent = 'Draft changes. Save a new reply when ready.';
  }

  function response(kind) {
    const choices = {};
    const fields = {};
    for (const card of gate.cards) {
      choices[card.id] = card.options.find((option) => radio(card, option).checked).id;
      for (const item of card.fields || []) fields[card.id + '.' + item.id] = field(card, item).value.trim();
    }
    return { kind, choices, fields, note: kind === 'feedback' ? feedback.value.trim() : '' };
  }

  function showReply(reply, stored) {
    const title = reply.kind === 'approved' ? 'Approved' : 'Feedback for another round';
    const lines = [gate.id + ' · ' + gate.title + ' · ' + gate.round, title];
    if (reply.kind === 'approved' && gate.approval) lines.push(gate.approval);
    for (const card of gate.cards) {
      const chosen = card.options.find((option) => option.id === reply.choices[card.id]);
      lines.push(card.title + ' — ' + chosen.label);
      for (const item of card.fields || []) {
        const value = reply.fields[card.id + '.' + item.id];
        if (value) lines.push(item.label + ' — ' + value);
      }
    }
    if (reply.note) lines.push('', reply.note);
    summary.value = lines.join('\n');
    record.hidden = false;
    notice.textContent = '';
    status.textContent = stored
      ? 'Reply saved in this browser. You can revise it here.'
      : 'This tab holds the reply. Copy or download it before closing.';
  }

  function save(kind) {
    const reply = response(kind);
    if (kind === 'feedback' && !reply.note) {
      status.textContent = 'Write a note first, or go back to choices.';
      feedback.focus();
      return;
    }
    let stored = false;
    try {
      localStorage.setItem(key, JSON.stringify(reply));
      stored = true;
    } catch {
      // The on-page reply, text selection and download remain available.
    }
    showReply(reply, stored);
    summary.focus();
    summary.select();
  }

  function restore() {
    let reply;
    try { reply = JSON.parse(localStorage.getItem(key)); } catch { return; }
    if (!reply || !['approved', 'feedback'].includes(reply.kind) || typeof reply.note !== 'string') return;
    if (reply.kind === 'feedback' && !reply.note.trim()) return;
    for (const card of gate.cards) {
      if (!card.options.some((option) => option.id === reply.choices?.[card.id])) return;
      if (card.fields?.some((item) => typeof reply.fields?.[card.id + '.' + item.id] !== 'string')) return;
    }
    for (const card of gate.cards) {
      for (const option of card.options) radio(card, option).checked = option.id === reply.choices[card.id];
      for (const item of card.fields || []) field(card, item).value = reply.fields[card.id + '.' + item.id];
    }
    feedback.value = reply.note;
    showFeedback(reply.kind === 'feedback');
    showReply(reply, true);
  }

  async function copy() {
    const text = summary.value;
    try {
      await navigator.clipboard.writeText(text);
      if (text === summary.value) notice.textContent = 'Copied. Paste the reply into the chat when ready.';
    } catch {
      if (text !== summary.value) return;
      summary.focus();
      summary.select();
      notice.textContent = 'The reply is selected. Use Copy on your device or download the text.';
    }
  }

  function download() {
    const link = document.createElement('a');
    link.download = gate.id.toLowerCase() + '-' + gate.round + '.txt';
    link.href = URL.createObjectURL(new Blob([summary.value + '\n'], { type: 'text/plain;charset=utf-8' }));
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  // Handle these controls before the kit's host-only save and copy handlers.
  footer.addEventListener('click', (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    event.stopPropagation();
    switch (event.target.id) {
      case 'approve': save('approved'); break;
      case 'fb-toggle':
        if (!byId('fb-box').hidden) { save('feedback'); break; }
        showFeedback(true);
        dirty();
        feedback.focus();
        break;
      case 'cancel':
        showFeedback(false);
        dirty();
        toggle.focus();
        break;
      case 'copy': void copy(); break;
      case 'download': download(); break;
    }
  }, true);
  footer.addEventListener('input', (event) => {
    if (event.target === feedback) {
      event.stopPropagation();
      dirty();
    }
  }, true);

  function addContext(card, index) {
    const section = byId('card-' + card.id);
    const detail = document.createElement('div');
    detail.className = 'examples';
    for (const [title, text] of card.examples) {
      const example = document.createElement('p');
      const label = document.createElement('b');
      label.textContent = title;
      example.append(label, document.createTextNode(text));
      detail.append(example);
    }
    if (card.pictures?.length) {
      const group = document.createElement('details');
      const heading = document.createElement('summary');
      heading.textContent = card.pictureLabel ?? (card.pictures.length === 1 ? 'See Wardrobe in Settings' : 'See the Care menu and food choices');
      group.append(heading);
      const gallery = document.createElement('div');
      gallery.className = 'gallery';
      for (const picture of card.pictures) {
        const image = document.createElement('img');
        image.loading = 'lazy';
        image.src = picture.src;
        image.alt = picture.alt;
        image.width = 390;
        image.height = 844;
        gallery.append(image);
      }
      group.append(gallery);
      detail.append(group);
    }
    section.querySelector('.ask').after(detail);
    if (gate.cards.length > 1) {
      const position = document.createElement('span');
      position.className = 'position';
      position.textContent = 'Choice ' + (index + 1) + ' of ' + gate.cards.length;
      section.querySelector('h2').before(position);
    }
  }

  function ready() {
    if (!byId('cards').querySelector('.opts')) {
      footer.textContent = 'Open the complete review folder to see the choices.';
      return;
    }
    gate.cards.forEach(addContext);
    status.textContent = 'The recommended choices are selected to start.';
    restore();
    byId('cards').addEventListener('input', dirty);
    byId('cards').addEventListener('change', dirty);
  }

  // A local file can load the original kit directly. The single-file edition embeds
  // the card renderer only, so neither edition ever connects to a host database.
  const kit = document.currentScript.dataset.kit;
  if (!kit) document.addEventListener('DOMContentLoaded', ready);
  else if (typeof window.claude?.use === 'function') {
    footer.textContent = 'Open this review as a local file to keep your choices on this device.';
  } else {
    const script = document.createElement('script');
    script.src = kit;
    script.onload = ready;
    script.onerror = ready;
    document.body.append(script);
  }
})();
