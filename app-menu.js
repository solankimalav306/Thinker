// The application menu.
// Windows and Linux: a packaged app has no menu at all (it would be a way into DevTools).
// macOS: an app with no menu cannot copy, paste, select all or quit from the keyboard, because Electron routes those
// shortcuts through the menu. So it gets a small standard one. The Window menu deliberately has no "Close" (Cmd+W),
// because ThinkerTex uses Cmd+W to close a tab.
function installAppMenu({ Menu, isPackaged, platform = process.platform }) {
  if (platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'togglefullscreen' }] },
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }] }
    ]));
    return 'mac';
  }
  if (isPackaged) { Menu.setApplicationMenu(null); return 'none'; }
  return 'default';
}

module.exports = { installAppMenu };
