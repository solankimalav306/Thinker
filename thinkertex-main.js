// ThinkerTex: the LaTeX studio as its own app. It shares code with Thinker (database, key store, AI call, the PDF
// viewer) but has its own window, its own data folder and its own installer.
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { tectonicName } = require('./platform-paths');
const { installAppMenu } = require('./app-menu');
const { chromeOptions, recolorChrome } = require('./window-chrome');

// A separate data folder, so the two apps never fight over the same files. This must come before anything reads it.
app.setName('ThinkerTex');
const appData = app.getPath('appData');
// THINKERTEX_USER_DATA lets a test copy run with its own data (and alongside the real app); normal use never sets it.
const dataOverride = process.env.THINKERTEX_USER_DATA;
app.setPath('userData', dataOverride && path.isAbsolute(dataOverride) ? dataOverride : path.join(appData, 'ThinkerTex'));
const sessionDataPath = path.join(app.getPath('userData'), 'session-data');
app.setPath('sessionData', sessionDataPath);
app.commandLine.appendSwitch('disk-cache-dir', path.join(sessionDataPath, 'disk-cache'));

const { initStorage, migrateProfileSecrets, getItemSync, setItemSync, removeItemSync, getItemDirect } = require('./app-storage');
const { openDatabase } = require('./database');
const { createStore } = require('./store');
const { createWorkspaces } = require('./workspaces');
const { registerTexIpc } = require('./tex-service');
const { handleLLMGenerate } = require('./llm-handler');
const { isAllowedExternalUrl } = require('./external-links');
const { importProjectsFromThinker } = require('./thinkertex-import');

const PROTOCOL = 'thinkertex';
let store = null;
let workspaces = null;
const spaces = () => (workspaces ||= createWorkspaces(store));
let mainWindow = null;

const TITLEBAR_THEMES = {
  light: { color: '#f4f1e9', symbolColor: '#1c1b2e', height: 44 },
  dark: { color: '#121120', symbolColor: '#f3f0e6', height: 44 }
};

function createWindow() {
  const theme = getItemDirect('smartpdf.theme') === 'light' ? 'light' : 'dark';
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 620,
    icon: path.join(__dirname, 'renderer/assets/brand/thinkertex-icon-256.png'),
    backgroundColor: TITLEBAR_THEMES[theme].color,
    ...chromeOptions(TITLEBAR_THEMES[theme]),
    webPreferences: {
      preload: path.join(__dirname, 'thinkertex-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow = win;
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  // links open in the browser, never inside this window
  win.webContents.setWindowOpenHandler(({ url }) => { if (isAllowedExternalUrl(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (event, url) => { if (!url.startsWith('file:')) event.preventDefault(); });
  win.loadFile('renderer/thinkertex.html');
  return win;
}

// thinkertex://open, thinkertex://new (the links Thinker uses). They only bring this window forward.
function handleLink(url) {
  if (!String(url || '').toLowerCase().startsWith(`${PROTOCOL}:`)) return;
  const win = mainWindow;
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  const action = /^thinkertex:\/*([a-z]+)/i.exec(url)?.[1]?.toLowerCase();
  if (action === 'new') win.webContents.send('link', { action: 'new' });
}

const linkFrom = (argv) => argv.find((a) => String(a).toLowerCase().startsWith(`${PROTOCOL}:`));

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  let startupLink = linkFrom(process.argv);
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) handleLink(linkFrom(argv));
    else createWindow();
  });
  app.on('open-url', (event, url) => { event.preventDefault(); handleLink(url); });
  // macOS keeps the app running with no window; clicking the Dock icon brings one back
  app.on('activate', () => { if (app.isReady() && !mainWindow) createWindow(); });

  app.whenReady().then(() => {
    installAppMenu({ Menu, isPackaged: app.isPackaged });
    if (process.defaultApp) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1] || '')]);
    else app.setAsDefaultProtocolClient(PROTOCOL);

    store = createStore(openDatabase(app.getPath('userData')));
    initStorage(store);
    migrateProfileSecrets();
    const imported = importProjectsFromThinker(store, appData);
    if (imported.count) console.log(`[thinkertex] picked up ${imported.count} project(s) from Thinker`);

    registerIpc();
    createWindow();
    if (startupLink) { const link = startupLink; startupLink = null; mainWindow.webContents.once('did-finish-load', () => handleLink(link)); }
  });
}

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.on('storage:getItem', getItemSync);
ipcMain.on('storage:setItem', setItemSync);
ipcMain.on('storage:removeItem', removeItemSync);

function registerIpc() {
  ipcMain.handle('llm:generate', handleLLMGenerate);
  ipcMain.handle('app:getVersion', () => app.getVersion());
  ipcMain.handle('shell:openExternal', async (_event, url) => {
    if (!isAllowedExternalUrl(url)) return false;
    await shell.openExternal(String(url));
    return true;
  });
  ipcMain.handle('shell:openDocumentLink', async (_event, url) => {
    if (!isAllowedExternalUrl(url)) return false;
    await shell.openExternal(String(url));
    return true;
  });
  const HEX = /^#[0-9a-f]{6}$/i;
  ipcMain.handle('theme:set', (event, theme, custom) => {
    const base = TITLEBAR_THEMES[theme === 'light' ? 'light' : 'dark'];
    // a custom colour theme brings its own title bar colours; anything that is not a plain #rrggbb is ignored
    const colors = custom && HEX.test(custom.color) && HEX.test(custom.symbolColor) ? { ...base, color: custom.color, symbolColor: custom.symbolColor } : base;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) {
      recolorChrome(win, colors);
      win.setBackgroundColor(colors.color);
    }
    return true;
  });

  const SETTING_KEY = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/;
  const SETTING_SCOPES = new Set(['app', 'workspace', 'document']);
  ipcMain.handle('settings:getAll', () => store.getSettings());
  ipcMain.handle('settings:set', (_event, key, scope, scopeId, value) => {
    if (!SETTING_KEY.test(String(key)) || !SETTING_SCOPES.has(scope)) return false;
    store.setSetting(key, scope, String(scopeId || ''), value);
    return true;
  });
  ipcMain.handle('settings:reset', (_event, key, scope, scopeId) => {
    if (!SETTING_KEY.test(String(key)) || !SETTING_SCOPES.has(scope)) return false;
    store.resetSetting(key, scope, String(scopeId || ''));
    return true;
  });
  ipcMain.handle('tokens:append', (_event, entry) => { try { store.appendUsage(entry); return { ok: true }; } catch (error) { return { ok: false, error: error.message }; } });
  ipcMain.handle('tokens:getHistory', () => { try { return store.readUsage(); } catch { return []; } });

  // ThinkerTex has no Thinkspaces of its own; these keep the studio's "put it in a Thinkspace" row empty.
  ipcMain.handle('ws:list', () => []);
  ipcMain.handle('ws:get', () => null);

  // the engine ships next to the app when packaged, and in vendor/ while developing
  const engineFile = tectonicName(process.platform);
  const enginePath = app.isPackaged ? path.join(process.resourcesPath, 'tectonic', engineFile) : path.join(__dirname, 'vendor', 'tectonic', engineFile);
  // a copy that lost its "executable" flag on the way (a zip, a download) is fixed here; harmless where it does not apply
  if (process.platform !== 'win32') { try { fs.chmodSync(enginePath, 0o755); } catch { /* read-only or missing: the engine check will say so */ } }
  registerTexIpc({
    ipcMain, dialog, shell, BrowserWindow, app, spaces,
    enginePath
  });
}
