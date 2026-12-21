const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Both installers ship an explicit list of files. A module that is imported but not listed crashes the packaged app
// (it happened once: a new Ask AI module was missing from ThinkerTex's installer). This walks the imports from each
// app's entry page and checks every renderer file reached is in that app's list.
const root = path.join(__dirname, '..');
const norm = (p) => p.split(path.sep).join('/');

function listed(patterns) {
  const include = patterns.filter((p) => !p.startsWith('!'));
  const exclude = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  const match = (file, pattern) => {
    if (pattern.endsWith('/**/*') || pattern.endsWith('/**')) return file.startsWith(pattern.replace(/\/\*\*(\/\*)?$/, '/'));
    if (pattern.includes('*')) return new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$').test(file);
    return file === pattern;
  };
  return (file) => include.some((p) => match(file, p)) && !exclude.some((p) => match(file, p));
}

function reached(entryScripts) {
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const full = path.join(root, rel);
    if (!fs.existsSync(full) || !rel.endsWith('.js')) return;
    const text = fs.readFileSync(full, 'utf8');
    for (const m of text.matchAll(/(?:import|from)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) {
      visit(norm(path.normalize(path.join(path.dirname(rel), m[1]))));
    }
  };
  entryScripts.forEach(visit);
  return [...seen];
}

test('every module the ThinkerTex page imports is in its installer list', () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'electron-builder.thinkertex.json'), 'utf8'));
  const isListed = listed(config.files);
  const missing = reached(['renderer/js/thinkertex-app.js']).filter((f) => !isListed(f));
  assert.deepStrictEqual(missing, []);
});

test('every module the Thinker page imports is in its installer list', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const isListed = listed(pkg.build.files);
  const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
  const entries = [...html.matchAll(/<script[^>]+src="(js\/[^"]+)"/g)].map((m) => 'renderer/' + m[1]);
  assert.ok(entries.length > 0, 'found the page scripts');
  const missing = reached(entries).filter((f) => !isListed(f));
  assert.deepStrictEqual(missing, []);
});
