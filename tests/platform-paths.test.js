const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { exeName, backendCandidates, venvPython, tectonicName, fileUrlToPath } = require('../platform-paths');

const where = { resourcesPath: path.join('R', 'Resources'), appPath: path.join('R', 'app.asar'), exeDir: path.join('R', 'MacOS') };

test('the packaged backend is backend.exe on Windows and plain "backend" on a Mac', () => {
  assert.equal(exeName('win32', 'backend'), 'backend.exe');
  assert.equal(exeName('darwin', 'backend'), 'backend');
  assert.equal(exeName('linux', 'tectonic'), 'tectonic');
  const win = backendCandidates('win32', where);
  const mac = backendCandidates('darwin', where);
  assert.equal(win.length, 5);
  assert.ok(win.every((p) => p.endsWith('backend.exe')));
  assert.ok(mac.every((p) => path.basename(p) === 'backend'));
  // the one-dir bundle in the app's resources is looked at first on both
  assert.equal(path.basename(path.dirname(mac[0])), 'backend');
  assert.equal(path.basename(path.dirname(win[0])), 'backend');
});

test('the development Python and the LaTeX engine names follow the platform', () => {
  assert.equal(venvPython('win32', 'root'), path.join('root', 'venv', 'Scripts', 'python.exe'));
  assert.equal(venvPython('darwin', 'root'), path.join('root', 'venv', 'bin', 'python'));
  assert.equal(tectonicName('win32'), 'tectonic.exe');
  assert.equal(tectonicName('darwin'), 'tectonic');
});

test('file links become real paths for each system', () => {
  assert.equal(fileUrlToPath('file:///C:/Users/me/My%20Doc.pdf', 'win32'), 'C:\\Users\\me\\My Doc.pdf');
  assert.equal(fileUrlToPath('file:///Users/me/My%20Doc.pdf', 'darwin'), '/Users/me/My Doc.pdf');
  assert.equal(fileUrlToPath('file:///home/me/a.pdf', 'linux'), '/home/me/a.pdf');
  assert.equal(fileUrlToPath('file://server/share/a.pdf', 'win32'), 'server/share/a.pdf');
  assert.equal(fileUrlToPath('C:\\plain\\path.pdf', 'win32'), 'C:\\plain\\path.pdf');
  assert.equal(fileUrlToPath('/plain/path.pdf', 'darwin'), '/plain/path.pdf');
  assert.equal(fileUrlToPath('', 'darwin'), '');
  assert.equal(fileUrlToPath(null, 'darwin'), null);
});
