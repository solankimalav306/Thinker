// A small, careful zip reader for importing a project (an Overleaf "Download source" zip, or any LaTeX zip).
// It uses only Node's own zlib, so nothing extra has to ship. What it refuses to do matters most:
//  - it never writes outside the folder it was given (names like ../x, absolute paths and drive letters are skipped),
//  - it stops on password-protected zips, zip64 and anything that does not look like a zip,
//  - it caps the number of files and the total size, and checks each file inflates to exactly its stated size,
//  - it checks each file's CRC so a damaged download is reported instead of silently producing broken files.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const LIMITS = { entries: 20000, total: 600 * 1024 * 1024, one: 200 * 1024 * 1024 };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function listEntries(zip) {
  const min = Math.max(0, zip.length - 65557);
  let eocd = -1;
  for (let i = zip.length - 22; i >= min; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('That file is not a zip, or it is damaged.');
  const count = zip.readUInt16LE(eocd + 10);
  const dirSize = zip.readUInt32LE(eocd + 12);
  const dirOffset = zip.readUInt32LE(eocd + 16);
  if (count === 0xffff || dirSize === 0xffffffff || dirOffset === 0xffffffff) throw new Error('This zip is too large to import (it uses the zip64 format).');
  if (count > LIMITS.entries) throw new Error(`This zip has too many files (more than ${LIMITS.entries}).`);
  const entries = [];
  let at = dirOffset;
  for (let i = 0; i < count; i++) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw new Error('The zip is damaged (its file list is unreadable).');
    const flags = zip.readUInt16LE(at + 8);
    const method = zip.readUInt16LE(at + 10);
    const crc = zip.readUInt32LE(at + 16);
    const csize = zip.readUInt32LE(at + 20);
    const usize = zip.readUInt32LE(at + 24);
    const nameLen = zip.readUInt16LE(at + 28);
    const extraLen = zip.readUInt16LE(at + 30);
    const commentLen = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLen);
    entries.push({ name, flags, method, crc, csize, usize, local });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

// Returns the cleaned relative path, or null when the name must not be written.
function safeName(raw) {
  let name = String(raw).replace(/\\/g, '/');
  if (/^[A-Za-z]:/.test(name) || name.startsWith('/')) return null;
  const parts = name.split('/').filter((p) => p !== '' && p !== '.');
  if (!parts.length || parts.includes('..')) return null;
  if (parts.some((p) => /[<>:"|?*\u0000-\u001f]/.test(p) || /[. ]$/.test(p))) return null;
  if (parts[0] === '__MACOSX' || parts[parts.length - 1] === '.DS_Store') return null;
  return parts.join('/');
}

// Unpacks zipPath into destDir (created if needed). Returns { files, skipped, root }.
function extractZip(zipPath, destDir) {
  const zip = fs.readFileSync(zipPath);
  const entries = listEntries(zip);
  const files = [];
  let skipped = 0;
  let total = 0;
  for (const entry of entries) {
    if (entry.name.endsWith('/')) continue; // a folder: made when a file needs it
    const clean = safeName(entry.name);
    if (!clean) { skipped++; continue; }
    if (entry.flags & 1) throw new Error('This zip is password-protected. Remove the password and try again.');
    if (entry.usize > LIMITS.one) throw new Error(`"${clean}" is too large to import.`);
    total += entry.usize;
    if (total > LIMITS.total) throw new Error('This zip is too large to import (over 600 MB unpacked).');
    files.push({ ...entry, clean });
  }
  if (!files.length) throw new Error('That zip has no files in it.');

  // One folder holding everything (as GitHub and some tools make) is stripped, so the project sits at the top.
  const first = files[0].clean.split('/')[0];
  const stripRoot = files.every((f) => f.clean.includes('/') && f.clean.split('/')[0] === first);
  const rootAbs = path.resolve(destDir);
  fs.mkdirSync(rootAbs, { recursive: true });

  for (const entry of files) {
    const relative = stripRoot ? entry.clean.slice(first.length + 1) : entry.clean;
    const target = path.resolve(rootAbs, relative);
    if (target !== rootAbs && !target.startsWith(rootAbs + path.sep)) { skipped++; continue; }
    if (entry.local + 30 > zip.length || zip.readUInt32LE(entry.local) !== 0x04034b50) throw new Error('The zip is damaged (a file header is missing).');
    const start = entry.local + 30 + zip.readUInt16LE(entry.local + 26) + zip.readUInt16LE(entry.local + 28);
    const packed = zip.subarray(start, start + entry.csize);
    if (packed.length !== entry.csize) throw new Error('The zip is damaged (a file is cut short).');
    let data;
    if (entry.method === 0) data = Buffer.from(packed);
    else if (entry.method === 8) {
      try { data = zlib.inflateRawSync(packed, { maxOutputLength: entry.usize + 1 }); } catch { throw new Error(`"${entry.clean}" is damaged inside the zip.`); }
    } else throw new Error(`"${entry.clean}" uses a compression this zip reader does not support.`);
    if (data.length !== entry.usize) throw new Error(`"${entry.clean}" is damaged inside the zip.`);
    if (crc32(data) !== entry.crc) throw new Error(`"${entry.clean}" did not unpack correctly. The zip may be damaged, so download it again.`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  return { files: files.length, skipped, root: rootAbs };
}

module.exports = { extractZip, safeName, crc32, LIMITS };
