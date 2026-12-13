// A day is the inclusive date span in the plan, not an assertion of actual work.
function playbackDay(day) {
  const active = DATA.tasks.filter(t => t.start <= day && day <= t.finish);
  const transfers = [];
  for (const to of active) {
    if (to.start !== day || !to._role) continue;
    for (const [id] of to.preds || []) {
      const from = byWbs[id];
      if (from?._role && from._role !== to._role) transfers.push({from, to});
    }
  }
  return {
    active, transfers,
    blocks: new Set(active.map(t => t.block)),
    people: new Set(active.map(t => t._role).filter(Boolean)),
    unassigned: active.filter(t => !t._role).length
  };
}

// The date slider counts civil days, with no offset change at DST boundaries.
function playbackDays(first, last) {
  const epoch = Date.parse(first);
  return {
    offset: day => (Date.parse(day) - epoch) / DAY,
    iso: value => new Date(epoch + value * DAY).toISOString().slice(0, 10),
    length: (Date.parse(last) - epoch) / DAY
  };
}

(() => {
  const root = document.getElementById('playback');
  if (!root) return;
  const board = root.closest('.board');
  const days = playbackDays(PLAN_START_ISO, PROJECT_FINISH);
  const q = id => document.getElementById(id);
  const speeds = [1, 2, 4];
  let state = 'idle', offset = 0, speed = 1, timer, scrollOrigin;

  root.dataset.state = state;
  root.innerHTML = `
    <div id="pbStatus" class="pb-status" hidden>
      <b id="pbCount"></b><span id="pbDetail"></span>
      <button type="button" id="pbExpand" hidden>Весь план ↗</button>
    </div>
    <div class="pb-console" role="group" aria-label="Проигрывание плана по дням">
      <button type="button" id="pbPlay" aria-label="Проиграть план" title="Проиграть план">
        <i aria-hidden="true"></i><span>План</span>
      </button>
      <div class="pb-rail">
        <div id="pbMonths" aria-hidden="true"></div>
        <input type="range" id="pbRange" aria-label="День плана" min="0" max="${days.length}" step="1" value="0">
      </div>
      <div class="pb-day">
        <button type="button" id="pbPrev" aria-label="Предыдущий день" title="Предыдущий день" disabled>‹</button>
        <label class="pb-date">
          <input type="date" id="pbDate" aria-label="Дата плана" min="${PLAN_START_ISO}" max="${PROJECT_FINISH}" value="${PLAN_START_ISO}">
          <time id="pbStamp"></time>
        </label>
        <button type="button" id="pbNext" aria-label="Следующий день" title="Следующий день">›</button>
      </div>
      <button type="button" id="pbSpeed" aria-label="Изменить скорость, сейчас 1×" title="Изменить скорость">1×</button>
      <button type="button" id="pbStop" aria-label="Выйти из просмотра по дням" title="Вернуть общую карту" disabled>Выход</button>
    </div>`;

  const play = q('pbPlay'), slider = q('pbRange'), date = q('pbDate');
  const marker = document.createElement('div');
  marker.className = 'vline pb-marker';
  const dayKey = document.createElement('span');
  dayKey.className = 'pb-key';
  const signal = document.createElementNS(wires.namespaceURI, 'g');
  signal.classList.add('pb-signal');
  const endByRole = new Map(PEOPLE_ORDER.map(role => [role, DATA.tasks.reduce((last, t) =>
    t._role === role && t.finish > last ? t.finish : last, '')]));

  for (let i = 0; i <= days.length; i++) {
    const iso = days.iso(i);
    if (i !== 0 && !iso.endsWith('-01')) continue;
    const label = document.createElement('span');
    label.textContent = MON_SHORT[Number(iso.slice(5, 7)) - 1];
    label.style.left = 100 * i / days.length + '%';
    q('pbMonths').append(label);
  }

  function controls() {
    const day = days.iso(offset);
    slider.value = offset;
    slider.setAttribute('aria-valuetext', fmtY(day));
    slider.style.setProperty('--pos', 100 * offset / days.length + '%');
    date.value = day;
    q('pbStamp').textContent = fmtY(day);
    q('pbStamp').dateTime = day;
    q('pbPrev').disabled = offset === 0;
    q('pbNext').disabled = offset === days.length;
    q('pbStop').disabled = state === 'idle';
    root.dataset.state = state;
    q('pbStatus').hidden = state === 'idle';
    play.querySelector('span').textContent = state === 'playing' ? 'Пауза' : state === 'idle' ? 'План' : 'Пуск';
    play.title = state === 'playing' ? 'Пауза' : offset === days.length ? 'С начала плана' :
      state === 'paused' ? 'Продолжить' : 'Проиграть план';
    play.setAttribute('aria-label', play.title);
  }

  function illuminate(day, frame) {
    const index = task => task.block + ':' + PEOPLE_ORDER.indexOf(task._role);
    const assigned = new Set(frame.active.filter(t => t._role).map(index));
    const inbound = new Set(frame.transfers.map(pair => index(pair.from)));
    const outbound = new Set(frame.transfers.map(pair => index(pair.to)));
    const senders = new Set(frame.transfers.map(pair => pair.from._role));
    for (const tab of routing.querySelectorAll('.tab')) {
      const block = tab.dataset.block, role = PEOPLE_ORDER[tab.dataset.person];
      const lit = block ? frame.blocks.has(block) : frame.people.has(role);
      const finish = block ? DATA.deadlines[block] : endByRole.get(role);
      tab.classList.toggle('pb-active', lit);
      tab.classList.toggle('pb-sender', senders.has(role));
      tab.classList.toggle('pb-past', finish < day);
    }

    // A transfer follows the real paths via its project. Person → block is
    // forward on the geometric map and backward in the two-column list.
    signal.replaceChildren();
    for (const edge of wires.querySelectorAll('path[data-b]')) {
      const key = edge.dataset.b + ':' + edge.dataset.p;
      edge.classList.toggle('pb-active', assigned.has(key) || inbound.has(key));
      for (const incoming of [true, false]) {
        if (!(incoming ? inbound : outbound).has(key)) continue;
        const pulse = document.createElementNS(wires.namespaceURI, 'use');
        pulse.setAttribute('href', '#' + edge.id);
        pulse.classList.toggle('pb-reverse', incoming !== (routing.dataset.layout === 'geo'));
        pulse.classList.toggle('pb-out', !incoming);
        signal.append(pulse);
      }
    }
    if (!signal.isConnected) wires.append(signal);
  }

  function calendar(day) {
    const gantt = ov.querySelector('.gantt');
    const marks = gantt.querySelector('.marks');
    const visible = within(day);
    q('pbExpand').hidden = visible;
    for (const bar of gantt.querySelectorAll('.gbar')) {
      const t = byWbs[bar.dataset.wbs];
      bar.classList.toggle('pb-active', t.start <= day && day <= t.finish);
      bar.classList.toggle('pb-past', t.finish < day);
    }
    if (!visible) {
      marker.remove();
      dayKey.remove();
      return;
    }
    if (marker.parentNode !== marks) marks.append(marker);
    if (!dayKey.isConnected) ov.querySelector('.dl-legend').prepend(dayKey);
    dayKey.textContent = 'Просмотр ' + fmtY(day);
    marker.style.left = pct(day) + '%';
    marker.setAttribute('aria-label', 'День плана ' + fmtY(day));
    if (gantt.scrollWidth <= gantt.clientWidth) return;
    if (scrollOrigin?.gantt !== gantt) scrollOrigin = {gantt, left:gantt.scrollLeft};
    const position = marks.clientWidth * pct(day) / 100;
    const width = gantt.clientWidth - gantt.querySelector('.mspacer').offsetWidth;
    const cursor = position - gantt.scrollLeft;
    if (cursor < 5 || cursor > width - 12) gantt.scrollLeft = Math.max(0, position - width * .28);
  }

  function render() {
    controls();
    if (state === 'idle') return;
    const day = days.iso(offset);
    const frame = playbackDay(day);
    board.classList.add('pb-view');
    ov.classList.add('pb-view');
    illuminate(day, frame);
    calendar(day);
    const {active, transfers, people, unassigned} = frame;
    q('pbCount').textContent = 'По плану · задач ' + active.length + ' · чел. ' + people.size +
      (unassigned ? ' · без исполнителя ' + unassigned : '');
    const incoming = new Map();
    for (const {from,to} of transfers) {
      if (!incoming.has(to)) incoming.set(to, new Set());
      incoming.get(to).add(from._fio.split(' ').at(-1));
    }
    const detail = transfers.length
      ? [...incoming].map(([to, senders]) =>
          'Д' + to.block.slice(1) + ' ' + [...senders].join(', ') + ' → ' + to._fio.split(' ').at(-1))
      : active.map(t => 'Д' + t.block.slice(1) + ' · ' + t.name + ' · ' + t._fio);
    const label = detail.join('   /   ') || (offset === days.length ? 'Срок проекта' : 'На эту дату задач в плане нет');
    q('pbDetail').textContent = label;
    q('pbDetail').title = label;
    if (state === 'playing') {
      const delay = Math.max(430 / speed, transfers.length ? 920 : 0);
      timer = setTimeout(() => seek(offset + 1, true), delay);
    }
  }

  function seek(value, running = false) {
    clearTimeout(timer);
    offset = Math.max(0, Math.min(days.length, value));
    state = running && offset < days.length ? 'playing' : 'paused';
    render();
  }

  function stop() {
    if (state === 'idle') return;
    clearTimeout(timer);
    state = 'idle';
    offset = 0;
    marker.remove();
    dayKey.remove();
    signal.remove();
    for (const container of [board, ov]) {
      container.classList.remove('pb-view');
      for (const el of container.querySelectorAll('.pb-active,.pb-past,.pb-sender')) {
        el.classList.remove('pb-active', 'pb-past', 'pb-sender');
      }
    }
    if (scrollOrigin?.gantt.isConnected) scrollOrigin.gantt.scrollLeft = scrollOrigin.left;
    scrollOrigin = null;
    controls();
  }

  play.onclick = () => {
    if (state === 'playing') seek(offset);
    else seek(offset === days.length ? 0 : offset, true);
  };
  q('pbPrev').onclick = () => seek(offset - 1);
  q('pbNext').onclick = () => seek(offset + 1);
  q('pbStop').onclick = () => { stop(); play.focus({preventScroll:true}); };
  q('pbSpeed').onclick = event => {
    speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    event.currentTarget.textContent = speed + '×';
    event.currentTarget.setAttribute('aria-label', 'Изменить скорость, сейчас ' + speed + '×');
  };
  q('pbExpand').onclick = () => document.querySelector('.zoom-btn[data-zoom="full"]').click();
  slider.onpointerdown = () => { if (state !== 'paused') seek(offset); };
  slider.oninput = () => seek(slider.valueAsNumber);
  date.onfocus = () => { if (state === 'playing') seek(offset); };
  date.onchange = () => {
    if (date.value && date.validity.valid) seek(days.offset(date.value));
    else date.value = days.iso(offset);
  };
  date.onclick = () => { try { date.showPicker?.(); } catch {} };
  window.addEventListener('vor:view', event => {
    if (event.detail.id !== 'ov') stop();
    else if (state !== 'idle') seek(offset, state === 'playing');
  });
  // The paths are rebuilt when switching layouts and at the narrow breakpoint.
  new MutationObserver(() => {
    if (state !== 'idle' && !signal.isConnected) illuminate(days.iso(offset), playbackDay(days.iso(offset)));
  }).observe(wires, {childList:true});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') seek(offset);
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state !== 'idle') { stop(); play.focus({preventScroll:true}); }
  });
  window.vorPlayback = {stop};
  controls();
})();
