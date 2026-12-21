const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMenu } = require('../app-menu');
const { chromeOptions, recolorChrome } = require('../window-chrome');

function fakeMenu() {
  const calls = { built: null, set: 'unset' };
  return {
    calls,
    buildFromTemplate: (template) => { calls.built = template; return { template }; },
    setApplicationMenu: (menu) => { calls.set = menu; }
  };
}

test('on a Mac the app gets a menu with Edit (so copy and paste work) and no Cmd+W "Close"', () => {
  const Menu = fakeMenu();
  assert.equal(installAppMenu({ Menu, isPackaged: true, platform: 'darwin' }), 'mac');
  const roles = Menu.calls.built.map((item) => item.role || item.label);
  assert.deepEqual(roles, ['appMenu', 'editMenu', 'View', 'Window']);
  const windowItems = Menu.calls.built.find((item) => item.label === 'Window').submenu.map((i) => i.role || i.type);
  assert.ok(!windowItems.includes('close'), 'Cmd+W stays free for closing a tab');
  assert.ok(Menu.calls.built.every((item) => item.label !== 'Developer'));
  assert.notEqual(Menu.calls.set, null);
});

test('on Windows and Linux a packaged app has no menu, and a development run keeps the default', () => {
  const packaged = fakeMenu();
  assert.equal(installAppMenu({ Menu: packaged, isPackaged: true, platform: 'win32' }), 'none');
  assert.equal(packaged.calls.set, null);
  const dev = fakeMenu();
  assert.equal(installAppMenu({ Menu: dev, isPackaged: false, platform: 'win32' }), 'default');
  assert.equal(dev.calls.set, 'unset');
  assert.equal(installAppMenu({ Menu: fakeMenu(), isPackaged: true, platform: 'linux' }), 'none');
});

test('the window title bar: an overlay on Windows, traffic lights on a Mac', () => {
  const colors = { color: '#121120', symbolColor: '#f3f0e6' };
  assert.deepEqual(chromeOptions(colors, 'win32'), { titleBarStyle: 'hidden', titleBarOverlay: colors });
  const mac = chromeOptions(colors, 'darwin');
  assert.equal(mac.titleBarStyle, 'hidden');
  assert.deepEqual(mac.trafficLightPosition, { x: 16, y: 15 });
  assert.equal(mac.titleBarOverlay, undefined);
});

test('recolouring the window buttons only happens where there is an overlay', () => {
  let applied = null;
  const win = { isDestroyed: () => false, setTitleBarOverlay: (c) => { applied = c; } };
  const colors = { color: '#fff', symbolColor: '#000' };
  assert.equal(recolorChrome(win, colors, 'darwin'), false);
  assert.equal(applied, null);
  assert.equal(recolorChrome(win, colors, 'win32'), true);
  assert.deepEqual(applied, colors);
  assert.equal(recolorChrome({ isDestroyed: () => true }, colors, 'win32'), false);
  assert.equal(recolorChrome(null, colors, 'win32'), false);
});
