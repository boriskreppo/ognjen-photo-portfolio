// ── Admin auth: password check + HMAC-signed session cookie ──
const crypto = require('crypto');

const COOKIE_NAME = 'admin_session';
const SESSION_DAYS = 7;

function getKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET env var is required');
  return crypto.createHash('sha256').update('session:' + secret).digest();
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function checkPassword(pw) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('ADMIN_PASSWORD env var is required');
  const a = crypto.createHash('sha256').update(String(pw || '')).digest('hex');
  const b = crypto.createHash('sha256').update(password).digest('hex');
  return safeEqual(a, b);
}

function sign(exp) {
  return crypto.createHmac('sha256', getKey()).update(String(exp)).digest('hex');
}

function makeToken() {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  return `${exp}.${sign(exp)}`;
}

function verifyToken(token) {
  if (!token) return false;
  const [exp, sig] = String(token).split('.');
  if (!exp || !sig) return false;
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(exp));
}

function isAuthed(req) {
  const cookies = req.headers.cookie || '';
  const m = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!m) return false;
  try { return verifyToken(decodeURIComponent(m[1])); } catch { return false; }
}

function sessionCookie() {
  return `${COOKIE_NAME}=${makeToken()}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${SESSION_DAYS * 86400}`;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({ authed: isAuthed(req) });
  }

  if (req.method === 'POST') {
    const { password } = req.body || {};
    if (!checkPassword(password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }
    res.setHeader('Set-Cookie', sessionCookie());
    return res.status(200).json({ ok: true });
  }

  res.status(405).json({ error: 'Method not allowed' });
};

module.exports.isAuthed = isAuthed;
