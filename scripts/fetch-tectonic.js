// Puts the LaTeX engine (tectonic) for this computer into vendor/tectonic/, ready for ThinkerTex's installer.
//
// The Windows engine was placed there by hand; this script is what the macOS build uses. It downloads one pinned
// release from the project's official GitHub page over HTTPS and refuses a file whose SHA-256 does not match the digest
// GitHub published for that release, so a swapped or damaged download stops the build instead of shipping.
//
//   node scripts/fetch-tectonic.js            -> picks the right file for this Mac (Apple Silicon or Intel)
//   TECTONIC_TARGET=darwin-x64 node scripts/fetch-tectonic.js    -> for the other chip
//
// Nothing is downloaded if the engine is already there. Remove vendor/tectonic/tectonic to fetch it again.
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const VERSION = '0.17.0';
const BASE = `https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${VERSION}`;
const FILES = {
  'darwin-arm64': { name: `tectonic-${VERSION}-aarch64-apple-darwin.tar.gz`, sha256: 'a3f1cac7c5678f01661a92212f58480ae3b0634115d880dbc59e2953ded45667' },
  'darwin-x64': { name: `tectonic-${VERSION}-x86_64-apple-darwin.tar.gz`, sha256: '7c90ef5b6ddb1eb1937e4337add5237b79338e4b9676459fa91187d24d6cdf80' }
};

const target = process.env.TECTONIC_TARGET || `${process.platform}-${process.arch}`;
const entry = FILES[target];
const outDir = path.join(__dirname, '..', 'vendor', 'tectonic');
const binary = path.join(outDir, 'tectonic');

function fail(message) { console.error(`fetch-tectonic: ${message}`); process.exit(1); }

function download(url, file, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('too many redirects'));
    https.get(url, { headers: { 'User-Agent': 'thinker-build' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), file, redirects + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      const out = fs.createWriteStream(file);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

(async () => {
  if (!entry) fail(`no pinned engine for "${target}". This script covers macOS (${Object.keys(FILES).join(', ')}).`);
  if (fs.existsSync(binary)) { console.log(`fetch-tectonic: ${binary} is already there, nothing to do.`); return; }

  fs.mkdirSync(outDir, { recursive: true });
  const archive = path.join(outDir, entry.name);
  console.log(`fetch-tectonic: downloading ${entry.name} (about 21 MB) from the official release…`);
  await download(`${BASE}/${entry.name}`, archive);

  const digest = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  if (digest !== entry.sha256) {
    fs.rmSync(archive, { force: true });
    fail(`the download does not match the published SHA-256 (got ${digest}). Nothing was installed.`);
  }

  const untar = spawnSync('tar', ['-xzf', archive, '-C', outDir, 'tectonic'], { stdio: 'inherit' });
  fs.rmSync(archive, { force: true });
  if (untar.status !== 0 || !fs.existsSync(binary)) fail('could not unpack the archive (is `tar` available?).');
  fs.chmodSync(binary, 0o755);
  console.log(`fetch-tectonic: engine ${VERSION} ready at ${binary}`);
})().catch((error) => fail(error.message));
