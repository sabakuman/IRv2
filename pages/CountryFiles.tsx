import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FolderOpen, Search, Lock, ArrowLeft, FileDown, Pencil, CheckCircle2, Repeat, XCircle, CircleDot, Users, FileText, Globe } from 'lucide-react';
import { MockService } from '../services/mockService';
import { useLanguage } from '../context/LanguageContext';
import { Report } from '../types';

/* =====================================================================
   Country files: every meeting round per country, kept forever.
   Built from the reports themselves (closed rounds are read-only records),
   so nothing extra has to be maintained.
   ===================================================================== */

const keyOf = (c: string) => String(c || '').trim().toLowerCase().replace(/\s+/g, ' ');
const slug = (c: string) => encodeURIComponent(keyOf(c));
const roundOf = (r: Report) => Number((r.data as any).round?.number) || 1;
const dateOf = (r: Report) => r.data.reportDate || r.updatedAt?.slice(0, 10) || '';

const T = {
  en: {
    title: 'Country files', lede: 'Every meeting round per country, kept as a record. Start a new round from a report to add to this history.',
    search: 'Search countries, points, agreements…', rounds: (n: number) => `${n} round${n === 1 ? '' : 's'}`, latest: 'Latest', open: 'Open round', closed: 'Closed',
    none: 'No reports yet.', back: 'All countries', timeline: 'Meeting rounds', points: 'Every discussion point', agreements: 'Agreements & MoUs (first mentioned)', people: 'Partner delegates met (first round)',
    round: (n: number) => `Round ${n}`, edit: 'Open', view: 'View', pdf: 'PDF', raised: 'Raised in', outcome: 'What happened',
    out: { done: 'Agreed', carry: 'Carried forward', dropped: 'Dropped', open: 'In discussion' }, noPoints: 'No discussion points recorded.', filter: 'Filter points…', point: 'Point', status: 'Status',
  },
  ar: {
    title: 'ملفات الدول', lede: 'كل جولات الاجتماعات لكل دولة محفوظة كسجل. ابدأ جولة جديدة من التقرير لتضاف إلى هذا السجل.',
    search: 'ابحث في الدول والمحاور والاتفاقيات…', rounds: (n: number) => (n === 1 ? 'جولة واحدة' : n === 2 ? 'جولتان' : `${n} جولات`), latest: 'الأحدث', open: 'جولة مفتوحة', closed: 'مغلقة',
    none: 'لا توجد تقارير بعد.', back: 'كل الدول', timeline: 'جولات الاجتماعات', points: 'كل محاور النقاش', agreements: 'الاتفاقيات ومذكرات التفاهم (أول ذكر)', people: 'أعضاء وفد الدولة (أول جولة)',
    round: (n: number) => `الجولة ${n}`, edit: 'فتح', view: 'عرض', pdf: 'PDF', raised: 'طُرح في', outcome: 'ما آل إليه',
    out: { done: 'تم الاتفاق', carry: 'يُستكمل', dropped: 'لم يعد مطروحاً', open: 'قيد النقاش' }, noPoints: 'لا توجد محاور مسجلة.', filter: 'تصفية المحاور…', point: 'المحور', status: 'الحالة',
  },
};

const OUT_STYLE: Record<string, string> = {
  done: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  carry: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300',
  dropped: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  open: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
};
const OUT_ICON: Record<string, any> = { done: CheckCircle2, carry: Repeat, dropped: XCircle, open: CircleDot };

export default function CountryFiles() {
  const { language } = useLanguage();
  const t = T[language === 'ar' ? 'ar' : 'en'];
  const navigate = useNavigate();
  const { country } = useParams();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  useEffect(() => { MockService.getReports().then(r => { setReports(r); setLoading(false); }); }, []);

  const groups = useMemo(() => {
    const m = new Map<string, Report[]>();
    reports.filter(r => r.data?.country?.trim()).forEach(r => { const k = keyOf(r.data.country); m.set(k, [...(m.get(k) || []), r]); });
    return [...m.entries()].map(([k, list]) => {
      const sorted = [...list].sort((a, b) => roundOf(a) - roundOf(b) || dateOf(a).localeCompare(dateOf(b)));
      const latest = sorted[sorted.length - 1];
      return { key: k, name: latest.data.countryOfficialName || latest.data.country, short: latest.data.country, flag: latest.data.flagUrl, list: sorted, latest };
    }).sort((a, b) => dateOf(b.latest).localeCompare(dateOf(a.latest)));
  }, [reports]);

  if (loading) return <div className="p-8 text-sm text-gray-500">…</div>;

  /* ---------- one country ---------- */
  if (country) {
    const g = groups.find(x => x.key === decodeURIComponent(country));
    if (!g) return <div className="p-8"><button onClick={() => navigate('/countries')} className="text-sm font-semibold text-primary">← {t.back}</button><p className="mt-4 text-gray-500">{t.none}</p></div>;
    const allPoints = g.list.flatMap(r => {
      const d: any = r.data; const pts = d.pointsOfDiscussion || [];
      return pts.map((p: any, i: number) => ({ title: p.title, content: p.content, round: roundOf(r), date: dateOf(r), reportId: r.id, outcome: d.frozen ? (d.roundOutcome?.[i] || 'carry') : 'open', carriedFrom: p.carriedFrom }));
    }).filter(p => !q || `${p.title} ${p.content}`.toLowerCase().includes(q.toLowerCase()));
    const agreements = new Map<string, { title: string; date: string; status: string; round: number }>();
    g.list.forEach(r => [...(r.data.bilateralAgreements || []), ...((r.data as any).trackerAgreements || [])].forEach((a: any) => {
      const k = String(a.title || '').trim().toLowerCase(); if (k && !agreements.has(k)) agreements.set(k, { title: a.title, date: a.date, status: a.customStatusText || a.status, round: roundOf(r) });
    }));
    const people = new Map<string, { name: string; title: string; round: number }>();
    g.list.forEach(r => (r.data.delegations?.partner || []).forEach((d: any) => { const k = String(d.name || '').trim().toLowerCase(); if (k && !people.has(k)) people.set(k, { name: d.name, title: d.title, round: roundOf(r) }); }));
    return (
      <div className="space-y-6">
        <button onClick={() => navigate('/countries')} className="inline-flex items-center gap-1 text-sm font-semibold text-primary"><ArrowLeft size={15} className="rtl:rotate-180" />{t.back}</button>
        <div className="flex items-center gap-3">
          {g.flag ? <img src={g.flag} alt="" className="h-9 w-14 rounded border border-gray-200 object-cover" /> : <Globe className="text-gray-300" />}
          <div><h1 className="text-2xl font-serif font-bold text-primary-dark dark:text-white">{g.name}</h1><p className="text-sm text-muted-foreground">{t.rounds(g.list.length)}</p></div>
        </div>

        <section>
          <h2 className="mb-3 text-lg font-bold text-gray-900 dark:text-white">{t.timeline}</h2>
          <ol className="relative space-y-3 border-s-2 border-gray-200 ps-5 dark:border-gray-700">
            {g.list.map(r => {
              const d: any = r.data;
              return (
                <li key={r.id} data-round-item className="relative rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
                  <span className={`absolute -start-[29px] top-5 h-3.5 w-3.5 rounded-full border-2 border-white ${d.frozen ? 'bg-gray-400' : 'bg-amber-500'}`} />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-primary-dark dark:text-white">{t.round(roundOf(r))}</span>
                    <span className="text-sm text-gray-500">{dateOf(r)}</span>
                    {d.frozen ? <span className="inline-flex items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300"><Lock size={11} />{t.closed}</span>
                      : <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">{t.open}</span>}
                    <span className="ms-auto flex gap-2">
                      <button onClick={() => navigate(`/wizard/${r.id}`)} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200"><Pencil size={12} />{d.frozen ? t.view : t.edit}</button>
                      <button onClick={() => navigate(`/print/${r.id}?lang=${d.contentLanguage || 'en'}`)} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200"><FileDown size={12} />{t.pdf}</button>
                    </span>
                  </div>
                  <div className="mt-1 text-sm text-gray-700 dark:text-gray-300">{r.title}</div>
                  {d.frozen && Array.isArray(d.roundOutcome) && d.roundOutcome.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(['done', 'carry', 'dropped'] as const).map(k => { const n = d.roundOutcome.filter((x: string) => x === k).length; return n ? <span key={k} className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${OUT_STYLE[k]}`}>{t.out[k]}: {n}</span> : null; })}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">{t.points}</h2>
            <div className="relative"><Search size={14} className="absolute start-2.5 top-2.5 text-gray-400" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t.filter} className="rounded-lg border border-gray-300 bg-white py-1.5 pe-3 ps-8 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white" /></div>
          </div>
          {allPoints.length === 0 ? <p className="text-sm text-gray-500">{t.noPoints}</p> : (
            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-start text-xs uppercase text-gray-500 dark:bg-gray-800"><tr><th className="px-3 py-2 text-start">{t.point}</th><th className="px-3 py-2 text-start">{t.raised}</th><th className="px-3 py-2 text-start">{t.outcome}</th></tr></thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {allPoints.map((p, i) => { const Icon = OUT_ICON[p.outcome]; return (
                    <tr key={i} data-point-row className="bg-white dark:bg-gray-900">
                      <td className="px-3 py-2 font-medium text-gray-900 dark:text-gray-100">{p.title || '—'}</td>
                      <td className="px-3 py-2 text-gray-600 dark:text-gray-400"><button onClick={() => navigate(`/wizard/${p.reportId}`)} className="hover:underline">{t.round(p.round)}</button>{p.date ? ` · ${p.date}` : ''}</td>
                      <td className="px-3 py-2"><span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-bold ${OUT_STYLE[p.outcome]}`}><Icon size={12} />{t.out[p.outcome as keyof typeof t.out]}</span></td>
                    </tr>
                  ); })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-white"><FileText size={18} />{t.agreements}</h2>
            <ul className="space-y-1.5 text-sm">{[...agreements.values()].map(a => <li key={a.title} className="rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900"><b className="text-gray-900 dark:text-gray-100">{a.title}</b><span className="text-gray-500"> · {a.date || '—'} · {t.round(a.round)}</span></li>)}</ul>
          </section>
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-white"><Users size={18} />{t.people}</h2>
            <ul className="space-y-1.5 text-sm">{[...people.values()].map(p => <li key={p.name} className="rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900"><b className="text-gray-900 dark:text-gray-100">{p.name}</b><span className="text-gray-500"> · {p.title || '—'} · {t.round(p.round)}</span></li>)}</ul>
          </section>
        </div>
      </div>
    );
  }

  /* ---------- all countries ---------- */
  const needle = q.trim().toLowerCase();
  const shown = groups.filter(g => !needle || JSON.stringify(g.list.map(r => [r.title, r.data.country, r.data.countryOfficialName, r.data.pointsOfDiscussion, r.data.bilateralAgreements])).toLowerCase().includes(needle));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-serif font-bold text-primary-dark dark:text-white"><FolderOpen size={24} />{t.title}</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">{t.lede}</p>
        </div>
        <div className="relative w-full max-w-xs"><Search size={15} className="absolute start-3 top-3 text-gray-400" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t.search} className="w-full rounded-lg border border-gray-300 bg-white py-2 pe-3 ps-9 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white" /></div>
      </div>
      {shown.length === 0 && <p className="text-gray-500">{t.none}</p>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(g => {
          const open = g.list.filter(r => !(r.data as any).frozen).length;
          return (
            <button key={g.key} data-country-card onClick={() => navigate(`/countries/${slug(g.short)}`)} className="rounded-xl border border-gray-200 bg-white p-4 text-start shadow-sm transition hover:border-primary hover:shadow-md dark:border-gray-700 dark:bg-gray-900">
              <div className="flex items-center gap-3">
                {g.flag ? <img src={g.flag} alt="" className="h-8 w-12 rounded border border-gray-200 object-cover" /> : <Globe className="text-gray-300" />}
                <div className="min-w-0"><div className="truncate font-bold text-gray-900 dark:text-white">{g.name}</div><div className="text-xs text-gray-500">{t.rounds(g.list.length)} · {t.latest}: {dateOf(g.latest) || '—'}</div></div>
              </div>
              <div className="mt-3 flex gap-1.5">
                {open > 0 && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">{t.open}</span>}
                {g.list.length - open > 0 && <span className="inline-flex items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300"><Lock size={10} />{t.closed}: {g.list.length - open}</span>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
