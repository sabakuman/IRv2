import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { MockService } from '../services/mockService';
import { Report } from '../types';
import { Plus, ArrowRight, Pencil, X, Save, Megaphone } from 'lucide-react';
import CountryMark from '../components/ui/CountryMark';

const T = {
  en: {
    morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening',
    newReport: 'New report', drafts: 'Drafts in progress', completed: 'Completed reports', countries: 'Countries on file', actions: 'Open MoU actions',
    continue: 'Continue where you left off', allReports: 'All reports', noDrafts: 'No drafts in progress. Start a new report to see it here.',
    sections: (a: number, b: number) => `${a} of ${b} sections started`, saved: 'saved',
    draft: 'Draft', confidential: 'Confidential', round: (n: number) => `Round ${n}`,
    coming: 'Coming up', nothingComing: 'No upcoming MoU meetings, actions or expiries.',
    meeting: 'MoU meeting', action: 'Action due', expiry: 'MoU expires',
    files: 'Country files', openAll: 'Open all', noFiles: 'Country files appear once a report has a country.',
    rounds: (n: number) => `${n} ${n === 1 ? 'round' : 'rounds'}`, open: 'open', closed: 'closed',
    notice: 'Notice', edit: 'Edit', addNotice: 'Add a notice', save: 'Save', cancel: 'Cancel', noticeEn: 'Notice (English)', noticeAr: 'Notice (Arabic)',
  },
  ar: {
    morning: 'صباح الخير', afternoon: 'مساء الخير', evening: 'مساء الخير',
    newReport: 'تقرير جديد', drafts: 'مسودات قيد العمل', completed: 'تقارير معتمدة', countries: 'دول في الملفات', actions: 'إجراءات مذكرات مفتوحة',
    continue: 'تابع من حيث توقفت', allReports: 'كل التقارير', noDrafts: 'لا توجد مسودات حالياً. أنشئ تقريراً جديداً ليظهر هنا.',
    sections: (a: number, b: number) => `${a} من ${b} أقسام بدأت`, saved: 'حُفظ',
    draft: 'مسودة', confidential: 'سري', round: (n: number) => `الجولة ${n}`,
    coming: 'القادم', nothingComing: 'لا توجد اجتماعات أو إجراءات أو انتهاء مذكرات قادمة.',
    meeting: 'اجتماع مذكرة', action: 'إجراء مستحق', expiry: 'انتهاء مذكرة',
    files: 'ملفات الدول', openAll: 'فتح الكل', noFiles: 'تظهر ملفات الدول بعد إضافة دولة إلى تقرير.',
    rounds: (n: number) => `${n} ${n === 1 ? 'جولة' : 'جولات'}`, open: 'مفتوحة', closed: 'مغلقة',
    notice: 'إشعار', edit: 'تعديل', addNotice: 'إضافة إشعار', save: 'حفظ', cancel: 'إلغاء', noticeEn: 'الإشعار (إنجليزي)', noticeAr: 'الإشعار (عربي)',
  },
};

const keyOf = (c: string) => String(c || '').trim().toLowerCase().replace(/\s+/g, ' ');
const roundOf = (r: Report) => Number((r.data as any)?.round?.number) || 1;
const isFuture = (d?: string) => !!d && new Date(d).getTime() >= new Date(new Date().toDateString()).getTime();

/* Which parts of a draft have something in them — a rough "how far along" for the dashboard only */
const progressOf = (d: any) => {
  const parts = [
    !!d?.executiveSummary?.trim(),
    !!d?.uaeWorkforceStats?.mohre?.totalPrivate?.value,
    (d?.bilateralAgreements || []).length + (d?.trackerAgreements || []).length > 0,
    (d?.recentInteractions || []).length > 0,
    (d?.pointsOfDiscussion || []).length > 0,
    (d?.previousAgreementsAndUpdates || []).length > 0,
    (d?.delegations?.partner || []).length > 0,
  ];
  return { done: parts.filter(Boolean).length, total: parts.length };
};

export default function Dashboard() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ar = language === 'ar';
  const t = T[ar ? 'ar' : 'en'];
  const navigate = useNavigate();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [mous, setMous] = useState<any[]>([]);
  const [updates, setUpdates] = useState<any[]>([]);
  const [actions, setActions] = useState<any[]>([]);
  const [announcement, setAnnouncement] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [msgEn, setMsgEn] = useState('');
  const [msgAr, setMsgAr] = useState('');

  useEffect(() => {
    const j = (u: string) => fetch(u).then(r => (r.ok ? r.json() : [])).catch(() => []);
    Promise.all([MockService.getReports(), MockService.getAnnouncement().catch(() => null), j('/api/mou'), j('/api/mou/updates/all'), j('/api/mou/actions/all')])
      .then(([rs, ann, m, u, a]) => {
        setReports(rs); setAnnouncement(ann); setMsgEn(ann?.message_en || ''); setMsgAr(ann?.message_ar || '');
        setMous(Array.isArray(m) ? m : []); setUpdates(Array.isArray(u) ? u : []); setActions(Array.isArray(a) ? a : []);
      })
      .finally(() => setLoading(false));
  }, []);

  const saveNotice = async () => {
    const data = { message_en: msgEn, message_ar: msgAr, updatedAt: new Date().toISOString(), updatedBy: user?.fullName || 'Admin' };
    await MockService.updateAnnouncement(data);
    setAnnouncement({ ...announcement, ...data });
    setEditing(false);
  };

  const drafts = useMemo(() => reports.filter(r => r.status !== 'completed' && !(r.data as any)?.frozen)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')), [reports]);
  const completed = reports.filter(r => r.status === 'completed').length;

  const countries = useMemo(() => {
    const m = new Map<string, Report[]>();
    reports.filter(r => r.data?.country?.trim()).forEach(r => { const k = keyOf(r.data.country); m.set(k, [...(m.get(k) || []), r]); });
    return [...m.entries()].map(([k, list]) => {
      const latest = [...list].sort((a, b) => roundOf(a) - roundOf(b))[list.length - 1];
      return { key: k, name: latest.data.country, flag: (latest.data as any).flagUrl, rounds: list.length, open: !(latest.data as any).frozen, at: latest.updatedAt || '' };
    }).sort((a, b) => b.at.localeCompare(a.at));
  }, [reports]);

  const openActions = actions.filter(a => a.status !== 'closed');
  const coming = useMemo(() => {
    const mt = (x: any) => (ar ? x.mou_title_ar || x.mou_title_en : x.mou_title_en || x.mou_title_ar) || '';
    const items: { date: string; kind: string; title: string; sub: string; warn?: boolean; to: string }[] = [];
    updates.filter(u => isFuture(u.date)).forEach(u => items.push({ date: u.date, kind: t.meeting, title: (ar ? u.title_ar || u.title_en : u.title_en || u.title_ar) || mt(u), sub: mt(u), to: `/mou/${u.mou_id}` }));
    openActions.filter(a => a.due_date).forEach(a => items.push({ date: a.due_date, kind: t.action, title: a.title || '', sub: mt(a), warn: !isFuture(a.due_date), to: `/mou/${a.mou_id}` }));
    const soon = Date.now() + 1000 * 60 * 60 * 24 * 180;
    mous.filter(m => m.expiry_date && isFuture(m.expiry_date) && new Date(m.expiry_date).getTime() < soon)
      .forEach(m => items.push({ date: m.expiry_date, kind: t.expiry, title: (ar ? m.title_ar || m.title_en : m.title_en || m.title_ar) || '', sub: (ar ? m.country_name_ar : m.country_name_en) || '', warn: true, to: `/mou/${m.id}` }));
    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  }, [updates, openActions, mous, ar]);

  const hour = new Date().getHours();
  const hello = hour < 12 ? t.morning : hour < 18 ? t.afternoon : t.evening;
  const firstName = (user?.fullName || '').split(' ')[0];
  const today = new Date().toLocaleDateString(ar ? 'ar-AE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtShort = (d: string) => new Date(d).toLocaleString(ar ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const notice = ar ? announcement?.message_ar || announcement?.message_en : announcement?.message_en || announcement?.message_ar;
  const isAdmin = user?.role === 'admin';

  const Stat = ({ label, value, warn, to }: { label: string; value: number | string; warn?: boolean; to?: string }) => (
    <button onClick={() => to && navigate(to)} className="rounded-xl border border-border bg-white px-5 py-4 text-start transition hover:border-primary-light/40">
      <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-muted-foreground">{label}</div>
      <div className={`mt-1.5 text-3xl font-bold ${warn ? 'text-[#a8691b]' : 'text-primary'}`}>{loading ? '…' : value}</div>
    </button>
  );

  return (
    <div data-dashboard className="mx-auto max-w-[1180px] space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-accent">{today}</div>
          <h1 className="mt-1.5 text-3xl font-bold text-primary">{hello}{firstName ? `${ar ? '،' : ','} ${firstName}` : ''}</h1>
        </div>
        <button onClick={() => navigate('/wizard')} className="ms-auto inline-flex h-11 items-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-light">
          <Plus size={18} />{t.newReport}
        </button>
      </div>

      {(notice || isAdmin) && !editing && (notice ? (
        <div data-notice className="flex items-start gap-3 rounded-xl border border-[#ecdcbc] bg-[#fbf6ec] px-5 py-3.5 text-sm text-[#5c4a22]">
          <Megaphone size={18} className="mt-0.5 shrink-0 text-accent" />
          <p className="flex-1 whitespace-pre-wrap leading-relaxed">{notice}</p>
          {isAdmin && <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#7a5f2c] hover:underline"><Pencil size={12} />{t.edit}</button>}
        </div>
      ) : (
        <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-primary"><Megaphone size={14} />{t.addNotice}</button>
      ))}
      {editing && (
        <div className="space-y-3 rounded-xl border border-border bg-white p-5">
          <label className="block text-xs font-semibold text-gray-600">{t.noticeEn}
            <textarea value={msgEn} onChange={e => setMsgEn(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-input p-2.5 text-sm font-normal" /></label>
          <label className="block text-xs font-semibold text-gray-600">{t.noticeAr}
            <textarea dir="rtl" value={msgAr} onChange={e => setMsgAr(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-input p-2.5 text-sm font-normal font-arabic" /></label>
          <div className="flex justify-end gap-2">
            <button onClick={() => setEditing(false)} className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-gray-600 hover:bg-gray-100"><X size={14} />{t.cancel}</button>
            <button onClick={saveNotice} className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary px-4 text-sm font-semibold text-white"><Save size={14} />{t.save}</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t.drafts} value={drafts.length} to="/reports?tab=drafts" />
        <Stat label={t.completed} value={completed} to="/reports?tab=completed" />
        <Stat label={t.countries} value={countries.length} to="/countries" />
        <Stat label={t.actions} value={openActions.length} warn={openActions.length > 0} to="/mous" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="rounded-xl border border-border bg-white px-6 py-5">
          <div className="flex items-center"><h2 className="text-base font-bold text-primary">{t.continue}</h2>
            <button onClick={() => navigate('/reports')} className="ms-auto inline-flex items-center gap-1 text-[13px] font-semibold text-primary-light hover:underline">{t.allReports}<ArrowRight size={14} className="rtl:rotate-180" /></button></div>
          <div className="mt-2">
            {!loading && drafts.length === 0 && <p className="py-6 text-sm text-muted-foreground">{t.noDrafts}</p>}
            {drafts.slice(0, 4).map((r, i) => {
              const d: any = r.data; const p = progressOf(d);
              return (
                <button key={r.id} data-continue onClick={() => navigate(`/wizard/${r.id}`)} className={`flex w-full items-center gap-3.5 py-3.5 text-start ${i ? 'border-t border-[#e9edf2]' : ''}`}>
                  <CountryMark name={d?.country} flag={d?.flagUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-gray-900">{d?.countryOfficialName || d?.country || r.title}{roundOf(r) > 1 ? ` — ${t.round(roundOf(r))}` : ''}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{t.sections(p.done, p.total)} · {t.saved} {fmtShort(r.updatedAt)}</span>
                  </span>
                  <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-[#e9edf2] sm:block" aria-hidden="true"><span className="block h-full bg-accent" style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} /></span>
                  {d?.confidential ? <span className="rounded-full bg-[#f8e9e9] px-2.5 py-0.5 text-xs font-semibold text-[#9b3434]">{t.confidential}</span>
                    : <span className="rounded-full bg-[#fbf1e2] px-2.5 py-0.5 text-xs font-semibold text-[#8a5414]">{t.draft}</span>}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-white px-6 py-5">
          <h2 className="text-base font-bold text-primary">{t.coming}</h2>
          <div className="mt-4 space-y-3.5">
            {!loading && coming.length === 0 && <p className="text-sm text-muted-foreground">{t.nothingComing}</p>}
            {coming.map((c, i) => {
              const dt = new Date(c.date);
              return (
                <button key={i} data-coming onClick={() => navigate(c.to)} className="flex w-full gap-3.5 text-start">
                  <span className="w-12 shrink-0 text-center">
                    <span className="block text-[11px] font-bold uppercase text-accent">{dt.toLocaleDateString(ar ? 'ar-AE' : 'en-GB', { month: 'short' })}</span>
                    <span className="block text-[22px] font-bold leading-tight text-primary">{dt.getDate()}</span>
                  </span>
                  <span className="min-w-0 text-[13px] leading-snug">
                    <span className="block truncate font-semibold text-gray-900">{c.title}</span>
                    <span className={`block truncate ${c.warn ? 'text-[#9b3434]' : 'text-muted-foreground'}`}>{c.kind}{c.sub && c.sub !== c.title ? ` · ${c.sub}` : ''}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-border bg-white px-6 py-5">
        <div className="flex items-center"><h2 className="text-base font-bold text-primary">{t.files}</h2>
          <button onClick={() => navigate('/countries')} className="ms-auto inline-flex items-center gap-1 text-[13px] font-semibold text-primary-light hover:underline">{t.openAll}<ArrowRight size={14} className="rtl:rotate-180" /></button></div>
        {!loading && countries.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t.noFiles}</p>}
        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {countries.slice(0, 8).map(c => (
            <button key={c.key} data-country onClick={() => navigate(`/countries/${encodeURIComponent(c.key)}`)} className="flex items-center gap-3 rounded-[10px] border border-border p-3.5 text-start hover:border-primary-light/40">
              <CountryMark name={c.name} flag={c.flag} />
              <span className="min-w-0 text-[13px]"><b className="block truncate text-gray-900">{c.name}</b><span className="text-muted-foreground">{t.rounds(c.rounds)} · {c.open ? t.open : t.closed}</span></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
