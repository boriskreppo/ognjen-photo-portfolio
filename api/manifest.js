// ── Manifest: read (public) / write (admin) — stored in Vercel Blob ──
const { put, list } = require('@vercel/blob');
const { isAuthed } = require('./auth');

const MANIFEST_KEY = 'manifest.json';
// deterministic (addRandomSuffix: false) — fetch it directly instead of
// burning a `list` call (an "advanced operation") on every page load
const BLOB_HOST = `${(process.env.BLOB_STORE_ID || '').replace(/^store_/, '').toLowerCase()}.public.blob.vercel-storage.com`;

const ALL_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december'];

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
    const res = await fetch(`https://${BLOB_HOST}/${MANIFEST_KEY}`, { cache: 'no-store' });
    if (!res.ok) return { ...EMPTY_MANIFEST };
    return await res.json();
  } catch {
    return { ...EMPTY_MANIFEST };
  }
}

async function writeManifest(manifest) {
  // keep last 5 backups before overwriting
  const { blobs: existing } = await list({ prefix: 'backups/manifest-', token: process.env.BLOB_READ_WRITE_TOKEN });
  const sorted = existing.sort((a, b) => a.uploadedAt > b.uploadedAt ? 1 : -1);
  if (sorted.length >= 5) {
    const { del } = require('@vercel/blob');
    await del(sorted[0].url, { token: process.env.BLOB_READ_WRITE_TOKEN });
  }
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  await put(`backups/manifest-${ts}.json`, JSON.stringify(manifest), {
    access: 'public',
    contentType: 'application/json',
    token: process.env.BLOB_READ_WRITE_TOKEN,
    addRandomSuffix: false,
  });
  await put(MANIFEST_KEY, JSON.stringify(manifest), {
    access: 'public',
    contentType: 'application/json',
    token: process.env.BLOB_READ_WRITE_TOKEN,
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET' && req.query.backups === '1') {
    if (!isAuthed(req)) return res.status(401).json({ error: 'Unauthorized' });
    const { blobs } = await list({ prefix: 'backups/manifest-', token: process.env.BLOB_READ_WRITE_TOKEN });
    const sorted = blobs.sort((a, b) => a.uploadedAt < b.uploadedAt ? 1 : -1);
    return res.status(200).json(sorted.map(b => ({ url: b.url, uploadedAt: b.uploadedAt })));
  }

  if (req.method === 'GET') {
    return res.status(200).json(await readManifest());
  }

  if (req.method === 'PUT') {
    if (!isAuthed(req)) return res.status(401).json({ error: 'Unauthorized' });

    const body = req.body || {};

    if (body.restoreUrl) {
      try {
        const r = await fetch(body.restoreUrl, { cache: 'no-store' });
        if (!r.ok) return res.status(400).json({ error: 'Could not fetch backup' });
        const manifest = await r.json();
        await put(MANIFEST_KEY, JSON.stringify(manifest), {
          access: 'public', contentType: 'application/json',
          token: process.env.BLOB_READ_WRITE_TOKEN,
          addRandomSuffix: false, allowOverwrite: true,
        });
        return res.status(200).json({ ok: true });
      } catch (e) {
        return res.status(500).json({ error: e.message });
      }
    }
    const manifest = { ...EMPTY_MANIFEST };
    manifest.yearOrder = Array.isArray(body.yearOrder) ? body.yearOrder.map(String) : [];
    manifest.hiddenMonths = (body.hiddenMonths && typeof body.hiddenMonths === 'object') ? body.hiddenMonths : {};
    manifest.meta = (body.meta && typeof body.meta === 'object') ? body.meta : {};
    manifest.monthOrder = {};
    manifest.data = {};

    for (const year of manifest.yearOrder) {
      const months = Array.isArray(body.monthOrder?.[year]) ? body.monthOrder[year].map(String) : [];
      months.sort((a, b) => ALL_MONTHS.indexOf(a) - ALL_MONTHS.indexOf(b));
      manifest.monthOrder[year] = months;
      manifest.data[year] = {};
      for (const month of months) {
        const photos = Array.isArray(body.data?.[year]?.[month]) ? body.data[year][month] : [];
        manifest.data[year][month] = photos.map(p => ({
          id: String(p.id || ''),
          url: String(p.url || ''),
          name: String(p.name || ''),
          date: String(p.date || ''),
          hidden: !!p.hidden,
          w: Number(p.w) || null,
          h: Number(p.h) || null,
          stackId: p.stackId ? String(p.stackId) : null,
          scale: Number(p.scale) || 100,
        })).filter(p => p.id && p.url);
      }
    }

    manifest.highlight = (body.highlight && manifest.monthOrder[String(body.highlight.year)]?.includes(String(body.highlight.month)))
      ? { year: String(body.highlight.year), month: String(body.highlight.month) }
      : null;

    try {
      await writeManifest(manifest);
    } catch (e) {
      console.error('writeManifest error:', e.message, e.status, e.code);
      return res.status(500).json({ error: e.message });
    }
    return res.status(200).json({ ok: true });
  }

  res.status(405).json({ error: 'Method not allowed' });
};
