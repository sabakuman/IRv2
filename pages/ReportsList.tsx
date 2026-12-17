import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { MockService } from '../services/mockService';
import { Report, UserProfile } from '../types';
import { Search, Plus, MoreHorizontal, FileText, Lock, Loader2, Eye, Printer, Wand2, Trash2, RotateCcw, Sparkles } from 'lucide-react';
import CountryMark from '../components/ui/CountryMark';

type Tab = 'all' | 'drafts' | 'completed' | 'closed' | 'bin';

const T = {
  en: {
    kicker: 'Bilateral reports', title: 'Reports', newReport: 'New report',
    tabs: { all: 'All', drafts: 'Drafts', completed: 'Completed', closed: 'Closed rounds', bin: 'Bin' } as Record<Tab, string>,
    filter: 'Filter by country or title', country: 'Country', report: 'Report', owner: 'Owner', updated: 'Updated', status: 'Status', actions: 'Actions',
    you: 'You', draft: 'Draft', completedS: 'Completed', closedS: (n: number) => `Round ${n} · closed`, round: (n: number) => `Round ${n}`,
    english: 'English', arabic: 'Arabic', confidential: 'Confidential', open: 'Open', more: 'More actions',
    preview: 'Preview', withAssistant: 'Open with assistant', print: 'Print / Save PDF', classic: 'Open in classic wizard', toBin: 'Move to bin',
    toBinQ: 'Move this report to the bin? An administrator can restore it later.',
    loading: 'Loading reports…', none: 'No reports here.', unknown: 'Unknown user',
    binLede: 'Deleted reports stay here until you restore them or delete them for good.', binEmpty: 'The bin is empty.',
    restore: 'Restore', purge: 'Delete for good', purgeQ: 'Delete for good? This cannot be undone. Its saved copies are removed too.', deletedBy: 'deleted by',
  },
  ar: {
    kicker: 'التقارير الثنائية', title: 'التقارير', newReport: 'تقرير جديد',
    tabs: { all: 'الكل', drafts: 'المسودات', completed: 'المعتمدة', closed: 'جولات مغلقة', bin: 'سلة المحذوفات' } as Record<Tab, string>,
    filter: 'تصفية حسب الدولة أو العنوان', country: 'الدولة', report: 'التقرير', owner: 'المُعِد', updated: 'آخر تحديث', status: 'الحالة', actions: 'إجراءات',
    you: 'أنت', draft: 'مسودة', completedS: 'معتمد', closedS: (n: number) => `الجولة ${n} · مغلقة`, round: (n: number) => `الجولة ${n}`,
    english: 'إنجليزي', arabic: 'عربي', confidential: 'سري', open: 'فتح', more: 'إجراءات أخرى',
    preview: 'معاينة', withAssistant: 'فتح مع المساعد', print: 'طباعة / حفظ PDF', classic: 'فتح في المعالج القديم', toBin: 'نقل إلى السلة',
    toBinQ: 'نقل هذا التقرير إلى سلة المحذوفات؟ يمكن للمسؤول استعادته لاحقاً.',
    loading: 'جارٍ تحميل التقارير…', none: 'لا توجد تقارير هنا.', unknown: 'مستخدم غير معروف',
    binLede: 'التقارير المحذوفة تبقى هنا حتى تستعيدها أو تحذفها نهائياً.', binEmpty: 'السلة فارغة.',
    restore: 'استعادة', purge: 'حذف نهائي', purgeQ: 'حذف نهائي؟ لا يمكن التراجع، وتُحذف نسخه المحفوظة أيضاً.', deletedBy: 'حذفه',
  },
};

const roundOf = (r: Report) => Number((r.data as any)?.round?.number) || 1;

export default function ReportsList() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ar = language === 'ar';
  const t = T[ar ? 'ar' : 'en'];
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const isAdmin = user?.role === 'admin';
  const tab = ((params.get('tab') as Tab) || 'all');
  const [searchTerm, setSearchTerm] = useState(params.get('q') || '');
  useEffect(() => { setSearchTerm(params.get('q') || ''); }, [params.get('q')]);

  const [reports, setReports] = useState<Report[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bin, setBin] = useState<{ id: string; title: string; country: string; deletedAt: string; deletedBy: string }[]>([]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [rs, us, b] = await Promise.all([MockService.getReports(), MockService.getUsers().catch(() => []), isAdmin ? MockService.getBin().catch(() => []) : Promise.resolve([])]);
      setReports(rs); setUsers(us); setBin(b);
    } catch (e) { console.error('Fetch failed', e); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetchData(); }, []);

  const setTab = (k: Tab) => { const p = new URLSearchParams(params); if (k === 'all') p.delete('tab'); else p.set('tab', k); setParams(p, { replace: true }); };
  const binAct = async (fn: () => Promise<void>) => { try { await fn(); await fetchData(); } catch (e: any) { alert(e.message || 'Failed.'); } };

  const moveToBin = async (id: string) => {
    setMenuFor(null);
    if (!isAdmin || !window.confirm(t.toBinQ)) return;
    setBusyId(id);
    try { await MockService.deleteReport(id, user!.role); await fetchData(); }
    catch (e: any) { alert(e?.message || 'Failed to delete report.'); }
    finally { setBusyId(null); }
  };
  const openPrint = (id: string) => {
    setMenuFor(null);
    const win = window.open(`#/print/${id}?lang=${language}`, '_blank');
    if (!win) navigate(`/print/${id}?lang=${language}`);
  };

  const kind = (r: Report): Exclude<Tab, 'all' | 'bin'> => ((r.data as any)?.frozen ? 'closed' : r.status === 'completed' ? 'completed' : 'drafts');
  const counts = useMemo(() => {
    const c: Record<Tab, number> = { all: reports.length, drafts: 0, completed: 0, closed: 0, bin: bin.length };
    reports.forEach(r => { c[kind(r)]++; });
    return c;
  }, [reports, bin]);

  const term = searchTerm.trim().toLowerCase();
  const list = reports
    .filter(r => tab === 'all' || kind(r) === tab)
    .filter(r => !term || `${r.title} ${r.data?.country || ''} ${(r.data as any)?.countryOfficialName || ''}`.toLowerCase().includes(term))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const userName = (id: string) => users.find(u => u.id === id)?.fullName || (id === user?.id ? user?.fullName : '') || t.unknown;
  const fmt = (d: string) => new Date(d).toLocaleString(ar ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const tabs: Tab[] = isAdmin ? ['all', 'drafts', 'completed', 'closed', 'bin'] : ['all', 'drafts', 'completed', 'closed'];

  const pill = (r: Report) => {
    const k = kind(r);
    if (k === 'closed') return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#e9edf2] px-2.5 py-0.5 text-xs font-semibold text-[#3b4656]"><Lock size={11} />{t.closedS(roundOf(r))}</span>;
    if (k === 'completed') return <span className="whitespace-nowrap rounded-full bg-[#e7f2ec] px-2.5 py-0.5 text-xs font-semibold text-[#2e7556]">{t.completedS}</span>;
    return <span className="whitespace-nowrap rounded-full bg-[#fbf1e2] px-2.5 py-0.5 text-xs font-semibold text-[#8a5414]">{t.draft}</span>;
  };

  return (
    <div data-reports className="mx-auto max-w-[1180px] space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-accent">{t.kicker}</div>
          <h1 className="mt-1.5 text-3xl font-bold text-primary">{t.title}</h1>
        </div>
        <button onClick={() => navigate('/wizard')} className="ms-auto inline-flex h-11 items-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-light"><Plus size={18} />{t.newReport}</button>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border">
        {tabs.map(k => (
          <button key={k} data-tab={k} onClick={() => setTab(k)} aria-pressed={tab === k}
            className={`-mb-px border-b-2 py-3 text-sm ${tab === k ? 'border-accent font-semibold text-primary' : 'border-transparent text-gray-600 hover:text-primary'}`}>
            {t.tabs[k]} <span className="font-normal text-muted-foreground">{counts[k]}</span>
          </button>
        ))}
        {tab !== 'bin' && (
          <label className="mb-2 ms-auto flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-[13px] text-muted-foreground">
            <Search size={14} />
            <input data-filter value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder={t.filter} aria-label={t.filter} className="w-52 bg-transparent text-gray-900 outline-none" />
          </label>
        )}
      </div>

      {tab === 'bin' ? (
        <div data-bin className="rounded-xl border border-border bg-white px-6 py-5">
          <p className="mb-3 text-sm text-muted-foreground">{t.binLede}</p>
          {bin.length === 0 ? <p className="text-sm text-muted-foreground">{t.binEmpty}</p> : (
            <div className="divide-y divide-[#e9edf2]">
              {bin.map(b => (
                <div key={b.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <CountryMark name={b.country} />
                  <div className="min-w-0 flex-1"><div className="font-semibold text-gray-900">{b.title}</div><div className="text-xs text-muted-foreground">{b.country} · {new Date(b.deletedAt).toLocaleString(ar ? 'ar-AE' : 'en-GB')} · {t.deletedBy} {b.deletedBy}</div></div>
                  <button onClick={() => binAct(() => MockService.restoreFromBin(b.id))} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-input px-3 text-[13px] font-semibold text-primary hover:bg-gray-50"><RotateCcw size={14} />{t.restore}</button>
                  <button onClick={() => { if (window.confirm(t.purgeQ)) binAct(() => MockService.purgeFromBin(b.id)); }} className="h-9 px-2 text-[13px] font-semibold text-[#9b3434] hover:underline">{t.purge}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-white">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" />{t.loading}</div>
          ) : list.length === 0 ? (
            <div className="p-12 text-center text-sm text-muted-foreground"><FileText size={40} className="mx-auto mb-3 text-gray-300" />{t.none}</div>
          ) : (
            <div className="overflow-x-auto lg:overflow-visible">
              <table className="w-full min-w-[760px] text-start text-sm">
                <thead>
                  <tr className="text-[12px] uppercase tracking-[.06em] text-muted-foreground">
                    <th className="px-5 py-3.5 text-start font-semibold">{t.country}</th>
                    <th className="px-3 py-3.5 text-start font-semibold">{t.report}</th>
                    <th className="px-3 py-3.5 text-start font-semibold">{t.owner}</th>
                    <th className="px-3 py-3.5 text-start font-semibold">{t.updated}</th>
                    <th className="px-3 py-3.5 text-start font-semibold">{t.status}</th>
                    <th className="px-5 py-3.5"><span className="sr-only">{t.actions}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {list.map(r => {
                    const d: any = r.data;
                    const mine = r.userId === user?.id;
                    return (
                      <tr key={r.id} data-report-row className={`border-t border-[#e9edf2] ${busyId === r.id ? 'pointer-events-none opacity-50' : ''}`}>
                        <td className="px-5 py-4"><div className="flex items-center gap-2.5"><CountryMark name={d?.country} flag={d?.flagUrl} /><b className="text-gray-900">{d?.country || '—'}</b></div></td>
                        <td className="px-3 py-4">
                          <button onClick={() => navigate(`/wizard/${r.id}`)} className="text-start font-semibold text-gray-900 hover:text-primary hover:underline">{r.title}</button>
                          {d?.confidential && <span className="ms-2 rounded-full bg-[#f8e9e9] px-2 py-0.5 text-[11px] font-semibold text-[#9b3434]">{t.confidential}</span>}
                          <div className="mt-0.5 text-xs text-muted-foreground">{t.round(roundOf(r))} · {d?.contentLanguage === 'ar' ? t.arabic : t.english}</div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 text-gray-700">{userName(r.userId)}{mine && <span className="ms-2 rounded-full bg-[#e9edf2] px-2 py-0.5 text-[11px] font-semibold text-[#24527f]">{t.you}</span>}</td>
                        <td className="whitespace-nowrap px-3 py-4 text-gray-700">{fmt(r.updatedAt)}</td>
                        <td className="px-3 py-4">{pill(r)}</td>
                        <td className="relative whitespace-nowrap px-5 py-4 text-end">
                          <button data-open onClick={() => navigate(`/wizard/${r.id}`)} className="inline-flex h-9 items-center rounded-lg border border-input px-3.5 text-[13px] font-semibold text-primary-light hover:bg-gray-50">{t.open}</button>
                          <button data-menu onClick={() => setMenuFor(menuFor === r.id ? null : r.id)} aria-label={t.more} aria-expanded={menuFor === r.id}
                            className={`ms-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 ${menuFor === r.id ? 'border border-input bg-white' : ''}`}><MoreHorizontal size={18} /></button>
                          {menuFor === r.id && (
                            <>
                              <div className="fixed inset-0 z-30" onClick={() => setMenuFor(null)} />
                              <div data-row-menu className="absolute end-5 top-14 z-40 w-56 rounded-xl border border-border bg-white p-1.5 text-start text-[13px] shadow-xl">
                                {!(r.data as any)?.frozen && <button data-open-assistant onClick={() => { setMenuFor(null); navigate(`/wizard/${r.id}?assistant=1`); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 hover:bg-gray-50"><Sparkles size={15} className="text-[#a3803f]" />{t.withAssistant}</button>}
                                <button onClick={() => { setMenuFor(null); navigate(`/print/${r.id}?lang=${language}`); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 hover:bg-gray-50"><Eye size={15} className="text-gray-500" />{t.preview}</button>
                                <button onClick={() => openPrint(r.id)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 hover:bg-gray-50"><Printer size={15} className="text-gray-500" />{t.print}</button>
                                <button onClick={() => { setMenuFor(null); navigate(`/wizard-classic/${r.id}`); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 hover:bg-gray-50"><Wand2 size={15} className="text-gray-500" />{t.classic}</button>
                                {isAdmin && <><div className="my-1 h-px bg-[#e9edf2]" />
                                  <button data-to-bin onClick={() => moveToBin(r.id)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-[#9b3434] hover:bg-[#f8e9e9]"><Trash2 size={15} />{t.toBin}</button></>}
                              </div>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
