const test = require('node:test');
const assert = require('node:assert/strict');

async function load() {
  globalThis.window = globalThis.window || { electronAPI: {} };
  const themes = await import('../renderer/js/tt-themes.js');
  const base = await import('../renderer/js/theme.js');
  return { ...themes, contrastRatio: base.contrastRatio };
}

test('every theme is well formed: unique id, real hex colours, partners that exist', async () => {
  const { THEMES, themeById, isHex, previewOf } = await load();
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  for (const t of THEMES) {
    assert.ok(['dark', 'light'].includes(t.mode), t.id);
    if (t.pair) assert.ok(themeById(t.pair), `${t.id} pairs with a theme that exists`);
    for (const group of [t.ui, t.syn].filter(Boolean)) for (const [k, v] of Object.entries(group)) assert.ok(isHex(v), `${t.id}.${k} is ${v}`);
    const p = previewOf(t);
    for (const v of Object.values(p)) assert.ok(isHex(v), `${t.id} preview ${v}`);
  }
});

test('the Thinker themes leave the built-in palette alone; the others set every colour', async () => {
  const { themeById, themeVars } = await load();
  assert.deepEqual(themeVars(themeById('thinker-dark')), {});
  assert.deepEqual(themeVars(themeById('thinker-light')), {});
  const dracula = themeVars(themeById('dracula'));
  for (const name of ['--bg', '--surface', '--surface-2', '--sunken', '--border', '--text', '--text-2', '--text-3', '--primary', '--on-primary', '--syn-keyword', '--syn-string', '--syn-number', '--syn-meta', '--syn-comment']) {
    assert.ok(dracula[name], name);
  }
  assert.equal(dracula['--bg'], '#21222c');
});

test('an accent over a Thinker theme changes only the accent; a bad accent is ignored', async () => {
  const { themeById, themeVars } = await load();
  const vars = themeVars(themeById('thinker-dark'), '#2fbf9b');
  assert.ok(vars['--primary'] && vars['--on-primary']);
  assert.equal(vars['--bg'], undefined);
  assert.deepEqual(themeVars(themeById('thinker-dark'), 'javascript:alert(1)'), {});
  assert.equal(themeVars(themeById('dracula'), 'nope')['--primary'] !== undefined, true); // falls back to Dracula's own accent
});

test('text is readable on every theme, and the main button text always is', async () => {
  const { THEMES, themeVars, contrastRatio } = await load();
  for (const t of THEMES.filter((x) => x.ui)) {
    const on = (color) => contrastRatio(color, t.ui.surface);
    assert.ok(on(t.ui.text) >= 4.5, `${t.id}: text ${on(t.ui.text).toFixed(1)}`);
    assert.ok(on(t.ui.text2) >= 4.5, `${t.id}: secondary text ${on(t.ui.text2).toFixed(1)}`);
    for (const key of ['keyword', 'string', 'number', 'meta']) assert.ok(on(t.syn[key]) >= 3.8, `${t.id}: ${key} ${on(t.syn[key]).toFixed(1)}`);
    assert.ok(on(t.syn.comment) >= 3, `${t.id}: comments ${on(t.syn.comment).toFixed(1)}`);
    const v = themeVars(t);
    assert.ok(contrastRatio(v['--primary'], v['--on-primary']) >= 4.5, `${t.id}: button text`);
  }
});

test('dark themes have a dark background and light themes a light one', async () => {
  const { THEMES, contrastRatio } = await load();
  for (const t of THEMES.filter((x) => x.ui)) {
    const darkness = contrastRatio(t.ui.surface, '#000000') < contrastRatio(t.ui.surface, '#ffffff');
    assert.equal(darkness, t.mode === 'dark', t.id);
  }
});

test('the light/dark button goes to the partner, or to the Thinker theme of the other mode', async () => {
  const { themeById, counterpart, resolveTheme } = await load();
  assert.equal(counterpart(themeById('dark-plus')).id, 'light-plus');
  assert.equal(counterpart(themeById('solarized-light')).id, 'solarized-dark');
  assert.equal(counterpart(themeById('dracula')).id, 'thinker-light');
  assert.equal(counterpart(themeById('thinker-light')).id, 'thinker-dark');
  assert.equal(resolveTheme(null, 'light').id, 'thinker-light');
  assert.equal(resolveTheme('does-not-exist', 'dark').id, 'thinker-dark');
});
