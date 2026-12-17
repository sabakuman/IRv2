import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FolderOpen, Search, Lock, ArrowLeft, FileDown, Pencil, CheckCircle2, XCircle, CircleDot, Users, FileText, Plus,
  RotateCcw, Flag, Trash2, Phone, Mail, Building2, CalendarDays, MessageSquare, Loader2, X, History, ArrowRight,
} from 'lucide-react';
import { MockService } from '../services/mockService';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { Report } from '../types';
import CountryMark from '../components/ui/CountryMark';
import { CountryFiles as API, CountryItem, Activity, FilePoint, PointStatus, keyOf, mergePoints, mergeContacts, savePoint, isClosed, normTitle } from '../services/countryFile';

/* =====================================================================
   Country files: every meeting round per country, plus what the team keeps
   between rounds — point statuses, notes (calls, letters, visits) and contacts.
   Closed rounds stay read-only; everything here feeds the next report.
   ===================================================================== */

const slug = (c: string) => encodeURIComponent(keyOf(c));
const roundOf = (r: Report) => Number((r.data as any).round?.number) || 1;
const dateOf = (r: Report) => r.data.reportDate || r.updatedAt?.slice(0, 10) || '';
const plain = (h: string) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

type Tab = 'points' | 'timeline' | 'people' | 'agreements';
type PFilter = 'open' | 'closed' | 'all';

const T = {
  en: {
    title: 'Country files', lede: 'Everything about each country in one place: meeting rounds, points still open, what was agreed, notes and contacts. It all feeds the next report.',
    search: 'Search countries, points, agreements…', rounds: (n: number) => `${n} round${n === 1 ? '' : 's'}`, latest: 'Last met', openRound: 'Open round', closed: 'Closed',
    none: 'No country files yet. They appear when a report has a country, or when you start one.', back: 'All countries',
    newReport: (c: string) => `New report for ${c}`, continueDraft: (n: number) => `Continue Round ${n}`, startFile: 'Start a country file', countryName: 'Country name', create: 'Create',
    tabs: { points: 'Points', timeline: 'Timeline', people: 'People', agreements: 'Agreements' } as Record<Tab, string>,
    stats: { open: 'Open points', followup: 'Need follow-up', agreed: 'Agreed', dropped: 'Dropped', people: 'Contacts' },
    filters: { open: 'Open', closed: 'Closed', all: 'All' } as Record<PFilter, string>,
    status: { open: 'In discussion', followup: 'Follow-up', agreed: 'Agreed', dropped: 'Dropped' } as Record<PointStatus, string>,
    addPoint: 'Add a point', pointTitle: 'Point', details: 'Details (optional)', save: 'Save', cancel: 'Cancel', filter: 'Filter points…',
    agree: 'Mark agreed', followup: 'Needs follow-up', drop: 'Drop', reopen: 'Reopen', edit: 'Edit', remove: 'Remove', removeQ: 'Remove this from the country file?',
    outcomeQ: { agreed: 'What was agreed? (optional — shown in the next report)', dropped: 'Why was it dropped? (optional)' } as Record<string, string>, confirm: 'Confirm',
    raisedIn: 'Raised in', carried: (n: number) => `carried ${n}×`, addedHere: (who: string) => `Added in the country file${who ? ` by ${who}` : ''}`,
    closedBy: (s: string, d: string, who: string) => `${s} ${d}${who ? ` by ${who}` : ''}`, noPoints: 'No points here.',
    nextReportHint: 'Open and follow-up points are offered in the next report’s Points for Discussion; agreed points are offered in Previous Agreements & Work Updates.',
    addNote: 'Add a note', noteType: 'Type', noteTypes: { call: 'Call', meeting: 'Meeting', letter: 'Letter', visit: 'Visit', other: 'Other' } as Record<string, string>,
    noteTitle: 'What happened', date: 'Date', round: (n: number) => `Round ${n}`, open: 'Open', view: 'View', pdf: 'PDF', recent: 'Recent changes', noActivity: 'No changes yet.',
    meetingRound: 'Meeting round', closedRound: 'closed', points: (n: number) => `${n} point${n === 1 ? '' : 's'}`,
    addContact: 'Add a contact', name: 'Name', role: 'Role', org: 'Organisation', email: 'Email', phone: 'Phone', side: 'Side', partner: 'Partner side', uae: 'UAE side', metIn: 'Met in', fromFile: 'Added here', noPeople: 'No contacts yet.',
    agreementsTitle: 'Agreements mentioned in reports', mousTitle: 'MoUs in the tracker', noAgreements: 'None recorded.', firstIn: 'first in',
  },
  ar: {
    title: 'ملفات الدول', lede: 'كل ما يخص كل دولة في مكان واحد: جولات الاجتماعات، والمحاور المفتوحة، وما تم الاتفاق عليه، والملاحظات وجهات الاتصال. وكلها تغذي التقرير التالي.',
    search: 'ابحث في الدول والمحاور والاتفاقيات…', rounds: (n: number) => (n === 1 ? 'جولة واحدة' : n === 2 ? 'جولتان' : `${n} جولات`), latest: 'آخر اجتماع', openRound: 'جولة مفتوحة', closed: 'مغلقة',
    none: 'لا توجد ملفات دول بعد. تظهر عند إضافة دولة إلى تقرير أو عند إنشاء ملف.', back: 'كل الدول',
    newReport: (c: string) => `تقرير جديد عن ${c}`, continueDraft: (n: number) => `متابعة الجولة ${n}`, startFile: 'إنشاء ملف دولة', countryName: 'اسم الدولة', create: 'إنشاء',
    tabs: { points: 'المحاور', timeline: 'السجل الزمني', people: 'الأشخاص', agreements: 'الاتفاقيات' } as Record<Tab, string>,
    stats: { open: 'محاور مفتوحة', followup: 'تحتاج متابعة', agreed: 'تم الاتفاق', dropped: 'لم تعد مطروحة', people: 'جهات اتصال' },
    filters: { open: 'مفتوحة', closed: 'مغلقة', all: 'الكل' } as Record<PFilter, string>,
    status: { open: 'قيد النقاش', followup: 'متابعة', agreed: 'تم الاتفاق', dropped: 'لم يعد مطروحاً' } as Record<PointStatus, string>,
    addPoint: 'إضافة محور', pointTitle: 'المحور', details: 'التفاصيل (اختياري)', save: 'حفظ', cancel: 'إلغاء', filter: 'تصفية المحاور…',
    agree: 'تم الاتفاق', followup: 'يحتاج متابعة', drop: 'استبعاد', reopen: 'إعادة فتح', edit: 'تعديل', remove: 'حذف', removeQ: 'حذف هذا من ملف الدولة؟',
    outcomeQ: { agreed: 'ما الذي تم الاتفاق عليه؟ (اختياري — يظهر في التقرير التالي)', dropped: 'لماذا تم استبعاده؟ (اختياري)' } as Record<string, string>, confirm: 'تأكيد',
    raisedIn: 'طُرح في', carried: (n: number) => `استُكمل ${n} مرة`, addedHere: (who: string) => `أضيف في ملف الدولة${who ? ` بواسطة ${who}` : ''}`,
    closedBy: (s: string, d: string, who: string) => `${s} ${d}${who ? ` بواسطة ${who}` : ''}`, noPoints: 'لا توجد محاور هنا.',
    nextReportHint: 'تُقترح المحاور المفتوحة والتي تحتاج متابعة في محاور النقاش بالتقرير التالي، وتُقترح المحاور المتفق عليها في الاتفاقيات السابقة وتحديثات العمل.',
    addNote: 'إضافة ملاحظة', noteType: 'النوع', noteTypes: { call: 'اتصال', meeting: 'اجتماع', letter: 'مراسلة', visit: 'زيارة', other: 'أخرى' } as Record<string, string>,
    noteTitle: 'ما الذي حدث', date: 'التاريخ', round: (n: number) => `الجولة ${n}`, open: 'فتح', view: 'عرض', pdf: 'PDF', recent: 'آخر التغييرات', noActivity: 'لا توجد تغييرات بعد.',
    meetingRound: 'جولة اجتماعات', closedRound: 'مغلقة', points: (n: number) => `${n} محاور`,
    addContact: 'إضافة جهة اتصال', name: 'الاسم', role: 'المنصب', org: 'الجهة', email: 'البريد الإلكتروني', phone: 'الهاتف', side: 'الجانب', partner: 'جانب الدولة', uae: 'الجانب الإماراتي', metIn: 'التقينا في', fromFile: 'أضيف هنا', noPeople: 'لا توجد جهات اتصال بعد.',
    agreementsTitle: 'الاتفاقيات المذكورة في التقارير', mousTitle: 'مذكرات التفاهم في المتتبع', noAgreements: 'لا يوجد.', firstIn: 'أول ذكر في',
  },
};

const PILL: Record<PointStatus, string> = {
  open: 'bg-[#fbf1e2] text-[#8a5414]',
  followup: 'bg-[#e8eef6] text-[#24527f]',
  agreed: 'bg-[#e7f2ec] text-[#2e7556]',
  dropped: 'bg-slate-100 text-slate-600',
};
const PICON: Record<PointStatus, any> = { open: CircleDot, followup: Flag, agreed: CheckCircle2, dropped: XCircle };
const inputCls = 'w-full rounded-lg border border-input bg-white px-3 py-2 text-sm outline-none focus:border-primary-light';
const btnCls = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-input bg-white px-3 text-[13px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const primaryBtn = 'inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-light disabled:opacity-50';

export default function CountryFiles() {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const t = T[ar ? 'ar' : 'en'];
  const navigate = useNavigate();
  const { country } = useParams();
  const [reports, setReports] = useState<Report[]>([]);
  const [allItems, setAllItems] = useState<CountryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [starting, setStarting] = useState(false);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    Promise.all([MockService.getReports(), API.allItems()]).then(([r, items]) => { setReports(r); setAllItems(items); setLoading(false); });
  }, [country]);

  const groups = useMemo(() => {
    const m = new Map<string, Report[]>();
    reports.filter(r => r.data?.country?.trim()).forEach(r => { const k = keyOf(r.data.country); m.set(k, [...(m.get(k) || []), r]); });
    const keys = new Set([...m.keys(), ...allItems.map(i => i.countryKey)]);
    return [...keys].map(k => {
      const list = [...(m.get(k) || [])].sort((a, b) => roundOf(a) - roundOf(b) || dateOf(a).localeCompare(dateOf(b)));
      const latest = list[list.length - 1];
      const items = allItems.filter(i => i.countryKey === k);
      const named = items.find(i => i.extra?.countryName)?.extra?.countryName;
      const points = mergePoints(list, items);
      return {
        key: k, name: latest ? latest.data.countryOfficialName || latest.data.country : named || k, short: latest ? latest.data.country : named || k,
        flag: latest ? (latest.data as any).flagUrl : '', list, latest, items,
        openPoints: points.filter(p => !isClosed(p.status)).length, agreed: points.filter(p => p.status === 'agreed').length,
        lastDate: latest ? dateOf(latest) : items.map(i => i.date || i.createdAt.slice(0, 10)).sort().pop() || '',
      };
    }).sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  }, [reports, allItems]);

  if (loading) return <div className="flex items-center gap-2 p-8 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />…</div>;

  if (country) {
    const key = decodeURIComponent(country);
    const g = groups.find(x => x.key === key) || { key, name: key, short: key, flag: '', list: [] as Report[], latest: undefined as Report | undefined, items: [] as CountryItem[], openPoints: 0, agreed: 0, lastDate: '' };
    return <CountryDetail g={g} t={t} ar={ar} />;
  }

  /* ---------- all countries ---------- */
  const needle = q.trim().toLowerCase();
  const shown = groups.filter(g => !needle || JSON.stringify([g.name, g.list.map(r => [r.title, r.data.country, r.data.pointsOfDiscussion, r.data.bilateralAgreements]), g.items.map(i => [i.title, i.body])]).toLowerCase().includes(needle));
  return (
    <div data-country-list className="mx-auto max-w-[1180px] space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-accent">MOHRE · IR</div>
          <h1 className="mt-1.5 text-3xl font-bold text-primary">{t.title}</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{t.lede}</p>
        </div>
        <label className="flex h-10 w-full max-w-xs items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm text-muted-foreground"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t.search} className="min-w-0 flex-1 bg-transparent text-gray-900 outline-none" /></label>
        <button onClick={() => setStarting(s => !s)} className={btnCls}><Plus size={15} />{t.startFile}</button>
      </div>
      {starting && (
        <form className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-white p-4" onSubmit={async e => {
          e.preventDefault(); const n = newName.trim(); if (!n) return;
          await API.add(n, { kind: 'note', title: ar ? 'تم إنشاء ملف الدولة' : 'Country file started', extra: { countryName: n, type: 'other' }, date: new Date().toISOString().slice(0, 10) });
          navigate(`/countries/${slug(n)}`);
        }}>
          <label className="min-w-[240px] flex-1 text-xs font-semibold text-gray-600">{t.countryName}<input autoFocus value={newName} onChange={e => setNewName(e.target.value)} className={`${inputCls} mt-1`} placeholder={ar ? 'مثال: كينيا' : 'e.g. Kenya'} /></label>
          <button className={primaryBtn} type="submit">{t.create}</button>
        </form>
      )}
      {shown.length === 0 && <p className="text-sm text-muted-foreground">{t.none}</p>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(g => {
          const openRounds = g.list.filter(r => !(r.data as any).frozen).length;
          return (
            <button key={g.key} data-country-card onClick={() => navigate(`/countries/${slug(g.short)}`)} className="rounded-xl border border-border bg-white p-5 text-start transition hover:border-primary-light/50 hover:shadow-sm">
              <div className="flex items-center gap-3">
                <CountryMark name={g.short} flag={g.flag} className="h-8 w-12" />
                <div className="min-w-0"><div className="truncate font-bold text-gray-900">{g.name}</div><div className="text-xs text-muted-foreground">{t.rounds(g.list.length)} · {t.latest}: {g.lastDate || '—'}</div></div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-[#fbf6ec] py-2"><div className="text-lg font-bold text-[#8a5414]">{g.openPoints}</div><div className="text-[11px] text-[#7a5f2c]">{t.stats.open}</div></div>
                <div className="rounded-lg bg-[#eef6f1] py-2"><div className="text-lg font-bold text-[#2e7556]">{g.agreed}</div><div className="text-[11px] text-[#2e7556]">{t.stats.agreed}</div></div>
              </div>
              <div className="mt-3 flex gap-1.5">
                {openRounds > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{t.openRound}</span>}
                {g.list.length - openRounds > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600"><Lock size={10} />{t.closed}: {g.list.length - openRounds}</span>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ======================= one country ======================= */
function CountryDetail({ g, t, ar }: { g: { key: string; name: string; short: string; flag: string; list: Report[]; latest?: Report }; t: typeof T.en; ar: boolean }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [items, setItems] = useState<CountryItem[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [mous, setMous] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab>('points');
  const [err, setErr] = useState('');
  const load = useCallback(() => API.get(g.short).then(r => { setItems(r.items); setActivity(r.activity); }).catch(e => setErr(e.message)), [g.short]);
  useEffect(() => { load(); fetch('/api/mou').then(r => (r.ok ? r.json() : [])).then(setMous).catch(() => {}); }, [load]);

  const points = useMemo(() => mergePoints(g.list, items), [g.list, items]);
  const contacts = useMemo(() => mergeContacts(g.list, items), [g.list, items]);
  const notes = items.filter(i => i.kind === 'note');
  const draft = [...g.list].reverse().find(r => !(r.data as any).frozen);
  const count = (s: PointStatus) => points.filter(p => p.status === s).length;
  const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const act = async (fn: () => Promise<any>) => { setErr(''); try { await fn(); await load(); } catch (e: any) { setErr(e.message || String(e)); } };
  const countryMous = mous.filter(m => [m.country_name_en, m.country_name_ar].some((c: string) => c && (keyOf(c) === g.key || keyOf(g.short).includes(keyOf(c)) || keyOf(c).includes(keyOf(g.short)))));

  return (
    <div data-country-detail className="mx-auto max-w-[1180px] space-y-6">
      <button onClick={() => navigate('/countries')} className="inline-flex items-center gap-1 text-sm font-semibold text-primary-light hover:underline"><ArrowLeft size={15} className="rtl:rotate-180" />{t.back}</button>
      <div className="flex flex-wrap items-center gap-4">
        <CountryMark name={g.short} flag={g.flag} className="h-10 w-[60px]" />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold text-primary">{g.name}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{t.rounds(g.list.length)}{g.latest ? ` · ${t.latest}: ${fmtDate(dateOf(g.latest))}` : ''}</p>
        </div>
        {draft
          ? <button data-continue-draft onClick={() => navigate(`/wizard/${draft.id}`)} className={primaryBtn}><ArrowRight size={15} className="rtl:rotate-180" />{t.continueDraft(roundOf(draft))}</button>
          : <button data-new-report onClick={() => navigate(`/wizard?country=${encodeURIComponent(g.short)}`)} className={primaryBtn}><Plus size={15} />{t.newReport(g.short)}</button>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {([['open', count('open'), 'text-[#8a5414]'], ['followup', count('followup'), 'text-[#24527f]'], ['agreed', count('agreed'), 'text-[#2e7556]'], ['dropped', count('dropped'), 'text-slate-600'], ['people', contacts.length, 'text-primary']] as const).map(([k, n, c]) => (
          <div key={k} className="rounded-xl border border-border bg-white px-4 py-3"><div className="text-[11px] font-semibold uppercase tracking-[.1em] text-muted-foreground">{(t.stats as any)[k]}</div><div className={`mt-1 text-2xl font-bold ${c}`}>{n}</div></div>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-6 border-b border-border">
        {(Object.keys(t.tabs) as Tab[]).map(k => (
          <button key={k} data-ctab={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`-mb-px border-b-2 py-3 text-sm ${tab === k ? 'border-accent font-semibold text-primary' : 'border-transparent text-gray-600 hover:text-primary'}`}>{t.tabs[k]}</button>
        ))}
      </div>
      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}

      {tab === 'points' && <PointsTab points={points} g={g} t={t} ar={ar} act={act} fmtDate={fmtDate} />}
      {tab === 'timeline' && <TimelineTab g={g} notes={notes} activity={activity} t={t} ar={ar} act={act} fmtDate={fmtDate} />}
      {tab === 'people' && <PeopleTab contacts={contacts} g={g} t={t} act={act} />}
      {tab === 'agreements' && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-xl border border-border bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 font-bold text-primary"><FileText size={17} />{t.agreementsTitle}</h2>
            {(() => {
              const seen = new Map<string, { title: string; date: string; round: number }>();
              g.list.forEach(r => [...(r.data.bilateralAgreements || []), ...((r.data as any).trackerAgreements || [])].forEach((a: any) => { const k = normTitle(a.title); if (k && !seen.has(k)) seen.set(k, { title: a.title, date: a.date, round: roundOf(r) }); }));
              return seen.size === 0 ? <p className="text-sm text-muted-foreground">{t.noAgreements}</p> :
                <ul className="divide-y divide-[#e9edf2] text-sm">{[...seen.values()].map(a => <li key={a.title} className="py-2.5"><b className="text-gray-900">{a.title}</b><div className="text-xs text-muted-foreground">{a.date || '—'} · {t.firstIn} {t.round(a.round)}</div></li>)}</ul>;
            })()}
          </section>
          <section className="rounded-xl border border-border bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 font-bold text-primary"><FileText size={17} />{t.mousTitle}</h2>
            {countryMous.length === 0 ? <p className="text-sm text-muted-foreground">{t.noAgreements}</p> :
              <ul className="divide-y divide-[#e9edf2] text-sm">{countryMous.map(m => <li key={m.id}><button onClick={() => navigate(`/mou/${m.id}`)} className="w-full py-2.5 text-start hover:underline"><b className="text-gray-900">{ar ? m.title_ar || m.title_en : m.title_en || m.title_ar}</b><div className="text-xs text-muted-foreground">{m.status || '—'}{m.expiry_date ? ` · ${m.expiry_date}` : ''}</div></button></li>)}</ul>}
          </section>
        </div>
      )}
    </div>
  );
}

/* ---------- points ---------- */
function PointsTab({ points, g, t, ar, act, fmtDate }: { points: FilePoint[]; g: { short: string }; t: typeof T.en; ar: boolean; act: (fn: () => Promise<any>) => Promise<void>; fmtDate: (d?: string | null) => string }) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<PFilter>('open');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: '', body: '' });
  const [closing, setClosing] = useState<{ key: string; status: PointStatus; outcome: string } | null>(null);
  const [editing, setEditing] = useState<{ key: string; title: string; body: string } | null>(null);
  const needle = q.trim().toLowerCase();
  const shown = points
    .filter(p => filter === 'all' || (filter === 'open' ? !isClosed(p.status) : isClosed(p.status)))
    .filter(p => !needle || `${p.title} ${plain(p.body)} ${p.outcome || ''}`.toLowerCase().includes(needle));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-border bg-white text-[13px]">
          {(['open', 'closed', 'all'] as PFilter[]).map(f => (
            <button key={f} data-pfilter={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className={`h-9 px-3.5 ${filter === f ? 'bg-primary font-semibold text-white' : 'text-gray-700 hover:bg-gray-50'}`}>
              {t.filters[f]} <span className="opacity-70">{f === 'all' ? points.length : points.filter(p => (f === 'open' ? !isClosed(p.status) : isClosed(p.status))).length}</span>
            </button>
          ))}
        </div>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-[13px] text-muted-foreground"><Search size={14} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t.filter} className="w-44 bg-transparent text-gray-900 outline-none" /></label>
        <button data-add-point onClick={() => setAdding(a => !a)} className={`${primaryBtn} ms-auto`}><Plus size={15} />{t.addPoint}</button>
      </div>
      <p className="text-xs text-muted-foreground">{t.nextReportHint}</p>

      {adding && (
        <form data-point-form className="space-y-3 rounded-xl border border-border bg-white p-4" onSubmit={e => {
          e.preventDefault(); if (!form.title.trim()) return;
          act(() => API.add(g.short, { kind: 'point', title: form.title.trim(), body: form.body.trim(), status: 'open', extra: { countryName: g.short } } as any)).then(() => { setForm({ title: '', body: '' }); setAdding(false); setFilter('open'); });
        }}>
          <input autoFocus data-point-title value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder={t.pointTitle} className={inputCls} />
          <textarea value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} placeholder={t.details} rows={3} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setAdding(false)} className={btnCls}>{t.cancel}</button><button type="submit" className={primaryBtn}>{t.save}</button></div>
        </form>
      )}

      {shown.length === 0 && <p className="rounded-xl border border-dashed border-border bg-white p-8 text-center text-sm text-muted-foreground">{t.noPoints}</p>}
      <div className="space-y-2.5">
        {shown.map(p => {
          const Icon = PICON[p.status];
          const isEditing = editing?.key === p.key;
          return (
            <div key={p.key} data-file-point={p.status} className={`rounded-xl border bg-white p-4 ${isClosed(p.status) ? 'border-border/70' : 'border-border'}`}>
              <div className="flex flex-wrap items-start gap-3">
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[p.status]}`}><Icon size={12} />{t.status[p.status]}</span>
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="space-y-2">
                      <input value={editing!.title} onChange={e => setEditing({ ...editing!, title: e.target.value })} className={inputCls} />
                      <textarea value={editing!.body} onChange={e => setEditing({ ...editing!, body: e.target.value })} rows={3} className={inputCls} />
                      <div className="flex gap-2"><button onClick={() => act(() => savePoint(g.short, p, { title: editing!.title.trim() || p.title, body: editing!.body })).then(() => setEditing(null))} className={primaryBtn}>{t.save}</button><button onClick={() => setEditing(null)} className={btnCls}>{t.cancel}</button></div>
                    </div>
                  ) : (
                    <>
                      <div className={`font-semibold ${p.status === 'dropped' ? 'text-gray-500 line-through decoration-1' : 'text-gray-900'}`}>{p.title}</div>
                      {plain(p.body) && <p className="mt-1 line-clamp-2 text-sm text-gray-600">{plain(p.body)}</p>}
                    </>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    {p.rounds.length > 0 ? (
                      <span>{t.raisedIn} {p.rounds.map((r, i) => <React.Fragment key={i}>{i > 0 && ', '}<button onClick={() => navigate(`/wizard/${r.reportId}`)} className="font-medium text-primary-light hover:underline">{t.round(r.round)}</button></React.Fragment>)}{p.carriedCount > 0 ? ` · ${t.carried(p.carriedCount)}` : ''}</span>
                    ) : <span>{t.addedHere('')}</span>}
                    {isClosed(p.status) && p.closedAt && <span>· {t.closedBy(t.status[p.status], fmtDate(p.closedAt), p.closedBy || '')}</span>}
                  </div>
                  {p.outcome && <p className={`mt-2 rounded-lg px-3 py-2 text-sm ${p.status === 'agreed' ? 'bg-[#eef6f1] text-[#1f5a40]' : 'bg-slate-50 text-slate-600'}`}>{p.outcome}</p>}
                  {closing?.key === p.key && (
                    <div data-close-form className="mt-3 space-y-2 rounded-lg border border-border bg-[#f5f7f9] p-3">
                      <label className="block text-xs font-semibold text-gray-600">{t.outcomeQ[closing.status]}
                        <textarea autoFocus value={closing.outcome} onChange={e => setClosing({ ...closing, outcome: e.target.value })} rows={2} className={`${inputCls} mt-1`} /></label>
                      <div className="flex gap-2"><button data-confirm-close onClick={() => act(() => savePoint(g.short, p, { status: closing.status, outcome: closing.outcome.trim() })).then(() => setClosing(null))} className={primaryBtn}>{t.confirm}</button><button onClick={() => setClosing(null)} className={btnCls}>{t.cancel}</button></div>
                    </div>
                  )}
                </div>
                {!isEditing && closing?.key !== p.key && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isClosed(p.status) ? <>
                      <button data-agree onClick={() => setClosing({ key: p.key, status: 'agreed', outcome: p.outcome || '' })} className={`${btnCls} border-[#bfdccb] text-[#2e7556] hover:bg-[#eef6f1]`}><CheckCircle2 size={14} />{t.agree}</button>
                      {p.status !== 'followup' && <button data-followup onClick={() => act(() => savePoint(g.short, p, { status: 'followup' }))} className={btnCls}><Flag size={14} />{t.followup}</button>}
                      <button data-drop onClick={() => setClosing({ key: p.key, status: 'dropped', outcome: p.outcome || '' })} className={btnCls}><XCircle size={14} />{t.drop}</button>
                    </> : <button data-reopen onClick={() => act(() => savePoint(g.short, p, { status: 'open' }))} className={btnCls}><RotateCcw size={14} />{t.reopen}</button>}
                    <button onClick={() => setEditing({ key: p.key, title: p.title, body: plain(p.body) })} aria-label={t.edit} title={t.edit} className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100"><Pencil size={14} /></button>
                    {p.fromFile && p.itemId && <button onClick={() => { if (window.confirm(t.removeQ)) act(() => API.remove(p.itemId!)); }} aria-label={t.remove} title={t.remove} className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- timeline: meeting rounds + notes, with recent changes ---------- */
function TimelineTab({ g, notes, activity, t, ar, act, fmtDate }: { g: { short: string; list: Report[] }; notes: CountryItem[]; activity: Activity[]; t: typeof T.en; ar: boolean; act: (fn: () => Promise<any>) => Promise<void>; fmtDate: (d?: string | null) => string }) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ type: 'call', title: '', body: '', date: new Date().toISOString().slice(0, 10) });
  type Entry = { date: string; kind: 'round' | 'note'; r?: Report; n?: CountryItem };
  const entries: Entry[] = [
    ...g.list.map(r => ({ date: dateOf(r), kind: 'round' as const, r })),
    ...notes.map(n => ({ date: n.date || n.createdAt.slice(0, 10), kind: 'note' as const, n })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <section className="space-y-3">
        <div className="flex"><button data-add-note onClick={() => setAdding(a => !a)} className={`${primaryBtn} ms-auto`}><Plus size={15} />{t.addNote}</button></div>
        {adding && (
          <form data-note-form className="grid gap-3 rounded-xl border border-border bg-white p-4 sm:grid-cols-[140px_160px_1fr]" onSubmit={e => {
            e.preventDefault(); if (!form.title.trim()) return;
            act(() => API.add(g.short, { kind: 'note', title: form.title.trim(), body: form.body.trim(), date: form.date, extra: { type: form.type, countryName: g.short } })).then(() => { setAdding(false); setForm({ ...form, title: '', body: '' }); });
          }}>
            <label className="text-xs font-semibold text-gray-600">{t.noteType}<select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className={`${inputCls} mt-1`}>{Object.entries(t.noteTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="text-xs font-semibold text-gray-600">{t.date}<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className={`${inputCls} mt-1`} /></label>
            <label className="text-xs font-semibold text-gray-600">{t.noteTitle}<input autoFocus data-note-title value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className={`${inputCls} mt-1`} /></label>
            <textarea value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} placeholder={t.details} rows={2} className={`${inputCls} sm:col-span-3`} />
            <div className="flex justify-end gap-2 sm:col-span-3"><button type="button" onClick={() => setAdding(false)} className={btnCls}>{t.cancel}</button><button type="submit" className={primaryBtn}>{t.save}</button></div>
          </form>
        )}
        <ol className="relative space-y-3 border-s-2 border-[#dde2e8] ps-6">
          {entries.map((e, i) => (
            <li key={i} data-timeline={e.kind} className="relative rounded-xl border border-border bg-white p-4">
              <span className={`absolute -start-[33px] top-5 h-3.5 w-3.5 rounded-full border-2 border-white ${e.kind === 'round' ? ((e.r!.data as any).frozen ? 'bg-slate-400' : 'bg-accent') : 'bg-primary-light'}`} />
              {e.kind === 'round' ? (() => { const r = e.r!; const d: any = r.data; return (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[.1em] text-accent">{t.meetingRound}</span>
                    <b className="text-primary">{t.round(roundOf(r))}</b><span className="text-sm text-muted-foreground">{fmtDate(dateOf(r))}</span>
                    {d.frozen && <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600"><Lock size={10} />{t.closedRound}</span>}
                    <span className="ms-auto flex gap-1.5">
                      <button onClick={() => navigate(`/wizard/${r.id}`)} className={btnCls}><Pencil size={13} />{d.frozen ? t.view : t.open}</button>
                      <button onClick={() => navigate(`/print/${r.id}?lang=${d.contentLanguage || 'en'}`)} className={btnCls}><FileDown size={13} />{t.pdf}</button>
                    </span>
                  </div>
                  <div className="mt-1 text-sm text-gray-700">{r.title} · {t.points((d.pointsOfDiscussion || []).length)}</div>
                </>
              ); })() : (() => { const n = e.n!; return (
                <div className="flex items-start gap-3">
                  <MessageSquare size={16} className="mt-0.5 shrink-0 text-primary-light" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-[.1em] text-primary-light">{t.noteTypes[n.extra?.type || 'other'] || n.extra?.type}</span><span className="text-sm text-muted-foreground">{fmtDate(n.date || n.createdAt)}</span></div>
                    <div className="mt-0.5 font-semibold text-gray-900">{n.title}</div>
                    {n.body && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{n.body}</p>}
                    <div className="mt-1 text-xs text-muted-foreground">{n.createdBy}</div>
                  </div>
                  <button onClick={() => { if (window.confirm(t.removeQ)) act(() => API.remove(n.id)); }} aria-label={t.remove} className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>
                </div>
              ); })()}
            </li>
          ))}
        </ol>
      </section>
      <aside className="h-fit rounded-xl border border-border bg-white p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-primary"><History size={15} />{t.recent}</h2>
        {activity.length === 0 ? <p className="text-sm text-muted-foreground">{t.noActivity}</p> : (
          <ul className="space-y-3 text-[13px]">
            {activity.slice(0, 15).map(a => (
              <li key={a.id}><div className="text-gray-800">{a.text}</div><div className="text-xs text-muted-foreground">{a.userName} · {new Date(a.at).toLocaleString(ar ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

/* ---------- people ---------- */
function PeopleTab({ contacts, g, t, act }: { contacts: ReturnType<typeof mergeContacts>; g: { short: string }; t: typeof T.en; act: (fn: () => Promise<any>) => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const empty = { name: '', role: '', org: '', email: '', phone: '', side: 'partner' };
  const [form, setForm] = useState(empty);
  return (
    <div className="space-y-4">
      <div className="flex"><button data-add-contact onClick={() => setAdding(a => !a)} className={`${primaryBtn} ms-auto`}><Plus size={15} />{t.addContact}</button></div>
      {adding && (
        <form data-contact-form className="grid gap-3 rounded-xl border border-border bg-white p-4 sm:grid-cols-3" onSubmit={e => {
          e.preventDefault(); if (!form.name.trim()) return;
          act(() => API.add(g.short, { kind: 'contact', title: form.name.trim(), extra: { role: form.role, org: form.org, email: form.email, phone: form.phone, side: form.side, countryName: g.short } })).then(() => { setAdding(false); setForm(empty); });
        }}>
          {(['name', 'role', 'org', 'email', 'phone'] as const).map(k => (
            <label key={k} className="text-xs font-semibold text-gray-600">{(t as any)[k]}<input data-contact-field={k} autoFocus={k === 'name'} value={(form as any)[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} className={`${inputCls} mt-1`} /></label>
          ))}
          <label className="text-xs font-semibold text-gray-600">{t.side}<select value={form.side} onChange={e => setForm({ ...form, side: e.target.value })} className={`${inputCls} mt-1`}><option value="partner">{t.partner}</option><option value="uae">{t.uae}</option></select></label>
          <div className="flex justify-end gap-2 sm:col-span-3"><button type="button" onClick={() => setAdding(false)} className={btnCls}>{t.cancel}</button><button type="submit" className={primaryBtn}>{t.save}</button></div>
        </form>
      )}
      {contacts.length === 0 && <p className="rounded-xl border border-dashed border-border bg-white p-8 text-center text-sm text-muted-foreground">{t.noPeople}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {contacts.map(c => (
          <div key={c.key} data-contact className="flex gap-3 rounded-xl border border-border bg-white p-4">
            {c.imageUrl ? <img src={c.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" /> : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e9edf2] text-sm font-bold text-primary">{c.name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>}
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-semibold text-gray-900">{c.name}</div>
              {c.title && <div className="text-gray-600">{c.title}</div>}
              {c.org && <div className="flex items-center gap-1 text-xs text-muted-foreground"><Building2 size={12} />{c.org}</div>}
              {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-1 text-xs text-primary-light hover:underline"><Mail size={12} />{c.email}</a>}
              {c.phone && <div className="flex items-center gap-1 text-xs text-muted-foreground" dir="ltr"><Phone size={12} />{c.phone}</div>}
              <div className="mt-1 text-[11px] text-muted-foreground">{c.side === 'uae' ? t.uae : t.partner} · {c.round ? `${t.metIn} ${t.round(c.round)}` : t.fromFile}</div>
            </div>
            {c.itemId && <button onClick={() => { if (window.confirm(t.removeQ)) act(() => API.remove(c.itemId!)); }} aria-label={t.remove} className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>}
          </div>
        ))}
      </div>
    </div>
  );
}
