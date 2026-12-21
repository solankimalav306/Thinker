// Everything that differs between Windows and macOS/Linux when finding files, in one small place that can be tested.
// (The two apps' main processes call these; nothing here touches the disk.)
const path = require('path');

const exeName = (platform, base) => (platform === 'win32' ? `${base}.exe` : base);

// Where the packaged backend may be, best guess first. On Windows it is backend.exe; elsewhere just `backend`.
function backendCandidates(platform, { resourcesPath, appPath, exeDir }) {
  const name = exeName(platform, 'backend');
  return [
    path.join(resourcesPath, 'backend', name),
    path.join(appPath, 'backend-bundle', name),
    path.join(exeDir, name),
    path.join(resourcesPath, name),
    path.join(appPath, '..', name)
  ];
}

// The development Python (the project's own virtual environment).
function venvPython(platform, root) {
  return platform === 'win32' ? path.join(root, 'venv', 'Scripts', 'python.exe') : path.join(root, 'venv', 'bin', 'python');
}

// The LaTeX engine's file name.
const tectonicName = (platform) => exeName(platform, 'tectonic');

// file:///C:/a/b.pdf -> C:\a\b.pdf on Windows;  file:///Users/a/b.pdf -> /Users/a/b.pdf elsewhere.
function fileUrlToPath(url, platform) {
  if (!url) return url;
  if (url.startsWith('file:///')) {
    const rest = decodeURIComponent(url.slice(platform === 'win32' ? 8 : 7));
    return platform === 'win32' ? rest.replace(/\//g, '\\') : rest;
  }
  if (url.startsWith('file://')) return decodeURIComponent(url.slice(7));
  return url;
}

module.exports = { exeName, backendCandidates, venvPython, tectonicName, fileUrlToPath };
