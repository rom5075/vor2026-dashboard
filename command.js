// Local operator controls shared by the map and deadline matrix.
(() => {
  const $ = id => document.getElementById(id);
  const onMap = !!$('mainContent');
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const blocks = ['B1','B2','B3','B4','B5'];
  const unit = id => 'Д' + id.slice(1);
  const reasons = ['Работы заблокированы','Срок сорван','Сбой приёмки','Нет исполнителя'];
  const key = 'vor_confirmed_v1';
  const effectsKey = 'vor_ambient';
  const read = name => { try {return localStorage.getItem(name);} catch {return null;} };
  const save = (name, value) => {
    try {localStorage.setItem(name,value); return true;} catch {return false;}
  };
  function parseAlerts(raw) {
    const clean = new Map();
    try {
      const flags = JSON.parse(raw);
      for (const id of blocks) {
        if (reasons.includes(flags?.[id])) clean.set(id, flags[id]);
      }
    } catch {}
    return clean;
  }
  let alerts = parseAlerts(read(key));
  const icon = path => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
  const screen = icon('M2 4H22V18H2Z M8 21H16 M12 18V21 M10 8L15 11L10 14Z');
  const sliders = icon('M3 6H14 M18 6H21 M3 12H6 M10 12H21 M3 18H14 M18 18H21 M14 4H18V8H14Z M6 10H10V14H6Z M14 16H18V20H14Z');
  document.querySelector('.settings').insertAdjacentHTML('beforeend',`
    ${onMap ? '<button id="startWatch" class="cmd-key" type="button" aria-label="Полноэкранный показ" title="Полноэкранный показ">'+screen+'<span>Показ</span></button>' : ''}
    <button id="controlBtn" type="button" class="cmd-key" aria-label="Пульт управления" title="Пульт управления" aria-haspopup="dialog">${sliders}<span>Пульт</span></button>`);
  document.querySelector('.mast').insertAdjacentHTML('afterend',
    '<button type="button" id="alarmBand" class="alarm-band" aria-haspopup="dialog" hidden></button>');
  document.body.insertAdjacentHTML('beforeend',`
    <dialog id="controlDialog" aria-labelledby="controlTitle">
      <header><h2 id="controlTitle">Пульт управления</h2><i></i>
        <button id="controlClose" type="button" aria-label="Закрыть пульт">×</button></header>
      <section id="controlEffects" ${onMap?'':'hidden'}>
        <label><input id="ambient" type="checkbox">Кольца и сканирование</label>
        <button type="button" id="scanNow">Сканировать</button>
        <small id="effectNote"></small>
      </section>
      <form id="alertForm">
        <h3>Сигналы тревоги</h3>
        <p>Подтверждайте только известные отклонения. Сигнал виден в этом браузере и на экране показа.</p>
        <div id="confirmedList"></div>
        <div class="ctrl-fields">
          <label>Доработка<select id="alertBlock">${blocks.map(b => '<option value="'+b+'">'+unit(b)+'</option>').join('')}</select></label>
          <label>Причина<select id="alertReason">${reasons.map(r=>'<option>'+r+'</option>').join('')}</select></label>
        </div>
        <button id="confirmAlarm" type="submit">Подтвердить отклонение</button>
        <p id="ctrlStatus" role="status"></p>
      </form>
    </dialog>`);
  const dialog = $('controlDialog');
  function refreshEffects() {
    const off = root.dataset.ambient === 'off';
    $('ambient').checked = !off && !reduced.matches;
    $('ambient').disabled = reduced.matches;
    $('scanNow').disabled = !$('ambient').checked;
    $('effectNote').textContent = reduced.matches ? 'В системе включено уменьшение движения.' :
      'Волна проходит по карте каждые 35 секунд.';
  }
  function applyEffects(value) {
    root.dataset.ambient = value === 'off' ? 'off' : 'on';
    refreshEffects();
  }
  applyEffects(read(effectsKey));
  reduced.addEventListener('change',refreshEffects);
  $('ambient').onchange = () => {
    applyEffects($('ambient').checked ? 'on' : 'off');
    save(effectsKey, root.dataset.ambient);
  };
  $('scanNow').onclick = () => {
    dialog.close();
    if (main.dataset.view !== 'ov') activateTab('ov');
    document.querySelector('.board').scrollIntoView({block:'nearest'});
    window.vorMotion.scan();
  };

  function renderAlerts() {
    const message = [...alerts].map(([id,why])=>unit(id)+' · '+why).join('     /     ');
    for (const band of document.querySelectorAll('.alarm-band')) {
      band.textContent = message ? 'Тревога     /     '+message : '';
      band.hidden = !message;
    }
    $('controlBtn').classList.toggle('has-alert',!!message);
    $('confirmedList').innerHTML = [...alerts].map(([id,why]) =>
      `<div><b>${unit(id)}</b><span>${why}</span><button type="button" data-clear="${id}" aria-label="Снять тревогу ${unit(id)}">Снять</button></div>`
    ).join('');
    for (const id of blocks) {
      for (const el of document.querySelectorAll('#tab_blk_'+id+', #blk_'+id+', #mxKeys [data-key="D'+id.slice(1)+'"], [data-wall-block="'+id+'"]')) {
        el.classList.toggle('confirmed',alerts.has(id));
      }
    }
  }
  function commitAlerts() {
    const ok = save(key, JSON.stringify(Object.fromEntries(alerts)));
    $('ctrlStatus').textContent = ok ? (alerts.size ? 'Подтверждено отклонений · '+alerts.size : 'Все сигналы сняты.') :
      'Хранилище недоступно. Изменения действуют до перезагрузки.';
    renderAlerts();
  }
  $('controlBtn').onclick = $('alarmBand').onclick = () => {
    const picked = onMap ? main.dataset.view.replace('blk_','') :
      document.querySelector('#mxKeys [aria-pressed=true]')?.dataset.key.replace('D','B');
    $('alertBlock').value = blocks.includes(picked) ? picked : (alerts.keys().next().value || 'B1');
    $('alertReason').value = alerts.get($('alertBlock').value) || reasons[0];
    $('ctrlStatus').textContent = '';
    dialog.showModal();
  };
  $('alertBlock').onchange = () => {
    $('alertReason').value = alerts.get($('alertBlock').value) || reasons[0];
  };
  $('controlClose').onclick = () => dialog.close();
  $('alertForm').onsubmit = event => {
    event.preventDefault();
    const id = $('alertBlock').value, why = $('alertReason').value;
    if (!blocks.includes(id) || !reasons.includes(why)) return;
    alerts.set(id,why);
    commitAlerts();
  };
  $('confirmedList').onclick = event => {
    const id = event.target.dataset.clear;
    if (!alerts.delete(id)) return;
    commitAlerts();
    $('alertBlock').focus();
  };
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      alerts = parseAlerts(read(key));
      renderAlerts();
    }
    if (event.key === effectsKey || event.key === null) applyEffects(read(effectsKey));
  });
  renderAlerts();
  if (!onMap) return;

  $('openRelease').onclick = () => window.vorRelease.open('B1');
  function openDeepLink() {
    const block = /^#release-(B[1-5])$/.exec(location.hash)?.[1];
    if (!block) return;
    document.querySelector('.terminal-boot')?.click();
    window.vorRelease.open(block);
    $('releaseDialog').addEventListener('close', () => {
      if (/^#release-B[1-5]$/.test(location.hash)) history.replaceState(history.state,'',location.pathname+location.search);
    }, {once:true});
  }
  window.addEventListener('hashchange', openDeepLink);
  window.addEventListener('DOMContentLoaded',openDeepLink,{once:true});

  // Present the live map, never a screenshot or a second set of interactive IDs.
  const stations = ['Карта','Сейчас','Передачи','Сроки'];
  document.body.insertAdjacentHTML('beforeend',`
    <dialog id="watch" aria-label="Полноэкранный показ проекта" data-view="ov">
      <header class="watch-header">
        <b>VOR <em>2026</em></b><h2 id="watchTitle"></h2><i></i>
        <time id="watchClock"></time>
        <button type="button" id="watchClose" aria-label="Завершить показ" title="Завершить показ · Esc">×</button>
      </header>
      <div class="alarm-band" hidden></div>
      <div id="watchViewport"><div id="watchStage"></div></div>
      <footer>
        <div id="stations" role="group" aria-label="Экран показа">${stations.map((name,i)=>
          `<button type="button" data-station="${i}"><b>0${i+1}</b> ${name}</button>`).join('')}</div>
        <div class="watch-transport">
          <button type="button" id="watchPrev" aria-label="Предыдущий экран">‹</button>
          <button type="button" id="watchPause" autofocus>Пауза</button>
          <button type="button" id="watchNext" aria-label="Следующий экран">›</button>
          <select id="watchPeriod" aria-label="Длительность показа экрана">
            <option value="8">8 сек</option><option value="15" selected>15 сек</option>
            <option value="30">30 сек</option><option value="60">60 сек</option>
          </select>
        </div>
      </footer>
      <div id="watchProgress" aria-hidden="true"></div>
    </dialog>`);
  const watch = $('watch'), stage = $('watchStage'), viewport = $('watchViewport');
  const deck = document.querySelector('.console-top');
  let station = 0, paused = false, previous, interval, started, pageOffset, date, pages;
  let matrix, ownsFullscreen = false;
  async function readMatrix() {
    if (matrix || !/^https?:$/.test(location.protocol)) return;
    try {
      const response = await fetch('deadlines.html',{mode:'same-origin',redirect:'error'});
      if (!response.ok) return;
      const template = document.createElement('template');
      template.innerHTML = await response.text();
      const columns = {};
      for (const id of blocks) {
        const row = template.content.querySelector('.deadline-table tr[data-block="D'+id.slice(1)+'"]');
        const dates = ['v14','client'].map(plan=>row.querySelector('[data-plan="'+plan+'"] .date').textContent.trim());
        if (!dates.every(d=>/^\d{2}\.\d{2}\.\d{4}$/.test(d))) return;
        columns[id] = dates;
      }
      matrix = columns;
      if (watch.open && station===3) paint();
    } catch { /* Local files and offline sessions can still show the operational data. */ }
  }

  function taskLine(t, moment) {
    return `<div class="show-task" style="--unit:${BC[t.block]}">
      <b>${unit(t.block)}</b><div><small>${moment} · ${esc(t.wbs)}</small>
      <strong>${esc(t.name)}</strong><span>${esc(t._fio)}</span></div>
      <time>${fmt(t.start)} – ${fmt(t.finish)}</time></div>`;
  }
  function frame(title, note, html) {
    return `<div class="watch-sub"><strong>${title}</strong><span>${note}</span></div>
      <div class="watch-list">${html}</div>`;
  }
  function buildSlides() {
    const plan = weeklyPlan(todayLocal()), prefs = weeklySettings();
    const visible = k => prefs.show || !prefs.hidden.has(k);
    const tasks = [...plan.active,...plan.starting].filter(t=>visible('t:'+t.wbs));
    const links = plan.lines.filter(t=>visible(t.key));
    const perPage = innerWidth<=930 || innerHeight<680 ? 2 : innerWidth>1.95*innerHeight ? 3 : 4;
    const items = station===1 ? tasks : links;
    pages = Math.max(1,Math.ceil(items.length/perPage));
    pageOffset = Math.min(pageOffset,pages-1);
    const show = items.slice(pageOffset*perPage, (pageOffset+1)*perPage);
    const position = pages>1 ? ' · '+(pageOffset+1)+'/'+pages : '';
    if (station===1) {
      return frame('План на '+fmt(plan.days[0])+' – '+fmt(plan.days[7]),'Без аналитиков · Задач '+tasks.length+position,
        show.map(t=>taskLine(t,plan.active.includes(t)?'Сегодня':'Старт '+fmt(t.start))).join('') ||
          '<p>Нет видимых задач на этот период</p>');
    }
    return frame('Смена исполнителя','По плану недели и за ±14 дней · Связей '+links.length+position,
      show.map(({from,to})=>`<div class="show-handoff">${taskLine(from,'Передаёт')}<i aria-hidden="true"></i>${taskLine(to,'Принимает')}</div>`).join('') ||
        '<p>Нет видимых передач на этот период</p>');
  }

  function deadlines() {
    const metrics = matrix ? '<span>v14</span><span>Клиент SST</span>' : '<span>Задач</span><span>Часов</span>';
    return frame('Выход на PROD','Срок проекта · '+fmtY(PROJECT_FINISH),
      '<div class="show-row watch-labels"><span>Доработка</span><span>По плану</span>'+metrics+'</div>'+
      [...blocks].sort((a,b)=>DATA.deadlines[a].localeCompare(DATA.deadlines[b])).map(id=>{
        const tasks = DATA.tasks.filter(t=>t.block===id);
        const [left,right] = matrix?.[id] || [tasks.length,hoursOf(tasks)];
        const note = document.querySelector('.signals a[href$="D'+id.slice(1)+'"] span')?.textContent;
        return `<div class="show-row" data-wall-block="${id}" style="--unit:${BC[id]}">
          <div><b>${unit(id)}</b><strong>${esc(sectorNames[blocks.indexOf(id)])}${note ? '<small>'+esc(note)+'</small>' : ''}</strong></div>
          <time>${fmtY(DATA.deadlines[id])}</time><span>${left}</span><span>${right}</span>
        </div>`;
      }).join(''));
  }
  function paint() {
    $('watchTitle').textContent = stations[station];
    for (const button of $('stations').children) button.setAttribute('aria-pressed',String(+button.dataset.station===station));
    deck.hidden = station!==0;
    stage.hidden = station===0;
    pages = 1;
    stage.innerHTML = station===0 ? '' : station===3 ? deadlines() : buildSlides();
    viewport.scrollTop = 0;
    renderAlerts();
    if (!reduced.matches) {
      viewport.animate([{opacity:.15,clipPath:'inset(48% 0)'},{opacity:1,clipPath:'inset(0)'}],
        {duration:420,easing:'cubic-bezier(.16,.76,.35,1)'});
      if (station===0 && root.dataset.ambient!=='off') window.vorMotion.scan();
    }
  }
  function go(index, offset=0) {
    station = (index+stations.length)%stations.length;
    pageOffset = offset;
    elapsed = 0;
    started = Date.now();
    $('watchProgress').style.transform = 'scaleX(0)';
    paint();
  }
  function next() {
    if (pageOffset+1<pages) go(station, pageOffset+1);
    else go(station+1);
  }
  function pause(value) {
    if (value) elapsed = Date.now()-started;
    else started = Date.now()-elapsed;
    paused = value;
    $('watchPause').textContent = paused ? 'Продолжить' : 'Пауза';
  }
  let elapsed = 0;
  function tick() {
    if (!watch.open || document.hidden) return;
    const now = new Date();
    $('watchClock').textContent = fmtY(now)+'   '+now.toLocaleTimeString('ru-RU',{hour12:false});
    if (date!==isoLocal(now)) {
      date = isoLocal(now);
      paint();
    }
    if (paused) return;
    const fraction = (Date.now()-started)/(1000*Number($('watchPeriod').value));
    $('watchProgress').style.transform = 'scaleX('+Math.min(1,fraction)+')';
    if (fraction>=1) next();
  }
  $('startWatch').onclick = async () => {
    if (watch.open || previous) return;
    window.vorPlayback.stop();
    previous = {id:main.dataset.view, scroll:window.scrollY, layout:routing.dataset.layout};
    // Put the dialog above the fullscreen element in the browser's top layer.
    if (!document.fullscreenElement && document.fullscreenEnabled) {
      try {
        await root.requestFullscreen();
        ownsFullscreen = document.fullscreenElement===root;
      } catch { /* The modal also fills a regular window. */ }
    }
    if (previous.id !== 'ov') activateTab('ov');
    if (previous.layout!=='geo') renderWires('geo');
    clearTrace();
    deck.inert = true;
    viewport.prepend(deck);
    root.classList.add('presenting');
    watch.showModal();
    date=isoLocal(todayLocal());
    elapsed=0;
    pause(false);
    go(0);
    tick();
    interval = setInterval(tick,250);
    readMatrix();
  };
  $('watchClose').onclick = () => watch.close();
  $('watchNext').onclick = next;
  $('watchPrev').onclick = () => pageOffset>0 ? go(station,pageOffset-1) : go(station-1);
  $('watchPause').onclick = () => pause(!paused);
  $('watchPeriod').onchange = () => { elapsed=0; started=Date.now(); };
  $('stations').onclick = event => {
    const button = event.target.closest('[data-station]');
    if (button) go(+button.dataset.station);
  };
  watch.addEventListener('keydown', event => {
    if (event.target.tagName==='SELECT') return;
    if (event.key==='ArrowRight') {event.preventDefault();next();}
    if (event.key==='ArrowLeft') {event.preventDefault();$('watchPrev').click();}
  });
  document.addEventListener('fullscreenchange', () => {
    if (watch.open && ownsFullscreen && !document.fullscreenElement) watch.close();
  });
  window.addEventListener('resize', () => {
    if (watch.open && (station===1 || station===2)) paint();
  });
  watch.addEventListener('close', () => {
    clearInterval(interval);
    if (ownsFullscreen && document.fullscreenElement===root) document.exitFullscreen().catch(()=>{});
    ownsFullscreen = false;
    root.classList.remove('presenting');
    deck.hidden = deck.inert = false;
    main.prepend(deck);
    if (routing.dataset.layout!==previous.layout) renderWires(previous.layout);
    if (main.dataset.view!==previous.id) activateTab(previous.id);
    window.scrollTo(0,previous.scroll);
    previous = null;
    $('startWatch').focus({preventScroll:true});
  });
})();
