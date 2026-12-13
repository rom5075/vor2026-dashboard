// meta.updated — дата актуальности данных (показывается в шапке «данные от»): обновляйте при каждой правке задач/дат.

const BC = {B1:'var(--b1)',B2:'var(--b2)',B3:'var(--b3)',B4:'var(--b4)',B5:'var(--b5)'};

const BSHORT = {B1:'Доработка 1',B2:'Доработка 2',B3:'Доработка 3',B4:'Доработка 4',B5:'Доработка 5'};
const PEOPLE_ORDER = ['SQL Developer 1','Backend Developer','Frontend Developer','Systems Engineer','Analyst 1','Analyst 2'];
const BLOCKS = ['B1','B2','B3','B4','B5'];
// Горизонт гантта переключаемый (квартал / полгода / весь план), см. setRange() ниже.
let D0, D1, SPAN, MONTHS;
const DAY = 86400000;

// Дедлайн доработки = дата finish последней задачи блока (не контрактные due 2027)
(function recomputeDeadlinesFromLastTask(){
  const last = {};
  for (const t of DATA.tasks){
    const b = t.block;
    if (!b || !t.finish) continue;
    if (!last[b] || t.finish > last[b]) last[b] = t.finish;
  }
  DATA.deadlines = last;
})();

// финиш плана = finish самой поздней задачи
const PROJECT_FINISH = DATA.tasks.reduce((m,t) => (t.finish && t.finish > m) ? t.finish : m, '2026-07-01');

function parseD(s){
  if (s instanceof Date) return s;
  const p = String(s).slice(0,10).split('-').map(Number);
  return new Date(p[0], p[1]-1, p[2]);
}
function pct(d){
  return Math.max(0, Math.min(100, ((parseD(d)-D0)/SPAN)*100));
}
function fmt(d){
  const x = parseD(d);
  return String(x.getDate()).padStart(2,'0')+'.'+String(x.getMonth()+1).padStart(2,'0');
}
function fmtY(d){
  const x = parseD(d);
  return fmt(d)+'.'+x.getFullYear();
}
function todayLocal(){
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}
function isoLocal(d){
  const x = parseD(d);
  return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
}
function esc(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
}

// ---- indexes ----
const byWbs = {};
const roleFio = {};

for (const k of PEOPLE_ORDER){
  roleFio[k] = DATA.people[k].fio;
}
for (const t of DATA.tasks){
  byWbs[t.wbs] = t;
  const r = t.res && t.res[0];
  t._role = r || null;
  t._fio = r ? (roleFio[r] || '—') : 'не назначен';
}

function taskTip(t){
  let dep = '';
  if (t.preds && t.preds.length){
    dep = '<br>Ждёт '+t.preds.map(p=>{
      const pred = byWbs[p[0]];
      const who = pred ? esc(pred._fio) : '?';
      return p[0]+' ('+who+')';
    }).join(', ');
  }
  return '<b>Д'+t.block.slice(1)+' · '+esc(t.name)+'</b><br>'+
    fmtY(t.start)+' — '+fmtY(t.finish)+' · '+t.work+' ч · WBS '+t.wbs+'<br>'+
    'Исполнитель: '+esc(t._fio)+dep;
}

// who is blocked by task t (successors)
function successors(wbs){
  return DATA.tasks.filter(t => (t.preds||[]).some(p => p[0]===wbs));
}
function isCrossPerson(a, b){
  return a && b && a._fio !== b._fio;
}

// ---- tabs ----
const main = document.getElementById('mainContent');
const zoomRow = document.getElementById('zoomRow');
const tabsBlocks = document.getElementById('tabsBlocks');
const tabsPeople = document.getElementById('tabsPeople');
const tabsMain = document.getElementById('tabsMain');
const panels = document.getElementById('panels');
function addTab(id, label, opts={}){
  const t = document.createElement('button');
  t.type = 'button';
  t.id = 'tab_'+id;
  t.setAttribute('role','tab');
  t.setAttribute('aria-controls',id);
  t.setAttribute('aria-selected','false');
  t.tabIndex = -1;
  t.className = 'tab'+(opts.block?' btab':'');
  t.textContent = label;
  t.dataset.id = id;
  if (opts.color) t.style.setProperty('--tone', opts.color);
  t.onclick = () => {
    activateTab(id);
    if (main.getBoundingClientRect().top < 0) window.scrollTo(0,0);
  };
  const host = opts.row === 'people' ? tabsPeople : opts.block ? tabsBlocks : tabsMain;
  host.appendChild(t);
  return t;
}
function addPanel(id){
  const p = document.createElement('div');
  p.className = 'panel';
  p.id = id;
  p.setAttribute('role','tabpanel');
  p.setAttribute('aria-labelledby','tab_'+id);
  p.tabIndex = 0;
  p.hidden = true;
  panels.appendChild(p);
  return p;
}
function activateTab(id){
  main.dataset.view = id;
  document.querySelectorAll('.tab[data-id]').forEach(x => {
    const on = x.dataset.id===id;
    x.classList.toggle('active', on);
    x.setAttribute('aria-selected', String(on));
    x.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll('.panel').forEach(x => {
    const on = x.id===id;
    x.classList.toggle('active', on);
    x.hidden = !on;
  });
  // Every group needs a keyboard entry point when another group is active.
  for (const list of [tabsMain, tabsBlocks, tabsPeople]){
    const target = list.querySelector('.active') || list.querySelector('.tab');
    if (!target) continue;
    target.tabIndex = 0;
    if (list.scrollWidth > list.clientWidth) list.scrollLeft = target.offsetLeft - 4;
  }
  for (const list of [tabsBlocks,tabsPeople]) list.setAttribute('aria-orientation',id==='ov'?'vertical':'horizontal');
  clearTrace();
  const panel = document.getElementById(id);
  const title = panel.querySelector('.chart-head');
  if (title) title.append(zoomRow);
  zoomRow.hidden = !title;
  scrollGanttsToToday(panel);
}
document.addEventListener('keydown', e => {
  const tab = e.target.closest('[role="tab"]');
  if (!tab || !['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
  if (['ArrowDown','ArrowUp'].includes(e.key) && tab.closest('[role="tablist"]').getAttribute('aria-orientation')!=='vertical') return;
  const tabs = [...tab.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
  let next = tabs.indexOf(tab);
  if (e.key==='ArrowLeft'||e.key==='ArrowUp') next = (next - 1 + tabs.length) % tabs.length;
  if (e.key==='ArrowRight'||e.key==='ArrowDown') next = (next + 1) % tabs.length;
  if (e.key==='Home') next = 0;
  if (e.key==='End') next = tabs.length - 1;
  e.preventDefault();
  tabs[next].click();
  tabs[next].focus({preventScroll:true});
});

// ---- горизонт гантта: квартал / полгода / весь план ----
const ZOOM_KEY = 'vor_zoom';
const ZOOM_MODES = ['quarter','half','full'];
let zoomMode = 'half';
try{ const z = localStorage.getItem(ZOOM_KEY); if (ZOOM_MODES.includes(z)) zoomMode = z; }catch(e){}

const PLAN_START_ISO = DATA.tasks.reduce((m,t) => (t.start && t.start < m) ? t.start : m, PROJECT_FINISH);
const MON_FULL = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const MON_SHORT = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];

function lastDayOfMonth(y,m){ return new Date(y, m+1, 0); }
// quarter = текущий календарный квартал, half = текущее полугодие, full = от старта до финиша плана.
// Окно целиком вне плана прижимается к его ближайшему краю.
function computeRange(mode){
  const planS = parseD(PLAN_START_ISO), planF = parseD(PROJECT_FINISH);
  const psM = new Date(planS.getFullYear(), planS.getMonth(), 1);
  const peM = lastDayOfMonth(planF.getFullYear(), planF.getMonth());
  if (mode === 'full') return [psM, peM];
  const t = todayLocal();
  const win = mode === 'quarter' ? 3 : 6;
  let s = mode === 'quarter'
    ? new Date(t.getFullYear(), Math.floor(t.getMonth()/3)*3, 1)
    : new Date(t.getFullYear(), t.getMonth() < 6 ? 0 : 6, 1);
  let e = lastDayOfMonth(s.getFullYear(), s.getMonth()+win-1);
  if (e < psM){ s = psM; e = lastDayOfMonth(psM.getFullYear(), psM.getMonth()+win-1); }
  else if (s > peM){ e = peM; s = new Date(peM.getFullYear(), peM.getMonth()-win+1, 1); }
  return [s, e];
}
function genMonths(s, e){
  const out = [];
  const nMonths = (e.getFullYear()-s.getFullYear())*12 + e.getMonth()-s.getMonth() + 1;
  const multiYear = s.getFullYear() !== e.getFullYear();
  const names = nMonths > 7 ? MON_SHORT : MON_FULL;
  for (let y=s.getFullYear(), m=s.getMonth(), i=0; i<nMonths; i++){
    let label = names[m];
    if (multiYear) label += ' ’' + String(y).slice(2);
    out.push([isoLocal(new Date(y,m,1)), label]);
    m++; if (m>11){ m=0; y++; }
  }
  return out;
}
function setRange(mode){
  const r = computeRange(mode);
  D0 = r[0]; D1 = r[1];
  SPAN = D1 - D0 + DAY;
  MONTHS = genMonths(D0, D1);
}
function rangeTitle(){
  const mn = MON_FULL.map(s => s.toLowerCase());
  const sY = D0.getFullYear(), eY = D1.getFullYear();
  return sY === eY
    ? mn[D0.getMonth()]+' — '+mn[D1.getMonth()]+' '+eY
    : mn[D0.getMonth()]+' '+sY+' — '+mn[D1.getMonth()]+' '+eY;
}
setRange(zoomMode);

// Plan display. The date comes from task finishes, not the baseline in meta.
const hoursOf = tasks => tasks.reduce((sum,t) => sum + t.work, 0);
const pad = n => String(n).padStart(2,'0');
const initials = name => name.split(' ').map((s,i) => i ? s[0]+'.' : s).join(' ');
const personId = k => 'p_'+k.replace(/\s/g,'_');
const unassigned = DATA.tasks.filter(t => !t._role);
const instruments = document.getElementById('instruments');
const routing = document.querySelector('.routing');
const wires = document.getElementById('wires');
const ov = addPanel('ov');
addTab('ov','Общая картина');

function segmentDate(date){
  const paths = [
    'M5 0 H31 L34 3 L30 7 H6 L2 3Z', 'M1 5 L7 10 V28 L4 32 L0 28 V7Z',
    'M35 5 L36 7 V28 L32 32 L29 28 V10Z', 'M4 34 L8 30.5 H28 L32 34 L28 37.5 H8Z',
    'M4 36 L7 40 V58 L1 63 L0 61 V40Z', 'M32 36 L36 40 V61 L35 63 L29 58 V40Z',
    'M2 65 L6 61 H30 L34 65 L31 68 H5Z'
  ];
  const lit = ['012456','25','02346','02356','1235','01356','013456','025','0123456','012356'];
  let x=0, digits='';
  for (const char of date){
    if (char==='.'){
      digits += '<rect x="'+x+'" y="60" width="8" height="8"/>';
      x+=14;
    } else {
      digits += '<g transform="translate('+x+' 0)">'+paths.map((d,i)=>
        '<path opacity="'+(lit[char].includes(i)?1:0.075)+'" d="'+d+'"/>').join('')+'</g>';
      x+=42;
    }
  }
  return '<svg class="segdate" aria-hidden="true" viewBox="0 0 '+(x+2)+' 68"><g transform="translate(7 0) skewX(-5)">'+digits+'</g></svg>';
}

function initMap(){
  const finish = fmtY(PROJECT_FINISH);
  document.getElementById('dataDate').textContent = fmtY(DATA.meta.updated);
  instruments.innerHTML = `
    <div class="finish">
      <div class="plate"><h2>Финиш плана</h2><i></i><b>PROD</b></div>
      <time id="projFin" datetime="${PROJECT_FINISH}"><span class="sr">${finish}</span>${segmentDate(finish)}</time>
      <div class="start">Начало <b>${fmtY(PLAN_START_ISO)}</b></div>
    </div>
    <div class="readings">
      <div><b>${DATA.tasks.length}</b><span>Задач</span></div>
      <div><b>${hoursOf(DATA.tasks).toLocaleString('ru-RU')}</b><span>Плановых часов</span></div>
    </div>
    <a class="risk" href="deadlines.html"><span>Д1</span><strong>Резерва нет</strong><i></i></a>`;
  const paths = [];
  BLOCKS.forEach((b,index)=>{
    const node = document.getElementById('tab_blk_'+b);
    const title = DATA.block_name[b].split(' — ').pop();
    node.dataset.block = b;
    node.setAttribute('aria-label', DATA.block_name[b]+', финиш '+fmtY(DATA.deadlines[b]));
    node.innerHTML = `<span class="unit">Д${b.slice(1)}</span><span class="node-title">${esc(title)}</span>
      <time class="node-end">${fmt(DATA.deadlines[b])}</time>`;
    // Each line connects two real assignments. Endpoints share the row centres
    // of two equal-height CSS grids (five deliverables and six people).
    const a=100*(index+.5)/BLOCKS.length;
    PEOPLE_ORDER.forEach((k,i)=>{
      const p=DATA.people[k];
      if (!p.blocks.includes(b)) return;
      const z=100*(i+.5)/PEOPLE_ORDER.length;
      const bend=22+index*2;
      paths.push(`<path data-b="${b}" data-p="${i}" style="stroke:${BC[b]}" vector-effect="non-scaling-stroke"
        d="M0 ${a} H9 C${bend+8} ${a} ${92-bend} ${z} 91 ${z} H100"/>`);
    });
  });
  wires.innerHTML=paths.join('');
  PEOPLE_ORDER.forEach((k,i)=>{
    const p=DATA.people[k], node=document.getElementById('tab_'+personId(k));
    node.dataset.person=String(i);
    node.setAttribute('aria-label',p.fio+', '+p.role+', доработки '+p.blocks.map(b=>b.slice(1)).join(', ')+', задач '+p.tasks.length+', часов '+hoursOf(p.tasks));
    node.innerHTML=`<span class="person"><strong>${esc(p.fio)}</strong><small>${esc(p.role)}</small></span>
      <span class="short-name">${esc(initials(p.fio))}</span>
      <span class="pins">${BLOCKS.map(b=>p.blocks.includes(b)?'<i style="--pin:'+BC[b]+'">'+b.slice(1)+'</i>':'<i></i>').join('')}</span>
      <span class="measure">${pad(p.tasks.length)}</span><span class="measure hours">${hoursOf(p.tasks)}</span>`;
  });
  for (const node of routing.querySelectorAll('.tab')){
    for (const ev of ['pointerenter','focus']) node.addEventListener(ev,()=>trace(node));
    for (const ev of ['pointerleave','blur']) node.addEventListener(ev,clearTrace);
  }
  document.querySelector('.blocks .bank-label b').textContent=pad(BLOCKS.length);
  document.querySelector('.crew .bank-label b').textContent=pad(PEOPLE_ORDER.length);
}

function clearTrace(){
  routing.classList.remove('tracing');
  routing.querySelectorAll('.linked').forEach(el=>el.classList.remove('linked'));
}
function trace(node){
  if (main.dataset.view!=='ov') return;
  clearTrace();
  routing.classList.add('tracing');
  const {block,person} = node.dataset;
  for (const edge of wires.children){
    const {b,p} = edge.dataset;
    if (block!==b && person!==p) continue;
    edge.classList.add('linked');
    document.getElementById('tab_blk_'+b).classList.add('linked');
    document.getElementById('tab_'+personId(PEOPLE_ORDER[p])).classList.add('linked');
  }
}

// Calendar. Coordinates are fractions of a half-open interval [D0, day after D1).
const within = d => parseD(d)>=D0 && parseD(d)<=D1;
function chartTitle(){
  return '<div class="chart-head"><h2>Календарная карта <small>'+rangeTitle()+'</small></h2></div>';
}
function monthsHeaderHtml(){
  let h = '<div class="months"><div class="mspacer">Исполнитель</div><div class="mcells">';
  for (let i=0;i<MONTHS.length;i++){
    const st = pct(MONTHS[i][0]);
    const en = i+1<MONTHS.length ? pct(MONTHS[i+1][0]) : 100;
    h += '<div class="mcell" data-month="'+MON_SHORT[parseD(MONTHS[i][0]).getMonth()]+'" style="width:'+(en-st)+'%"><span>'+MONTHS[i][1]+'</span></div>';
  }
  return h+'</div></div>';
}

function deadlineLegendHtml(blocks, opts={}){
  const today=todayLocal();
  let h='<div class="dl-legend">';
  if (within(today)) h+='<span class="today-key">Сегодня '+fmt(today)+'</span>';
  for (const b of blocks){
    const d=DATA.deadlines[b];
    h+='<span style="--key:'+BC[b]+'">Д'+b.slice(1)+' · '+fmt(d)+(within(d)?'':' вне карты')+'</span>';
  }
  if (opts.projectFinish) h+='<span class="finish-key">Финиш '+fmtY(opts.projectFinish)+'</span>';
  return h+'</div>';
}

function markers(blocks, finish){
  const dates = new Map();
  for (const b of blocks){
    const d=DATA.deadlines[b];
    if (!within(d)) continue;
    if (!dates.has(d)) dates.set(d,[]);
    dates.get(d).push(b);
  }
  if (finish && within(finish) && !dates.has(finish)) dates.set(finish,[]);
  let result='';
  const line = (d,type,tone,aria) =>
    '<div class="vline '+type+'" aria-label="'+aria+'" style="--line:'+tone+';left:'+pct(d)+'%"></div>';
  for (const [d,bs] of dates){
    const end=d===finish;
    const label=bs.map(b=>'Д'+b.slice(1)).join(' ')+(end?' Финиш плана':'')+' '+fmtY(d);
    result+=line(d,end?'proj':'dl',end?'var(--finish)':BC[bs[0]],label);
  }
  if (within(todayLocal())) result+=line(todayLocal(),'today','var(--late)','Сегодня '+fmtY(todayLocal()));
  return '<div class="marks">'+result+'</div>';
}

function scrollGanttsToToday(scope){
  scope.querySelectorAll('.gantt').forEach(g => {
    if (g.dataset.scrolled || !g.clientWidth || !within(todayLocal())) return;
    const wrap=g.querySelector('.gwrap');
    if (!wrap || g.scrollWidth<=g.clientWidth+4) return;
    const nameW=wrap.querySelector('.mspacer').offsetWidth;
    g.scrollLeft=Math.max(0,(wrap.clientWidth-nameW)*pct(todayLocal())/100-(g.clientWidth-nameW)*.35);
    g.dataset.scrolled='1';
  });
}

function buildGantt(rows,opts){
  let count=0;
  let html='<div class="gantt" role="region" aria-label="График задач" tabindex="0"><div class="gwrap" id="'+opts.id+'" style="--week:'+(700*DAY/SPAN)+'%">';
  html+=monthsHeaderHtml();
  rows.forEach((row,ri)=>{
    const visible=row.tasks.filter(t=>parseD(t.start)<=D1 && parseD(t.finish)>=D0);
    const lanes=[], bars=[];
    for (const raw of visible){
      const t=byWbs[raw.wbs];
      const start=parseD(t.start), end=parseD(t.finish);
      let lane=lanes.findIndex(day=>day<start);
      if (lane<0) lane=lanes.length;
      lanes[lane]=end;
      const l=pct(start), r=pct(new Date(end.getFullYear(),end.getMonth(),end.getDate()+1));
      const label=opts.barLabel==='wbs'?t.wbs:'Д'+t.block.slice(1);
      const aria=t.wbs+' '+t.name+' · '+t._fio+' · '+fmt(t.start)+' – '+fmt(t.finish)+' · '+t.work+' ч';
      bars.push(`<button type="button" class="gbar" data-format="${opts.barLabel}" data-wbs="${esc(t.wbs)}" aria-label="${esc(aria)}"
        style="left:${l}%;width:${r-l}%;--bar:${BC[t.block]};--lane:${lane}" data-tip="${esc(taskTip(t))}"><span>${esc(label)}</span></button>`);
    }
    count+=visible.length;
    html+=`<div class="grow" data-row="${ri}" style="--lanes:${Math.max(1,lanes.length)}">
      <div class="gname">${row.label}${row.sub?'<small>'+esc(row.sub)+'</small>':''}</div>
      <div class="gtrack">${bars.join('')}</div></div>`;
  });
  html+=markers(opts.deadlines===true?BLOCKS:opts.deadlines,opts.projectFinish);
  html+='</div></div>';
  if (!count) html+='<p class="empty">В выбранном периоде задач нет. Выберите «Весь план», чтобы увидеть их на карте.</p>';
  return html;
}

function renderOverview(){
  const rows=PEOPLE_ORDER.map(k=>{
    const p=DATA.people[k];
    return {label:esc(p.fio),sub:p.role,tasks:p.tasks};
  });
  if (unassigned.length) rows.push({label:'Без исполнителя',sub:unassigned.length+' задач · '+hoursOf(unassigned)+' ч',tasks:unassigned});
  ov.innerHTML=`
    <section class="card timeline">
      ${chartTitle()}
      <div id="ovGantt">${buildGantt(rows,{deadlines:true,projectFinish:PROJECT_FINISH,id:'ovGwrap',barLabel:'block'})}</div>
      ${deadlineLegendHtml(BLOCKS,{projectFinish:PROJECT_FINISH})}
    </section>
    <div class="cautions">
      <div class="alertbox"><b>Д1 · Резерва нет</b>Срок 29.10.2026 совпадает с клиентским и на 8 дней позже плана v14.
        Д4 и Д5 закрыли досрочно, осталось внутреннее тестирование. Часть Д1 выполнена, оставшиеся работы по БД сократили на 10 рабочих дней.</div>
      <div class="alertbox stale"><b>Д2 и Д3 · Нужен пересчёт</b>Оперативный план от 10.08.2026 не учитывает уход Java-разработчика.
        Даты на карте соответствуют финишу последней задачи каждой доработки. <a href="deadlines.html">Сравнить три плана →</a></div>
    </div>`;
}

// ---- NOW / THIS WEEK ----
addTab('now','Сейчас / эта неделя');
const nowPan = addPanel('now');

// ---- localStorage: скрытые пункты вкладки «Сейчас» (личный UI, не статус плана) ----
const NOW_HIDE_KEY = 'vor2026_now_hidden_v1';
const NOW_SHOW_HIDDEN_KEY = 'vor2026_now_show_hidden_v1';
function loadNowHidden(){
  try{
    const raw = localStorage.getItem(NOW_HIDE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  }catch(e){ return new Set(); }
}
function saveNowHidden(set){
  try{ localStorage.setItem(NOW_HIDE_KEY, JSON.stringify([...set])); }catch(e){}
}
function loadShowHidden(){
  try{ return localStorage.getItem(NOW_SHOW_HIDDEN_KEY) === '1'; }catch(e){ return false; }
}
function saveShowHidden(v){
  try{ localStorage.setItem(NOW_SHOW_HIDDEN_KEY, v ? '1' : '0'); }catch(e){}
}

function renderNowTab(){
  const today = todayLocal();
  const weekEnd = new Date(today.getTime() + 7*DAY);
  const weekStart = today;
  const hidden = loadNowHidden();
  const showHidden = loadShowHidden();

  function isAnalystTask(t){
    const role = t._role || '';
    if (role === 'Analyst 1' || role === 'Analyst 2') return true;
    const res = t.res || [];
    return res.some(r => r && String(r).indexOf('Analyst') === 0);
  }
  function overlapsWeek(t){
    const s = parseD(t.start), f = parseD(t.finish);
    return s <= weekEnd && f >= weekStart;
  }
  function activeToday(t){
    const s = parseD(t.start), f = parseD(t.finish);
    return s <= today && f >= today;
  }
  function startsThisWeek(t){
    const s = parseD(t.start);
    return s >= weekStart && s <= weekEnd;
  }
  function latePlan(t){
    return parseD(t.finish) < today;
  }
  function taskKey(t){ return 't:'+t.wbs; }
  function handoffKey(from, to){ return 'h:'+from.wbs+'>'+to.wbs; }

  const teamTasks = DATA.tasks.filter(t => !isAnalystTask(t));
  const activeAll = teamTasks.filter(activeToday).sort((a,b)=>parseD(a.start)-parseD(b.start));
  const startingAll = teamTasks.filter(t => startsThisWeek(t) && !activeToday(t)).sort((a,b)=>parseD(a.start)-parseD(b.start));
  const lateAll = teamTasks.filter(latePlan).sort((a,b)=>parseD(b.finish)-parseD(a.finish));

  const handoffs = [];
  for (const t of teamTasks){
    for (const pred of (t.preds||[])){
      const from = byWbs[pred[0]];
      if (!from || isAnalystTask(from)) continue;
      if (!isCrossPerson(from, t)) continue;
      const pf = parseD(from.finish);
      const ts = parseD(t.start);
      const near = Math.abs(pf - today) <= 14*DAY || (ts >= weekStart && ts <= weekEnd) || overlapsWeek(t) || overlapsWeek(from);
      if (near) handoffs.push({from, to:t});
    }
  }
  const seen = new Set();
  const handoffsAll = handoffs.filter(h => {
    const k = h.from.wbs+'>'+h.to.wbs;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).sort((a,b)=>parseD(a.from.finish)-parseD(b.from.finish));

  function visibleTasks(list){
    return list.filter(t => {
      const hid = hidden.has(taskKey(t));
      return showHidden ? true : !hid;
    });
  }
  function visibleHandoffs(list){
    return list.filter(h => {
      const hid = hidden.has(handoffKey(h.from, h.to));
      return showHidden ? true : !hid;
    });
  }

  const active = visibleTasks(activeAll);
  const starting = visibleTasks(startingAll);
  const late = visibleTasks(lateAll);
  const handoffsU = visibleHandoffs(handoffsAll);
  const hiddenCount = hidden.size;

  function taskCard(t, cls){
    const key = taskKey(t);
    const isHid = hidden.has(key);
    let dep = '';
    if (t.preds && t.preds.length){
      dep = '<div class="rdep">Зависит от '+t.preds.map(p=>{
        const pr = byWbs[p[0]];
        return (pr?pr.wbs:'?')+' · '+(pr?pr._fio:'?');
      }).join('; ')+'</div>';
    }
    const suc = successors(t.wbs).filter(s => isCrossPerson(t,s));
    let blocks = '';
    if (suc.length){
      blocks = '<div class="rdep">Блокирует '+suc.map(s=>s.wbs+' · '+s._fio).join('; ')+'</div>';
    }
    return '<div class="taskrow '+cls+(isHid?' hidden-item':'')+'" style="border-left-color:'+(cls==='late'?'var(--late)':cls==='active'?'var(--ok)':BC[t.block])+
      '" data-hide-key="'+esc(key)+'">'+
      '<input type="checkbox" class="hide-cb" title="'+(isHid?'Вернуть в список':'Скрыть на этом устройстве')+'" '+(isHid?'checked ':'')+'aria-label="Скрыть задачу">' +
      '<div class="taskrow-body"><div class="t"><span class="chip" style="background:'+BC[t.block]+'">Д'+t.block.slice(1)+'</span> '+esc(t.name)+
      (isHid?' <span class="muted">· скрыто</span>':'')+
      '</div><div class="m">'+esc(t._fio)+' · '+fmtY(t.start)+' — '+fmtY(t.finish)+' · '+t.work+' ч · WBS '+t.wbs+'</div>'+dep+blocks+'</div></div>';
  }

  function handoffCard(h){
    const key = handoffKey(h.from, h.to);
    const isHid = hidden.has(key);
    const {from,to} = h;
    return '<div class="handoff'+(isHid?' hidden-item':'')+'" data-hide-key="'+esc(key)+'">'+
      '<input type="checkbox" class="hide-cb" title="'+(isHid?'Вернуть':'Скрыть передачу')+'" '+(isHid?'checked ':'')+'aria-label="Скрыть передачу">'+
      '<span class="chip" style="background:'+BC[from.block]+'">Д'+from.block.slice(1)+'</span>'+
      '<span class="who">'+esc(from._fio)+'</span>'+
      '<span class="muted">'+from.wbs+' · до '+fmtY(from.finish)+'</span>'+
      '<span class="arr">затем</span>'+
      '<span class="chip" style="background:'+BC[to.block]+'">Д'+to.block.slice(1)+'</span>'+
      '<span class="who">'+esc(to._fio)+'</span>'+
      '<span class="muted">'+to.wbs+' · с '+fmtY(to.start)+'</span>'+
      (isHid?'<span class="muted">· скрыто</span>':'')+
      '</div>';
  }

  let html = '<div class="card"><h2>Сейчас / эта неделя · '+fmtY(today)+'</h2><p class="pinfo">Задачи команды без аналитиков. Даты отражают рабочий план. Фактическое выполнение нужно сверять отдельно.</p>';
  html += '<div class="kpi">';
  html += '<div class="box"><div class="n">'+active.length+(active.length!==activeAll.length?'<span class="muted" style="font-size:14px">/'+activeAll.length+'</span>':'')+'</div><div class="l">В плане на сегодня</div></div>';
  html += '<div class="box"><div class="n">'+starting.length+(starting.length!==startingAll.length?'<span class="muted" style="font-size:14px">/'+startingAll.length+'</span>':'')+'</div><div class="l">Старт за 7 дней</div></div>';
  html += '<div class="box"><div class="n">'+late.length+(late.length!==lateAll.length?'<span class="muted" style="font-size:14px">/'+lateAll.length+'</span>':'')+'</div><div class="l">Срок по плану прошёл</div></div>';
  html += '<div class="box"><div class="n">'+handoffsU.length+(handoffsU.length!==handoffsAll.length?'<span class="muted" style="font-size:14px">/'+handoffsAll.length+'</span>':'')+'</div><div class="l">Передачи (±2 недели)</div></div>';
  html += '<div class="box"><div class="n">'+hiddenCount+'</div><div class="l">Скрыто здесь</div></div>';
  html += '</div>';
  html += '<div class="now-toolbar">';
  html += '<label><input type="checkbox" id="nowShowHidden"'+(showHidden?' checked':'')+'> Показать скрытые</label>';
  html += '<button type="button" class="btn-link danger" id="nowClearHidden"'+(hiddenCount?'':' disabled')+'>Сбросить все галочки ('+hiddenCount+')</button>';
  html += '<span class="hint">Галочка скрывает строку только в этом браузере. Статус задачи в плане сохраняется.</span>';
  html += '</div>';
  html += '</div>';

  html += '<div class="cols">';
  html += '<div class="card"><div class="section-title" style="color:var(--ok)">Сегодня по плану</div>';
  html += active.length ? active.map(t=>taskCard(t,'active')).join('') : '<div class="muted">'+(activeAll.length?'Все скрыты галочками.':'Нет задач с датами, покрывающими сегодня.')+'</div>';
  html += '</div>';

  html += '<div class="card"><div class="section-title" style="color:var(--warn)">Старт в ближайшие 7 дней</div>';
  html += starting.length ? starting.map(t=>taskCard(t,'soon')).join('') : '<div class="muted">'+(startingAll.length?'Все скрыты галочками.':'Нет новых стартов на 7 дней.')+'</div>';
  html += '</div>';

  html += '</div><details class="card overdue"><summary>Плановый срок прошёл · '+late.length+'</summary>';
  html += late.length ? late.map(t=>taskCard(t,'late')).join('') : '<div class="muted">'+(lateAll.length?'Все скрыты галочками.':'Нет задач с истёкшим плановым сроком.')+'</div>';
  html += '</details>';

  html += '<div class="card"><div class="section-title">Передачи между сотрудниками</div>';
  if (!handoffsU.length) html += '<div class="muted">'+(handoffsAll.length?'Все передачи скрыты.':'В ближайшее время передач нет.')+'</div>';
  else html += handoffsU.map(handoffCard).join('');
  html += '<div class="note">Здесь показаны зависимости между разными исполнителями без задач аналитиков.</div></div>';

  const wasOpen = nowPan.querySelector('.overdue')?.open;
  nowPan.innerHTML = html;
  if (wasOpen) nowPan.querySelector('.overdue').open = true;

  nowPan.querySelectorAll('.hide-cb').forEach(cb => {
    cb.addEventListener('change', () => {
      const row = cb.closest('[data-hide-key]');
      if (!row) return;
      const key = row.getAttribute('data-hide-key');
      const set = loadNowHidden();
      if (cb.checked) set.add(key); else set.delete(key);
      saveNowHidden(set);
      renderNowTab();
    });
  });
  const showCb = document.getElementById('nowShowHidden');
  if (showCb){
    showCb.addEventListener('change', () => {
      saveShowHidden(showCb.checked);
      renderNowTab();
    });
  }
  const clearBtn = document.getElementById('nowClearHidden');
  if (clearBtn){
    clearBtn.addEventListener('click', () => {
      if (!loadNowHidden().size) return;
      if (!confirm('Сбросить все скрытия на вкладке «Сейчас»?')) return;
      saveNowHidden(new Set());
      renderNowTab();
    });
  }
}

// ---- BLOCK TABS ----
const blockPans = {};
for (const b of BLOCKS){
  const id = 'blk_'+b;
  addTab(id, BSHORT[b], {block:true, color:BC[b]});
  blockPans[b] = addPanel(id);
}
function renderBlockTab(b){
  const pan = blockPans[b];
  const tasks = DATA.tasks.filter(t => t.block===b).sort((a,c)=>parseD(a.start)-parseD(c.start) || a.wbs.localeCompare(c.wbs));
  const peopleIn = PEOPLE_ORDER.filter(k => tasks.some(t => t._role===k));
  const hours = tasks.reduce((s,t)=>s+t.work,0);
  const last = tasks.reduce((m,t)=> parseD(t.finish)>parseD(m)?t.finish:m, tasks[0]?tasks[0].finish:'2026-07-01');
  const dl = DATA.deadlines[b] || last; // = finish последней задачи

  // rows by person for this block
  const rows = peopleIn.map(k => {
    const p = DATA.people[k];
    return {key:k, label:esc(p.fio), sub:p.role, tasks: tasks.filter(t => t._role===k)};
  });
  // unassigned
  const ua = tasks.filter(t => !t._role);
  if (ua.length) rows.push({key:'_ua', label:'Не назначено', sub:'UAT bug fixes и др.', tasks:ua});

  let h = '<div class="card">';
  h += '<h2 style="color:'+BC[b]+'">'+esc(DATA.block_name[b])+'</h2>';
  h += '<div class="kpi">';
  h += '<div class="box"><div class="n">'+tasks.length+'</div><div class="l">Задач</div></div>';
  h += '<div class="box"><div class="n">'+hours+'</div><div class="l">Плановых часов</div></div>';
  h += '<div class="box"><div class="n">'+peopleIn.length+'</div><div class="l">Участников</div></div>';
  h += '<div class="box"><div class="n">'+fmtY(dl)+'</div><div class="l">Финиш по плану</div></div>';
  h += '</div>';

  if (b==='B2' || b==='B3') {
    h+='<div class="alertbox stale"><b>Нужен пересчёт.</b> В плане от 10.08.2026 не учтён уход Java-разработчика.</div>';
  }
  if (b === 'B1'){
    h += '<div class="alertbox"><b>Дата подогнана под клиентский срок 29.10.2026 — резерва нет.</b> '+
      'Д4 и Д5 закрыты досрочно (остаётся внутреннее тестирование), часть работ Д1 уже выполнена, поэтому остаток цепочки БД '+
      '(1.1.1.3–1.1.1.11) сжат на 10 рабочих дней: финиш БД 16.10, UAT 19–20.10, багфиксы 21–27.10, Prod 28–29.10. '+
      'Любая задержка в цепочке БД сразу даёт просрочку перед заказчиком. Контрольная точка v14 (21.10.2026) при этом превышена на 8 дней.</div>';
  }
  h += '</div>';

  h += '<div class="card">'+chartTitle();
  h += deadlineLegendHtml([b]);
  h += '<div id="gantt_'+b+'">'+buildGantt(rows,{deadlines:[b], id:'gw_'+b, barLabel:'wbs'})+'</div>';
  h += '<div class="note">Пунктир отмечает финиш последней задачи доработки.</div></div>';

  // dependency list
  const edges = [];
  for (const t of tasks){
    for (const pred of (t.preds||[])){
      const from = byWbs[pred[0]];
      if (!from) continue;
      edges.push({from, to:t, cross:isCrossPerson(from,t), type:pred[1]});
    }
  }
  h += '<div class="card"><h2>Зависимости задач</h2>';
  if (!edges.length) h += '<div class="muted">Нет зависимостей внутри/на вход.</div>';
  else {
    h += '<ul class="dep-list">';
    for (const e of edges){
      const mark = e.cross ? ' <b style="color:var(--dep)">передача</b>' : '';
      h += '<li><b>'+e.from.wbs+'</b> '+esc(e.from._fio)+' <span class="arr" style="color:var(--dep)">затем</span> <b>'+e.to.wbs+'</b> '+esc(e.to._fio)+
        ' <span class="muted">('+fmt(e.from.finish)+' → '+fmt(e.to.start)+')</span>'+mark+'</li>';
    }
    h += '</ul>';
  }
  h += '</div>';

  // route list
  h += '<div class="card"><h2>Задачи доработки</h2><ol class="route">';
  let num=0;
  for (const t of tasks){
    num++;
    let dep='';
    if (t.preds && t.preds.length){
      dep = '<div class="rdep">Ждёт '+t.preds.map(p=>{
        const pr=byWbs[p[0]];
        return (pr?pr.wbs+' ('+pr._fio+')':p[0]);
      }).join(', ')+'</div>';
    }
    const suc = successors(t.wbs);
    let blk='';
    if (suc.length){
      blk = '<div class="rdep">Блокирует '+suc.map(s=>s.wbs+' ('+s._fio+')').join(', ')+'</div>';
    }
    h += '<li><div class="rnum" style="background:'+BC[b]+'">'+num+'</div>'+
      '<div class="rbody" style="border-left-color:'+BC[b]+'">'+
      '<div class="rtitle">'+esc(t.name)+'</div>'+
      '<div class="rmeta">'+esc(t._fio)+' · '+fmtY(t.start)+' — '+fmtY(t.finish)+' · '+t.work+' ч · WBS '+t.wbs+'</div>'+
      dep+blk+'</div></li>';
  }
  h += '</ol></div>';

  pan.innerHTML = h;
}

// ---- PERSON TABS ----
const personPans = {};
for (const k of PEOPLE_ORDER){
  const p = DATA.people[k];
  const id = personId(k);
  addTab(id, initials(p.fio), {row:'people'});
  personPans[k] = addPanel(id);
}
function renderPersonTab(k){
  const p = DATA.people[k];
  const id = personId(k);
  const pan = personPans[k];
  let h = '<div class="card"><h2>'+esc(p.fio)+' <small>'+esc(p.role)+'</small></h2>';
  h += '<div class="pinfo" style="margin-top:6px">Доработки ';
  for (const b of p.blocks) h += '<span class="chip" style="background:'+BC[b]+'">'+BSHORT[b]+'</span>';
  h += ' · Задач '+p.tasks.length+' · Часов '+hoursOf(p.tasks)+'</div>';

  // mini gantt for person
  h += chartTitle();
  h += deadlineLegendHtml(p.blocks);
  h += buildGantt([{key:k,label:esc(p.fio),sub:'',tasks:p.tasks}], {deadlines:p.blocks, id:'pg_'+id, barLabel:'block'});
  h += '<div class="note" style="margin-bottom:12px">Зависимости указаны под каждой задачей.</div>';

  let lastBlock=null, num=0;
  h += '<ol class="route">';
  for (const t of p.tasks){
    if (t.block!==lastBlock){
      h += '</ol><div class="blockhdr" style="background:'+BC[t.block]+'">'+esc(DATA.block_name[t.block])+'</div><ol class="route">';
      lastBlock = t.block;
    }
    num++;
    let dep='';
    if (t.ext && t.ext.length){
      dep = '<div class="rdep">Ждёт '+t.ext.map(e=>'задачу '+e.wbs+' ('+e.who+')').join(', ')+'</div>';
    } else if (t.preds && t.preds.length){
      const cross = t.preds.map(pr=>{
        const pred=byWbs[pr[0]];
        if (!pred || pred._fio===p.fio) return null;
        return pred.wbs+' ('+pred._fio+')';
      }).filter(Boolean);
      if (cross.length) dep = '<div class="rdep">Ждёт '+cross.join(', ')+'</div>';
    }
    const suc = successors(t.wbs).filter(s => s._fio !== p.fio);
    let blk='';
    if (suc.length) blk = '<div class="rdep">Передаёт '+suc.map(s=>s.wbs+' ('+s._fio+')').join(', ')+'</div>';
    h += '<li><div class="rnum" style="background:'+BC[t.block]+'">'+num+'</div>'+
      '<div class="rbody" style="border-left-color:'+BC[t.block]+'">'+
      '<div class="rtitle">'+esc(t.name)+'</div>'+
      '<div class="rmeta">'+fmtY(t.start)+' — '+fmtY(t.finish)+' · '+t.work+' ч · WBS '+t.wbs+'</div>'+dep+blk+'</div></li>';
  }
  h += '</ol></div>';
  pan.innerHTML = h;
}

// ---- полный рендер (повторяется при смене горизонта) ----
function renderAll(){
  renderOverview();
  renderNowTab();
  for (const b of BLOCKS) renderBlockTab(b);
  for (const k of PEOPLE_ORDER) renderPersonTab(k);
  activateTab(main.dataset.view);
}

// ---- переключатель горизонта ----
const zoomBtns = [...document.querySelectorAll('.zoom-btn')];
function syncZoomBtns(){
  for (const btn of zoomBtns){
    const on = btn.dataset.zoom === zoomMode;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
    const r = computeRange(btn.dataset.zoom);
    btn.title = fmtY(r[0])+' — '+fmtY(r[1]);
  }
}
for (const btn of zoomBtns){
  btn.onclick = () => {
    if (zoomMode === btn.dataset.zoom) return;
    zoomMode = btn.dataset.zoom;
    try{ localStorage.setItem(ZOOM_KEY, zoomMode); }catch(e){}
    setRange(zoomMode);
    syncZoomBtns();
    renderAll();
    btn.focus({preventScroll:true});
  };
}
initMap();
syncZoomBtns();
renderAll();

// tooltips: hover на десктопе; на таче тап по задаче закрепляет подсказку, тап мимо — закрывает
const tip = document.getElementById('tip');
let tipBar = null; // бар с закреплённой (тапом) подсказкой
function placeTip(x, y){
  // измеряем при left:8, иначе ширина fixed-блока зависит от прежнего left и клампится краем экрана
  tip.style.left = '8px'; tip.style.top = '0px';
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let L = x + 14, T = y + 16;
  if (L + w > window.innerWidth - 8) L = window.innerWidth - w - 8;
  if (L < 8) L = 8;
  if (T + h > window.innerHeight - 8) T = y - h - 12;
  if (T < 8) T = 8;
  tip.style.left = L + 'px';
  tip.style.top = T + 'px';
}
function showTip(html, x, y){
  tip.innerHTML = html;
  tip.style.display = 'block';
  placeTip(x, y);
}
function hideTip(){
  tip.style.display = 'none';
  tipBar = null;
}
document.addEventListener('keydown', e => {
  if (e.key==='Escape') hideTip();
});
document.addEventListener('focusin', e => {
  const b=e.target.closest('.gbar');
  if (b && b.matches(':focus-visible')){
    const r=b.getBoundingClientRect();
    showTip(b.dataset.tip,r.left,r.bottom);
  } else if (!b) hideTip();
});
document.addEventListener('mouseover', e => {
  if (tipBar) return;
  const b = e.target.closest('.gbar');
  if (b) showTip(b.dataset.tip, e.clientX, e.clientY);
  else tip.style.display = 'none';
});
document.addEventListener('mousemove', e => {
  if (tipBar || tip.style.display !== 'block') return;
  placeTip(e.clientX, e.clientY);
});
document.addEventListener('click', e => {
  const b = e.target.closest('.gbar');
  if (b){
    if (tipBar === b){ hideTip(); return; }
    const r = b.getBoundingClientRect();
    showTip(b.dataset.tip, r.left, r.bottom + 4);
    tipBar = b;
  } else if (tipBar) hideTip();
});
document.addEventListener('scroll', () => { if (tipBar) hideTip(); }, true);

scrollGanttsToToday(document);
window.addEventListener('load', () => scrollGanttsToToday(document));
