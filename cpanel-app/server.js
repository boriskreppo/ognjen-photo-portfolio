// ── Ognjen photo portfolio — cPanel Node.js server ──────────────
// Serves the static frontend (public/) and a small JSON API backed
// by the local filesystem (lib/storage.js). Runs under cPanel's
// "Setup Node.js App" (Phusion Passenger), which expects a single
// long-running HTTP server rather than serverless functions.
const express = require('express');
const path = require('path');
const crypto = require('crypto');

const { checkPassword, isAuthed, sessionCookie } = require('./lib/auth');
const { EMPTY_MANIFEST, readManifest, writeManifest, savePhoto, deletePhoto, UPLOADS_DIR } = require('./lib/storage');

const PORT = process.env.PORT || 3000;
const MAX_UPLOAD = 8 * 1024 * 1024; // 8MB — photos arrive pre-compressed as webp
const ALL_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december'];

const app = express();
app.disable('x-powered-by');

app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '365d', immutable: true }));
app.use(express.static(path.join(__dirname, 'public')));

function requireAuth(req, res, next) {
  if (isAuthed(req)) return next();
  res.status(401).json({ error: 'Unauthorized' });
}

// ── GET/POST /api/auth ──────────────────────────────────────────
app.get('/api/auth', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ authed: isAuthed(req) });
});

app.post('/api/auth', (req, res) => {
  const { password } = req.body || {};
  if (!checkPassword(password)) {
    return res.status(401).json({ error: 'Incorrect password' });
  }
  res.set('Set-Cookie', sessionCookie(req));
  res.json({ ok: true });
});

// ── GET /api/manifest (public) · PUT (admin) ────────────────────
app.get('/api/manifest', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await readManifest());
});

app.put('/api/manifest', requireAuth, async (req, res) => {
  const body = req.body || {};

  // validate shape — only known top-level keys, only known photo fields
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

  await writeManifest(manifest);
  res.json({ ok: true });
});

// ── POST /api/upload?year=&month=&name= (admin) ─────────────────
app.post('/api/upload', requireAuth, express.raw({ type: '*/*', limit: MAX_UPLOAD }), async (req, res) => {
  const { year, month, name: rawName } = req.query;
  if (!year || !month) return res.status(400).json({ error: 'Missing year or month' });

  const buffer = req.body;
  if (!Buffer.isBuffer(buffer) || !buffer.length) return res.status(400).json({ error: 'Empty upload' });

  const slug = String(rawName || 'photo').toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'photo';
  const id = `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  const url = await savePhoto(`${id}-${slug}.webp`, buffer);

  res.json({ ok: true, id, url });
});

// ── POST /api/delete {urls:[...]} (admin) ────────────────────────
app.post('/api/delete', requireAuth, async (req, res) => {
  const { urls } = req.body || {};
  if (!Array.isArray(urls)) return res.status(400).json({ error: 'urls must be an array' });
  for (const u of urls) await deletePhoto(String(u));
  res.json({ ok: true });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

app.listen(PORT, () => {
  console.log(`Ognjen portfolio server listening on port ${PORT}`);
});
