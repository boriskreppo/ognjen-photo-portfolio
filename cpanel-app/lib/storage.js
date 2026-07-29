// ── Storage adapter — local disk only ──────────────────────────
// This app runs on a cPanel Node.js hosting account (no Vercel),
// so photos + manifest just live on the server's local filesystem.
// manifest.json and uploads/ are gitignored — they're runtime state,
// not repo content, and must survive a `git pull` deploy untouched.
const fs = require('fs/promises');
const path = require('path');

const ROOT = __dirname + '/..';
const UPLOADS_DIR = path.join(ROOT, 'uploads');
const MANIFEST_PATH = path.join(ROOT, 'data', 'manifest.json');

const EMPTY_MANIFEST = {
  yearOrder: [],
  monthOrder: {},
  meta: {},
  data: {},
  hiddenMonths: {},
  highlight: null,
};

async function readManifest() {
  try {
    return JSON.parse(await fs.readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    return { ...EMPTY_MANIFEST };
  }
}

async function writeManifest(manifest) {
  await fs.mkdir(path.dirname(MANIFEST_PATH), { recursive: true });
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
}

// saves an already-processed webp; returns its public URL
async function savePhoto(filename, buffer) {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOADS_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

async function deletePhoto(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  const filename = url.slice('/uploads/'.length);
  // guard against path traversal — filename must not escape UPLOADS_DIR
  const target = path.join(UPLOADS_DIR, filename);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) return;
  await fs.rm(target, { force: true });
}

module.exports = { EMPTY_MANIFEST, readManifest, writeManifest, savePhoto, deletePhoto, UPLOADS_DIR };
