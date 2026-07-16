// ── Upload: receives raw webp bytes, stores in Vercel Blob ──
const { put } = require('@vercel/blob');
const { isAuthed } = require('./auth');
const crypto = require('crypto');

const MAX_UPLOAD = 8 * 1024 * 1024; // 8 MB

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAuthed(req)) return res.status(401).json({ error: 'Unauthorized' });

  const { year, month, name: rawName } = req.query;
  if (!year || !month) return res.status(400).json({ error: 'Missing year or month' });

  // Collect raw body
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_UPLOAD) return res.status(413).json({ error: 'File too large' });
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) return res.status(400).json({ error: 'Empty upload' });

  const slug = String(rawName || 'photo')
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'photo';

  const id = `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  const filename = `photos/${id}-${slug}.webp`;

  const blob = await put(filename, buffer, {
    access: 'public',
    contentType: 'image/webp',
    token: process.env.BLOB_READ_WRITE_TOKEN,
    addRandomSuffix: false,
  });

  res.status(200).json({ ok: true, id, url: blob.url });
};

module.exports.config = {
  api: { bodyParser: false },
};
