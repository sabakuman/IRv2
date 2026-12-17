/*
 * Reports -> MoU tracker sync.
 *
 * When a report is saved, every agreement in its "Bilateral Agreements & MoUs" that concerns
 * MOHRE (about labour, domestic workers, recruitment, wages or skills, or marked as signed by MOHRE) is put in the MoU tracker if the
 * tracker does not already have it for that country (matched by title). Existing reports are
 * swept once at start-up. After that the tracker entry is the master copy: later report edits
 * do not overwrite it. If someone deletes a synced MoU from the tracker it is not re-created.
 */
import { v4 as uuidv4 } from 'uuid';
import { sessionUser } from './auth.js';

const all = (db, sql, p = []) => new Promise((ok, no) => db.all(sql, p, (e, r) => (e ? no(e) : ok(r))));
const get = (db, sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const run = (db, sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok(this); }));

export const normTitle = (t) => String(t || '').toLowerCase().replace(/<[^>]+>/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const countryNorm = (s) => String(s || '').toLowerCase().replace(/[^\p{L} ]/gu, ' ')
  .replace(/\b(the|republic|of|federal|democratic|people'?s|kingdom|state|islamic)\b/g, ' ').replace(/\s+/g, ' ').trim();
const sameCountry = (a, b) => { const x = countryNorm(a), y = countryNorm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

const LABOUR = /(labou?r|worker|workforce|manpower|employment|recruit|domestic|wps|wage|vocational|qualification|skill|مهني|مؤهلات|مهارات|عمال|عمالة|العمل|توظيف|استقدام|مساعد|منزلي|الأجور|القوى العاملة)/i;
const DOMESTIC = /(domestic|household|housemaid|مساعد|منزلي|عمالة منزلية)/i;
const LABOURW = /(labou?r|workforce|manpower|القوى العاملة|العمل\b|عمال(?!ة (ال)?منزلية))/i;

/* About labour / domestic workers / recruitment / skills, or explicitly marked as signed by MOHRE.
   (Older reports have no 'signed by' value, so the subject decides — a trade deal like CEPA is not synced.) */
export const concernsUs = (a) => !!String(a?.title || '').trim() && (a.party === 'mohre' || LABOUR.test(`${a.title} ${a.summary || ''}`));
const typeOf = (a) => {
  const s = `${a.title} ${a.summary || ''}`;
  const d = DOMESTIC.test(s), l = LABOURW.test(s);
  return d && l ? 'Both' : d ? 'Domestic worker Protocol' : l || /(worker|recruit|employment|wage|wps|استقدام|توظيف|الأجور)/i.test(s) ? 'Labour Protocol' : 'Other';
};
const statusOf = (a) => {
  if (a.status === 'active') return 'active';
  if (a.status === 'pending') return 'pending';
  const c = String(a.customStatusText || '').toLowerCase();
  if (/expir|منته/.test(c)) return 'expired';
  if (/clos|مغلق/.test(c)) return 'closed';
  return 'under_discussion';
};
const plain = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function initMouSync(db) {
  db.serialize(() => {
    ['source TEXT', 'source_report_id TEXT', 'source_key TEXT'].forEach(c => db.run(`ALTER TABLE mous ADD COLUMN ${c}`, () => {}));
    db.run('CREATE TABLE IF NOT EXISTS mou_sync_ignore (source_key TEXT PRIMARY KEY, at TEXT, by TEXT)');
  });
  // one sweep over existing reports, after the tables exist
  setTimeout(() => syncAll(db).catch(e => console.error('[mou sync]', e.message)), 1500);
}

/** Put this report's MOHRE agreements into the tracker. Returns how many were added. */
export async function syncReport(db, report) {
  let d = report?.data;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return 0; } }
  const country = String(d?.country || '').trim();
  if (!country) return 0;
  const list = (d.bilateralAgreements || []).filter(concernsUs);
  if (!list.length) return 0;
  const mous = await all(db, 'SELECT id, title_en, title_ar, country_name_en, country_name_ar, source_key FROM mous');
  const ignored = new Set((await all(db, 'SELECT source_key FROM mou_sync_ignore')).map(r => r.source_key));
  let added = 0;
  for (const a of list) {
    const t = normTitle(a.title);
    const key = `${countryNorm(country)}|${t}`;
    if (ignored.has(key)) continue;
    const exists = mous.some(m => m.source_key === key || ((sameCountry(m.country_name_en, country) || sameCountry(m.country_name_ar, country)) && (normTitle(m.title_en) === t || normTitle(m.title_ar) === t)));
    if (exists) continue;
    const id = uuidv4();
    const now = new Date().toISOString();
    const status = statusOf(a);
    const note = plain(a.summary);
    await run(db, `INSERT INTO mous (id, title_ar, title_en, country_name_ar, country_name_en, organization_name_ar, organization_name_en, flag_url, type, type_other_text,
      signed_date, expiry_date, status, notes, created_by, created_at, updated_at, source, source_report_id, source_key)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, a.title, a.title, country, country, '', '', d.flagUrl || '', typeOf(a), '', a.date || '', '', status, note,
        'Report sync', now, now, 'report', report.id, key]);
    await run(db, 'INSERT INTO mou_audit_log (id, mou_id, action_type, changed_by, change_details, timestamp) VALUES (?,?,?,?,?,?)',
      [uuidv4(), id, 'CREATED_FROM_REPORT', 'Report sync', `Added from report "${report.title || report.id}"`, now]).catch(() => {});
    mous.push({ id, title_en: a.title, title_ar: a.title, country_name_en: country, country_name_ar: country, source_key: key });
    added++;
  }
  return added;
}

export async function syncAll(db) {
  const rows = await all(db, 'SELECT id, title, data FROM reports');
  let n = 0;
  for (const r of rows) n += await syncReport(db, r).catch(() => 0);
  if (n) console.log(`[mou sync] added ${n} MoU(s) from existing reports`);
  return n;
}

export function createMouSyncRoutes(app, db) {
  // Which reports mention each MoU (tracker selection, created from, or same title for the same country)
  app.get('/api/mou-links', async (_req, res) => {
    const [mous, reports] = await Promise.all([all(db, 'SELECT id, title_en, title_ar, country_name_en, country_name_ar, source_report_id FROM mous'), all(db, 'SELECT id, title, status, data FROM reports')]);
    const out = {};
    for (const r of reports) {
      let d; try { d = JSON.parse(r.data); } catch { continue; }
      const titles = new Set([...(d.bilateralAgreements || []), ...(d.trackerAgreements || [])].map(a => normTitle(a.title)));
      const shownIds = new Set((d.trackerAgreements || []).map(a => a.mouId).filter(Boolean));
      for (const m of mous) {
        const hit = shownIds.has(m.id) || m.source_report_id === r.id ||
          ((sameCountry(m.country_name_en, d.country) || sameCountry(m.country_name_ar, d.country)) && (titles.has(normTitle(m.title_en)) || titles.has(normTitle(m.title_ar))));
        if (hit) (out[m.id] = out[m.id] || []).push({ id: r.id, title: r.title, status: d.frozen ? 'closed' : r.status, round: Number(d.round?.number) || 1, date: d.reportDate || '', created: m.source_report_id === r.id });
      }
    }
    res.json(out);
  });

  // Delete an MoU (admins). A synced one is remembered so the sync does not bring it back.
  app.delete('/api/mou/:id', async (req, res) => {
    const u = await sessionUser(db, req);
    if (!u) return res.status(401).json({ error: 'Please log in again.' });
    if (u.role !== 'admin') return res.status(403).json({ error: 'Only administrators can delete an MoU.' });
    const m = await get(db, 'SELECT id, source_key FROM mous WHERE id = ?', [req.params.id]);
    if (!m) return res.json({ success: true });
    if (m.source_key) await run(db, 'INSERT OR REPLACE INTO mou_sync_ignore (source_key, at, by) VALUES (?,?,?)', [m.source_key, new Date().toISOString(), u.fullName || '']);
    for (const t of ['mou_updates', 'mou_actions', 'mou_attachments', 'mou_audit_log']) await run(db, `DELETE FROM ${t} WHERE mou_id = ?`, [m.id]).catch(() => {});
    await run(db, 'DELETE FROM mous WHERE id = ?', [m.id]);
    res.json({ success: true });
  });

  // Run the sync again by hand (Tracker > "Sync from reports")
  app.post('/api/mou-sync', async (req, res) => {
    const u = await sessionUser(db, req);
    if (!u) return res.status(401).json({ error: 'Please log in again.' });
    res.json({ added: await syncAll(db) });
  });
}
