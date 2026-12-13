// Supplemental effects never schedule, postpone or own an application action.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const map = document.querySelector('.routing');
  const svgNS = 'http://www.w3.org/2000/svg';
  const supportsMotion = () => !reduced.matches && !document.hidden && !!document.body.animate;

  function svg(tag, attrs = {}) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  // The compass and the central hexagon share the midpoint of both map layouts.
  // Keep the scale fixed and rotate the two graduated tracks independently.
  function installDial() {
    const dial = svg('svg', {class:'magi-dial', 'aria-hidden':'true', viewBox:'-180 -180 360 360'});
    const scale = svg('g', {class:'magi-orbit'});
    for (let i=0; i<120; i++) {
      const major = i%10 === 0;
      const length = major ? 14 : i%5 === 0 ? 9 : 4;
      scale.append(svg('path', {
        d:'M0 -160v' + length, transform:'rotate(' + i*3 + ')',
        'stroke-width':major ? 3 : 1.5, opacity:major ? 1 : .55
      }));
    }
    const inner = svg('g', {class:'magi-orbit magi-counter'});
    for (const angle of [0,120,240]) {
      const transform = 'rotate(' + angle + ')';
      inner.append(svg('path',{d:'M-69 -94A117 117 0 0 1 98 -64',transform,'stroke-width':2}));
      inner.append(svg('path',{d:'M-9 -125H9L0 -114Z',transform,fill:'currentColor'}));
      scale.append(svg('path',{d:'M-43 -161A167 167 0 0 1 43 -161',transform,'stroke-width':5}));
    }
    dial.append(svg('circle',{r:135,'stroke-dasharray':'1 5'}),scale,inner);
    for (let i=0; i<4; i++) {
      dial.append(svg('path',{d:'M-17 -172h34 M0 -178v12',transform:'rotate(' + i*90 + ')'}));
    }
    map.prepend(dial);
  }

  let sweep;
  function endScan() {
    if (!sweep) return;
    clearTimeout(sweep.timer);
    for (const pulse of sweep.pulses) pulse.cancel();
    sweep.layer.remove();
    sweep = null;
  }

  function scan() {
    if (!map || !supportsMotion() || root.dataset.ambient === 'off' ||
        !map.closest('[data-view="ov"]') || document.querySelector('.terminal-scene,dialog[open]:not(#watch)')) return false;
    const rect = map.getBoundingClientRect();
    if (!rect.width || rect.top >= innerHeight || rect.bottom <= 0) return false;
    endScan();
    const wires = document.getElementById('wires');
    const wireBox = wires.getBoundingClientRect();
    const layer = document.createElement('div');
    layer.className = 'motion-scan';
    layer.setAttribute('aria-hidden','true');
    const lines = svg('svg', {viewBox:wires.getAttribute('viewBox'), preserveAspectRatio:'none'});
    Object.assign(lines.style, {
      left:wireBox.left-rect.left-map.clientLeft+'px', top:wireBox.top-rect.top-map.clientTop+'px',
      width:wireBox.width+'px', height:wireBox.height+'px'
    });
    for (const path of wires.querySelectorAll('path[data-b]')) {
      lines.append(svg('use',{href:'#'+path.id}));
    }
    layer.append(lines);
    const duration = 2200;
    layer.style.setProperty('--sweep',duration+'ms');
    // The mask travels from -12% to 112%. Match each node's highlight to its centre.
    const pulses = [...map.querySelectorAll('.node-list .tab')].map(tab => {
      const bounds = tab.getBoundingClientRect();
      const position = (bounds.left + bounds.width/2 - rect.left) / rect.width;
      const delay = duration * (position+.12)/1.24 - 155;
      return tab.animate([
        {filter:'none'}, {filter:'brightness(var(--scan-brightness)) saturate(1.45)'}, {filter:'none'}
      ], {duration:310,delay});
    });
    map.append(layer);
    sweep = {layer,pulses,timer:setTimeout(endScan,duration+50)};
    return true;
  }

  let taskMotion;
  let entering = false;
  function endTask() {
    if (!taskMotion) return;
    clearTimeout(taskMotion.timer);
    taskMotion.outgoing.remove();
    taskMotion.inspector.classList.remove('motion-transfer');
    for (const animation of taskMotion.animations) animation.cancel();
    taskMotion = null;
  }

  // The renderer replaces the inspector synchronously. Retain the old article only
  // for its exit animation, outside the live inspector and without a second copy.
  function beforeTask(panel, task) {
    endTask();
    const inspector = panel.querySelector('.inspector');
    const old = inspector?.querySelector('.ticket');
    if (!old || entering || panel.hidden || panel.dataset.selected === task.wbs ||
        !supportsMotion() || document.querySelector('.terminal-scene')) return;
    const oldRect = old.getBoundingClientRect();
    if (!oldRect.width) return;
    const parent = inspector.closest('.task-bay');
    const parentBox = parent.getBoundingClientRect();
    const tone = getComputedStyle(old).getPropertyValue('--task');
    const padding = getComputedStyle(old).padding;
    const branches = [...inspector.querySelectorAll('.junction')];
    const branch = branches.findIndex(part =>
      [...part.querySelectorAll('[data-select]')].some(b=>b.dataset.select === task.wbs));
    const steps = [...panel.querySelectorAll('.step')];
    const direction = branch >= 0 ? (branch === 0 ? -1 : 1) :
      (steps.findIndex(b=>b.dataset.select===task.wbs) < steps.findIndex(b=>b.getAttribute('aria-pressed')==='true') ? -1 : 1);

    return () => {
      const next = inspector.querySelector('.ticket');
      if (!next || next === old) return;
      const width = next.getBoundingClientRect().width;
      const offset = direction * Math.min(inspector.clientWidth*.35, width*1.12);
      const animations = [];
      const play = (el, frames, duration, delay=0) => {
        animations.push(el.animate(frames,{duration,delay,fill:'backwards',easing:'cubic-bezier(.24,.68,.22,1)'}));
      };

      inspector.classList.add('motion-transfer');
      old.classList.add('motion-task-out');
      old.setAttribute('aria-hidden','true');
      old.style.setProperty('--task',tone);
      Object.assign(old.style,{
        width:oldRect.width+'px', height:oldRect.height+'px', padding,
        left:oldRect.left-parentBox.left-parent.clientLeft+'px',
        top:oldRect.top-parentBox.top-parent.clientTop+'px'
      });
      parent.append(old);
      play(old,[
        {opacity:1,transform:'none'},
        {opacity:0,transform:'translateX('+ -offset +'px) scale(.71)'}
      ],315);
      play(next,[
        {opacity:0,transform:'translateX('+offset+'px) scale(.72)'},
        {opacity:1,transform:'none'}
      ],335,35);

      [...inspector.querySelectorAll('.junction')].forEach((part,index)=>{
        const edge = index ? 'inset(0 100% 0 -18%)' : 'inset(0 -18% 0 100%)';
        play(part,[{clipPath:edge,opacity:0},{clipPath:'inset(0 -18%)',opacity:1}],220,220);
      });
      taskMotion = {outgoing:old,inspector,animations,timer:setTimeout(endTask,470)};
    };
  }

  // Draw only the visible boundaries. No copy of the page, its content or IDs.
  let blueprint;
  function endTheme() {
    if (!blueprint) return;
    clearTimeout(blueprint.timer);
    blueprint.layer.remove();
    blueprint = null;
  }

  function changeTheme(apply) {
    endTheme();
    endTask();
    endScan();
    const previous = getComputedStyle(root).getPropertyValue('--bg');
    apply();
    if (!supportsMotion()) return;
    const layer = svg('svg', {class:'motion-blueprint','aria-hidden':'true'});
    layer.style.setProperty('--paper',previous);
    const panels = document.querySelectorAll([
      '.mast','.identity','.theme-toggle','.modes button','.nav-link','#instruments > section',
      '.finish','.countdown','.signals a','.board','.board-head','.node-list .tab','.trace-readout',
      '#playback','.timeline','.chart-head','.gbar','.detail-title','.task-bay','.ticket',
      '.junction button','.wk-strip','.wk-plan','.wk-handoffs','.wk-meter',
      '#mxKeys button','#mxReadout','.mx-node','.mx-hub','.alert','.deadline-table tr'
    ].join(','));
    for (const panel of panels) {
      const {x,y,width:w,height:h} = panel.getBoundingClientRect();
      if (!w || !h || y+h<=0 || y>=innerHeight || x+w<=0 || x>=innerWidth) continue;
      const hex = panel.matches('[data-view=ov] [data-layout=geo] .btab,.mx-hub');
      const cut = hex ? w*.18 : Math.min(12,h*.18,w*.1);
      const bevel = hex ? h/2 : cut;
      const d = `M${x+cut} ${y}H${x+w-cut}L${x+w} ${y+bevel}V${y+h-bevel}L${x+w-cut} ${y+h}H${x+cut}L${x} ${y+h-bevel}V${y+bevel}Z`;
      layer.append(svg('path',{d,pathLength:1}));
    }
    for (const wire of document.querySelectorAll('#wires path[data-b],.mx-bus path')) {
      if (!wire.ownerSVGElement.getClientRects().length) continue;
      const ctm = wire.getScreenCTM();
      if (!ctm) continue;
      const transform = `matrix(${ctm.a} ${ctm.b} ${ctm.c} ${ctm.d} ${ctm.e} ${ctm.f})`;
      layer.append(svg('path',{d:wire.getAttribute('d'),transform,pathLength:1,'class':'circuit'}));
    }
    document.body.append(layer);
    blueprint = {layer,timer:setTimeout(endTheme,655)};
  }

  function clearMotion() { endTask(); endScan(); endTheme(); }
  if (map) {
    installDial();
    setInterval(() => { if (!map.matches('.tracing')) scan(); },35000);
    new MutationObserver(endScan).observe(map,{attributes:true,attributeFilter:['data-layout']});
    new MutationObserver(endScan).observe(root,{attributes:true,attributeFilter:['data-ambient']});
    window.addEventListener('vor:view',()=>{
      entering = true;
      queueMicrotask(()=>{entering=false;});
      clearMotion();
    });
  }
  reduced.addEventListener('change',clearMotion);
  document.addEventListener('visibilitychange',clearMotion);
  for (const type of ['pagehide','resize','pointerdown','keydown']) {
    window.addEventListener(type,clearMotion,{capture:true, passive:true});
  }
  window.vorMotion = {beforeTask,changeTheme,scan};
})();
