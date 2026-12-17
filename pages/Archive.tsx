import React, { useEffect, useMemo, useState } from 'react';
import { Archive as ArchiveIcon, Search, Eye } from 'lucide-react';
import { MockService, ReportVersion } from '../services/mockService';
import { useLanguage } from '../context/LanguageContext';
import { VERSION_KIND, kindLabel } from '../components/report/versionLabels';

/* Admin archive: every completed, exported (PDF) and round-closed copy of every report. */
export default function Archive() {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const lang = ar ? 'ar' : 'en';
  const [rows, setRows] = useState<ReportVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');

  useEffect(() => { MockService.getArchive().then(r => { setRows(r); setLoading(false); }); }, []);

  const shown = useMemo(() => rows.filter(r => (!kind || r.kind === kind) && (!q || `${r.title} ${r.country} ${r.userName}`.toLowerCase().includes(q.toLowerCase()))), [rows, q, kind]);
  const open = (r: ReportVersion) => window.open(`#/version/${r.id}?lang=${lang}`, '_blank');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-serif font-bold text-primary-dark dark:text-white"><ArchiveIcon size={24} />{ar ? 'الأرشيف' : 'Archive'}</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">{ar ? 'نسخة من كل تقرير عند اكتماله، وعند فتح أو طباعة ملف PDF الخاص به، وعند إغلاق الجولة. هذه النسخ لا تُحذف.' : 'A copy of every report when it was completed, when its PDF was opened or printed, and when its round was closed. These copies are never removed.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={kind} onChange={e => setKind(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white">
            <option value="">{ar ? 'كل الأنواع' : 'All kinds'}</option>
            {['completed', 'exported', 'round-closed'].map(k => <option key={k} value={k}>{kindLabel(k, lang)}</option>)}
          </select>
          <div className="relative"><Search size={15} className="absolute start-3 top-3 text-gray-400" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={ar ? 'ابحث بالدولة أو العنوان…' : 'Search country or title…'} className="w-64 rounded-lg border border-gray-300 bg-white py-2 pe-3 ps-9 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white" /></div>
        </div>
      </div>
      {loading ? <p className="text-sm text-gray-500">…</p> : shown.length === 0 ? <p className="text-sm text-gray-500">{ar ? 'لا توجد نسخ بعد.' : 'No copies yet.'}</p> : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800">
              <tr><th className="px-3 py-2 text-start">{ar ? 'التاريخ' : 'When'}</th><th className="px-3 py-2 text-start">{ar ? 'الدولة' : 'Country'}</th><th className="px-3 py-2 text-start">{ar ? 'التقرير' : 'Report'}</th><th className="px-3 py-2 text-start">{ar ? 'النوع' : 'Kind'}</th><th className="px-3 py-2 text-start">{ar ? 'بواسطة' : 'By'}</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {shown.map(r => (
                <tr key={r.id} data-archive-row className="text-gray-700 dark:text-gray-300">
                  <td className="whitespace-nowrap px-3 py-2">{new Date(r.at).toLocaleString(ar ? 'ar-AE' : 'en-GB')}</td>
                  <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{r.country || '—'}</td>
                  <td className="max-w-[360px] truncate px-3 py-2" title={r.title}>{r.title}</td>
                  <td className="px-3 py-2"><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${(VERSION_KIND[r.kind] || VERSION_KIND.save).cls}`}>{kindLabel(r.kind, lang)}</span></td>
                  <td className="px-3 py-2">{r.userName || '—'}</td>
                  <td className="px-3 py-2 text-end"><button onClick={() => open(r)} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-800"><Eye size={13} />{ar ? 'عرض' : 'View'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
