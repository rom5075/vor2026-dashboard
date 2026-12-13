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

// Общий срок проекта задаётся отдельно от оперативных финишей Д1–Д5.
const PROJECT_FINISH = DATA.meta.project_finish;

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

const hoursOf = tasks => tasks.reduce((sum,t) => sum + t.work, 0);
const pad = n => String(n).padStart(2,'0');
const initials = name => name.split(' ').map((s,i) => i ? s[0]+'.' : s).join(' ');
const personId = k => 'p_'+k.replace(/\s/g,'_');
const sectorNames = ['Displacement Logic','Data Integrity','Anomaly Archiving','Procedure Status','Freespan Length'];

// The plan specifies a local day, inclusive of its last second.
function deadlineParts(finish, now){
  const next = new Date(finish.getFullYear(), finish.getMonth(), finish.getDate()+1);
  const seconds = Math.max(0, Math.ceil((next - now) / 1000));
  return {
    days: Math.floor(seconds/86400),
    clock: [Math.floor(seconds/3600)%24, Math.floor(seconds/60)%60, seconds%60].map(pad).join(':'),
    elapsed: seconds===0
  };
}

const byDate = (a,b) => a.start.localeCompare(b.start) || a.wbs.localeCompare(b.wbs,'en',{numeric:true});
function crewRows(tasks){
  const rows=PEOPLE_ORDER.map(k=>{
    const p=DATA.people[k];
    return {label:esc(p.fio),sub:p.role,target:personId(k),tasks:tasks.filter(t=>t._role===k).sort(byDate)};
  }).filter(r=>r.tasks.length);
  const none=tasks.filter(t=>!t._role).sort(byDate);
  if (none.length) rows.push({label:'Без исполнителя',sub:'Задач · '+none.length+' / '+hoursOf(none)+' ч',tasks:none});
  return rows;
}
function projectRows(tasks){
  return BLOCKS.map((b,i)=>({
    label:`<span style="color:${BC[b]}">Д${b.slice(1)} · ${fmt(DATA.deadlines[b])}</span>`,
    sub:sectorNames[i],target:'blk_'+b,tasks:tasks.filter(t=>t.block===b).sort(byDate)
  })).filter(r=>r.tasks.length);
}

// ---- tabs ----
const main = document.getElementById('mainContent');
const zoomRow = document.getElementById('zoomRow');
const tabsBlocks = document.getElementById('tabsBlocks');
const tabsPeople = document.getElementById('tabsPeople');
const tabsMain = document.getElementById('tabsMain');
const panels = document.getElementById('panels');
function changeView(id, after) {
  const update = () => {
    activateTab(id);
    after();
  };
  if (main.dataset.view !== id && window.vorTerminal) window.vorTerminal.switchView(update, id);
  else update();
}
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
  t.onclick = () => changeView(id, () => {
    if (main.getBoundingClientRect().top < 0) window.scrollTo(0,0);
  });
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
  updateCountdown();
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
  if (panel.querySelector(".step")) revealTask(panel);
  scrollGanttsToToday(panel);
  window.dispatchEvent(new CustomEvent('vor:view', {detail:{id}}));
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
let zoomMode = 'full';
try{ const z = localStorage.getItem(ZOOM_KEY); if (ZOOM_MODES.includes(z)) zoomMode = z; }catch(e){}

const PLAN_START_ISO = DATA.tasks.reduce((m,t) => (t.start && t.start < m) ? t.start : m, PROJECT_FINISH);
const MON_FULL = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const MON_SHORT = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];

function lastDayOfMonth(y,m){ return new Date(y, m+1, 0); }
// Весь план охватывает как крайний срок проекта, так и все задачи.
// Окно целиком вне плана прижимается к его ближайшему краю.
function computeRange(mode){
  const planS = parseD(PLAN_START_ISO);
  const planF = parseD(Object.values(DATA.deadlines).reduce((end,d)=>d>end?d:end, PROJECT_FINISH));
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

// Plan display.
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

function initInstruments(){
  const finish = fmtY(PROJECT_FINISH);
  const finalDay = parseD(PROJECT_FINISH);
  document.getElementById('dataDate').textContent = fmtY(DATA.meta.updated);
  instruments.innerHTML = `
    <div class="finish">
      <div class="plate"><h2>Срок проекта</h2><i></i><b>SST</b></div>
      <time id="projFin" datetime="${PROJECT_FINISH}"><span class="sr">${finish}</span>${segmentDate(finish)}</time>
      <div class="start">Начало <b>${fmtY(PLAN_START_ISO)}</b></div>
    </div>
    <div class="countdown">
      <div class="plate"><h2 id="countLabel">До финиша</h2><i></i><b aria-hidden="true">T−</b></div>
      <div role="timer" aria-labelledby="countLabel" class="timer">
        <span id="daysLeft"></span><small>дн.</small><span id="clockTime"></span>
      </div>
      <div class="clock-note">До конца ${fmt(PROJECT_FINISH)} · местное время</div>
    </div>
    <div class="signals">
      <a href="deadlines.html#D1"><b>Д1</b><span>Нет резерва</span><i></i></a>
      <a href="deadlines.html#D2"><b>Д2</b><span>Нужен пересчёт</span><i></i></a>
      <a href="deadlines.html#D3"><b>Д3</b><span>Нужен пересчёт</span><i></i></a>
    </div>`;
  const days = document.getElementById('daysLeft');
  const clock = document.getElementById('clockTime');
  const label = document.getElementById('countLabel');
  let timer;
  function tick(){
    clearTimeout(timer);
    if (document.hidden || main.dataset.view!=='ov') return;
    const now = new Date();
    const left = deadlineParts(finalDay, now);
    const title = left.elapsed ? 'Дата прошла' : 'До финиша';
    if (label.textContent!==title) label.textContent=title;
    if (days.textContent!==pad(left.days)) days.textContent=pad(left.days);
    if (clock.textContent!==left.clock) clock.textContent=left.clock;
    if (!left.elapsed) timer=setTimeout(tick,1000-now.getMilliseconds());
  }
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pageshow',tick);
  return tick;
}

const mapPoints = [[600,180],[444,98],[756,98],[444,262],[756,262]];
const narrowMap = matchMedia('(max-width:960px)');
const phonePoints = [[180,270],[78,210],[282,210],[78,330],[282,330]];
const traceReadout = document.getElementById('traceReadout');
const pulses = document.createElementNS(wires.namespaceURI,'g');
pulses.classList.add('wire-pulses');
let tracedNode = null;

function placeNode(node,x,y,width,height){
  node.style.setProperty('--x',100*x/width+'%');
  node.style.setProperty('--y',100*y/height+'%');
}

// On narrow displays the two banks face each other vertically. Route the
// longer links along the outer rails, clear of the project labels.
function phonePath(index,i){
  const top=i<3, col=i%3, dir=top?1:-1;
  const source=63+col*117+(index-2)*9;
  const y=top?111:429;
  const port='M'+source+' '+y;
  const target=phonePoints[index];
  if (!index || top===(index<=2)){
    const x=target[0]+(col-1)*25;
    const track=y+dir*27;
    return `${port} V${track-9*dir} C${source} ${track+24*dir} ${x} ${track-8*dir} ${x} ${track+36*dir} V${target[1]-dir*43}`;
  }
  const side=target[0]<180?1:-1;
  const rail=180-side*(175-5*col), track=y+dir*(19+col*5);
  const stop=target[1]+(col-1)*8;
  return `${port} V${track-dir*5} l${-side*5} ${dir*5} H${rail+side*5} l${-side*5} ${dir*5} V${stop-dir*6} l${side*6} ${dir*6} H${target[0]-side*45}`;
}

// Route from the left bank in a 1200 × 360 coordinate system. Mirror the
// right bank so that all five inputs stay separated at each crew terminal.
function circuitPath(index,i){
  const row = i%3, right = i>=3;
  const y = 60+120*row+(index-2)*9;
  const port = 'M'+(row===1?227:257)+' '+y;
  const x = 278+row*14;
  if (!index){
    const target = 170+row*10;
    return `${port} H${x-4} L${x+30} ${target} H512`;
  }
  const lower = index>=3;
  const near = (index%2===1)!==right;
  if (near){
    const target = (lower?262:98)+(row-1)*11;
    const bend = x+(lower?8:26);
    return `${port} H${bend-18} C${bend+24} ${y} ${bend-18} ${target} ${bend+24} ${target} H365`;
  }
  // Opposite-side routes travel in reserved tracks above or below the cells.
  const sign = lower?-1:1;
  const lane = 6+row*5+(right?15:0);
  const track = lower?360-lane:lane;
  const via = lower?324-row*12:284+row*12;
  const end = 704+row*16+(right?56:0);
  const dy = Math.min(7,Math.abs(y-track)/2);
  return `${port} H${via-6} L${via} ${y-sign*dy} V${track+sign*dy} L${via+dy} ${track} H${end-8} L${end} ${track+sign*8} V${lower?320:40}`;
}

function renderWires(layout){
  const geo=layout==='geo';
  const narrow=narrowMap.matches;
  routing.dataset.layout=layout;
  for (const key of document.querySelectorAll('[data-map-mode]')){
    key.setAttribute('aria-pressed',String(key.dataset.mapMode===layout));
  }
  const size=narrow?[360,540]:[1200,360];
  const route=narrow?phonePath:circuitPath;
  wires.setAttribute('viewBox',geo?'0 0 '+size.join(' '):'0 0 100 100');
  const lines=[];
  PEOPLE_ORDER.forEach((k,i)=>{
    const node=document.getElementById('tab_'+personId(k));
    const x=i%3===1?126:156;
    if (narrow) placeNode(node,63+117*(i%3),i<3?65:475,...size);
    else placeNode(node,i>=3?1200-x:x,60+(i%3)*120,...size);
  });
  BLOCKS.forEach((b,index)=>{
    const node=document.getElementById('tab_blk_'+b);
    const positions=narrow?phonePoints:mapPoints;
    placeNode(node,...positions[index],...size);
    PEOPLE_ORDER.forEach((k,i)=>{
      if (!DATA.people[k].blocks.includes(b)) return;
      const a=100*(index+.5)/BLOCKS.length, z=100*(i+.5)/PEOPLE_ORDER.length;
      const bend=22+index*2;
      const d=geo?route(index,i):`M0 ${a} H9 C${bend+8} ${a} ${92-bend} ${z} 91 ${z} H100`;
      const mirror=geo&&!narrow&&i>=3?' transform="translate(1200 0) scale(-1 1)"':'';
      lines.push(`<path id="wire-${index}-${i}" data-b="${b}" data-p="${i}" pathLength="1000"
        stroke="var(--pulse-ink,${BC[b]})" vector-effect="var(--wire-scale,non-scaling-stroke)"${mirror} d="${d}"/>`);
    });
  });
  wires.innerHTML=lines.join('');
  wires.append(pulses);
  clearTrace();
  const active=routing.querySelector('.tab:hover') || routing.querySelector('.tab:focus-visible');
  if (active) trace(active);
}

function initMap(){
  document.getElementById('boardCount').innerHTML=`<span>Задач <b>${DATA.tasks.length}</b></span><span>Часов <b>${hoursOf(DATA.tasks).toLocaleString('ru-RU')}</b></span>`;
  BLOCKS.forEach((b,index)=>{
    const node = document.getElementById('tab_blk_'+b);
    const title = DATA.block_name[b].split(' — ').pop();
    node.dataset.block = b;
    node.setAttribute('aria-label', DATA.block_name[b]+', финиш '+fmtY(DATA.deadlines[b]));
    node.innerHTML = `<span class="unit">Д${b.slice(1)}</span><span class="node-title">${esc(title)}</span>
      <span class="sector">${sectorNames[index]}</span><time class="node-end" title="Зависимости и сценарий задержки">${fmt(DATA.deadlines[b])}</time>`;
    node.querySelector('.node-end').addEventListener('click', event => {
      if (!window.vorRelease) return;
      event.stopPropagation();
      window.vorRelease.open(b);
    });
  });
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
    for (const ev of ['pointerleave','blur']) node.addEventListener(ev,()=>{
      if (tracedNode!==node) return;
      const other=routing.querySelector(ev==='blur'?'.tab:hover':'.tab:focus-visible');
      if (other) trace(other);
      else clearTrace();
    });
  }
  document.querySelector('.blocks .bank-label b').textContent=pad(BLOCKS.length);
  document.querySelector('.crew .bank-label b').textContent=pad(PEOPLE_ORDER.length);
  for (const key of document.querySelectorAll('[data-map-mode]')){
    key.onclick=()=>{
      renderWires(key.dataset.mapMode);
      try{ localStorage.setItem('vor_map_layout',key.dataset.mapMode); }catch(e){}
    };
  }
  let layout='geo';
  try{ if(localStorage.getItem('vor_map_layout')==='list') layout='list'; }catch(e){}
  renderWires(layout);
  narrowMap.addEventListener('change',()=>renderWires(routing.dataset.layout));
}

function clearTrace(){
  tracedNode=null;
  pulses.replaceChildren();
  routing.classList.remove('tracing');
  routing.querySelectorAll('.linked').forEach(el=>el.classList.remove('linked'));
  traceReadout.innerHTML=`<b>${BLOCKS.length} доработок · ${PEOPLE_ORDER.length} человек</b><span>Без исполнителя · ${unassigned.length} задач / ${hoursOf(unassigned)} ч</span>`;
}
function trace(node){
  if (main.dataset.view!=='ov' || tracedNode===node) return;
  clearTrace();
  tracedNode=node;
  routing.classList.add('tracing');
  const {block,person} = node.dataset;
  const who = DATA.people[PEOPLE_ORDER[person]];
  const tasks = block ? DATA.tasks.filter(t=>t.block===block) : who.tasks;
  const title = block ? DATA.block_name[block] : who.fio+' · '+who.role;
  traceReadout.innerHTML=`<b>${esc(title)}</b><span>Задач · ${tasks.length} / ${hoursOf(tasks)} ч</span>`;
  // The diagram starts at people, whereas the list starts at projects.
  const forward=(routing.dataset.layout==='geo') === (person!==undefined);
  pulses.classList.toggle('backwards',!forward);
  const activeEdges=[];
  for (const edge of wires.querySelectorAll('path[data-b]')){
    const {b,p} = edge.dataset;
    if (block!==b && person!==p) continue;
    edge.classList.add('linked');
    document.getElementById('tab_blk_'+b).classList.add('linked');
    document.getElementById('tab_'+personId(PEOPLE_ORDER[p])).classList.add('linked');
    activeEdges.push(edge);
  }
  // Reuse the exact paths, including any reflection on the right bank.
  // Stagger the launches and cap travel time on the longest outer rails.
  pulses.innerHTML=activeEdges.map((edge,index)=>{
    const length=edge.getTotalLength();
    const duration=Math.min(1750,760+length*1.25);
    const tail=Math.min(185,46000/length);
    return `<g style="color:${BC[edge.dataset.b]};--duration:${duration}ms;--delay:${index*38}ms;--tail:${tail}px">
      <use class="halo" href="#${edge.id}"/><use class="trail" href="#${edge.id}"/>
      <use class="spark" href="#${edge.id}"/></g>`;
  }).join('');
}

// Calendar. Coordinates are fractions of a half-open interval [D0, day after D1).
const within = d => parseD(d)>=D0 && parseD(d)<=D1;
function chartTitle(controls=''){
  return '<div class="chart-head"><h2>Календарная карта <small>'+rangeTitle()+'</small></h2>'+controls+'</div>';
}
function monthsHeaderHtml(byBlock){
  let h = '<div class="months"><div class="mspacer">'+(byBlock?'Доработка':'Исполнитель')+'</div><div class="mcells">';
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
    h+='<button type="button" data-release="'+b+'" title="Путь до релиза Д'+b.slice(1)+'" style="--key:'+BC[b]+'">Д'+b.slice(1)+' · '+fmt(d)+(within(d)?'':' вне карты')+'</button>';
  }
  if (opts.projectFinish) h+='<span class="finish-key">Срок проекта '+fmtY(opts.projectFinish)+(within(opts.projectFinish)?'':' вне карты')+'</span>';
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
    const label=[...bs.map(b=>'Д'+b.slice(1)),...(end?['Срок проекта']:[]),fmtY(d)].join(' ');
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
  html+=monthsHeaderHtml(opts.byBlock);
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
      let label='Д'+t.block.slice(1);
      if (opts.barLabel==='wbs') label=t.wbs;
      if (opts.barLabel==='person') label=t._role?t._fio.split(' ').map(part=>part[0]).join(''):'—';
      const aria=t.wbs+' '+t.name+' · '+t._fio+' · '+fmt(t.start)+' – '+fmt(t.finish)+' · '+t.work+' ч';
      bars.push(`<button type="button" class="gbar" data-format="${opts.barLabel}" data-wbs="${esc(t.wbs)}" aria-label="${esc(aria)}"
        style="left:${l}%;width:${r-l}%;--bar:${BC[t.block]};--lane:${lane}" data-tip="${esc(taskTip(t))}"><span>${esc(label)}</span></button>`);
    }
    count+=visible.length;
    const name=row.label+(row.sub?'<small>'+esc(row.sub)+'</small>':'');
    const heading=row.target?`<button type="button" class="gname" data-target="${row.target}">${name}</button>`:`<div class="gname">${name}</div>`;
    html+=`<div class="grow" data-row="${ri}" style="--lanes:${Math.max(1,lanes.length)}">
      ${heading}
      <div class="gtrack">${bars.join('')}</div></div>`;
  });
  html+=markers(opts.deadlines===true?BLOCKS:opts.deadlines,opts.projectFinish);
  html+='</div></div>';
  if (!count) html+='<p class="empty">В выбранном периоде задач нет. Выберите «Весь план», чтобы увидеть их на карте.</p>';
  return html;
}

let chartGroup = 'crew';
function renderOverview(){
  const byBlock=chartGroup==='blocks';
  const rows=byBlock?projectRows(DATA.tasks):crewRows(DATA.tasks);
  const groupSwitch=`<div class="switch grouping" role="group" aria-label="Строки графика">
    <button type="button" class="view-key" data-group="crew" aria-pressed="${!byBlock}">Команда</button>
    <button type="button" class="view-key" data-group="blocks" aria-pressed="${byBlock}">Доработки</button>
  </div>`;
  ov.innerHTML=`
    <section class="timeline">
      ${chartTitle(groupSwitch)}
      <div id="ovGantt">${buildGantt(rows,{byBlock,deadlines:true,projectFinish:PROJECT_FINISH,id:'ovGwrap',barLabel:byBlock?'person':'block'})}</div>
      ${deadlineLegendHtml(BLOCKS,{projectFinish:PROJECT_FINISH})}
    </section>
    <details class="advisory"><summary>Условия плана от 10.08.2026</summary>
      <p>Д1 · Дата 29.10 совпадает со сроком заказчика и на 8 дней позже плана v14.
        Д4 и Д5 закрыли досрочно, осталось внутреннее тестирование. Часть Д1 выполнена, оставшиеся работы по БД сократили на 10 рабочих дней.</p>
      <p>Д2 и Д3 · В плане не учтён уход Java-разработчика. Дата каждой доработки берётся из последней задачи.
        <a href="deadlines.html">Сравнить три плана →</a></p>
    </details>`;
}

// ---- NOW / THIS WEEK ----
addTab('now','Сейчас / эта неделя');
const nowPan = addPanel('now');

const blockPans = {}, personPans = {};
for (const b of BLOCKS){
  const id = 'blk_'+b;
  addTab(id, BSHORT[b], {block:true, color:BC[b]});
  blockPans[b] = addPanel(id);
}
for (const k of PEOPLE_ORDER){
  addTab(personId(k), initials(DATA.people[k].fio), {row:'people'});
  personPans[k] = addPanel(personId(k));
}

function renderBlockTab(b){
  const tasks = DATA.tasks.filter(t => t.block===b);
  const rows = crewRows(tasks);
  const notes = {
    B1: `<details class="advisory"><summary>Нет резерва · PROD 29.10 совпадает со сроком заказчика</summary>
      <p>План v14 предусматривал 21.10, на 8 дней раньше. По сводке от 10.08 часть Д1 выполнена,
      Д4 и Д5 закрыты досрочно, осталось внутреннее тестирование. Цепочка БД 1.1.1.3–1.1.1.11 сокращена на 10 рабочих дней.
      Финиш БД 16.10, UAT 19–20.10, исправления 21–27.10, PROD 28–29.10. Задержка БД сдвинет срок заказчика.</p></details>`,
    B2: '<p class="advisory recalc">Нужен пересчёт. В плане от 10.08.2026 не учтён уход Java-разработчика.</p>'
  };
  renderDetail(blockPans[b],tasks,rows,{
    code:'Д'+b.slice(1),title:DATA.block_name[b].split(' — ').pop(),tone:BC[b],
    sub:'Доработка',total:rows.filter(r=>r.target).length,unit:'Участников',
    info:notes[b==='B3'?'B2':b]||'',deadlines:[b],byBlock:false
  });
}

function renderPersonTab(k){
  const p = DATA.people[k];
  const tasks = DATA.tasks.filter(t=>t._role===k);
  renderDetail(personPans[k],tasks,projectRows(tasks),{
    code:pad(PEOPLE_ORDER.indexOf(k)+1),title:p.fio,tone:'var(--ok)',
    sub:p.role,total:p.blocks.length,unit:'Доработок',info:'',deadlines:p.blocks,byBlock:true
  });
}

function renderDetail(panel,tasks,rows,view){
  const sorted=tasks.sort(byDate);
  const last = sorted.reduce((date,t)=>date>t.finish?date:t.finish,'');
  const metrics=[[sorted.length,'Задач'],[hoursOf(sorted),'Плановых часов'],[view.total,view.unit],[fmtY(last),'Финиш по плану']];
  panel.style.setProperty('--keytone',view.tone);
  panel.innerHTML=`
    <header class="detail-title">
      <div class="detail-name"><b>${view.code}</b><h2><small>${esc(view.sub)}</small>${esc(view.title)}</h2></div>
      <div class="kpi">${metrics.map(([n,l])=>`<div><div class="n">${n}</div><div class="l">${l}</div></div>`).join('')}</div>
    </header>
    ${view.info}
    <section class="task-bay">
      <div class="bay-head"><h2>Маршрут задач</h2><span>${sorted.length}</span>
        <button type="button" class="branch-key" data-release="task" title="Сценарий задержки выбранной задачи">До релиза</button></div>
      <div class="workbench">
        <ol class="route">${sorted.map(t=>`<li>
          <button type="button" class="step" data-select="${esc(t.wbs)}" style="--step:${BC[t.block]}">
            <b>Д${t.block.slice(1)}</b><span>${esc(t.name)}<small>${esc(t.wbs)} · ${esc(t._fio)} · ${t.work} ч</small></span>
            <time>${fmt(t.start)}<br>${fmt(t.finish)}</time>
          </button></li>`).join('')}</ol>
        <div class="inspector" tabindex="-1" aria-label="Зависимости выбранной задачи"></div>
      </div>
    </section>
    <section class="timeline">${chartTitle()}
      ${buildGantt(rows,{deadlines:view.deadlines,id:'gw_'+panel.id,barLabel:'wbs',byBlock:view.byBlock})}
      ${deadlineLegendHtml(view.deadlines)}
    </section>`;
  const today=isoLocal(todayLocal());
  const task=sorted.find(t=>t.wbs===panel.dataset.selected) || sorted.find(t=>t.finish>=today) || sorted.at(-1);
  selectTask(panel,task);
}

function connections(title,tasks,current){
  return `<section class="junction">
    <h3>${title}<span>${pad(tasks.length)}</span></h3>
    ${tasks.map(t=>`<button type="button" data-select="${esc(t.wbs)}" style="--step:${BC[t.block]}">
      <b>Д${t.block.slice(1)} / ${esc(t.wbs)} · ${fmt(t.start)}–${fmt(t.finish)}</b>
      <span>${esc(t.name)}</span><small>${esc(t._fio)}${isCrossPerson(t,current)?' · передача':''}</small>
    </button>`).join('') || '<span class="no-edge">Нет связей</span>'}
  </section>`;
}

function selectTask(panel,t){
  const finishMotion = window.vorMotion?.beforeTask(panel,t);
  panel.dataset.selected=t.wbs;
  const selected=panel.querySelector('.inspector');
  selected.style.setProperty('--task',BC[t.block]);
  selected.innerHTML=`
    <article class="ticket">
      <div class="ticket-top"><b>Д${t.block.slice(1)}</b> WBS ${esc(t.wbs)}<strong>${t.work} ч</strong></div>
      <h3>${esc(t.name)}</h3>
      <span>${esc(t._fio)}</span>
      <time>${fmtY(t.start)} — ${fmtY(t.finish)}</time>
    </article>
    ${connections('Предыдущие',(t.preds||[]).map(([id])=>byWbs[id]).filter(Boolean),t)}
    ${connections('Следующие',successors(t.wbs),t)}`;
  for (const step of panel.querySelectorAll('.step')){
    step.setAttribute('aria-pressed',String(step.dataset.select===t.wbs));
  }
  for (const bar of panel.querySelectorAll('.gbar')){
    bar.classList.toggle('picked',bar.dataset.wbs===t.wbs);
  }
  finishMotion?.();
}

function revealTask(panel){
  const step = panel.querySelector('.step[aria-pressed=true]');
  const list = panel.querySelector('.route');
  list.scrollTop += step.getBoundingClientRect().top-list.getBoundingClientRect().top-(list.clientHeight-step.offsetHeight)/2;
}

function goToTask(panel,t){
  if (!Array.from(panel.querySelectorAll('.step')).some(el=>el.dataset.select===t.wbs)){
    const target=blockPans[t.block];
    changeView(target.id, () => inspectTask(target,t));
    return;
  }
  inspectTask(panel,t);
}
function inspectTask(panel,t){
  selectTask(panel,t);
  revealTask(panel);
  const inspector=panel.querySelector('.inspector');
  inspector.focus({preventScroll:true});
  inspector.scrollIntoView({block:'nearest'});
}

panels.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if (!button) return;
  if (button.dataset.release){
    const t = byWbs[button.closest('.panel').dataset.selected];
    if (button.dataset.release==='task') window.vorRelease.open(t.block,t.wbs);
    else window.vorRelease.open(button.dataset.release);
    return;
  }
  if (button.dataset.target){
    const tab = document.getElementById('tab_'+button.dataset.target);
    tab.click();
    tab.focus({preventScroll:true});
  }
  if (button.dataset.select){
    const panel=button.closest('.panel');
    const t=byWbs[button.dataset.select];
    if (button.classList.contains('step')){
      selectTask(panel,t);
      panel.querySelector('.inspector').scrollIntoView({block:'nearest'});
    } else goToTask(panel,t);
  }
  if (button.dataset.group){
    const mode=button.dataset.group;
    if (mode===chartGroup) return;
    chartGroup=mode;
    renderOverview();
    activateTab('ov');
    ov.querySelector('[data-group="'+mode+'"]').focus({preventScroll:true});
  }
});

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
const updateCountdown=initInstruments();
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
  tip.classList.remove('pinned');
  tipBar = null;
}
document.addEventListener('keydown', e => {
  if (e.key==='Escape'){
    if (tip.contains(document.activeElement)) tipBar?.focus({preventScroll:true});
    hideTip();
  }
});
document.addEventListener('focusin', e => {
  const b=e.target.closest('.gbar');
  if (b && b.matches(':focus-visible')){
    const r=b.getBoundingClientRect();
    showTip(b.dataset.tip,r.left,r.bottom);
  } else if (!b && !tip.contains(e.target)) hideTip();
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
    tip.classList.add('pinned');
    showTip(b.dataset.tip+'<button type="button" id="openTask">Открыть маршрут задачи →</button>', r.left, r.bottom + 4);
    if (main.dataset.view!=='ov'){
      const panel=b.closest('.panel');
      selectTask(panel,byWbs[b.dataset.wbs]);
      revealTask(panel);
    }
    const open=document.getElementById('openTask');
    open.onclick=()=>{
      hideTip();
      goToTask(b.closest('.panel'),byWbs[b.dataset.wbs]);
    };
    if (e.detail===0) open.focus({preventScroll:true});
    tipBar = b;
  } else if (tipBar) hideTip();
});
document.addEventListener('scroll', e => {
  if (!tipBar || e.target.classList?.contains('route')) return;
  if (!tipBar.isConnected) {hideTip();return;}
  // A click can land just before the browser delivers its scroll-into-view event.
  const rect = tipBar.getBoundingClientRect();
  const chart = tipBar.closest('.timeline').getBoundingClientRect();
  if (rect.bottom < 0 || rect.top >= innerHeight || rect.right <= chart.left || rect.left >= chart.right) hideTip();
  else placeTip(rect.left, rect.bottom + 4);
}, true);

scrollGanttsToToday(document);
window.addEventListener('load', () => scrollGanttsToToday(document));
