// ── Delete: removes one or more blobs by URL ──
const { del } = require('@vercel/blob');
const { isAuthed } = require('./auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAuthed(req)) return res.status(401).json({ error: 'Unauthorized' });

  const { urls } = req.body || {};
  if (!Array.isArray(urls)) return res.status(400).json({ error: 'urls must be an array' });

  // Filter to only blob URLs belonging to this store
  const storeId = (process.env.BLOB_STORE_ID || '').replace(/^store_/, '').toLowerCase();
  const safe = urls
    .map(u => String(u))
    .filter(u => u.includes(`${storeId}.public.blob.vercel-storage.com`));

  if (safe.length) {
    await del(safe, { token: process.env.BLOB_READ_WRITE_TOKEN });
  }

  res.status(200).json({ ok: true });
};
