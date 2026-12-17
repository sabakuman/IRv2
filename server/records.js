/*
 * Keeping report history, and AI privacy controls.
 *
 * Meeting rounds
 *   "Start next round" freezes the current report (it becomes a read-only record of that meeting)
 *   and creates the next report for the same country: points marked "agreed" move to Previous
 *   Agreements & Work Updates, "carry forward" points stay for discussion, dropped points stay
 *   only in the frozen record, and the meeting is added to the Relationship Summary.
 *   A frozen report cannot be overwritten.
 *
 * Bin
 *   Deleting a report moves it to a bin (admins can restore or delete for good).
 *
 * History
 *   Every report keeps copies of itself: on save (saves within 10 minutes by the same person
 *   count as one; the last 50 are kept), and always when it is marked complete, when its PDF is
 *   opened or printed, when a round is closed, and before a restore. Any copy can be viewed or
 *   restored; admins see all completed and exported copies in the Archive.
 *
 * AI controls
 *   - Admin switch "AI enabled" for the whole app.
 *   - A report marked "Confidential — no AI" is never sent to any AI provider.
 *   - Every AI request is logged (who, when, which provider, purpose, report, size).
 */
import crypto from 'crypto';
import { sessionUser, isAdminRequest } from './auth.js';
import { syncReport } from './mousync.js';

const all = (db, sql, p = []) => new Promise((ok, no) => db.all(sql, p, (e, r) => (e ? no(e) : ok(r))));
const get = (db, sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const run = (db, sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok(this); }));
const rid = (p) => `${p}-${crypto.randomBytes(4).toString('hex')}`;

export function initRecords(db) {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS reports_bin (
      id TEXT PRIMARY KEY, row TEXT, deletedAt TEXT, deletedBy TEXT
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)`);
    db.run(`CREATE TABLE IF NOT EXISTS report_versions (
      id TEXT PRIMARY KEY, reportId TEXT, at TEXT, userId TEXT, userName TEXT, kind TEXT,
      title TEXT, status TEXT, country TEXT, hash TEXT, size INTEGER, data TEXT
    )`);
    db.run('CREATE INDEX IF NOT EXISTS idx_versions_report ON report_versions (reportId, at)');
    db.run(`CREATE TABLE IF NOT EXISTS ai_log (
      id TEXT PRIMARY KEY, at TEXT, userId TEXT, userName TEXT, provider TEXT,
      purpose TEXT, reportId TEXT, chars INTEGER, outcome TEXT
    )`);
  });
}

/* ---------- versions ---------- */
const KEEP_SAVES = 50, MERGE_MINUTES = 10;
const hashOf = (txt) => crypto.createHash('sha1').update(txt).digest('hex');
export async function addVersion(db, { reportId, kind, title, status, dataText, user }) {
  try {
    let country = ''; try { country = JSON.parse(dataText).country || ''; } catch { /* ignore */ }
    const h = hashOf(dataText);
    const last = await get(db, 'SELECT * FROM report_versions WHERE reportId = ? ORDER BY at DESC LIMIT 1', [reportId]);
    const now = new Date().toISOString();
    if (kind === 'save' && last) {
      if (last.hash === h) return;                                     // nothing changed
      const recent = Date.parse(now) - Date.parse(last.at) < MERGE_MINUTES * 60000;
      if (last.kind === 'save' && recent && last.userId === (user?.id || '')) {
        await run(db, 'UPDATE report_versions SET at=?, title=?, status=?, country=?, hash=?, size=?, data=? WHERE id=?', [now, title, status, country, h, dataText.length, dataText, last.id]);
        return;
      }
    }
    if (kind === 'exported') {                                         // same content exported again: keep one
      const lastExp = await get(db, "SELECT hash FROM report_versions WHERE reportId = ? AND kind = 'exported' ORDER BY at DESC LIMIT 1", [reportId]);
      if (lastExp && lastExp.hash === h) return;
    }
    await run(db, 'INSERT INTO report_versions (id, reportId, at, userId, userName, kind, title, status, country, hash, size, data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [rid('v'), reportId, now, user?.id || '', user?.fullName || '', kind, title, status, country, h, dataText.length, dataText]);
    if (kind === 'save') {
      await run(db, `DELETE FROM report_versions WHERE reportId = ? AND kind = 'save' AND id NOT IN
        (SELECT id FROM report_versions WHERE reportId = ? AND kind = 'save' ORDER BY at DESC LIMIT ${KEEP_SAVES})`, [reportId, reportId]);
    }
  } catch (e) { console.error('[VERSIONS]', e.message); }
}

/* ---------- settings ---------- */
export async function getSetting(db, key, fallback) {
  const r = await get(db, 'SELECT value FROM app_settings WHERE key = ?', [key]).catch(() => null);
  if (!r) return fallback;
  try { return JSON.parse(r.value); } catch { return fallback; }
}
const setSetting = (db, key, value) => run(db, 'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);

/* ---------- AI gate (called by /api/ai/generate before any provider is contacted) ---------- */
export async function aiGate(db, req) {
  if (!(await getSetting(db, 'aiEnabled', true))) return { ok: false, status: 403, error: 'AI is turned off for this app by an administrator.', code: 'ai_off' };
  const reportId = String(req.body?.reportId || '').trim();
  if (reportId) {
    const row = await get(db, 'SELECT data FROM reports WHERE id = ?', [reportId]).catch(() => null);
    let d = null; try { d = row ? JSON.parse(row.data) : null; } catch { d = null; }
    if (d?.confidential) return { ok: false, status: 403, error: 'This report is marked "Confidential — no AI". Nothing was sent.', code: 'confidential' };
  }
  return { ok: true };
}
export async function logAI(db, req, { provider, outcome }) {
  try {
    const u = await sessionUser(db, req);
    const b = req.body || {};
    const chars = JSON.stringify([b.prompt || '', b.system || '', b.messages || []]).length;
    await run(db, 'INSERT INTO ai_log (id, at, userId, userName, provider, purpose, reportId, chars, outcome) VALUES (?,?,?,?,?,?,?,?,?)',
      [rid('ai'), new Date().toISOString(), u?.id || '', u?.fullName || '', provider || '', String(b.purpose || 'other').slice(0, 40), String(b.reportId || ''), chars, outcome || 'ok']);
    await run(db, "DELETE FROM ai_log WHERE id IN (SELECT id FROM ai_log ORDER BY at DESC LIMIT -1 OFFSET 5000)");
  } catch { /* logging must never break a request */ }
}

/* ---------- next round: build the new report's data from the old one ---------- */
const clone = (x) => JSON.parse(JSON.stringify(x ?? null));
function buildNextRound(old, reportId, outcomes, keepUpdates) {
  const ar = old.contentLanguage === 'ar';
  const n = Number(old.round?.number) || 1;
  const points = Array.isArray(old.pointsOfDiscussion) ? old.pointsOfDiscussion : [];
  const pick = (k) => points.map((p, i) => ({ p, o: outcomes[i] || 'carry' })).filter(x => x.o === k).map(x => x.p);
  const done = pick('done'), carry = pick('carry'), dropped = pick('dropped');
  const meetingTitle = String(old.meetingTitle || '').trim()
    || (ar ? `اجتماع الجولة ${n}${old.reportDate ? ` (${old.reportDate})` : ''}` : `Round ${n} meeting${old.reportDate ? ` (${old.reportDate})` : ''}`);
  const line = (label, list) => list.length ? `- **${label}**\n${list.map(p => `  - ${String(p.title || '').trim() || '—'}`).join('\n')}` : '';
  const details = [
    line(ar ? 'تم الاتفاق عليه' : 'Agreed', done),
    line(ar ? 'يُستكمل في الجولة التالية' : 'Carried to the next round', carry),
    line(ar ? 'لم يعد مطروحاً' : 'Dropped', dropped),
  ].filter(Boolean).join('\n');
  const brief = (ar
    ? `تم الاتفاق على ${done.length}، ويُستكمل ${carry.length}، وأُسقط ${dropped.length} من محاور النقاش.`
    : `${done.length} point(s) agreed, ${carry.length} carried forward, ${dropped.length} dropped.`).slice(0, 220);

  const d = clone(old);
  d.round = { number: n + 1, previousId: reportId, startedAt: new Date().toISOString() };
  delete d.frozen; delete d.frozenAt; delete d.roundOutcome; delete d.nextRoundId;
  d.pointsOfDiscussion = carry.map(p => ({ ...clone(p), id: p.id || rid('pt'), carriedFrom: n }));
  d.previousAgreementsAndUpdates = [
    ...(keepUpdates ? (old.previousAgreementsAndUpdates || []).map(clone) : []),
    ...done.map(p => ({ id: rid('up'), title: p.title || '', content: p.content || '', status: 'done', fromRound: n })),
  ];
  d.recentInteractions = [
    ...(old.recentInteractions || []).map(clone),
    { id: rid('int'), title: meetingTitle, date: old.reportDate || '', type: ar ? 'اجتماع' : 'Meeting', details, party: 'mohre', fromRound: n },
  ];
  d.lastInteractions = [
    { kind: 'meeting', title: meetingTitle, date: old.reportDate || '', brief, status: 'done' },
    ...(old.lastInteractions || []).map(clone),
  ].slice(0, 2);
  d.meetingObjectives = [];
  d.executiveSummary = '';
  d.reportDate = '';
  d.aiFields = [];
  return d;
}

export function createRecordsRoutes(app, db) {
  const parseRow = (r) => ({ ...r, data: JSON.parse(r.data) });

  // Save a report — a frozen (closed round) report cannot be overwritten
  app.post('/api/reports', async (req, res) => {
    const { id, userId, title, status, updatedAt, data } = req.body || {};
    if (!id) return res.status(400).json({ error: 'Missing report id.' });
    try {
      const cur = await get(db, 'SELECT data FROM reports WHERE id = ?', [id]);
      if (cur) {
        let d = null; try { d = JSON.parse(cur.data); } catch { d = null; }
        if (d?.frozen) return res.status(409).json({ error: 'This report is a closed meeting round and is kept as a record. It cannot be changed.', code: 'frozen' });
      }
      const prev = cur ? await get(db, 'SELECT status FROM reports WHERE id = ?', [id]) : null;
      const dataText = JSON.stringify(data);
      await run(db, 'INSERT OR REPLACE INTO reports (id, userId, title, status, updatedAt, data) VALUES (?, ?, ?, ?, ?, ?)',
        [id, userId, title, status, updatedAt, dataText]);
      const user = await sessionUser(db, req);
      await addVersion(db, { reportId: id, kind: req.body?.versionKind === 'completed' || (status === 'completed' && prev?.status !== 'completed') ? 'completed' : 'save', title, status, dataText, user });
      const mousAdded = await syncReport(db, { id, title, data }).catch(e => { console.error('[mou sync]', e.message); return 0; });
      res.json({ success: true, mousAdded });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Delete = move to the bin (admins)
  app.delete('/api/reports/:id', async (req, res) => {
    const u = await sessionUser(db, req);
    if (!u || u.role !== 'admin') return res.status(403).json({ error: 'Permission denied. Only admins can delete reports.' });
    try {
      const row = await get(db, 'SELECT * FROM reports WHERE id = ?', [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Not found' });
      await run(db, 'INSERT OR REPLACE INTO reports_bin (id, row, deletedAt, deletedBy) VALUES (?,?,?,?)', [row.id, JSON.stringify(row), new Date().toISOString(), u.fullName]);
      await run(db, 'DELETE FROM reports WHERE id = ?', [row.id]);
      res.json({ success: true, binned: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get('/api/reports-bin', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can open the bin.' });
    const rows = await all(db, 'SELECT * FROM reports_bin ORDER BY deletedAt DESC');
    res.json(rows.map(r => { const row = JSON.parse(r.row); return { id: r.id, title: row.title, country: (() => { try { return JSON.parse(row.data).country; } catch { return ''; } })(), deletedAt: r.deletedAt, deletedBy: r.deletedBy }; }));
  });
  app.post('/api/reports-bin/:id/restore', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can restore reports.' });
    const r = await get(db, 'SELECT * FROM reports_bin WHERE id = ?', [req.params.id]);
    if (!r) return res.status(404).json({ error: 'Not in the bin.' });
    const row = JSON.parse(r.row);
    if (await get(db, 'SELECT id FROM reports WHERE id = ?', [row.id])) return res.status(409).json({ error: 'A report with this id already exists.' });
    await run(db, 'INSERT INTO reports (id, userId, title, status, updatedAt, data) VALUES (?,?,?,?,?,?)', [row.id, row.userId, row.title, row.status, row.updatedAt, row.data]);
    await run(db, 'DELETE FROM reports_bin WHERE id = ?', [r.id]);
    res.json({ success: true });
  });
  app.delete('/api/reports-bin/:id', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can empty the bin.' });
    await run(db, 'DELETE FROM reports_bin WHERE id = ?', [req.params.id]);
    await run(db, 'DELETE FROM report_versions WHERE reportId = ?', [req.params.id]);   // delete for good = with its history
    res.json({ success: true });
  });

  // Start the next meeting round
  app.post('/api/reports/:id/next-round', async (req, res) => {
    const u = await sessionUser(db, req);
    if (!u) return res.status(401).json({ error: 'Please log in again.' });
    try {
      const row = await get(db, 'SELECT * FROM reports WHERE id = ?', [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Report not found. Save it first.' });
      const old = JSON.parse(row.data);
      if (old.frozen) return res.status(409).json({ error: 'This round is already closed.', nextRoundId: old.nextRoundId });
      const outcomes = Array.isArray(req.body?.outcomes) ? req.body.outcomes.map(o => (['done', 'carry', 'dropped'].includes(o) ? o : 'carry')) : [];
      const keepUpdates = req.body?.keepUpdates !== false;
      const newId = `r-${crypto.randomBytes(4).toString('hex')}`;
      const next = buildNextRound(old, row.id, outcomes, keepUpdates);
      const n = Number(old.round?.number) || 1;
      const base = String(row.title || old.country || 'Report').replace(/\s*[(（](Round|الجولة)\s*\d+[)）]\s*$/i, '').trim();
      const newTitle = `${base} (${old.contentLanguage === 'ar' ? 'الجولة' : 'Round'} ${n + 1})`;
      const now = new Date().toISOString();
      const frozen = { ...old, round: { ...(old.round || {}), number: n }, frozen: true, frozenAt: now, frozenBy: u.fullName, roundOutcome: outcomes, nextRoundId: newId };
      await run(db, 'UPDATE reports SET data = ?, status = ?, updatedAt = ? WHERE id = ?', [JSON.stringify(frozen), 'archived', now, row.id]);
      await addVersion(db, { reportId: row.id, kind: 'round-closed', title: row.title, status: 'archived', dataText: JSON.stringify(frozen), user: u });
      await run(db, 'INSERT INTO reports (id, userId, title, status, updatedAt, data) VALUES (?,?,?,?,?,?)', [newId, u.id, newTitle, 'draft', now, JSON.stringify(next)]);
      res.json({ success: true, id: newId });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Admin: reopen a closed round (in case it was closed by mistake)
  app.post('/api/reports/:id/reopen', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can reopen a closed round.' });
    const row = await get(db, 'SELECT * FROM reports WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Not found' });
    const d = JSON.parse(row.data);
    delete d.frozen; delete d.frozenAt; delete d.frozenBy;
    await run(db, 'UPDATE reports SET data = ?, status = ? WHERE id = ?', [JSON.stringify(d), 'draft', row.id]);
    res.json({ success: true });
  });

  // History of one report (without the data)
  app.get('/api/reports/:id/versions', async (req, res) => {
    if (!(await sessionUser(db, req))) return res.status(401).json({ error: 'Please log in again.' });
    const rows = await all(db, 'SELECT id, reportId, at, userName, kind, title, status, size FROM report_versions WHERE reportId = ? ORDER BY at DESC', [req.params.id]);
    res.json(rows);
  });
  // The PDF was opened or printed: keep exactly what was handed out
  app.post('/api/reports/:id/exported', async (req, res) => {
    const u = await sessionUser(db, req);
    if (!u) return res.status(401).json({ error: 'Please log in again.' });
    const row = await get(db, 'SELECT * FROM reports WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Not found' });
    await addVersion(db, { reportId: row.id, kind: 'exported', title: row.title, status: row.status, dataText: row.data, user: u });
    res.json({ success: true });
  });
  // One saved copy (with its data), to view it
  app.get('/api/report-versions/:vid', async (req, res) => {
    if (!(await sessionUser(db, req))) return res.status(401).json({ error: 'Please log in again.' });
    const v = await get(db, 'SELECT * FROM report_versions WHERE id = ?', [req.params.vid]);
    if (!v) return res.status(404).json({ error: 'Not found' });
    res.json({ ...v, data: JSON.parse(v.data) });
  });
  // Restore a copy: the current state is kept as a copy first, so nothing is lost
  app.post('/api/report-versions/:vid/restore', async (req, res) => {
    const u = await sessionUser(db, req);
    if (!u) return res.status(401).json({ error: 'Please log in again.' });
    const v = await get(db, 'SELECT * FROM report_versions WHERE id = ?', [req.params.vid]);
    if (!v) return res.status(404).json({ error: 'Not found' });
    const cur = await get(db, 'SELECT * FROM reports WHERE id = ?', [v.reportId]);
    if (cur) {
      let d = null; try { d = JSON.parse(cur.data); } catch { d = null; }
      if (d?.frozen) return res.status(409).json({ error: 'This report is a closed round. An admin must reopen it before restoring an older copy.' });
      await addVersion(db, { reportId: cur.id, kind: 'before-restore', title: cur.title, status: cur.status, dataText: cur.data, user: u });
    }
    let restored = null; try { restored = JSON.parse(v.data); } catch { restored = null; }
    if (restored) { delete restored.frozen; delete restored.frozenAt; delete restored.frozenBy; }
    const now = new Date().toISOString();
    await run(db, 'INSERT OR REPLACE INTO reports (id, userId, title, status, updatedAt, data) VALUES (?,?,?,?,?,?)',
      [v.reportId, cur?.userId || u.id, v.title, v.status === 'archived' ? 'draft' : (v.status || 'draft'), now, JSON.stringify(restored)]);
    await addVersion(db, { reportId: v.reportId, kind: 'restored', title: v.title, status: v.status, dataText: JSON.stringify(restored), user: u });
    res.json({ success: true });
  });
  // Archive (admins): every completed / exported / closed copy across all reports
  app.get('/api/archive', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can open the archive.' });
    const rows = await all(db, "SELECT id, reportId, at, userName, kind, title, status, country, size FROM report_versions WHERE kind IN ('completed','exported','round-closed') ORDER BY at DESC LIMIT 2000");
    res.json(rows);
  });

  // App settings (AI on/off): everyone can read, admins change
  app.get('/api/app-settings', async (req, res) => res.json({ aiEnabled: await getSetting(db, 'aiEnabled', true) }));
  app.put('/api/app-settings', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can change this.' });
    if (typeof req.body?.aiEnabled === 'boolean') await setSetting(db, 'aiEnabled', req.body.aiEnabled);
    res.json({ aiEnabled: await getSetting(db, 'aiEnabled', true) });
  });

  // AI use log (admins)
  app.get('/api/ai/log', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can see the AI log.' });
    const rows = await all(db, 'SELECT l.*, r.title AS reportTitle FROM ai_log l LEFT JOIN reports r ON r.id = l.reportId ORDER BY l.at DESC LIMIT 200');
    res.json(rows);
  });
}
