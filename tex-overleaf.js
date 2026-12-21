// Bring an Overleaf project in as its own local copy.
// The person pastes a link. A small window opens on Overleaf itself, where they sign in (this app never sees the
// password), and the project's "source" zip is saved from there. That zip is then unpacked into a new project.
// The window keeps its own sign-in, separate from everything else; "Sign out of Overleaf" in Settings clears it.
const fs = require('fs');
const os = require('os');
const path = require('path');

const PARTITION = 'persist:thinkertex-overleaf';
const WAIT_MS = 10 * 60 * 1000;

// Accepts https links on overleaf.com (or a subdomain) that point at a project or a read-only share.
function parseOverleafLink(raw) {
  let url;
  try { url = new URL(String(raw || '').trim()); } catch { throw new Error('That is not a web address. Paste the link of your Overleaf project.'); }
  if (url.protocol !== 'https:') throw new Error('Only https links are accepted.');
  const host = url.hostname.toLowerCase();
  if (host !== 'overleaf.com' && !host.endsWith('.overleaf.com')) throw new Error('That is not an Overleaf link. It should start with https://www.overleaf.com/project/…');
  const project = url.pathname.match(/^\/project\/([0-9a-f]{24})(?:\/|$)/i);
  if (project) return { kind: 'project', id: project[1].toLowerCase(), host, url: `https://${host}/project/${project[1].toLowerCase()}`, downloadUrl: `https://${host}/project/${project[1].toLowerCase()}/download/zip` };
  const read = url.pathname.match(/^\/read\/([a-z0-9]+)\/?$/i) || url.pathname.match(/^\/([a-z]{12})\/?$/);
  if (read) return { kind: 'read', id: read[1], host, url: `https://${host}${url.pathname}`, downloadUrl: null };
  throw new Error('That link does not point at an Overleaf project. Open the project in Overleaf and copy the address from the top of the window.');
}

// Opens the sign-in window and resolves with { zipPath, filename } once the source zip has been saved,
// or null if the window was closed first.
function downloadFromOverleaf(link, { BrowserWindow, session, parent }) {
  const target = parseOverleafLink(link);
  const ses = session.fromPartition(PARTITION);
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thinkertex-overleaf-'));

  return new Promise((resolve, reject) => {
    let settled = false;
    let attempts = 0;
    let lastAttempt = 0;
    const win = new BrowserWindow({
      width: 1040, height: 780, parent: parent || undefined, autoHideMenuBar: true,
      title: target.kind === 'project' ? 'Overleaf: sign in, then the download starts by itself' : 'Overleaf: use Menu, then Download, then Source',
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true }
    });
    const timer = setTimeout(() => finish(new Error('Overleaf took too long. Try again.')), WAIT_MS);

    const onDownload = (event, item) => {
      if (settled) return;
      const filename = item.getFilename() || 'overleaf-project.zip';
      if (!/\.zip$/i.test(filename) && !/zip/i.test(item.getMimeType() || '')) { event.preventDefault(); return; }
      const zipPath = path.join(tmp, 'project.zip');
      item.setSavePath(zipPath);
      item.once('done', (_e, state) => {
        if (state === 'completed') finish(null, { zipPath, filename: filename.replace(/\.zip$/i, '') });
        else if (state !== 'cancelled') finish(new Error('The download from Overleaf did not finish.'));
      });
    };
    ses.on('will-download', onDownload);

    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ses.removeListener('will-download', onDownload);
      try { if (!win.isDestroyed()) win.close(); } catch { /* already closed */ }
      if (error) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp folder */ } reject(error); }
      else if (value) resolve(value);
      else { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp folder */ } resolve(null); }
    }

    win.on('closed', () => finish(null, null));
    const wc = win.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (event, to) => { if (!/^https:/i.test(to)) event.preventDefault(); });

    const askForZip = () => {
      if (target.kind !== 'project' || attempts >= 4 || Date.now() - lastAttempt < 2500) return;
      attempts++;
      lastAttempt = Date.now();
      wc.loadURL(target.downloadUrl).catch(() => { /* a download aborts the page load; that is the success case */ });
    };
    // after signing in, Overleaf lands on the dashboard or the editor; that is the moment to ask for the zip again
    const onNav = (_e, to) => {
      try { if (/^\/project(\/|$)/.test(new URL(to).pathname) && !/\/download\//.test(to)) askForZip(); } catch { /* not a URL we care about */ }
    };
    wc.on('did-navigate', onNav);
    wc.on('did-navigate-in-page', onNav);

    lastAttempt = Date.now();
    attempts = target.kind === 'project' ? 1 : 0;
    wc.loadURL(target.kind === 'project' ? target.downloadUrl : target.url).catch(() => { /* ERR_ABORTED on a download */ });
  });
}

function signOutOfOverleaf(session) {
  return session.fromPartition(PARTITION).clearStorageData();
}

module.exports = { parseOverleafLink, downloadFromOverleaf, signOutOfOverleaf, PARTITION };
