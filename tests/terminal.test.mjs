import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = fs.readFileSync(new URL('../terminal.js', import.meta.url), 'utf8');

function visit({storage = new Map(), reduced = false, referrer = ''} = {}) {
  const window = new EventTarget();
  const preference = new EventTarget();
  preference.matches = reduced;
  let boot;
  const document = {
    referrer,
    createElement() {
      const element = new EventTarget();
      element.setAttribute = () => {};
      element.remove = () => { boot = null; };
      return element;
    },
    body: {append(element) { boot = element; }},
  };
  vm.runInNewContext(script, {
    window, document, URL, location: {href: 'https://example.test/vor/'},
    sessionStorage: storage && {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    performance: {getEntriesByType: () => [{type: 'navigate'}]},
    matchMedia: () => preference,
    setTimeout: () => 1, clearTimeout() {},
  });
  return {window, document, preference, get boot() {return boot;}};
}

test('the first arrival in a tab has one skippable boot across both pages', () => {
  const storage = new Map();
  const first = visit({storage});
  assert.equal(first.boot.type, 'button');
  first.boot.dispatchEvent(new Event('click'));
  assert.ok(!first.boot);
  assert.ok(!visit({storage}).boot);
  const other = visit();
  assert.ok(other.boot);
  other.window.dispatchEvent(new Event('keydown'));
  assert.ok(!other.boot);
});

test('reduced motion bypasses both the boot and view transitions', () => {
  const page = visit({reduced:true});
  assert.ok(!page.boot);
  page.document.startViewTransition = () => assert.fail('unexpected transition');
  let updates = 0;
  page.window.vorTerminal.switchView(() => updates++);
  assert.equal(updates, 1);
  const running = visit();
  running.preference.matches = true;
  running.preference.dispatchEvent(new Event('change'));
  assert.ok(!running.boot);
});

test('blocked storage and missing animation API preserve internal navigation', () => {
  const page = visit({storage:null, referrer:'https://example.test/vor/deadlines.html'});
  assert.ok(!page.boot);
  const calls = [];
  page.window.vorTerminal.switchView(() => calls.push('update'), 'blk_B1');
  assert.deepEqual(calls, ['update']);
});

test('the matrix builds each date in turn and cancels all pieces on new input', () => {
  const {window} = visit();
  const starts = [], stops = [];
  function part(id) {
    return {animate(_frames, timing) {
      starts.push([id,timing.delay]);
      return {cancel() {stops.push(id);}};
    }};
  }
  const readout = part('readout');
  readout.querySelectorAll = selector => selector === '.mx-node'
    ? ['own','basis','client'].map(part) : [part('lines')];
  window.vorTerminal.reveal(readout);
  const dates = starts.filter(([id]) => ['own','basis','client'].includes(id));
  assert.deepEqual(dates.map(([id]) => id), ['own','basis','client']);
  assert.ok(dates[0][1] < dates[1][1] && dates[1][1] < dates[2][1]);
  window.dispatchEvent(new Event('pointerdown'));
  assert.deepEqual(stops, starts.map(([id]) => id));
});

test('both documents initialise the terminal before drawing the page', () => {
  for (const file of ['VOR2026_team_map_v14_3.html','deadlines.html']) {
    const html = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.ok(html.includes('href="terminal.css"'));
    assert.ok(html.split('<div class="page">')[0].includes('src="terminal.js"'));
  }
});
