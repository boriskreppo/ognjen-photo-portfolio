// One-off maintenance script: finds photo blobs that aren't referenced by
// any year/month in the manifest (i.e. orphaned — left behind by the old
// broken delete filter) and removes them.
//
// Safety layers:
//  1. Cache-busts the manifest fetch so a stale CDN copy can't hide recently
//     saved references.
//  2. Cross-checks against the last 5 manifest backups (the app already
//     keeps these on every save) — a URL referenced in ANY recent backup is
//     treated as active, not just the current manifest.
//  3. Skips any blob uploaded in the last 24h, in case it's sitting in an
//     open admin tab that hasn't been saved yet.
//
// Usage:
//   node scripts/cleanup-orphaned-blobs.js          (dry run — lists only)
//   node scripts/cleanup-orphaned-blobs.js --delete (actually deletes)
//
// Reads BLOB_READ_WRITE_TOKEN from .env.local.

const fs = require('fs');
const path = require('path');
const { list, del } = require('@vercel/blob');

const envLocal = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const tokenMatch = envLocal.match(/BLOB_READ_WRITE_TOKEN="?([^"\n]+)"?/);
const token = tokenMatch && tokenMatch[1];
if (!token) {
  console.error('BLOB_READ_WRITE_TOKEN not found in .env.local');
  process.exit(1);
}

const BLOB_HOST = 'a2fob8troynknwft.public.blob.vercel-storage.com';
const GRACE_PERIOD_MS = 24 * 60 * 60 * 1000; // 24h
const shouldDelete = process.argv.includes('--delete');

function referencedUrls(manifest) {
  const urls = new Set();
  for (const year of Object.keys(manifest.data || {})) {
    for (const month of Object.keys(manifest.data[year] || {})) {
      for (const p of manifest.data[year][month] || []) {
        if (p.url) urls.add(p.url);
      }
    }
  }
  return urls;
}

(async () => {
  // cache-bust so we never read a stale CDN copy of the current manifest
  const res = await fetch(`https://${BLOB_HOST}/manifest.json?_=${Date.now()}`, { cache: 'no-store' });
  const manifest = await res.json();
  const referenced = referencedUrls(manifest);

  // cross-check against the last 5 backups too — a URL that was active
  // moments ago (then removed) shouldn't be treated as safe to delete
  const { blobs: backupBlobs } = await list({ prefix: 'backups/manifest-', token });
  const recentBackups = backupBlobs.sort((a, b) => b.uploadedAt > a.uploadedAt ? 1 : -1).slice(0, 5);
  for (const b of recentBackups) {
    try {
      const r = await fetch(`${b.url}?_=${Date.now()}`, { cache: 'no-store' });
      const m = await r.json();
      referencedUrls(m).forEach(u => referenced.add(u));
    } catch { /* skip unreadable backup */ }
  }
  console.log(`Referenced URLs (current manifest + last ${recentBackups.length} backups): ${referenced.size}`);

  let cursor, all = [];
  do {
    const r = await list({ prefix: 'photos/', token, cursor, limit: 1000 });
    all = all.concat(r.blobs);
    cursor = r.cursor;
  } while (cursor);

  const now = Date.now();
  const candidates = all.filter(b => !referenced.has(b.url));
  const tooRecent = candidates.filter(b => now - new Date(b.uploadedAt).getTime() < GRACE_PERIOD_MS);
  const orphaned = candidates.filter(b => now - new Date(b.uploadedAt).getTime() >= GRACE_PERIOD_MS);
  const totalSize = orphaned.reduce((s, b) => s + b.size, 0);

  console.log(`${all.length} total photo blobs, ${orphaned.length} safely orphaned (${(totalSize / 1024 / 1024).toFixed(2)} MB), ${tooRecent.length} skipped (uploaded <24h ago)`);

  if (tooRecent.length) {
    console.log('\nSkipped (too recent, re-run later if still unreferenced):');
    tooRecent.forEach(b => console.log(' -', b.pathname, b.uploadedAt));
  }

  if (!orphaned.length) return;

  if (!shouldDelete) {
    console.log('\nWould delete:');
    orphaned.forEach(b => console.log(' -', b.pathname, `${(b.size / 1024).toFixed(0)}KB`, b.uploadedAt));
    console.log('\nDry run only — re-run with --delete to actually remove these.');
    return;
  }

  await del(orphaned.map(b => b.url), { token });
  console.log(`Deleted ${orphaned.length} orphaned blobs (${(totalSize / 1024 / 1024).toFixed(2)} MB freed).`);
})();
