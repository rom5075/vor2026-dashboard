// The weekly view uses local calendar dates. Today is followed by seven start dates.
function weeklyPlan(today) {
  const days = Array.from({length: 8}, (_, offset) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));
  const start = isoLocal(today), end = isoLocal(days[7]);
  const keep = t => t._role !== 'Analyst 1' && t._role !== 'Analyst 2' &&
    !(t.res || []).some(r => String(r).startsWith('Analyst'));
  const overlaps = t => t.start <= end && t.finish >= start;
  const team = DATA.tasks.filter(keep);
  const byStart = (a,b) => a.start.localeCompare(b.start);
  const active = team.filter(t => t.start <= start && t.finish >= start).sort(byStart);
  const starting = team.filter(t => t.start > start && t.start <= end).sort(byStart);
  const previous = team.filter(t => t.finish < start).sort((a,b) => b.finish.localeCompare(a.finish));
  const transfers = new Map();
  for (const to of team) {
    for (const [wbs] of to.preds || []) {
      const from = byWbs[wbs];
      if (!from || !keep(from) || !isCrossPerson(from,to)) continue;
      if (Math.abs(parseD(from.finish) - today) > 14 * DAY && !overlaps(to) && !overlaps(from)) continue;
      const key = 'h:' + from.wbs + '>' + to.wbs;
      transfers.set(key, {key, from, to});
    }
  }
  const lines = [...transfers.values()].sort((a,b) => a.from.finish.localeCompare(b.from.finish));
  return {days, active, starting, previous, lines};
}

// Local display choices never alter the source plan. Preserve the previous storage keys.
function weeklySettings() {
  const hideKey = 'vor2026_now_hidden_v1', showKey = 'vor2026_now_show_hidden_v1';
  const hidden = new Set();
  let show = false;
  try {
    show = localStorage.getItem(showKey) === '1';
    const saved = JSON.parse(localStorage.getItem(hideKey) || '[]');
    if (Array.isArray(saved)) saved.forEach(key => hidden.add(key));
  } catch {}
  return {
    hidden, show,
    save() {
      try {
        localStorage.setItem(hideKey, JSON.stringify([...hidden]));
        localStorage.setItem(showKey, this.show ? '1' : '0');
      } catch {}
    }
  };
}

function renderNowTab() {
  const prefs = weeklySettings();
  const plan = weeklyPlan(todayLocal());
  const taskKey = t => 't:' + t.wbs;
  const visible = key => prefs.show || !prefs.hidden.has(key);
  const padDay = new Intl.DateTimeFormat('ru-RU', {weekday:'short'});
  const dates = plan.days.map(isoLocal);
  const first = plan.days[0], last = plan.days[7];
  let selected = '';

  function tally(label, count, total, tone) {
    return `<div class="wk-meter" style="--signal:var(--${tone})">
      <span class="n">${count}${count===total?'':'<small> / '+total+'</small>'}</span>
      <span>${label}</span></div>`;
  }
  function hideControl(key, label) {
    const checked = prefs.hidden.has(key);
    const action = checked ? 'Вернуть' : 'Скрыть';
    return `<label class="wk-hide" title="${action} ${esc(label)}">
      <input type="checkbox" class="hide-cb" aria-label="${action} ${esc(label)}" ${checked?'checked':''}>
      <span>${action}</span></label>`;
  }
  function unit(t) {
    return `<b class="wk-unit" style="--unit:${BC[t.block]}">Д${esc(t.block.slice(1))}</b>`;
  }
  function dependencies(t) {
    const before = (t.preds || []).map(([id]) => byWbs[id]).filter(Boolean);
    const after = successors(t.wbs).filter(next => isCrossPerson(t,next));
    const links = items => items.map(i => esc(i.wbs)+' · '+esc(i._fio)).join(', ');
    return (before.length ? '<div>Зависит от '+links(before)+'</div>' : '') +
           (after.length ? '<div>Блокирует '+links(after)+'</div>' : '');
  }
  function taskRow(t, group, lines) {
    const key = taskKey(t), past = group==='late';
    const linked = lines.some(edge => edge.from === t || edge.to === t);
    const isActive = selected === t.wbs;
    const schedule = past ? '' : `<div class="wk-band" aria-hidden="true">${dates.map(d =>
      '<i class="'+(t.start<=d && t.finish>=d ? 'planned':'')+'"></i>').join('')}</div>`;
    return `<article class="taskrow ${group}${prefs.hidden.has(key)?' hidden-item':''}" data-hide-key="${esc(key)}"
        style="--signal:${group==='active'?'var(--ok)':past?'var(--muted)':'var(--warn)'}">
      <div class="wk-taskhead">${unit(t)}<strong>${esc(t.name)}</strong>${hideControl(key, 'задачу '+t.wbs)}</div>
      <div class="wk-who"><b>${esc(t._fio)}</b> <span>${fmtY(t.start)} – ${fmtY(t.finish)}</span> <span>${t.work} ч</span></div>
      ${schedule}
      <div class="wk-options"><span>WBS ${esc(t.wbs)}</span>
        ${linked ? `<button type="button" class="wk-trace" data-trace="${esc(t.wbs)}" aria-pressed="${isActive}" aria-controls="wk-flow">${isActive?'Все передачи':'Передачи задачи'} ↗</button>` : ''}
      </div>
      <div class="wk-deps">${dependencies(t)}</div>
    </article>`;
  }

  function endpoint(t, receiver) {
    const date=receiver ? 'с '+fmtY(t.start) : 'до '+fmtY(t.finish);
    return `<div class="wk-terminal ${receiver?'wk-dest':'wk-src'}">
      <div>${unit(t)} <b>${esc(t._fio)}</b></div>
      <span>${esc(t.wbs)} · ${date}</span>
      <small>${esc(t.name)}</small></div>`;
  }
  function routeGroups(lines) {
    // Predecessors with a common successor merge into one receiving terminal.
    const groups = new Map();
    for (const edge of lines) {
      if (!groups.has(edge.to)) groups.set(edge.to, []);
      groups.get(edge.to).push(edge);
    }
    return [...groups].map(([to, incoming]) =>
      `<div class="wk-merge" style="--wire:${BC[to.block]}">
        <div class="wk-sources">${incoming.map(({from,key}) =>
          `<div class="wk-edge${prefs.hidden.has(key)?' hidden-item':''}" data-hide-key="${esc(key)}">
            ${hideControl(key,'передачу '+from.wbs+' → '+to.wbs)}
            ${endpoint(from,false)}<i class="wk-branch" aria-hidden="true"></i>
          </div>`).join('')}</div>
        <div class="wk-point" aria-hidden="true"></div>
        ${endpoint(to,true)}
      </div>`).join('');
  }

  function draw() {
    const opened = new Set([...nowPan.querySelectorAll('details[open]')].map(d => d.id));
    const tasks = list => list.filter(t => visible(taskKey(t)));
    const active = tasks(plan.active), starts = tasks(plan.starting), past = tasks(plan.previous);
    const lines = plan.lines.filter(edge => visible(edge.key));
    if (![...active,...starts].some(t => t.wbs === selected) ||
        !lines.some(h => h.from.wbs === selected || h.to.wbs === selected)) selected='';
    const traced = selected ? lines.filter(h => h.from.wbs === selected || h.to.wbs === selected) : lines;
    const group = (title, items, all, kind, none) =>
      `<div class="wk-phase ${kind}"><h4>${title}</h4>
        ${items.length ? items.map(t=>taskRow(t,kind,lines)).join('') :
          '<p class="wk-none">'+(all.length?'Все задачи скрыты.':none)+'</p>'}</div>`;
    const archive = Object.keys(DATA.block_name).map(block => {
      const items = past.filter(t=>t.block===block);
      if (!items.length) return '';
      return `<details id="wk-past-${block}"><summary>${esc(DATA.block_name[block])} · ${items.length}</summary>
        ${items.map(t=>taskRow(t,'late',[])).join('')}</details>`;
    }).join('');

    nowPan.innerHTML = `
      <div class="wk-strip">
        <h2><span>План команды</span><time datetime="${isoLocal(first)}">${fmtY(first)}</time></h2>
        <div class="kpi" aria-live="polite">
          ${tally('Сегодня',active.length,plan.active.length,'ok')}
          ${tally('Старт за 7 дней',starts.length,plan.starting.length,'warn')}
          ${tally('Срок прошёл',past.length,plan.previous.length,'text')}
          ${tally('Передачи',lines.length,plan.lines.length,'accent')}
          ${tally('Скрыто',prefs.hidden.size,prefs.hidden.size,'muted')}
        </div>
      </div>
      <div class="wk-tools">
        <label><input type="checkbox" id="nowShowHidden" ${prefs.show?'checked':''}> Показать скрытые</label>
        <button type="button" id="nowClearHidden" ${prefs.hidden.size?'':'disabled'}>Вернуть все (${prefs.hidden.size})</button>
        <span>Галочка скрывает задачу или передачу только в этом браузере.</span>
      </div>
      <div class="wk-console">
        <section class="wk-plan" aria-labelledby="wk-period">
          <div class="wk-heading"><h3 id="wk-period">Работы</h3><span>${fmt(first)} – ${fmt(last)}</span></div>
          <div class="wk-days">${plan.days.map(d=>`<time datetime="${isoLocal(d)}"><span>${padDay.format(d)}</span>${String(d.getDate()).padStart(2,'0')}</time>`).join('')}</div>
          ${group('Сегодня по плану',active,plan.active,'active','На сегодня задач нет.')}
          ${group('Начнутся в ближайшие 7 дней',starts,plan.starting,'soon','Новых задач нет.')}
        </section>
        <section class="wk-handoffs" id="wk-flow" tabindex="-1" aria-labelledby="wk-transfers">
          <div class="wk-heading"><h3 id="wk-transfers">Передачи</h3>
            ${selected ? `<button type="button" class="wk-trace" data-trace="" aria-label="Показать все передачи">WBS ${esc(selected)} ×</button>` : '<span>По зависимостям</span>'}
          </div>
          <div class="wk-ends"><span>Передаёт</span><span>Принимает</span></div>
          ${routeGroups(traced) || '<p class="wk-none">'+(plan.lines.length?'Все передачи скрыты.':'Нет передач в этом периоде.')+'</p>'}
          <p class="wk-key">Здесь видны связи задач недели и передачи со сроком сдачи в пределах ±14 дней от сегодня.</p>
        </section>
      </div>
      <details class="wk-history" id="wk-past">
        <summary>Плановый срок прошёл · ${past.length}</summary>
        <p class="wk-key">Даты взяты из плана. Фактическое выполнение требует проверки.</p>
        ${archive}
      </details>
      <p class="wk-key">План без задач аналитиков. Данные от ${fmtY(DATA.meta.updated)}.</p>`;
    nowPan.querySelectorAll('details').forEach(d => d.open=opened.has(d.id));
  }

  function redraw(control) {
    const key=control.closest('[data-hide-key]')?.dataset.hideKey;
    const trace=control.dataset.trace;
    const rows=[...nowPan.querySelectorAll('[data-hide-key]')];
    const index=rows.indexOf(control.closest('[data-hide-key]'));
    const group=control.closest('details')?.id;
    draw();
    let target;
    if (trace !== undefined) {
      target = trace ? [...nowPan.querySelectorAll('[data-trace]')].find(el=>el.dataset.trace===trace) : nowPan.querySelector('#wk-flow');
      if (selected && window.matchMedia('(max-width: 930px)').matches) {
        target=nowPan.querySelector('#wk-flow [data-trace]');
        target?.scrollIntoView({block:'center'});
      }
    } else if (key) {
      const remaining=[...nowPan.querySelectorAll('[data-hide-key]')];
      const same=remaining.find(el=>el.dataset.hideKey===key);
      const next=remaining[index] || remaining[index-1];
      if (same || next?.getClientRects().length) target=(same || next).querySelector('.hide-cb');
      else if (group) target=document.getElementById(group)?.querySelector('summary') || nowPan.querySelector('#wk-past summary');
    }
    (target || nowPan.querySelector('#nowShowHidden')).focus({preventScroll:true});
  }
  nowPan.onchange = event => {
    const input=event.target;
    if (input.id==='nowShowHidden') prefs.show=input.checked;
    else if (input.matches('.hide-cb')) {
      const key=input.closest('[data-hide-key]').dataset.hideKey;
      if (input.checked) prefs.hidden.add(key);
      else prefs.hidden.delete(key);
    } else return;
    prefs.save();
    redraw(input);
  };
  nowPan.onclick = event => {
    const button=event.target.closest('button');
    if (!button) return;
    if (button.id==='nowClearHidden') {
      if (!prefs.hidden.size || !confirm('Вернуть все скрытые задачи и передачи?')) return;
      prefs.hidden.clear();
      prefs.save();
    } else if (button.dataset.trace !== undefined) {
      selected=selected===button.dataset.trace?'':button.dataset.trace;
    } else return;
    redraw(button);
  };
  draw();
}
