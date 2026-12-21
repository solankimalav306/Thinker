// On its first run, ThinkerTex picks up the list of LaTeX projects Thinker kept, so nothing seems lost.
// Only the list is copied (name, folder, main file). The project folders themselves are not touched,
// and Thinker's own database is opened read-only.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_FILE = 'thinker.db';

function findThinkerDb(appData) {
  const file = path.join(appData, 'Thinker', DB_FILE);
  return fs.existsSync(file) ? file : null;
}

// Returns how many projects were copied. Never throws: a failed import must not stop the app starting.
function importProjectsFromThinker(store, appData) {
  try {
    if (store.getItem('thinkertex.importedFromThinker')) return { skipped: true, count: 0 };
    store.setItem('thinkertex.importedFromThinker', '1');
    const source = findThinkerDb(appData);
    if (!source) return { skipped: true, count: 0 };
    const old = new DatabaseSync(source, { readOnly: true });
    let rows = [];
    try {
      rows = old.prepare('SELECT * FROM projects').all();
    } finally {
      old.close();
    }
    const insert = store.db.prepare(`INSERT OR IGNORE INTO projects
      (id, kind, name, root_path, managed, main_file, engine, created_at, updated_at, last_opened_at, last_built_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    let count = 0;
    for (const r of rows) {
      if (!r.root_path || !fs.existsSync(r.root_path)) continue;
      const result = insert.run(r.id, r.kind || 'latex', r.name, r.root_path, r.managed ? 1 : 0, r.main_file || 'main.tex', r.engine || 'tectonic',
        r.created_at, r.updated_at, r.last_opened_at ?? null, r.last_built_at ?? null);
      count += Number(result.changes) || 0;
    }
    return { skipped: false, count };
  } catch (error) {
    console.error('[thinkertex] could not import projects from Thinker:', error);
    return { skipped: true, count: 0, error: String(error.message || error) };
  }
}

module.exports = { importProjectsFromThinker, findThinkerDb };
