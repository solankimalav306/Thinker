const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { extractZip, safeName } = require('../tex-zip');
const { makeZip } = require('./helpers/make-zip');
const { parseOverleafLink } = require('../tex-overleaf');

function scratch() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tex-zip-test-'));
}

function unpack(files, options) {
  const dir = scratch();
  const zip = path.join(dir, 'in.zip');
  fs.writeFileSync(zip, makeZip(files, options));
  const out = path.join(dir, 'out');
  return { dir, out, run: () => extractZip(zip, out) };
}

test('unpacks nested files, compressed or stored', () => {
  for (const method of [8, 0]) {
    const { out, run } = unpack([['main.tex', '\\documentclass{article}'], ['figs/a.txt', 'hello'], ['refs/deep/b.bib', '@book{x}']], { method });
    const result = run();
    assert.equal(result.files, 3);
    assert.equal(fs.readFileSync(path.join(out, 'main.tex'), 'utf8'), '\\documentclass{article}');
    assert.equal(fs.readFileSync(path.join(out, 'refs', 'deep', 'b.bib'), 'utf8'), '@book{x}');
  }
});

test('never writes outside the folder: ../, absolute and drive-letter names are skipped', () => {
  const { dir, out, run } = unpack([['main.tex', 'ok'], ['../evil.txt', 'x'], ['/abs.txt', 'x'], ['C:/win.txt', 'x'], ['a/../../up.txt', 'x'], ['a\\..\\..\\up2.txt', 'x']]);
  const result = run();
  assert.equal(result.files, 1);
  assert.equal(result.skipped, 5);
  assert.equal(fs.existsSync(path.join(dir, 'evil.txt')), false);
  assert.equal(fs.existsSync(path.join(dir, 'up.txt')), false);
  assert.deepEqual(fs.readdirSync(out), ['main.tex']);
});

test('a single wrapping folder is stripped; mac junk is ignored', () => {
  const { out, run } = unpack([['paper/main.tex', 'x'], ['paper/sec/a.tex', 'y'], ['__MACOSX/paper/._main.tex', 'junk'], ['paper/.DS_Store', 'junk']]);
  const result = run();
  assert.equal(result.files, 2);
  assert.ok(fs.existsSync(path.join(out, 'main.tex')));
  assert.ok(fs.existsSync(path.join(out, 'sec', 'a.tex')));
});

test('refuses a password-protected zip, a non-zip, and an empty zip', () => {
  assert.throws(() => unpack([['main.tex', 'x']], { encrypt: true }).run(), /password/);
  const dir = scratch();
  fs.writeFileSync(path.join(dir, 'x.zip'), 'this is not a zip at all, just some text');
  assert.throws(() => extractZip(path.join(dir, 'x.zip'), path.join(dir, 'o')), /not a zip/);
  assert.throws(() => unpack([]).run(), /no files/);
});

test('a file that inflates to more than it says is refused (zip bomb guard)', () => {
  assert.throws(() => unpack([['main.tex', 'a'.repeat(5000)]], { lieAboutSize: true }).run(), /damaged/);
});

test('a damaged file fails its checksum instead of producing broken output', () => {
  const dir = scratch();
  const zip = makeZip([['main.tex', 'hello world hello world']], { method: 0 });
  const at = zip.indexOf('hello world');
  zip[at] = 'J'.charCodeAt(0); // flip one byte of the stored content
  fs.writeFileSync(path.join(dir, 'in.zip'), zip);
  assert.throws(() => extractZip(path.join(dir, 'in.zip'), path.join(dir, 'out')), /did not unpack correctly/);
});

test('safeName', () => {
  assert.equal(safeName('a/b.tex'), 'a/b.tex');
  assert.equal(safeName('a//./b.tex'), 'a/b.tex');
  assert.equal(safeName('../x'), null);
  assert.equal(safeName('con:x'), null);
  assert.equal(safeName('bad|name.tex'), null);
});

test('Overleaf links: projects and read-only shares are understood', () => {
  const id = 'a'.repeat(24);
  const project = parseOverleafLink(`https://www.overleaf.com/project/${id}?x=1`);
  assert.equal(project.kind, 'project');
  assert.equal(project.downloadUrl, `https://www.overleaf.com/project/${id}/download/zip`);
  assert.equal(parseOverleafLink(`https://overleaf.com/project/${id}/`).kind, 'project');
  assert.equal(parseOverleafLink('https://www.overleaf.com/read/abcdefghijkl').kind, 'read');
  assert.equal(parseOverleafLink('https://www.overleaf.com/abcdefghijkl').kind, 'read');
});

test('Overleaf links: other hosts, http, and nonsense are refused', () => {
  const id = 'b'.repeat(24);
  assert.throws(() => parseOverleafLink(`http://www.overleaf.com/project/${id}`), /https/);
  assert.throws(() => parseOverleafLink(`https://evil.example/project/${id}`), /not an Overleaf link/);
  assert.throws(() => parseOverleafLink(`https://overleaf.com.evil.example/project/${id}`), /not an Overleaf link/);
  assert.throws(() => parseOverleafLink('https://www.overleaf.com/learn/latex'), /does not point/);
  assert.throws(() => parseOverleafLink('not a link'), /not a web address/);
  assert.throws(() => parseOverleafLink(''), /not a web address/);
});
