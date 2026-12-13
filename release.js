// Plan dates are whole local days. UTC arithmetic avoids daylight-saving boundaries.
function buildRelease(tasks) {
  const monday = Date.UTC(1970,0,5);
  const day = 86400000;
  function work(date) {
    const n = (Date.parse(date + 'T00:00:00Z') - monday)/day;
    return Math.floor(n/7)*5 + Math.min(n%7,5);
  }
  function move(date, delay) {
    if (!delay) return date;
    const n = work(date) + delay;
    return new Date(monday + (Math.floor(n/5)*7 + n%5)*day).toISOString().slice(0,10);
  }

  const index = new Map(tasks.map(t=>[t.wbs,t]));
  const roots = new Map();
  const inputs = new Map();
  const order = [];
  const visiting = new Set();
  function visit(task) {
    if (inputs.has(task.wbs)) return;
    if (visiting.has(task.wbs)) throw Error('Цикл зависимостей ' + task.wbs);
    visiting.add(task.wbs);
    const links = (task.preds || []).map(([id,type])=>{
      const pred = index.get(id);
      if (!pred || !['1','3'].includes(String(type))) throw Error('Неизвестная связь ' + task.wbs);
      visit(pred);
      const ss = String(type)==='3';
      // Some finish-to-start tasks share a day. Preserve that boundary.
      const ready = ss ? work(pred.start) : work(pred.finish)+1;
      return {id,ss,slack:Math.max(0,work(task.start)-ready)};
    });
    visiting.delete(task.wbs);
    inputs.set(task.wbs,links);
    order.push(task);
  }
  for (const task of tasks) {
    visit(task);
    if (/deployment on prod$/i.test(task.name)) roots.set(task.block,task);
  }

  // Maximum reverse distance keeps each shared ancestor on one layer.
  function path(block) {
    const levels = new Map([[roots.get(block).wbs,0]]);
    for (let i=order.length-1;i>=0;i--) {
      const key = order[i].wbs;
      if (!levels.has(key)) continue;
      for (const {id} of inputs.get(key)) {
        levels.set(id,Math.max(levels.get(id)||0,levels.get(key)+1));
      }
    }
    // Keep branches in the order of their downstream neighbours. Raw task order
    // would otherwise make adjacent wires cross and look like false junctions.
    const layers = [[roots.get(block)]];
    for (let rank=1;rank<=Math.max(...levels.values());rank++) {
      const previous = layers[rank-1].flatMap(t=>inputs.get(t.wbs).map(link=>link.id));
      layers.push([...new Set(previous)].filter(id=>levels.get(id)===rank).map(id=>index.get(id)));
    }
    const detached = tasks.filter(t=>t.block===block && !levels.has(t.wbs));
    return {levels,layers,detached};
  }
  // Compute one independent delay across the entire plan, including other releases.
  function simulate(source,days) {
    const result = new Map();
    for (const t of order) {
      let shift = t.wbs===source ? Math.max(0,days) : 0;
      let wave = 0;
      const causes = [];
      for (const {id,slack} of inputs.get(t.wbs)) {
        const previous = result.get(id);
        const delta = previous.shift - slack;
        if (delta<=0 || delta<shift) continue;
        if (delta>shift) { causes.length=0; wave=0; }
        causes.push(id);
        wave = Math.max(wave,previous.wave+1);
        shift = delta;
      }
      result.set(t.wbs, {shift, wave, causes, start:move(t.start,shift), finish:move(t.finish,shift)});
    }
    return result;
  }
  return {index,roots,inputs,path,simulate,move,work};
}

(() => {
  const plan = buildRelease(DATA.tasks);
  const maxDelay = 80;
  const tag = block => 'Д' + block.slice(1);
  const code = t => `${tag(t.block)} / ${t.wbs}`;
  const root = block => plan.roots.get(block);
  const byId = wbs => plan.index.get(wbs);
  const col = 196, row = 94, width = 156, height = 80;
  let dialog, block, selected, source, days, graph, nodes, edges;
  const q = sel => dialog.querySelector(sel);
  const qa = sel => [...dialog.querySelectorAll(sel)];

  function create() {
    dialog = document.createElement('dialog');
    dialog.id = 'releaseDialog';
    dialog.setAttribute('aria-labelledby','releaseTitle');
    dialog.innerHTML = `
      <header class="rz-head">
        <h2 id="releaseTitle">До релиза</h2>
        <div class="rz-blocks" role="group" aria-label="Доработка">${BLOCKS.map(b=>
          `<button type="button" data-release-block="${b}" style="--rz-color:${BC[b]}">${tag(b)}<small></small></button>`).join('')}</div>
        <button type="button" id="releaseClose" aria-label="Закрыть" autofocus>Закрыть <b>×</b></button>
      </header>
      <div class="rz-body">
        <header class="rz-overview">
          <div class="rz-name"><span id="releaseCode"></span><h3 id="releaseName"></h3></div>
          <div class="rz-dates">
            <div>PROD по плану<strong id="releaseBase"></strong></div>
            <div>PROD в сценарии<strong id="releaseForecast"></strong></div>
            <div>Раб. дни<strong id="releaseDelta"></strong></div>
          </div>
        </header>
        <div class="rz-map">
          <div class="rz-tools">
            <button type="button" data-jump="left" aria-label="Предыдущие этапы">←</button>
            <button type="button" data-jump="right" aria-label="Следующие этапы">→</button>
            <span id="releaseCount"></span>
            <button type="button" data-jump="fit" aria-pressed="false">Весь путь</button>
            <button type="button" data-jump="prod">К PROD</button>
          </div>
          <div class="rz-port" tabindex="0" role="region" aria-label="Зависимости релиза, прокрутка по горизонтали">
            <div class="rz-size"><div class="rz-scene"></div></div>
          </div>
          <div class="rz-key"><span>Связь</span><span>Передача</span><span>Сдвиг</span><span>× · число входов</span><span>СС · старт–старт</span></div>
        </div>
        <div class="rz-detached" hidden></div>
        <div class="rz-console">
          <section class="rz-task" aria-labelledby="releaseTask">
            <div class="rz-line">
              <select id="releaseSelect" aria-label="Задача"></select>
              <b id="releaseHours"></b>
            </div>
            <h3 id="releaseTask"></h3>
            <div id="releaseWho"></div>
            <div id="releasePeriod"></div>
            <div id="releaseLinks"></div>
          </section>
          <section class="rz-model" aria-labelledby="releaseScenario">
            <div class="rz-line">
              <h3 id="releaseScenario">Что, если?</h3>
              <span id="releaseShift"></span>
              <button type="button" id="releaseReset">Сбросить</button>
            </div>
            <div class="rz-scale">
              <div class="rz-scale-dates"><span></span><strong></strong><span></span></div>
              <div class="rz-track">
                <i class="rz-original"></i>
                <input type="range" min="0" max="${maxDelay}" step="1" value="0" id="releaseDelay"
                  aria-label="Задержка старта выбранной задачи в рабочих днях">
              </div>
            </div>
            <div class="rz-line rz-buttons">
              <span>Перетащите задачу по шкале</span>
              <button type="button" data-delay="-1">−1</button>
              <button type="button" data-delay="1">+1</button>
              <button type="button" data-delay="5">+5</button>
            </div>
            <p id="releaseImpact" role="status"></p>
          </section>
        </div>
        <p class="rz-note">Расчётная модель · Пн–Пт. Длительности сохраняются. Свободные дни между задачами поглощают сдвиг. Учитываются связи по старту и финишу, без праздников и выравнивания ресурсов. Исходный план сохраняется.</p>
      </div>`;
    document.body.append(dialog);
    dialog.addEventListener('click', event=>{
      const button = event.target.closest('button');
      if (!button) return;
      const {releaseBlock,wbs,delay,jump} = button.dataset;
      if (button.id==='releaseClose') dialog.close();
      else if (releaseBlock) changeBlock(releaseBlock);
      else if (wbs) select(wbs,true);
      else if (jump) navigate(jump);
      else if (button.id==='releaseReset') model(0);
      else if (delay) model((source===selected ? days : 0)+Number(delay));
    });
    q('#releaseDelay').addEventListener('input',event=>model(Number(event.target.value)));
    q('#releaseSelect').addEventListener('change',event=>select(event.target.value,true));
    q('.rz-port').addEventListener('scroll',syncArrows);
    if (window.ResizeObserver) new ResizeObserver(()=>{
      if (dialog.open) {sizeGraph(); center(selected);}
    }).observe(q('.rz-port'));
  }

  function draw() {
    const {levels,layers,detached} = graph;
    const w = graph.width = layers.length*col;
    const h = graph.height = Math.max(...layers.map(l=>l.length))*row+38;
    const positions = new Map();
    const cards = [];
    layers.forEach((layer,rank)=>{
      const x = w - col*(rank+.5);
      layer.forEach((task,i)=>{
        const y = h/2 + row*(i-(layer.length-1)/2);
        positions.set(task.wbs,{x,y});
        const inputs = plan.inputs.get(task.wbs);
        const merge = inputs.length>1 ? `<b>×${inputs.length}</b>` : '';
        const name = task._role ? task._fio.split(' ').at(-1) : 'Не назначен';
        cards.push(`<button type="button" class="rz-node" data-wbs="${esc(task.wbs)}"
          aria-label="${esc(code(task)+' · '+task.name+' · '+task._fio)}" title="${esc(task.name)}"
          style="left:${x-width/2}px;top:${y-height/2}px;--rz-color:${BC[task.block]};--rz-step:${rank*68}ms">
          <span class="rz-code">${esc(code(task))}${merge}</span>
          <strong>${esc(task.name)}</strong>
          <span class="rz-owner">${esc(name)}<time></time></span>
        </button>`);
      });
    });

    const wires = [];
    for (const [id,level] of levels) {
      const current = byId(id);
      const entry = positions.get(id);
      const links = plan.inputs.get(id);
      links.forEach(({id:pred,ss},i)=>{
        const from = positions.get(pred);
        const tx = entry.x-width/2, ty = entry.y+(i-(links.length-1)/2)*13;
        const sx = from.x+width/2, sy = from.y;
        const track = tx-16-(i%3)*5;
        // Longer links travel in a separate rail above the intervening cards.
        const rail = 7 + ((levels.get(pred)+i)%4)*5;
        const d = levels.get(pred)===level+1
          ? `M${tx} ${ty} H${track} V${sy} H${sx}`
          : `M${tx} ${ty} H${track} V${rail} H${sx+14} V${sy} H${sx}`;
        const handoff = byId(pred)._role!==current._role;
        wires.push(`<g class="rz-wire${handoff?' rz-handoff':''}" data-from="${esc(pred)}" data-to="${esc(id)}"
          style="--rz-step:${level*68}ms">
          <path d="${d}" pathLength="1"/>
          <polygon points="${tx-9},${ty-4} ${tx},${ty} ${tx-9},${ty+4}"/>
          ${ss?`<text x="${sx+3}" y="${sy-7}">СС</text>`:''}
        </g>`);
      });
    }
    const scene = q('.rz-scene');
    scene.style.width=w+'px';
    scene.style.height=h+'px';
    scene.innerHTML = `<svg aria-hidden="true" width="${w}" height="${h}">${wires.join('')}</svg>${cards.join('')}`;
    const extra = q('.rz-detached');
    extra.hidden = !detached.length;
    extra.innerHTML = detached.length ? 'Без пути к PROD этой доработки ' + detached.map(t=>
      `<button type="button" data-wbs="${esc(t.wbs)}">${esc(t.wbs)}</button>`).join('') : '';
    nodes = qa('.rz-node');
    edges = qa('.rz-wire');
    const choices = [...layers.flat(),...detached];
    q('#releaseSelect').innerHTML = choices.map(t=>
      `<option value="${esc(t.wbs)}">${esc(code(t))} · ${esc(t.name)}</option>`).join('');
    q('#releaseCount').textContent = `Задач ${levels.size} · Связей ${wires.length}`;
    q('[data-jump=fit]').setAttribute('aria-pressed','false');
    sizeGraph();
  }

  function syncArrows() {
    const port = q('.rz-port');
    q('[data-jump=left]').disabled = port.scrollLeft<1;
    q('[data-jump=right]').disabled = port.scrollLeft+port.clientWidth>=port.scrollWidth-1;
  }
  function sizeGraph() {
    const fit = q('[data-jump=fit]').getAttribute('aria-pressed')==='true';
    const port = q('.rz-port');
    const maxHeight = parseFloat(getComputedStyle(port).maxHeight);
    const baseScale = Math.min(maxHeight/graph.height,1);
    const scale = fit ? Math.min(port.clientWidth/graph.width,baseScale) : baseScale;
    graph.scale = scale;
    port.style.minHeight = Math.floor(graph.height*baseScale)+'px';
    const wrap = q('.rz-size');
    wrap.style.width=graph.width*scale+'px';
    wrap.style.height=graph.height*scale+'px';
    q('.rz-scene').style.transform='scale('+scale+')';
    syncArrows();
  }
  function center(id) {
    const node = nodes.find(n=>n.dataset.wbs===id);
    if (!node) return;
    const port = q('.rz-port');
    if (q('[data-jump=fit]').getAttribute('aria-pressed')==='true') return;
    port.scrollLeft=(node.offsetLeft+width/2)*graph.scale-port.clientWidth/2;
    port.scrollTop=(node.offsetTop+height/2)*graph.scale-port.clientHeight/2;
    syncArrows();
  }
  function navigate(action) {
    const fit = q('[data-jump=fit]');
    const port = q('.rz-port');
    if (action==='fit') {
      fit.setAttribute('aria-pressed',String(fit.getAttribute('aria-pressed')!=='true'));
      sizeGraph();
      center(selected);
    } else if (action==='prod') {
      fit.setAttribute('aria-pressed','false');
      sizeGraph();
      select(root(block).wbs,true);
    } else {
      port.scrollLeft += (action==='left'?-1:1)*Math.max(col,port.clientWidth-col);
    }
  }

  function changeBlock(id,wbs) {
    block = id;
    graph = plan.path(block);
    q('#releaseCode').textContent = tag(block);
    q('#releaseName').textContent = DATA.block_name[block].split(' — ').pop();
    dialog.style.setProperty('--rz-accent',BC[block]);
    q('#releaseBase').textContent = fmtY(root(block).finish);
    draw();
    const start = graph.layers.flat().find(t=>t.block===block && /deployment on uat/i.test(t.name));
    select(wbs || (start || root(block)).wbs,false);
    center(selected);
    q('.rz-body').scrollTop=0;
  }
  function select(id,focus) {
    const task = byId(id);
    if (!task) return;
    if (task.block!==block && !graph.levels.has(id)) return changeBlock(task.block,id);
    selected=id;
    for (const item of qa('[data-wbs]')) item.setAttribute('aria-pressed',String(item.dataset.wbs===id));
    q('#releaseSelect').value=id;
    q('#releaseHours').textContent = task.work+' ч';
    q('#releaseTask').textContent = task.name;
    q('#releaseWho').textContent = task._fio;
    const links = plan.inputs.get(id);
    q('#releaseLinks').innerHTML = links.length ? 'Ждёт ' + links.map(({id,ss})=>
      `<button type="button" data-wbs="${esc(id)}" title="${esc(byId(id).name)}">${esc(id)}${ss?' · СС':''}</button>`).join('') : 'Входящих зависимостей нет';
    const duration = plan.work(task.finish)-plan.work(task.start)+1;
    q('.rz-track').style.setProperty('--rz-span',duration/(duration+maxDelay)*100+'%');
    q('.rz-scale-dates span:first-child').textContent = fmtY(task.start);
    q('.rz-scale-dates span:last-child').textContent = fmtY(plan.move(task.start,maxDelay));
    if (focus) {
      center(id);
      if (matchMedia('(max-width:740px)').matches) {
        q('.rz-console').scrollIntoView({block:'nearest'});
      }
    }
    update();
  }

  function model(count) {
    days = Math.min(maxDelay,Math.max(0,count));
    source = days ? selected : null;
    update();
  }

  function update() {
    const scenario = plan.simulate(source,days);
    const release = scenario.get(root(block).wbs);
    const affected = [...scenario.values()].filter(s=>s.shift>0).length;
    const delay = source===selected ? days : 0;
    dialog.dataset.mode = days ? 'simulation' : 'plan';
    for (const button of qa('[data-release-block]')) {
      const id = button.dataset.releaseBlock;
      button.setAttribute('aria-pressed',String(block===id));
      const delta = scenario.get(root(id).wbs).shift;
      button.querySelector('small').textContent = delta ? ' +'+delta : '';
    }
    q('#releaseForecast').textContent = fmtY(release.finish);
    q('#releaseDelta').textContent = release.shift ? '+'+release.shift : '0';
    q('.rz-dates').classList.toggle('rz-late',!!release.shift);
    const current = byId(selected);
    const result = scenario.get(selected);
    const baseline = fmtY(current.start)+' – '+fmtY(current.finish);
    const changed = fmtY(result.start)+' – '+fmtY(result.finish);
    q('#releasePeriod').textContent = result.shift ? baseline+' → '+changed : baseline;
    q('#releaseShift').textContent = '+'+delay+' раб. дн.';
    q('.rz-scale-dates strong').textContent = 'Старт '+fmtY(plan.move(current.start,delay));
    q('#releaseDelay').value = delay;
    q('#releaseDelay').setAttribute('aria-valuetext',delay+' рабочих дней');
    q('#releaseReset').disabled = !days;
    for (const step of qa('[data-delay]')) step.disabled = Number(step.dataset.delay)<0 ? !delay : delay>=maxDelay;
    const impact = q('#releaseImpact');
    const overflow = [...plan.roots.values()].some(t=>scenario.get(t.wbs).finish>PROJECT_FINISH);
    impact.textContent = days
      ? `${code(byId(source))} +${days} раб. дн. · Сдвинуто задач по проекту ${affected}. ` +
        (overflow ? 'Есть выход за срок проекта '+fmtY(PROJECT_FINISH)+'. ' : '') +
        (source!==selected ? 'Сдвиг другой задачи заменит текущий сценарий.' : '')
      : 'Выберите задачу на схеме и задайте задержку её старта.';
    for (const node of nodes) {
      const id = node.dataset.wbs, task = byId(id), state = scenario.get(id);
      node.classList.toggle('rz-hit',!!state.shift);
      node.style.setProperty('--rz-wave',state.wave*44+'ms');
      node.querySelector('time').textContent = fmt(state.finish)+(state.shift?' +'+state.shift:'');
      node.title = task.name+' · '+fmtY(state.start)+' – '+fmtY(state.finish);
    }
    for (const edge of edges) {
      const {from,to} = edge.dataset;
      const state = scenario.get(to);
      edge.classList.toggle('rz-hit',state.causes.includes(from));
      edge.style.setProperty('--rz-wave',Math.max(0,state.wave-1)*44+'ms');
    }
  }

  function open(blockId,wbs) {
    if (!plan.roots.has(blockId)) return;
    if (!dialog) create();
    source = null;
    days = 0;
    if (!dialog.open) dialog.showModal();
    changeBlock(blockId,plan.index.has(wbs) ? wbs : null);
  }
  window.vorRelease = {open,close:()=>dialog?.close()};
})();
