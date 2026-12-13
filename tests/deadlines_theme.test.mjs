import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../deadlines.html', import.meta.url), 'utf8');
const dashboard = fs.readFileSync(new URL('../VOR2026_team_map_v14_3.html', import.meta.url), 'utf8');
const source = fs.readFileSync(new URL('../theme.js', import.meta.url), 'utf8');

test('both pages load the same display settings', () => {
  for (const page of [html, dashboard]) {
    assert.ok(page.includes('<script src="theme.js"></script>'));
    assert.ok(page.includes('id="themeBtn"'));
  }
});

function runPageScript(savedTheme) {
  const attributes = new Map();
  const listeners = new Map();
  const stored = new Map([['vor_theme', savedTheme]]);
  const root = {
    setAttribute(name, value) { attributes.set(name, String(value)); },
    removeAttribute(name) { attributes.delete(name); },
    toggleAttribute(name, force) {
      if (force) attributes.set(name, '');
      else attributes.delete(name);
    },
    hasAttribute(name) { return attributes.has(name); },
    getAttribute(name) { return attributes.get(name) ?? null; },
  };
  const themeBtn = {
    textContent: '',
    setAttribute() {},
    addEventListener(type, handler) { listeners.set(type, handler); },
  };
  const themeMeta = { setAttribute() {} };
  const windowObject = {
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
  };
  const context = {
    document: {
      documentElement: root,
      getElementById: () => themeBtn,
      querySelector: selector => selector.startsWith('meta') ? themeMeta : null,
    },
    localStorage: {
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    },
    navigator: {},
    location: { protocol: 'file:' },
    window: windowObject,
  };

  vm.runInNewContext(source, context, { filename: 'theme.js' });
  return { root, themeBtn, listeners, stored };
}

test('saved dark theme activates the dark CSS selector', () => {
  const { root, themeBtn } = runPageScript('dark');

  assert.equal(root.getAttribute('data-theme'), 'dark');
  assert.equal(themeBtn.textContent, 'Светлая тема');
});

test('Original is the default even on light systems, toggling is persistent', () => {
  const { root, themeBtn, listeners, stored } = runPageScript(null);
  assert.equal(root.getAttribute('data-theme'), 'dark');
  listeners.get('click')();
  assert.equal(root.getAttribute('data-theme'), 'light');
  assert.equal(themeBtn.textContent, 'Тема Original');
  assert.equal(stored.get('vor_theme'), 'light');
  assert.equal(runPageScript('light').root.getAttribute('data-theme'), 'light');
  listeners.get('click')();
  assert.equal(root.getAttribute('data-theme'), 'dark');
  assert.equal(stored.get('vor_theme'), 'dark');
});
