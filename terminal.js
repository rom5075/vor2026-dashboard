// Motion is optional. Links, fragments and browser history keep native navigation.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const one = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  let active;
  function stop() {
    if (!active) return;
    clearTimeout(active.timer);
    for (const animation of active.animations) animation.cancel();
    active.scene?.remove();
    active = null;
  }

  // A transition never owns navigation. A second action can interrupt it immediately.
  for (const event of ['pointerdown', 'keydown', 'pagehide', 'resize', 'wheel', 'touchmove']) {
    window.addEventListener(event, stop, {passive:true, capture:true});
  }
  reduced.addEventListener('change', stop);

  function begin() {
    stop();
    active = {animations:[], timer:setTimeout(stop, 980)};
  }

  function play(element, frames, delay, duration, easing = 'cubic-bezier(.22,.75,.22,1)') {
    active.animations.push(element.animate(frames, {delay, duration, easing, fill:'backwards'}));
  }

  const fade = [{opacity:0}, {opacity:1}];
  const open = [{clipPath:'inset(50% 0)'}, {clipPath:'inset(0)'}];
  const expand = [{clipPath:'inset(0 50%)'}, {clipPath:'inset(0)'}];
  const print = [{opacity:0, clipPath:'inset(0 100% 0 0)'}, {opacity:1, clipPath:'inset(0)'}];
  function sequence(elements, frames, start, step, duration) {
    elements.forEach((element, index) => play(element, frames, start + step * index, duration));
  }

  function box(element) {
    if (!element) return;
    const r = element.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || !r.width) return;
    return {x:r.left + r.width / 2, y:r.top + r.height / 2, w:r.width, h:r.height};
  }

  // Measure the selected map node before the layout changes. The same node becomes
  // a small navigation key on the task page, so its original position is transient.
  function capture(id) {
    if (id === 'now') {
      const date = one('#now .wk-strip time');
      return {code:date.textContent.slice(0,5), label:'План команды', from:box(one('#tab_now'))};
    }
    const home = id === 'ov';
    const current = one('.panel.active');
    const key = home ? current?.id : id;
    const tab = document.getElementById('tab_' + key);
    const panel = document.getElementById(key);
    const badge = panel && one('.detail-name>b', panel);
    if (!tab || !badge) return;
    const source = home ? one('.ticket', panel) : tab;
    const from = box(source);
    const shape = tab.matches('[data-view=ov] [data-layout=geo] .btab');
    return {
      home, tab, from, shape, code:badge.textContent,
      tone:getComputedStyle(panel).getPropertyValue('--keytone'),
      label:one('.sector, .person strong', tab)?.textContent,
      date:one('.node-end', tab)?.textContent
    };
  }

  function switchView(update, id) {
    stop();
    if (reduced.matches || !document.body.animate) return update();
    const selected = capture(id);
    update();
    assemble(selected);
  }

  // Trace the edges of the actual panels in viewport coordinates, including when
  // the route and the inspector stack vertically on narrow displays.
  function draw(scene, origin, panels) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const {x,y} = origin;
    function trace(d, delay, kind) {
      const line = document.createElementNS(ns, 'path');
      line.setAttribute('d', d);
      line.setAttribute('pathLength', '1');
      line.setAttribute('class', kind);
      line.style.setProperty('--delay', delay + 'ms');
      svg.append(line);
      const pulse = line.cloneNode();
      pulse.classList.add('tip-light');
      svg.append(pulse);
    }
    if (origin.w) {
      const rx = origin.w/2 + 9, ry = origin.h/2 + 7;
      const rim = document.createElementNS(ns,'path');
      rim.setAttribute('class','rim');
      rim.setAttribute('d',`M${x-rx},${y} L${x-.64*rx},${y-ry} H${x+.64*rx} L${x+rx},${y} L${x+.64*rx},${y+ry} H${x-.64*rx} Z`);
      svg.append(rim);
    }
    for (const [i, rect] of panels.entries()) {
      const left = rect.x - rect.w/2, right = rect.x + rect.w/2;
      const top = rect.y - rect.h/2, bottom = Math.min(innerHeight + 10, rect.y + rect.h/2);
      const cut = Math.min(15, rect.h/4, rect.w/5);
      const edge = rect.y < y ? bottom : top;
      const branch = (i%2 ? 1 : -1) * Math.min(125, rect.w*.15);
      const join = Math.max(left + cut, Math.min(right - cut, x + branch));
      const d = Math.min(Math.abs(edge-y), Math.abs(join-x));
      const elbow = x + Math.sign(join-x)*d;
      const delay = 10 + i * 20;
      trace(`M${x},${y} V${edge-Math.sign(edge-y)*d} L${elbow},${edge} H${join}`,delay,'feed');
      const other = edge === top ? bottom : top;
      const bevel = Math.sign(other-edge)*cut;
      for (const side of [-1,1]) {
        const end = side < 0 ? left : right;
        const inset = end - side * cut;
        trace(`M${join},${edge} H${inset} L${end},${edge+bevel} V${other-bevel} L${inset},${other} H${rect.x}`,
          delay + 140,'outline');
      }
    }
    scene.append(svg);
  }

  const hexagon = 'polygon(18% 0,82% 0,100% 50%,100% 50%,82% 100%,18% 100%,0 50%,0 50%)';
  const ticket = 'polygon(12% 0,88% 0,100% 14%,100% 86%,88% 100%,12% 100%,0 86%,0 14%)';
  function dock(scene, selected, from, to) {
    const node = document.createElement('div');
    node.className = 'terminal-token';
    const face = document.createElement('div');
    for (const value of [selected.code, selected.label, selected.date]) {
      if (!value) continue;
      const line = document.createElement('span');
      line.textContent = value;
      face.append(line);
    }
    node.append(face);
    scene.append(node);
    const frame = (r, clipPath) => ({
      opacity:1, transform:`translate(${r.x-r.w/2}px,${r.y-r.h/2}px)`,
      width:r.w+'px', height:r.h+'px', clipPath
    });
    const first = frame(from, selected.home ? ticket : hexagon);
    const last = frame(to, selected.home || selected.stationary ? hexagon : ticket);
    play(node, [
      {...first, offset:0}, {...first, offset:.37, easing:'cubic-bezier(.68,0,.2,1)'},
      {...last, opacity:1, offset:.83}, {...last, opacity:0, offset:1}
    ], 0, 665, 'linear');
    play(face, [{opacity:1}, {opacity:0}], 485, 100, 'ease-in');
  }

  function anchor(panel, selected) {
    const hub = one('.mx-hub',panel);
    const target = selected?.home ? selected.tab : one('.ticket, .wk-strip h2',panel);
    const to = box(target) || box(one('.detail-name>b', panel)) || box(hub);
    if (hub && to) {
      return {code:hub.textContent, tone:getComputedStyle(hub).color, from:to, to, stationary:true};
    }
    if (!selected && panel.id === 'ov') {
      const board = box(one('.board'));
      if (board) {
        const center = {...board, w:165, h:90};
        return {code:one('.identity h1 span').textContent, from:center, to:center, stationary:true};
      }
    }
    if (!selected || !to) return;
    let from = selected.from || to;
    if (!selected.shape && !selected.home) {
      const w = Math.min(190,innerWidth*.45);
      from = {w, h:108, x:Math.max(w/2, Math.min(innerWidth-w/2, from.x)),
        y:Math.max(58, Math.min(innerHeight-58, from.y))};
    }
    return {...selected, from, to};
  }

  function assemble(selected) {
    if (reduced.matches || !document.body.animate) return;
    const page = one('.page');
    const panel = one('.panel.active, main.matrix');
    if (!panel) return;
    const focus = anchor(panel,selected);
    const origin = focus?.from || {x:innerWidth/2, y:innerHeight/2};
    const panels = all('.detail-title,.task-bay,.route,.ticket,.timeline,.wk-strip,.wk-plan,.wk-handoffs,#mxReadout,#mxKeys,.alerts',panel);
    if (panel.id === 'ov') panels.unshift(one('.board'), one('#instruments'));
    const bounds = panels.map(box).filter(Boolean);
    const route = one('.route', panel);
    const viewport = route?.getBoundingClientRect();
    const rows = route ? all('li', route).filter(el => {
      const row = el.getBoundingClientRect();
      return row.bottom > viewport.top && row.top < viewport.bottom;
    }) : [];

    begin();
    const scene = document.createElement('div');
    scene.className = 'terminal-scene';
    scene.setAttribute('aria-hidden','true');
    scene.style.setProperty('--signal', focus?.tone || 'var(--accent)');
    active.scene = scene;
    draw(scene, origin, bounds);
    document.body.append(scene);
    if (focus) dock(scene, focus, focus.from, focus.to);
    // Light up the structural panels first, then populate their controls and rows.
    play(page, fade, 270, 110);
    const show = (selector, frames, start, length, step=0) =>
      sequence(all(selector, page), frames, start, step, length);
    show('.mast,.footline', expand, 425, 300);
    show('.console-top .routing', fade, 415, 180);
    show('.panel.active .detail-title, #now.active .wk-strip, .board-head, .matrix-title', open, 320, 180);
    show('.panel.active .detail-name, .panel.active .advisory, #now.active .wk-tools', print, 395, 285);
    show('.panel.active .kpi>div, [data-view=ov] #instruments>*, #mxKeys button', open, 440, 145, 42);
    show('.panel.active .task-bay, #now.active .wk-plan, #now.active .wk-handoffs, #mxReadout, [data-view=ov] .board', open, 335, 195);
    show('.panel.active .bay-head, .trace-readout, .alerts', print, 455, 235);
    show('.panel.active .ticket', fade, 515, 140);
    show('.panel.active .junction, #now.active .wk-heading, .mx-node', expand, 550, 210, 38);
    show('.panel.active .timeline, .matrix>section:not(#comparison)', expand, 535, 330);
    show('.panel.active .timeline .chart-head, .source-notes, .footnote', print, 645, 265);
    if (route) {
      play(route, fade, 465, 145);
      sequence(rows, print, 495, Math.min(35, 205/Math.max(1,rows.length)), 175);
    }
    if (panel.id === 'ov') {
      show('.node-list .tab', open, 455, 180, 17);
      show('#wires', expand, 485, 330);
    }
  }

  function reveal(element) {
    if (reduced.matches || !element?.animate) return;
    begin();
    play(element, fade, 0, 145);
    sequence(all('.mx-node',element), expand, 45, 50, 230);
    sequence(all('.mx-bus',element), open, 0, 0, 225);
  }

  window.vorTerminal = {switchView, reveal};

  function firstVisit() {
    try {
      if (sessionStorage.getItem('vor_terminal_seen')) return false;
      sessionStorage.setItem('vor_terminal_seen', '1');
      return true;
    } catch {
      // Private browsing may disallow storage. Avoid restarting on internal links.
      const nav = performance.getEntriesByType('navigation')[0];
      return (!nav || nav.type === 'navigate') && !document.referrer.startsWith(new URL('.', location.href).href);
    }
  }

  function start() {
    const boot = document.createElement('button');
    boot.className = 'terminal-boot';
    boot.type = 'button';
    boot.setAttribute('aria-label', 'Пропустить заставку');
    boot.innerHTML = `
      <span class="gate" aria-hidden="true">
        <span class="shutter"><span class="boot-title">VOR <b>2026</b></span></span>
      </span>
      <span class="gate lower" aria-hidden="true">
        <span class="shutter"><span class="boot-caption"><span lang="ja">起動</span> / SYSTEM START</span></span>
      </span>
      <span class="boot-skip" aria-hidden="true">Пропустить</span>`;
    document.body.append(boot);
    const timeout = setTimeout(dismiss, 1850);
    function dismiss() {
      clearTimeout(timeout);
      boot.remove();
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('pagehide', dismiss);
      reduced.removeEventListener('change', dismiss);
    }
    boot.addEventListener('click', dismiss);
    boot.addEventListener('animationend', event => {
      if (event.animationName === 'shutter-open') dismiss();
    });
    window.addEventListener('keydown', dismiss);
    window.addEventListener('pagehide', dismiss);
    reduced.addEventListener('change', dismiss);
  }

  if (firstVisit()) {
    if (!reduced.matches) start();
  } else if (!reduced.matches && document.body.animate && performance.getEntriesByType('navigation')[0]?.type !== 'reload') {
    // Avoid flashing the header before the destination script builds its panels.
    // On a slow connection let the page show normally instead of hiding it again.
    const pending = document.body.animate({opacity:[0,0]}, 500);
    window.addEventListener('DOMContentLoaded', () => {
      if (pending.playState === 'finished') return;
      pending.cancel();
      assemble();
    }, {once:true});
  }
  window.addEventListener('pageshow', event => {
    if (event.persisted) assemble();
  });
})();
