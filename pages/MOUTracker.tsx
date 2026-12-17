import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { MOU } from '../types_mou';
import { Plus, Search, Download, RefreshCw, MoreHorizontal, FileText, AlertTriangle, CalendarDays, ListChecks, Loader2, Trash2, Pencil, Eye, Link2 } from 'lucide-react';
import CountryMark from '../components/ui/CountryMark';

/* MoU tracker: every MoU / protocol, grouped by country, with what needs attention first.
   Agreements typed into reports that concern MOHRE (labour / domestic workers) are added here
   automatically ("From a report"). */

type SFilter = 'all' | 'active' | 'progress' | 'ended' | 'draft';
type TFilter = 'all' | 'labour' | 'domestic' | 'both' | 'other';
type Link = { id: string; title: string; status: string; round: number; date: string; created: boolean };

const T = {
  en: {
    kicker: 'Agreements', title: 'MoU tracker', lede: 'Every MoU and protocol by country, with expiry dates, meetings and open actions. Agreements written in reports are added here automatically.',
    export: 'Export', sync: 'Sync from reports', synced: (n: number) => (n ? `${n} MoU${n === 1 ? '' : 's'} added from reports` : 'Already up to date'), add: 'New MoU',
    stats: { total: 'All MoUs', active: 'Active', progress: 'Pending / in discussion', expiring: 'Expiring in 90 days', actions: 'Open actions' },
    attention: 'Needs attention', expiringIn: (d: number) => (d < 0 ? `expired ${-d} days ago` : `expires in ${d} days`), overdue: (n: number) => `${n} overdue action${n === 1 ? '' : 's'}`, meetingOn: 'meeting',
    sf: { all: 'All', active: 'Active', progress: 'Pending & discussion', ended: 'Expired & closed', draft: 'Draft' } as Record<SFilter, string>,
    tf: { all: 'All types', labour: 'Labour', domestic: 'Domestic workers', both: 'Labour & domestic', other: 'Other' } as Record<TFilter, string>,
    fromReports: 'From reports only', search: 'Search MoUs, countries, organisations…',
    status: { active: 'Active', pending: 'Pending', under_discussion: 'In discussion', expired: 'Expired', closed: 'Closed', draft: 'Draft' } as Record<string, string>,
    signed: 'Signed', expires: 'Expires', noExpiry: 'No expiry date', next: 'Next', inReports: (n: number) => `in ${n} report${n === 1 ? '' : 's'}`, fromReport: 'From a report',
    open: 'Open', edit: 'Edit', del: 'Delete', delQ: 'Delete this MoU with its updates, actions and attachments? This cannot be undone.', more: 'More actions', none: 'No MoUs match.', mous: (n: number) => `${n} MoU${n === 1 ? '' : 's'}`,
  },
  ar: {
    kicker: 'الاتفاقيات', title: 'متتبع مذكرات التفاهم', lede: 'كل مذكرات التفاهم والبروتوكولات حسب الدولة، مع تواريخ الانتهاء والاجتماعات والإجراءات المفتوحة. تُضاف الاتفاقيات المكتوبة في التقارير هنا تلقائياً.',
    export: 'تصدير', sync: 'مزامنة من التقارير', synced: (n: number) => (n ? `أضيفت ${n} مذكرات من التقارير` : 'كل شيء محدّث'), add: 'مذكرة جديدة',
    stats: { total: 'كل المذكرات', active: 'سارية', progress: 'قيد الانتظار / النقاش', expiring: 'تنتهي خلال 90 يوماً', actions: 'إجراءات مفتوحة' },
    attention: 'تحتاج انتباه', expiringIn: (d: number) => (d < 0 ? `انتهت منذ ${-d} يوماً` : `تنتهي خلال ${d} يوماً`), overdue: (n: number) => `${n} إجراءات متأخرة`, meetingOn: 'اجتماع',
    sf: { all: 'الكل', active: 'سارية', progress: 'قيد الانتظار والنقاش', ended: 'منتهية ومغلقة', draft: 'مسودة' } as Record<SFilter, string>,
    tf: { all: 'كل الأنواع', labour: 'العمالة', domestic: 'العمالة المنزلية', both: 'العمالة والمنزلية', other: 'أخرى' } as Record<TFilter, string>,
    fromReports: 'من التقارير فقط', search: 'ابحث في المذكرات والدول والجهات…',
    status: { active: 'سارية', pending: 'قيد الانتظار', under_discussion: 'قيد النقاش', expired: 'منتهية', closed: 'مغلقة', draft: 'مسودة' } as Record<string, string>,
    signed: 'التوقيع', expires: 'الانتهاء', noExpiry: 'بدون تاريخ انتهاء', next: 'القادم', inReports: (n: number) => `في ${n} تقارير`, fromReport: 'من تقرير',
    open: 'فتح', edit: 'تعديل', del: 'حذف', delQ: 'حذف هذه المذكرة مع تحديثاتها وإجراءاتها ومرفقاتها؟ لا يمكن التراجع.', more: 'إجراءات أخرى', none: 'لا توجد مذكرات مطابقة.', mous: (n: number) => `${n} مذكرات`,
  },
};

const PILL: Record<string, string> = {
  active: 'bg-[#e7f2ec] text-[#2e7556]', pending: 'bg-[#fbf1e2] text-[#8a5414]', under_discussion: 'bg-[#e8eef6] text-[#24527f]',
  expired: 'bg-[#f8e9e9] text-[#9b3434]', closed: 'bg-slate-100 text-slate-600', draft: 'bg-slate-100 text-slate-600',
};
const typeKey = (t: string): TFilter => (/both/i.test(t) ? 'both' : /domestic/i.test(t) ? 'domestic' : /labou?r/i.test(t) ? 'labour' : 'other');
const daysTo = (d?: string) => (d ? Math.round((new Date(d).getTime() - new Date(new Date().toDateString()).getTime()) / 864e5) : null);
const btnCls = 'inline-flex h-10 items-center gap-1.5 rounded-lg border border-input bg-white px-3.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';

export default function MOUTracker() {
  const { language } = useLanguage();
  const { user } = useAuth();
  const ar = language === 'ar';
  const t = T[ar ? 'ar' : 'en'];
  const navigate = useNavigate();
  const [mous, setMous] = useState<(MOU & { source?: string; source_report_id?: string })[]>([]);
  const [updates, setUpdates] = useState<any[]>([]);
  const [actions, setActions] = useState<any[]>([]);
  const [links, setLinks] = useState<Record<string, Link[]>>({});
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [sf, setSf] = useState<SFilter>('all');
  const [tf, setTf] = useState<TFilter>('all');
  const [onlyReports, setOnlyReports] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState('');
  const [menu, setMenu] = useState<string | null>(null);

  const load = async () => {
    const j = (u: string, d: any) => fetch(u).then(r => (r.ok ? r.json() : d)).catch(() => d);
    const [m, u, a, l] = await Promise.all([j('/api/mou', []), j('/api/mou/updates/all', []), j('/api/mou/actions/all', []), j('/api/mou-links', {})]);
    setMous(m); setUpdates(u); setActions(a); setLinks(l); setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const name = (m: MOU) => (ar ? m.title_ar || m.title_en : m.title_en || m.title_ar) || '—';
  const countryOf = (m: MOU) => (ar ? m.country_name_ar || m.country_name_en : m.country_name_en || m.country_name_ar) || (ar ? m.organization_name_ar : m.organization_name_en) || '—';
  const org = (m: MOU) => (ar ? m.organization_name_ar || m.organization_name_en : m.organization_name_en || m.organization_name_ar) || '';
  const fmt = (d?: string) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

  const openActions = actions.filter(a => a.status !== 'closed');
  const nextFor = (id: string) => {
    const evs = [
      ...updates.filter(u => u.mou_id === id && (daysTo(u.date) ?? -1) >= 0).map(u => ({ date: u.date, text: (ar ? u.title_ar || u.title_en : u.title_en || u.title_ar) || t.meetingOn })),
      ...openActions.filter(a => a.mou_id === id && a.due_date).map(a => ({ date: a.due_date, text: a.title })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    return evs[0];
  };
  const overdue = (id: string) => openActions.filter(a => a.mou_id === id && a.due_date && (daysTo(a.due_date) ?? 0) < 0).length;

  const attention = useMemo(() => mous.map(m => {
    const d = daysTo(m.expiry_date);
    const od = overdue(m.id);
    const expiring = d !== null && d <= 90 && !['expired', 'closed'].includes(m.status);
    return expiring || od ? { m, d, od, expiring } : null;
  }).filter(Boolean) as { m: MOU; d: number | null; od: number; expiring: boolean }[], [mous, actions]);

  const stats = {
    total: mous.length,
    active: mous.filter(m => m.status === 'active').length,
    progress: mous.filter(m => m.status === 'pending' || m.status === 'under_discussion').length,
    expiring: mous.filter(m => { const d = daysTo(m.expiry_date); return d !== null && d >= 0 && d <= 90 && m.status !== 'closed'; }).length,
    actions: openActions.length,
  };

  const needle = q.trim().toLowerCase();
  const shown = mous.filter(m => {
    const s = m.status;
    const okS = sf === 'all' || (sf === 'active' && s === 'active') || (sf === 'progress' && (s === 'pending' || s === 'under_discussion')) || (sf === 'ended' && (s === 'expired' || s === 'closed')) || (sf === 'draft' && s === 'draft');
    const okT = tf === 'all' || typeKey(m.type || '') === tf;
    const okR = !onlyReports || (m as any).source === 'report';
    const okQ = !needle || [m.title_en, m.title_ar, m.country_name_en, m.country_name_ar, m.organization_name_en, m.organization_name_ar, m.notes].join(' ').toLowerCase().includes(needle);
    return okS && okT && okR && okQ;
  });
  const groups = useMemo(() => {
    const g = new Map<string, typeof shown>();
    shown.forEach(m => { const k = countryOf(m); g.set(k, [...(g.get(k) || []), m]); });
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [shown, ar]);

  const exportCsv = () => {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Title EN', 'Title AR', 'Country', 'Organisation', 'Type', 'Status', 'Signed', 'Expiry', 'Source'], ...shown.map(m => [m.title_en, m.title_ar, m.country_name_en, m.organization_name_en, m.type, m.status, m.signed_date, m.expiry_date, (m as any).source || 'tracker'])];
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `MoUs_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
  const runSync = async () => {
    setSyncing(true); setNote('');
    try { const r = await fetch('/api/mou-sync', { method: 'POST' }).then(r => r.json()); setNote(t.synced(r.added || 0)); await load(); } finally { setSyncing(false); }
  };
  const del = async (id: string) => {
    setMenu(null);
    if (!window.confirm(t.delQ)) return;
    const r = await fetch(`/api/mou/${id}`, { method: 'DELETE' });
    if (!r.ok) { alert((await r.json().catch(() => ({}))).error || 'Failed.'); return; }
    await load();
  };

  return (
    <div data-mou-tracker className="mx-auto max-w-[1180px] space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-accent">{t.kicker}</div>
          <h1 className="mt-1.5 text-3xl font-bold text-primary">{t.title}</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{t.lede}</p>
        </div>
        <button onClick={exportCsv} className={btnCls}><Download size={16} />{t.export}</button>
        <button data-sync onClick={runSync} disabled={syncing} className={btnCls}>{syncing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}{t.sync}</button>
        <button onClick={() => navigate('/mou/new')} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-light"><Plus size={16} />{t.add}</button>
      </div>
      {note && <p data-sync-note className="rounded-lg bg-[#eef6f1] px-4 py-2.5 text-sm text-[#1f5a40]">{note}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {([['total', 'all'], ['active', 'active'], ['progress', 'progress'], ['expiring', null], ['actions', null]] as const).map(([k, f]) => (
          <button key={k} onClick={() => f && setSf(f as SFilter)} className="rounded-xl border border-border bg-white px-4 py-3 text-start hover:border-primary-light/40">
            <div className="text-[11px] font-semibold uppercase tracking-[.1em] text-muted-foreground">{t.stats[k]}</div>
            <div className={`mt-1 text-2xl font-bold ${k === 'expiring' && stats.expiring ? 'text-[#9b3434]' : k === 'actions' && stats.actions ? 'text-[#a8691b]' : 'text-primary'}`}>{loading ? '…' : stats[k]}</div>
          </button>
        ))}
      </div>

      {attention.length > 0 && (
        <section data-attention className="rounded-xl border border-[#ecd2d2] bg-[#fdf6f6] p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-[#9b3434]"><AlertTriangle size={15} />{t.attention}</h2>
          <ul className="grid gap-2 md:grid-cols-2">
            {attention.slice(0, 6).map(({ m, d, od, expiring }) => (
              <li key={m.id}><button onClick={() => navigate(`/mou/${m.id}`)} className="flex w-full items-center gap-3 rounded-lg bg-white px-3 py-2 text-start text-sm hover:shadow-sm">
                <CountryMark name={m.country_name_en} flag={m.flag_url} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-gray-900">{name(m)}</span>
                  <span className="block truncate text-xs text-[#9b3434]">{[expiring && d !== null ? t.expiringIn(d) : '', od ? t.overdue(od) : ''].filter(Boolean).join(' · ')}</span></span>
              </button></li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap overflow-hidden rounded-lg border border-border bg-white text-[13px]">
          {(Object.keys(t.sf) as SFilter[]).map(k => <button key={k} data-sf={k} onClick={() => setSf(k)} aria-pressed={sf === k} className={`h-9 px-3 ${sf === k ? 'bg-primary font-semibold text-white' : 'text-gray-700 hover:bg-gray-50'}`}>{t.sf[k]}</button>)}
        </div>
        <select value={tf} onChange={e => setTf(e.target.value as TFilter)} aria-label="Type" className="h-9 rounded-lg border border-border bg-white px-2.5 text-[13px] text-gray-700">
          {(Object.keys(t.tf) as TFilter[]).map(k => <option key={k} value={k}>{t.tf[k]}</option>)}
        </select>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-[13px] text-gray-700"><input type="checkbox" checked={onlyReports} onChange={e => setOnlyReports(e.target.checked)} className="accent-[#0d2c4f]" />{t.fromReports}</label>
        <label className="ms-auto flex h-9 min-w-[240px] items-center gap-2 rounded-lg border border-border bg-white px-3 text-[13px] text-muted-foreground"><Search size={14} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t.search} className="min-w-0 flex-1 bg-transparent text-gray-900 outline-none" /></label>
      </div>

      {loading ? <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" />…</div>
        : groups.length === 0 ? <p className="rounded-xl border border-dashed border-border bg-white p-10 text-center text-sm text-muted-foreground">{t.none}</p>
        : groups.map(([country, list]) => (
          <section key={country} data-mou-group className="rounded-xl border border-border bg-white">
            <div className="flex items-center gap-3 border-b border-[#e9edf2] px-5 py-3">
              <CountryMark name={list[0].country_name_en || country} flag={list[0].flag_url} />
              <h2 className="font-bold text-primary">{country}</h2>
              <span className="text-xs text-muted-foreground">{t.mous(list.length)}</span>
            </div>
            <ul className="divide-y divide-[#e9edf2]">
              {list.map(m => {
                const d = daysTo(m.expiry_date);
                const nx = nextFor(m.id);
                const lk = links[m.id] || [];
                const od = overdue(m.id);
                const total = m.signed_date && m.expiry_date ? Math.max(1, (new Date(m.expiry_date).getTime() - new Date(m.signed_date).getTime()) / 864e5) : 0;
                const used = total ? Math.min(100, Math.max(0, 100 - ((d || 0) / total) * 100)) : 0;
                return (
                  <li key={m.id} data-mou-row className="relative flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 hover:bg-[#fafbfc]">
                    <button onClick={() => navigate(`/mou/${m.id}`)} className="min-w-[240px] flex-[2_1_260px] text-start">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-gray-900 hover:underline">{name(m)}</span>
                        {(m as any).source === 'report' && <span className="inline-flex items-center gap-1 rounded-full bg-[#fbf6ec] px-2 py-0.5 text-[11px] font-semibold text-[#7a5f2c]"><FileText size={11} />{t.fromReport}</span>}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{[org(m), t.tf[typeKey(m.type || '')]].filter(Boolean).join(' · ')}</div>
                    </button>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[m.status] || PILL.draft}`}>{t.status[m.status] || m.status}</span>
                    <div className="w-44 text-xs">
                      <div className="flex justify-between text-muted-foreground"><span>{t.signed} {fmt(m.signed_date)}</span></div>
                      {m.expiry_date ? (
                        <>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#e9edf2]"><div className={`h-full ${d !== null && d <= 90 ? 'bg-[#9b3434]' : d !== null && d <= 180 ? 'bg-[#a8691b]' : 'bg-[#2e7556]'}`} style={{ width: `${total ? used : 100}%` }} /></div>
                          <div className={`mt-0.5 ${d !== null && d <= 90 ? 'font-semibold text-[#9b3434]' : 'text-muted-foreground'}`}>{t.expires} {fmt(m.expiry_date)}</div>
                        </>
                      ) : <div className="mt-1 text-muted-foreground">{t.noExpiry}</div>}
                    </div>
                    <div className="min-w-[160px] flex-1 text-xs text-muted-foreground">
                      {nx && <div className="flex items-center gap-1.5"><CalendarDays size={12} className="shrink-0 text-accent" /><span className="truncate">{t.next}: {fmt(nx.date)} · {nx.text}</span></div>}
                      {od > 0 && <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-[#a8691b]"><ListChecks size={12} />{t.overdue(od)}</div>}
                      {lk.length > 0 && <div className="mt-0.5 flex items-center gap-1.5"><Link2 size={12} className="shrink-0" />{t.inReports(lk.length)}</div>}
                    </div>
                    <button onClick={() => setMenu(menu === m.id ? null : m.id)} aria-label={t.more} className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100"><MoreHorizontal size={18} /></button>
                    {menu === m.id && (
                      <>
                        <div className="fixed inset-0 z-30" onClick={() => setMenu(null)} />
                        <div className="absolute end-5 top-14 z-40 w-48 rounded-xl border border-border bg-white p-1.5 text-[13px] shadow-xl">
                          <button onClick={() => navigate(`/mou/${m.id}`)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 hover:bg-gray-50"><Eye size={15} className="text-gray-500" />{t.open}</button>
                          <button onClick={() => navigate(`/mou/${m.id}/edit`)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 hover:bg-gray-50"><Pencil size={15} className="text-gray-500" />{t.edit}</button>
                          {user?.role === 'admin' && <><div className="my-1 h-px bg-[#e9edf2]" /><button data-del-mou onClick={() => del(m.id)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-[#9b3434] hover:bg-[#f8e9e9]"><Trash2 size={15} />{t.del}</button></>}
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </div>
  );
}
