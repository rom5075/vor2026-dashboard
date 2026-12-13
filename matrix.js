// The published table is the source for every node, warning and date.
(() => {
  const panel = document.getElementById('comparison');
  const keys = document.getElementById('mxKeys');
  const readout = document.getElementById('mxReadout');
  const rows = [...document.querySelectorAll('.deadline-table tr[data-block]')];
  const choices = new Map();

  function select(id) {
    const current = choices.get(id);
    if (!current || current.button.getAttribute('aria-pressed') === 'true') return;
    for (const [key, {button, row}] of choices) {
      button.setAttribute('aria-pressed', String(key === id));
      row.classList.toggle('mx-selected', key === id);
    }
    const {row, name, tag} = current;
    readout.style.setProperty('--mx-unit', 'var(--b' + id.slice(1) + ')');
    const release = document.getElementById('mxRelease');
    release.href = (location.protocol === 'file:' ? 'index.html' : './') + '#release-B' + id.slice(1);
    readout.querySelector('#mxSubject').textContent = tag + ' / ' + name;
    readout.querySelector('.mx-hub').textContent = tag;
    for (const [plan, slot] of [['operational','own'], ['v14','basis'], ['client','client']]) {
      const cell = row.querySelector('[data-plan="' + plan + '"]');
      const node = readout.querySelector('.mx-' + slot);
      const note = cell.querySelector('.plan-note, .status');
      node.querySelector('strong').textContent = cell.querySelector('.date').textContent;
      node.querySelector('small').textContent = note.textContent;
      node.dataset.tone = ['ok','warn','late'].find(t => note.classList.contains('status-' + t)) || 'plan';
    }
    if (!panel.hidden) window.vorTerminal?.reveal(readout);
  }

  // Keep the summary in delivery order, the selector in numerical order.
  for (const row of rows.sort((a,b) => a.dataset.block.localeCompare(b.dataset.block))) {
    const id = row.dataset.block;
    const badge = row.querySelector('.work-id');
    const tag = badge.textContent;
    const work = row.querySelector('.work-name');
    const name = [...work.childNodes]
      .map(node => node.textContent.trim()).filter(Boolean).join(' ');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.key = id;
    button.style.setProperty('--mx-unit', 'var(--b' + id.slice(1) + ')');
    button.setAttribute('aria-controls', 'mxReadout');
    button.setAttribute('aria-label', tag + ' · ' + name);
    const code = document.createElement('b');
    code.textContent = tag;
    const title = document.createElement('span');
    title.textContent = name;
    button.append(code, title);
    button.addEventListener('click', () => {
      select(id);
      if (location.hash !== '#' + id) location.hash = id;
    });
    keys.append(button);
    choices.set(id, {row, button, name, tag});
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'mx-jump';
    jump.title = 'Сравнить сроки ' + tag;
    jump.setAttribute('aria-label', 'Сравнить сроки ' + tag + ' · ' + name);
    jump.setAttribute('aria-controls', 'mxReadout');
    badge.replaceWith(jump);
    jump.append(badge, work);
    jump.addEventListener('click', () => {
      button.click();
      button.focus({preventScroll:true});
      panel.scrollIntoView({block:'start'});
    });
  }
  keys.addEventListener('keydown', event => {
    const buttons = [...keys.children];
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    const move = {ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[event.key];
    if (!move) return;
    event.preventDefault();
    const target = buttons[(index + move + buttons.length) % buttons.length];
    target.focus();
    target.click();
  });
  const fromHash = () => select(location.hash.slice(1) || 'D1');
  window.addEventListener('hashchange', fromHash);
  select(choices.has(location.hash.slice(1)) ? location.hash.slice(1) : 'D1');
  panel.hidden = false;
})();
