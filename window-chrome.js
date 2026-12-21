// The window's own title bar. Windows and Linux draw the minimise/maximise/close buttons over the app's header (the
// "title bar overlay"). On macOS the traffic lights sit at the left, so there is no overlay and the app's header
// leaves room for them (the renderer reads data-platform="darwin").
function chromeOptions(colors, platform = process.platform) {
  if (platform === 'darwin') return { titleBarStyle: 'hidden', trafficLightPosition: { x: 16, y: 15 } };
  return { titleBarStyle: 'hidden', titleBarOverlay: colors };
}

// Keeps the native buttons in step with the theme. Only the overlay exists to be recoloured.
function recolorChrome(win, colors, platform = process.platform) {
  if (platform === 'darwin') return false;
  if (win && !win.isDestroyed() && typeof win.setTitleBarOverlay === 'function') { win.setTitleBarOverlay(colors); return true; }
  return false;
}

module.exports = { chromeOptions, recolorChrome };
