/*
 * Country files: things a team keeps about a country between reports.
 *
 * Points raised in reports are read from the reports themselves. When someone changes a point
 * here (agreed, dropped, back to open, edited), a row is stored for it, matched by its title,
 * so the country file and the next report see the same status. People can also add their own
 * points, notes (calls, letters, visits) and contacts. Every change is written to an activity log.
 */
import crypto from 'crypto';
import { sessionUser } from './auth.js';

const all = (db, sql, p = []) => new Promise((ok, no) => db.all(sql, p, (e, r) => (e ? no(e) : ok(r))));
const get = (db, sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const run = (db, sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok(this); }));
const rid = (p) => `${p}-${crypto.randomBytes(5).toString('hex')}`;

export const countryKey = (c) => String(c || '').trim().toLowerCase().replace(/\s+/g, ' ');
const KINDS = new Set(['point', 'note', 'contact']);
const STATUSES = new Set(['open', 'followup', 'agreed', 'dropped']);
const clip = (s, n) => String(s ?? '').slice(0, n);

export function initCountryFiles(db) {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS country_items (
      id TEXT PRIMARY KEY, countryKey TEXT NOT NULL, kind TEXT NOT NULL,
      title TEXT, body TEXT, status TEXT, outcome TEXT,
      closedAt TEXT, closedBy TEXT, sourceReportId TEXT, sourceRound INTEGER,
      extra TEXT, date TEXT,
      createdAt TEXT, createdBy TEXT, updatedAt TEXT, updatedBy TEXT
    )`);
    db.run('CREATE INDEX IF NOT EXISTS idx_country_items_key ON country_items (countryKey)');
    db.run(`CREATE TABLE IF NOT EXISTS country_activity (
      id TEXT PRIMARY KEY, countryKey TEXT NOT NULL, at TEXT, userName TEXT, action TEXT, text TEXT
    )`);
    db.run('CREATE INDEX IF NOT EXISTS idx_country_activity_key ON country_activity (countryKey, at)');
  });
}

const parse = (r) => ({ ...r, extra: (() => { try { return JSON.parse(r.extra || '{}'); } catch { return {}; } })() });
const log = (db, key, user, action, text) =>
  run(db, 'INSERT INTO country_activity (id, countryKey, at, userName, action, text) VALUES (?,?,?,?,?,?)',
    [rid('ca'), key, new Date().toISOString(), user?.fullName || user?.email || '', action, clip(text, 300)]).catch(() => {});

export function createCountryFileRoutes(app, db) {
  const auth = async (req, res, next) => {
    const u = await sessionUser(db, req);
    if (!u) return res.status(401).json({ error: 'Please log in again.' });
    req.user = u; next();
  };

  // Everything kept for one country (items + recent activity)
  app.get('/api/country-files/:key', auth, async (req, res) => {
    const key = countryKey(req.params.key);
    const items = (await all(db, 'SELECT * FROM country_items WHERE countryKey = ? ORDER BY createdAt', [key])).map(parse);
    const activity = await all(db, 'SELECT * FROM country_activity WHERE countryKey = ? ORDER BY at DESC LIMIT 100', [key]);
    res.json({ items, activity });
  });

  // Counts for every country (for the list of country files)
  app.get('/api/country-files', auth, async (_req, res) => {
    const rows = await all(db, 'SELECT * FROM country_items');
    res.json(rows.map(parse));
  });

  app.post('/api/country-files/:key/items', auth, async (req, res) => {
    const key = countryKey(req.params.key);
    const b = req.body || {};
    if (!KINDS.has(b.kind)) return res.status(400).json({ error: 'Unknown item type.' });
    if (!String(b.title || '').trim()) return res.status(400).json({ error: 'A title or name is needed.' });
    const now = new Date().toISOString();
    const status = b.kind === 'point' ? (STATUSES.has(b.status) ? b.status : 'open') : null;
    const closed = status === 'agreed' || status === 'dropped';
    const id = rid('ci');
    await run(db, `INSERT INTO country_items (id, countryKey, kind, title, body, status, outcome, closedAt, closedBy, sourceReportId, sourceRound, extra, date, createdAt, createdBy, updatedAt, updatedBy)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, key, b.kind, clip(b.title, 500), clip(b.body, 20000), status, clip(b.outcome, 2000),
        closed ? now : null, closed ? (req.user.fullName || '') : null,
        b.sourceReportId ? clip(b.sourceReportId, 80) : null, Number(b.sourceRound) || null,
        JSON.stringify(b.extra && typeof b.extra === 'object' ? b.extra : {}), b.date ? clip(b.date, 40) : null,
        now, req.user.fullName || '', now, req.user.fullName || '']);
    const fromReport = b.kind === 'point' && b.extra?.matchKey;   // first change to a point raised in a report
    const label = { open: fromReport ? 'Point edited' : 'Point added', followup: 'Point needs follow-up', agreed: 'Point agreed', dropped: 'Point dropped' };
    const verb = b.kind === 'point' ? label[status] : b.kind === 'note' ? 'Note added' : 'Contact added';
    await log(db, key, req.user, b.kind === 'point' && (closed || fromReport) ? status : 'add', `${verb}: ${b.title}`);
    res.json(parse(await get(db, 'SELECT * FROM country_items WHERE id = ?', [id])));
  });

  app.put('/api/country-file-items/:id', auth, async (req, res) => {
    const cur = await get(db, 'SELECT * FROM country_items WHERE id = ?', [req.params.id]);
    if (!cur) return res.status(404).json({ error: 'Not found.' });
    const b = req.body || {};
    const now = new Date().toISOString();
    const status = cur.kind === 'point' && STATUSES.has(b.status) ? b.status : cur.status;
    const closed = status === 'agreed' || status === 'dropped';
    const wasClosed = cur.status === 'agreed' || cur.status === 'dropped';
    await run(db, `UPDATE country_items SET title = ?, body = ?, status = ?, outcome = ?, closedAt = ?, closedBy = ?, extra = ?, date = ?, updatedAt = ?, updatedBy = ? WHERE id = ?`,
      [b.title !== undefined ? clip(b.title, 500) : cur.title, b.body !== undefined ? clip(b.body, 20000) : cur.body, status,
        b.outcome !== undefined ? clip(b.outcome, 2000) : cur.outcome,
        closed ? (wasClosed && status === cur.status ? cur.closedAt : now) : null,
        closed ? (wasClosed && status === cur.status ? cur.closedBy : (req.user.fullName || '')) : null,
        b.extra !== undefined ? JSON.stringify(b.extra || {}) : cur.extra, b.date !== undefined ? clip(b.date, 40) : cur.date,
        now, req.user.fullName || '', cur.id]);
    if (status !== cur.status) await log(db, cur.countryKey, req.user, status, `${status === 'open' ? 'Point reopened' : status === 'followup' ? 'Point needs follow-up' : status === 'agreed' ? 'Point agreed' : 'Point dropped'}: ${b.title ?? cur.title}`);
    else await log(db, cur.countryKey, req.user, 'edit', `${cur.kind === 'point' ? 'Point' : cur.kind === 'note' ? 'Note' : 'Contact'} edited: ${b.title ?? cur.title}`);
    res.json(parse(await get(db, 'SELECT * FROM country_items WHERE id = ?', [cur.id])));
  });

  app.delete('/api/country-file-items/:id', auth, async (req, res) => {
    const cur = await get(db, 'SELECT * FROM country_items WHERE id = ?', [req.params.id]);
    if (!cur) return res.json({ success: true });
    await run(db, 'DELETE FROM country_items WHERE id = ?', [cur.id]);
    await log(db, cur.countryKey, req.user, 'delete', `${cur.kind === 'point' ? 'Point' : cur.kind === 'note' ? 'Note' : 'Contact'} removed: ${cur.title}`);
    res.json({ success: true });
  });
}
