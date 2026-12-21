const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database');
const { createStore } = require('../store');
const { importProjectsFromThinker } = require('../thinkertex-import');

function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tt-import-')); }

test('ThinkerTex picks up the project list from Thinker once, and only for folders that still exist', () => {
  const appData = temp();
  const projectDir = path.join(appData, 'paper');
  fs.mkdirSync(projectDir);
  const thinkerDir = path.join(appData, 'Thinker');
  const old = createStore(openDatabase(thinkerDir));
  const kept = old.db.prepare("SELECT 1");
  assert.ok(kept);
  old.db.prepare(`INSERT INTO projects (id, kind, name, root_path, managed, main_file, engine, created_at, updated_at) VALUES ('p1','latex','Paper',?,0,'main.tex','tectonic',1,1)`).run(projectDir);
  old.db.prepare(`INSERT INTO projects (id, kind, name, root_path, managed, main_file, engine, created_at, updated_at) VALUES ('p2','latex','Gone',?,0,'main.tex','tectonic',1,1)`).run(path.join(appData, 'missing'));
  old.db.close();

  const mine = createStore(openDatabase(path.join(appData, 'ThinkerTex')));
  const first = importProjectsFromThinker(mine, appData);
  assert.equal(first.count, 1);
  assert.deepEqual(mine.db.prepare('SELECT name FROM projects').all().map((r) => r.name), ['Paper']);

  const second = importProjectsFromThinker(mine, appData);
  assert.equal(second.skipped, true);
  assert.equal(mine.db.prepare('SELECT COUNT(*) AS n FROM projects').get().n, 1);
});

test('no Thinker data folder means nothing is imported and nothing throws', () => {
  const appData = temp();
  const mine = createStore(openDatabase(path.join(appData, 'ThinkerTex')));
  assert.deepEqual(importProjectsFromThinker(mine, appData), { skipped: true, count: 0 });
});
