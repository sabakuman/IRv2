/*
 * MOU tracker <-> report.
 *  - trackerForCountry(): the tracker's MoUs for the report's country.
 *  - toAgreement(): how a tracker MoU appears in the report's "Bilateral Agreements & MoUs".
 *  - applyTrackerChange(): what the report assistant chat may do in the tracker
 *    (log an update / JCM, change a status, add an action item, create an MoU).
 */
import { MOU } from '../types_mou';
import { TrackerAgreement } from '../types';

type Lang = 'en' | 'ar';

export const listMous = async (): Promise<MOU[]> => {
  try { const r = await fetch('/api/mou'); return r.ok ? r.json() : []; } catch { return []; }
};

const norm = (s: string) => String(s || '').toLowerCase().replace(/[^a-z\u0600-\u06ff ]/g, ' ').replace(/\b(the|republic|of|federal|democratic|people'?s|kingdom|state|islamic)\b/g, ' ').replace(/\s+/g, ' ').trim();

export function trackerForCountry(mous: MOU[], country: string, officialName = ''): MOU[] {
  const keys = [country, officialName].map(norm).filter(Boolean);
  if (!keys.length) return [];
  return mous.filter(m => {
    const names = [m.country_name_en, m.country_name_ar].map(norm).filter(Boolean);
    return names.some(n => keys.some(k => n === k || n.includes(k) || k.includes(n)));
  });
}

const STATUS_TEXT: Record<string, Record<Lang, string>> = {
  expired: { en: 'Expired', ar: 'منتهية' },
  closed: { en: 'Closed', ar: 'مغلقة' },
};

export function toAgreement(m: MOU, lang: Lang): TrackerAgreement {
  const title = (lang === 'ar' ? m.title_ar || m.title_en : m.title_en || m.title_ar) || '';
  const org = (lang === 'ar' ? m.organization_name_ar || m.organization_name_en : m.organization_name_en || m.organization_name_ar) || '';
  const s = String(m.status || '').toLowerCase();
  const status = s === 'active' ? 'active' : STATUS_TEXT[s] ? 'custom' : 'pending';
  const notes = String(m.notes || '').trim();
  const expiry = m.expiry_date ? (lang === 'ar' ? `ينتهي في ${m.expiry_date}` : `Expires ${m.expiry_date}`) : '';
  return {
    mouId: m.id, title, date: m.signed_date || '', status,
    ...(STATUS_TEXT[s] ? { customStatusText: STATUS_TEXT[s][lang] } : {}),
    summary: [org, expiry, notes.length > 280 ? `${notes.slice(0, 280)}…` : notes].filter(Boolean).join('\n'),
    party: 'mohre', source: 'tracker',
  };
}

/** Tracker MoUs shown in the report (each one is shown unless switched off for this report). */
export const shownTracker = (mous: MOU[], selection: Record<string, boolean> | undefined, lang: Lang): TrackerAgreement[] =>
  mous.filter(m => (selection || {})[m.id] !== false).map(m => toAgreement(m, lang));

/* ---------- changes the chat can make ---------- */
export const UPDATE_TYPES = ['JCM', 'meeting', 'technical', 'renewal', 'dispute', 'general', 'signing'];
export const MOU_STATUSES = ['active', 'pending', 'expired', 'under_discussion', 'closed'];
export const MOU_TYPES = ['Labour Protocol', 'Domestic worker Protocol', 'Both', 'Other'];

export type TrackerOp = 'mou.addUpdate' | 'mou.setStatus' | 'mou.addAction' | 'mou.create';
export const TRACKER_OPS: TrackerOp[] = ['mou.addUpdate', 'mou.setStatus', 'mou.addAction', 'mou.create'];

const jpost = (url: string, method: string, body: unknown) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `MOU tracker returned ${r.status}`); return r.json().catch(() => ({})); });

export async function applyTrackerChange(op: TrackerOp, v: any, ctx: { country: string; flagUrl?: string; user: string }): Promise<void> {
  switch (op) {
    case 'mou.addUpdate':
      await jpost(`/api/mou/${encodeURIComponent(v.mouId)}/updates`, 'POST', {
        title_en: v.title, title_ar: v.title, description_en: v.description || '', description_ar: v.description || '',
        update_type: UPDATE_TYPES.includes(v.type) ? v.type : 'general', date: v.date || new Date().toISOString().slice(0, 10), created_by: ctx.user,
      });
      return;
    case 'mou.addAction':
      await jpost(`/api/mou/${encodeURIComponent(v.mouId)}/actions`, 'POST', {
        title: v.title, assigned_to: v.assigned_to || '', due_date: v.due_date || '', status: 'open', notes: v.notes || '',
      });
      return;
    case 'mou.setStatus': {
      const cur = await fetch(`/api/mou/${encodeURIComponent(v.mouId)}`).then(r => r.json());
      await jpost(`/api/mou/${encodeURIComponent(v.mouId)}`, 'PUT', { ...cur, status: v.status });
      return;
    }
    case 'mou.create':
      await jpost('/api/mou', 'POST', {
        title_en: v.title, title_ar: v.title, country_name_en: ctx.country, country_name_ar: ctx.country,
        organization_name_en: v.organization || '', organization_name_ar: v.organization || '', flag_url: ctx.flagUrl || '',
        type: MOU_TYPES.includes(v.type) ? v.type : 'Other', type_other_text: MOU_TYPES.includes(v.type) ? '' : (v.type || ''),
        signed_date: v.signed_date || '', expiry_date: v.expiry_date || '', status: MOU_STATUSES.includes(v.status) ? v.status : 'pending',
        notes: v.notes || '', created_by: ctx.user,
      });
      return;
  }
}
