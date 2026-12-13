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

test('blocked storage and missing view transition API preserve internal navigation', () => {
  const page = visit({storage:null, referrer:'https://example.test/vor/deadlines.html'});
  assert.ok(!page.boot);
  const calls = [];
  page.document.querySelector = () => ({animate: () => calls.push('reveal')});
  page.window.vorTerminal.switchView(() => calls.push('update'));
  assert.deepEqual(calls, ['update','reveal']);
});

test('both documents opt into animated navigation before loading external styles', () => {
  for (const file of ['VOR2026_team_map_v14_3.html','deadlines.html']) {
    const html = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(html.split('<link rel="stylesheet"')[0], /prefers-reduced-motion:no-preference.*@view-transition/);
    assert.ok(html.includes('href="terminal.css"'));
    assert.ok(html.includes('src="terminal.js"'));
  }
});
