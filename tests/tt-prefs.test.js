const test = require('node:test');
const assert = require('node:assert/strict');

// the preferences live in localStorage and announce changes on window; give them a stand-in
function fakeBrowser() {
  const store = new Map();
  const events = [];
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.window = { dispatchEvent: (e) => { events.push(e.detail); return true; } };
  globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  return { store, events };
}

test('defaults, saving, clamping and the change event', async () => {
  const { events } = fakeBrowser();
  const { getPrefs, setPref } = await import('../renderer/js/tt-prefs.js');
  assert.deepEqual({ ...getPrefs(), view: undefined }, { fontSize: 14, wrap: true, autoCompile: true, restoreTabs: true, theme: null, accent: null, view: undefined });
  setPref('fontSize', 18);
  assert.equal(getPrefs().fontSize, 18);
  assert.equal(setPref('fontSize', 99).fontSize, 22);
  assert.equal(setPref('fontSize', 2).fontSize, 10);
  assert.equal(setPref('fontSize', 'banana').fontSize, 14);
  setPref('wrap', false);
  assert.equal(getPrefs().wrap, false);
  assert.deepEqual(events.slice(0, 2), [{ key: 'fontSize' }, { key: 'fontSize' }]);
});

test('an unknown key is ignored; damaged storage falls back to the defaults', async () => {
  const { store } = fakeBrowser();
  const { getPrefs, setPref, resetPrefs } = await import('../renderer/js/tt-prefs.js');
  setPref('nonsense', 1);
  assert.equal('nonsense' in getPrefs(), false);
  store.set('thinkertex.prefs', '{not json');
  assert.equal(getPrefs().fontSize, 14);
  store.set('thinkertex.prefs', '[1,2]');
  assert.equal(getPrefs().wrap, true);
  setPref('view', { files: true, ask: false, preview: true, extra: 'x' });
  assert.deepEqual(getPrefs().view, { files: true, ask: false, preview: true });
  resetPrefs();
  assert.deepEqual(getPrefs().view, {});
});

test('saved tabs keep the id and name, drop junk, and are capped', async () => {
  const { store } = fakeBrowser();
  const { getSavedTabs, saveTabs } = await import('../renderer/js/tt-prefs.js');
  assert.deepEqual(getSavedTabs(), { items: [], active: null });
  saveTabs([{ id: 'a', title: 'Thesis' }, { id: 'b' }, { title: 'no id' }, 7], 'a');
  assert.deepEqual(getSavedTabs(), { items: [{ id: 'a', title: 'Thesis' }, { id: 'b', title: 'Project' }], active: 'a' });
  saveTabs(Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, title: `P${i}` })), null);
  assert.equal(getSavedTabs().items.length, 12);
  store.set('thinkertex.tabs', 'garbage');
  assert.deepEqual(getSavedTabs(), { items: [], active: null });
});
