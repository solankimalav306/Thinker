// The zip import handler end to end: pick a zip, get a registered project; bad zips leave nothing behind.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { registerTexIpc } = require('../tex-service');
const { makeZip } = require('./helpers/make-zip');

function setup() {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'tex-import-test-'));
  const handlers = new Map();
  const registered = [];
  let pick = null;
  registerTexIpc({
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    dialog: { showOpenDialog: async () => (pick ? { canceled: false, filePaths: [pick] } : { canceled: true, filePaths: [] }) },
    shell: {},
    BrowserWindow: { fromWebContents: () => null },
    app: { getPath: () => userData },
    spaces: () => ({
      registerProject: (fields) => { const p = { id: `p${registered.length + 1}`, ...fields }; registered.push(p); return p; },
      getProject: (id) => registered.find((p) => p.id === id),
      listProjects: () => registered, updateProject: () => ({}), forgetProject: () => true, workspacesForProject: () => []
    }),
    enginePath: null
  });
  const call = (channel, ...args) => handlers.get(channel)({ sender: {} }, ...args);
  const zipOf = (name, files, options) => { const file = path.join(userData, name); fs.writeFileSync(file, makeZip(files, options)); return file; };
  return { userData, registered, call, setPick: (p) => { pick = p; }, zipOf };
}

test('importing a zip makes a registered project with its files and finds the main file', async () => {
  const t = setup();
  t.setPick(t.zipOf('My Thesis.zip', [['main.tex', '\\documentclass{article}\\begin{document}Hi\\end{document}'], ['chapters/one.tex', 'One'], ['refs.bib', '@book{a}']]));
  const result = await t.call('tex:importZip');
  assert.equal(result.ok, true);
  assert.equal(result.value.name, 'My Thesis');
  assert.equal(result.value.mainFile, 'main.tex');
  assert.ok(result.value.rootPath.startsWith(path.join(t.userData, 'ThinkerTex', 'projects')));
  assert.equal(fs.readFileSync(path.join(result.value.rootPath, 'chapters', 'one.tex'), 'utf8'), 'One');
});

test('importing the same zip twice makes two projects, not an overwrite', async () => {
  const t = setup();
  t.setPick(t.zipOf('paper.zip', [['main.tex', '\\begin{document}x\\end{document}']]));
  const a = await t.call('tex:importZip');
  const b = await t.call('tex:importZip');
  assert.notEqual(a.value.rootPath, b.value.rootPath);
  assert.equal(b.value.name, 'paper (2)');
  assert.equal(t.registered.length, 2);
});

test('a zip with no .tex file is refused and leaves no folder behind', async () => {
  const t = setup();
  t.setPick(t.zipOf('photos.zip', [['a.png', 'x'], ['b.png', 'y']]));
  const result = await t.call('tex:importZip');
  assert.equal(result.ok, false);
  assert.match(result.error, /no \.tex file/);
  assert.equal(t.registered.length, 0);
  const root = path.join(t.userData, 'ThinkerTex', 'projects');
  assert.deepEqual(fs.existsSync(root) ? fs.readdirSync(root) : [], []);
});

test('a damaged zip is reported and leaves nothing behind; cancelling imports nothing', async () => {
  const t = setup();
  const bad = path.join(t.userData, 'bad.zip');
  fs.writeFileSync(bad, 'definitely not a zip');
  t.setPick(bad);
  const result = await t.call('tex:importZip');
  assert.equal(result.ok, false);
  assert.match(result.error, /not a zip/);
  t.setPick(null);
  const cancelled = await t.call('tex:importZip');
  assert.deepEqual(cancelled, { ok: true, value: null });
  assert.equal(t.registered.length, 0);
});

test('Overleaf import refuses a link that is not Overleaf before opening anything', async () => {
  const t = setup();
  const result = await t.call('tex:importOverleaf', 'https://evil.example/project/' + 'a'.repeat(24));
  assert.equal(result.ok, false);
  assert.match(result.error, /not an Overleaf link/);
});
