/*
 * Accounts, sign-up with admin approval, and login sessions.
 *
 * - Passwords are stored hashed (scrypt, Node's built-in crypto). Old plain-text passwords
 *   keep working and are upgraded to a hash the first time the user logs in.
 * - Login returns a session token; the browser sends it as the "x-session" header.
 * - New accounts created through Sign up are "pending" until an admin approves them.
 * - User lists never include passwords or other people's API keys.
 */
import crypto from 'crypto';

const SESSION_DAYS = 30;

const all = (db, sql, p = []) => new Promise((ok, no) => db.all(sql, p, (e, r) => (e ? no(e) : ok(r))));
const get = (db, sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const run = (db, sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok(this); }));

/* ---------- passwords ---------- */
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}
function checkPassword(stored, pw) {
  const s = String(stored || '');
  if (s.startsWith('scrypt$')) {
    const [, salt, hash] = s.split('$');
    const got = crypto.scryptSync(String(pw), salt, 64);
    const want = Buffer.from(hash, 'hex');
    return { ok: want.length === got.length && crypto.timingSafeEqual(want, got), legacy: false };
  }
  // legacy plain-text password (before this update)
  const a = Buffer.from(s), b = Buffer.from(String(pw));
  return { ok: s.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b), legacy: true };
}

/* What the browser may see about a user */
export const publicUser = (u, { self = false } = {}) => u && ({
  id: u.id, email: u.email, fullName: u.fullName, role: u.role, avatarUrl: u.avatarUrl,
  status: u.status || 'active', createdAt: u.createdAt || null, requestNote: u.requestNote || '',
  ...(self ? { apiKey: u.apiKey || '' } : { hasApiKey: !!u.apiKey }),
});

/* ---------- setup ---------- */
export function initAuth(db) {
  db.serialize(() => {
    // new columns (ignored if they already exist)
    db.run("ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'active'", () => {});
    db.run('ALTER TABLE users ADD COLUMN createdAt TEXT', () => {});
    db.run('ALTER TABLE users ADD COLUMN requestNote TEXT', () => {});
    db.run(`CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      createdAt TEXT,
      expiresAt TEXT
    )`);
    db.run("DELETE FROM sessions WHERE expiresAt < ?", [new Date().toISOString()], () => {});
  });
}

/* ---------- sessions ---------- */
async function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_DAYS * 864e5);
  await run(db, 'INSERT INTO sessions (token, userId, createdAt, expiresAt) VALUES (?,?,?,?)', [token, userId, now.toISOString(), exp.toISOString()]);
  return token;
}
export async function sessionUser(db, req) {
  const token = String(req.headers['x-session'] || '').trim();
  if (!token) return null;
  const s = await get(db, 'SELECT * FROM sessions WHERE token = ?', [token]).catch(() => null);
  if (!s || s.expiresAt < new Date().toISOString()) return null;
  const u = await get(db, 'SELECT * FROM users WHERE id = ?', [s.userId]).catch(() => null);
  if (!u || (u.status && u.status !== 'active')) return null;
  return u;
}
export const isAdminRequest = async (db, req) => (await sessionUser(db, req))?.role === 'admin';

const needUser = (db) => async (req, res, next) => {
  const u = await sessionUser(db, req);
  if (!u) return res.status(401).json({ error: 'Please log in again.' });
  req.user = u; next();
};
const needAdmin = (db) => async (req, res, next) => {
  const u = await sessionUser(db, req);
  if (!u) return res.status(401).json({ error: 'Please log in again.' });
  if (u.role !== 'admin') return res.status(403).json({ error: 'Only administrators can do this.' });
  req.user = u; next();
};

const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/* ---------- routes ---------- */
export function createAuthRoutes(app, db) {
  const auth = needUser(db), admin = needAdmin(db);

  app.post('/api/login', async (req, res) => {
    const login = String(req.body?.email || '').trim();
    const pw = String(req.body?.password || '');
    try {
      const u = await get(db, 'SELECT * FROM users WHERE lower(email) = lower(?) OR id = ?', [login, login]);
      const chk = u ? checkPassword(u.password, pw) : { ok: false };
      if (!u || !chk.ok) return res.status(401).json({ error: 'Invalid username or password.', code: 'invalid' });
      if (u.status === 'pending') return res.status(403).json({ error: 'Your account is waiting for administrator approval.', code: 'pending' });
      if (u.status === 'rejected' || u.status === 'disabled') return res.status(403).json({ error: 'Your account request was not approved. Contact an administrator.', code: 'rejected' });
      if (chk.legacy) await run(db, 'UPDATE users SET password = ? WHERE id = ?', [hashPassword(pw), u.id]);
      const token = await createSession(db, u.id);
      res.json({ ...publicUser(u, { self: true }), token });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post('/api/logout', async (req, res) => {
    const token = String(req.headers['x-session'] || '');
    if (token) await run(db, 'DELETE FROM sessions WHERE token = ?', [token]).catch(() => {});
    res.json({ success: true });
  });

  // Who am I (also tells the browser if the session ended or the account was disabled)
  app.get('/api/session', auth, (req, res) => res.json(publicUser(req.user, { self: true })));

  // Self sign-up: creates a pending account an admin must approve
  app.post('/api/signup', async (req, res) => {
    const fullName = String(req.body?.fullName || '').trim().slice(0, 100);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
    const password = String(req.body?.password || '');
    const note = String(req.body?.note || '').trim().slice(0, 300);
    if (!fullName || !validEmail(email)) return res.status(400).json({ error: 'Enter your full name and a valid email.' });
    if (password.length < 8) return res.status(400).json({ error: 'The password must be at least 8 characters.' });
    try {
      const exists = await get(db, 'SELECT id, status FROM users WHERE lower(email) = lower(?)', [email]);
      if (exists) return res.status(409).json({ error: exists.status === 'pending' ? 'A request with this email is already waiting for approval.' : 'An account with this email already exists.' });
      const pending = await get(db, "SELECT COUNT(*) AS n FROM users WHERE status = 'pending'");
      if (pending.n >= 200) return res.status(429).json({ error: 'Too many pending requests. Please contact an administrator.' });
      const id = `u-${crypto.randomBytes(4).toString('hex')}`;
      await run(db, 'INSERT INTO users (id, email, fullName, role, password, avatarUrl, apiKey, status, createdAt, requestNote) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [id, email, fullName, 'user', hashPassword(password), `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName)}&background=random&color=fff`, '', 'pending', new Date().toISOString(), note]);
      res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Admin: all users (no passwords / keys)
  // Admins get the full list; other logged-in users only names (to show report authors)
  app.get('/api/users', auth, async (req, res) => {
    try {
      const rows = await all(db, 'SELECT * FROM users ORDER BY createdAt DESC');
      if (req.user.role === 'admin') return res.json(rows.map(u => publicUser(u)));
      res.json(rows.filter(u => !u.status || u.status === 'active').map(u => ({ id: u.id, fullName: u.fullName, avatarUrl: u.avatarUrl, role: u.role })));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get('/api/users/pending-count', admin, async (req, res) => {
    const r = await get(db, "SELECT COUNT(*) AS n FROM users WHERE status = 'pending'").catch(() => ({ n: 0 }));
    res.json({ count: r.n });
  });

  // Admin: create an active user directly
  app.post('/api/users', admin, async (req, res) => {
    const { id, email, fullName, role, password, avatarUrl } = req.body || {};
    if (!email || !fullName || !password) return res.status(400).json({ error: 'Name, email and password are required.' });
    try {
      const exists = await get(db, 'SELECT id FROM users WHERE lower(email) = lower(?)', [email]);
      if (exists) return res.status(409).json({ error: 'An account with this email already exists.' });
      await run(db, 'INSERT INTO users (id, email, fullName, role, password, avatarUrl, apiKey, status, createdAt) VALUES (?,?,?,?,?,?,?,?,?)',
        [id || `u-${crypto.randomBytes(4).toString('hex')}`, email, fullName, role === 'admin' ? 'admin' : 'user', hashPassword(password), avatarUrl || '', '', 'active', new Date().toISOString()]);
      res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post('/api/users/:id/approve', admin, async (req, res) => {
    const role = req.body?.role === 'admin' ? 'admin' : 'user';
    await run(db, "UPDATE users SET status = 'active', role = ? WHERE id = ?", [role, req.params.id]);
    res.json({ success: true });
  });
  app.post('/api/users/:id/reject', admin, async (req, res) => {
    if (req.params.id === 'u-admin') return res.status(403).json({ error: 'Cannot change the root administrator.' });
    await run(db, "UPDATE users SET status = 'rejected' WHERE id = ?", [req.params.id]);
    await run(db, 'DELETE FROM sessions WHERE userId = ?', [req.params.id]);
    res.json({ success: true });
  });

  app.delete('/api/users/:id', admin, async (req, res) => {
    if (req.params.id === 'u-admin') return res.status(403).json({ error: 'Cannot delete the root administrator.' });
    await run(db, 'DELETE FROM users WHERE id = ?', [req.params.id]);
    await run(db, 'DELETE FROM sessions WHERE userId = ?', [req.params.id]);
    res.json({ success: true });
  });

  /* ---------- your own account (Settings) ---------- */
  app.put('/api/me', auth, async (req, res) => {
    const fullName = String(req.body?.fullName || '').trim().slice(0, 100);
    if (!fullName) return res.status(400).json({ error: 'Your name cannot be empty.' });
    await run(db, 'UPDATE users SET fullName = ? WHERE id = ?', [fullName, req.user.id]);
    const u = await get(db, 'SELECT * FROM users WHERE id = ?', [req.user.id]);
    res.json(publicUser(u, { self: true }));
  });

  // Change your password: needs the current one; other devices are signed out
  app.post('/api/me/password', auth, async (req, res) => {
    const current = String(req.body?.current || '');
    const next = String(req.body?.password || '');
    if (!checkPassword(req.user.password, current).ok) return res.status(400).json({ error: 'Your current password is not correct.', code: 'current' });
    if (next.length < 8) return res.status(400).json({ error: 'The new password must be at least 8 characters.', code: 'short' });
    if (next === current) return res.status(400).json({ error: 'The new password must be different from the current one.', code: 'same' });
    await run(db, 'UPDATE users SET password = ? WHERE id = ?', [hashPassword(next), req.user.id]);
    const token = String(req.headers['x-session'] || '');
    await run(db, 'DELETE FROM sessions WHERE userId = ? AND token != ?', [req.user.id, token]);
    res.json({ success: true });
  });

  app.get('/api/me/sessions', auth, async (req, res) => {
    const rows = await all(db, 'SELECT createdAt, expiresAt, token FROM sessions WHERE userId = ? AND expiresAt > ? ORDER BY createdAt DESC', [req.user.id, new Date().toISOString()]);
    const token = String(req.headers['x-session'] || '');
    res.json(rows.map(r => ({ createdAt: r.createdAt, expiresAt: r.expiresAt, current: r.token === token })));
  });

  app.post('/api/me/sign-out-others', auth, async (req, res) => {
    const token = String(req.headers['x-session'] || '');
    const r = await run(db, 'DELETE FROM sessions WHERE userId = ? AND token != ?', [req.user.id, token]);
    res.json({ success: true, signedOut: r.changes || 0 });
  });

  // Password: yourself, or an admin for anyone
  app.post('/api/users/:id/password', auth, async (req, res) => {
    if (req.user.id !== req.params.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not allowed.' });
    const pw = String(req.body?.password || '');
    if (pw.length < 6) return res.status(400).json({ error: 'The password must be at least 6 characters.' });
    await run(db, 'UPDATE users SET password = ? WHERE id = ?', [hashPassword(pw), req.params.id]);
    res.json({ success: true });
  });

  // Personal Gemini key: yourself only (returns your updated profile)
  app.post('/api/users/:id/apikey', auth, async (req, res) => {
    if (req.user.id !== req.params.id) return res.status(403).json({ error: 'Not allowed.' });
    await run(db, 'UPDATE users SET apiKey = ? WHERE id = ?', [String(req.body?.apiKey || '').trim(), req.params.id]);
    const u = await get(db, 'SELECT * FROM users WHERE id = ?', [req.params.id]);
    res.json(publicUser(u, { self: true }));
  });

  app.post('/api/users/:id/role', admin, async (req, res) => {
    if (req.params.id === 'u-admin') return res.status(403).json({ error: 'Root administrator role cannot be changed.' });
    await run(db, 'UPDATE users SET role = ? WHERE id = ?', [req.body?.role === 'admin' ? 'admin' : 'user', req.params.id]);
    res.json({ success: true });
  });
}
