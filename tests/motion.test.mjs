import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../motion.js',import.meta.url), 'utf8');

function load({reduced = false, map = null} = {}) {
  const window = new EventTarget();
  const preference = new EventTarget();
  preference.matches = reduced;
  const layers = new Set();
  const timers = [];
  const document = Object.assign(new EventTarget(), {
    documentElement: {dataset:{}},
    querySelector: selector => selector === '.routing' ? map : null,
    querySelectorAll: () => [],
    body: {animate() {}, append: layer => layers.add(layer)},
    createElementNS() {
      return {
        style:{setProperty() {}}, setAttribute() {}, append() {},
        remove() {layers.delete(this);}
      };
    }
  });
  vm.runInNewContext(source, {
    document, window, matchMedia: () => preference,
    getComputedStyle: () => ({getPropertyValue: () => '#090607'}),
    setTimeout: () => 1, clearTimeout() {},
    setInterval: (fn, delay) => timers.push({fn,delay}),
    MutationObserver: class {observe() {}}
  });
  return {api:window.vorMotion, preference, layers, timers, window, root:document.documentElement};
}

test('the palette changes synchronously and a second action discards the first blueprint', () => {
  const {api,layers,window} = load();
  const changes = [];
  api.changeTheme(() => changes.push('light'));
  assert.deepEqual(changes, ['light']);
  assert.equal(layers.size,1);
  api.changeTheme(() => changes.push('dark'));
  assert.deepEqual(changes, ['light','dark']);
  assert.equal(layers.size,1);
  window.dispatchEvent(new Event('pointerdown'));
  assert.equal(layers.size,0);
});

test('motion opt-out suppresses the blueprint, task transfer and scan', () => {
  const {api,layers} = load({reduced:true});
  let applied = false;
  api.changeTheme(() => {applied = true;});
  assert.equal(applied, true);
  assert.equal(layers.size,0);
  assert.equal(api.scan(),false);
  const panel = {dataset:{selected:'a'},querySelector: () => ({querySelector: () => ({})})};
  assert.equal(api.beforeTask(panel,{wbs:'b'}),undefined);
});

test('ambient controls only disable map motion, and the scan respects the 35-second interval', () => {
  const map = {prepend() {}, matches: selector => selector === '.tracing'};
  const {api,layers,preference,timers,root} = load({map});
  assert.equal(timers.length,1);
  assert.equal(timers[0].delay,35000);
  timers[0].fn(); // During a trace the scanner must not compete with linked pulses.
  root.dataset.ambient='off';
  assert.equal(api.scan(),false);
  api.changeTheme(() => {});
  assert.equal(layers.size,1);
  preference.matches = true;
  preference.dispatchEvent(new Event('change'));
  assert.equal(layers.size,0);
});
