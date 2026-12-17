import React, { useEffect, useState } from 'react';
import { Globe2, ScrollText, X, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { WebLookups } from '../services/aiProviders';

/* Settings > Web lookups: what the server may read from the public web, and a log of every request. */
const T = {
  en: {
    title: 'Web lookups (one-way)', on: 'Web lookups are ON', off: 'Web lookups are OFF',
    lede: 'When you fetch country data or ask the assistant for current figures, the server first reads public data and gives it to Compass. Only the country name goes out — never anything from your reports, notes or contacts.',
    sources: 'Sources it may read', list: ['World Bank Open Data — population, GDP, inflation, unemployment, labour force, education', 'REST Countries — official name, capital, languages, currency', 'Wikipedia (English) — short introductions found with fixed searches such as “Labour in <country>”'],
    turnOff: 'Turn off', turnOn: 'Turn on', show: 'Show requests sent', logTitle: 'Requests sent to the web (last 200)', none: 'No requests yet.', cols: ['When', 'Triggered by', 'Site', 'Request', 'Result'],
    userOff: 'Web lookups are turned off by an administrator; figures come from Compass alone.',
  },
  ar: {
    title: 'البحث في الويب (باتجاه واحد)', on: 'البحث في الويب مفعّل', off: 'البحث في الويب متوقف',
    lede: 'عند جلب بيانات الدولة أو سؤال المساعد عن أرقام حديثة، يقرأ الخادم أولاً بيانات عامة ويقدّمها إلى Compass. لا يخرج سوى اسم الدولة — ولا شيء من تقاريرك أو ملاحظاتك أو جهات الاتصال.',
    sources: 'المصادر المسموح بقراءتها', list: ['البنك الدولي — السكان والناتج والتضخم والبطالة والقوى العاملة والتعليم', 'REST Countries — الاسم الرسمي والعاصمة واللغات والعملة', 'ويكيبيديا (الإنجليزية) — مقدمات قصيرة عبر عمليات بحث ثابتة مثل «Labour in <الدولة>»'],
    turnOff: 'إيقاف', turnOn: 'تفعيل', show: 'عرض الطلبات المرسلة', logTitle: 'الطلبات المرسلة إلى الويب (آخر 200)', none: 'لا توجد طلبات بعد.', cols: ['الوقت', 'بواسطة', 'الموقع', 'الطلب', 'النتيجة'],
    userOff: 'أوقف المسؤول البحث في الويب؛ الأرقام تأتي من Compass وحده.',
  },
};
const btnCls = 'inline-flex h-10 items-center gap-1.5 rounded-lg border border-input bg-white px-3.5 text-sm font-semibold text-gray-700 hover:bg-gray-50';

export default function WebLookupsCard() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ar = language === 'ar';
  const t = T[ar ? 'ar' : 'en'];
  const isAdmin = user?.role === 'admin';
  const [on, setOn] = useState(true);
  const [log, setLog] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { WebLookups.get().then(r => setOn(r.webEnabled)); }, []);
  return (
    <div data-web-card className="mt-6 space-y-4 border-t border-border pt-6">
      <h3 className="flex items-center gap-2 font-bold text-primary"><Globe2 size={17} className="text-accent" />{t.title}</h3>
      <p className="text-sm text-muted-foreground">{t.lede}</p>
      <div className="rounded-lg border border-border bg-[#f8fafb] p-4 text-sm">
        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-gray-800"><ShieldCheck size={15} className="text-[#2e7556]" />{t.sources}</div>
        <ul className="list-disc space-y-1 ps-5 text-gray-600">{t.list.map(x => <li key={x}>{x}</li>)}</ul>
      </div>
      {isAdmin ? (
        <div data-web-master className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${on ? 'border-[#bfdccb] bg-[#f3faf6]' : 'border-red-200 bg-red-50'}`}>
          <span className="font-semibold text-gray-900">{on ? t.on : t.off}</span>
          <button data-web-toggle onClick={() => WebLookups.set(!on).then(r => setOn(r.webEnabled)).catch(e => setErr(e.message))} className={btnCls}>{on ? t.turnOff : t.turnOn}</button>
        </div>
      ) : !on ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{t.userOff}</p> : null}
      {err && <p className="text-sm text-red-700">{err}</p>}
      {isAdmin && (log === null
        ? <button data-web-log onClick={() => WebLookups.log().then(setLog).catch(e => setErr(e.message))} className={btnCls}><ScrollText size={15} />{t.show}</button>
        : (
          <div data-web-log-table className="rounded-lg border border-border">
            <div className="flex items-center justify-between border-b border-border px-3 py-2"><span className="text-sm font-semibold text-gray-900">{t.logTitle}</span><button onClick={() => setLog(null)} aria-label="Close" className="text-gray-400 hover:text-gray-600"><X size={15} /></button></div>
            {log.length === 0 ? <p className="p-3 text-sm text-muted-foreground">{t.none}</p> : (
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#f5f7f9] text-gray-500"><tr>{t.cols.map(c => <th key={c} className="px-2 py-1.5 text-start">{c}</th>)}</tr></thead>
                  <tbody className="divide-y divide-[#e9edf2]">
                    {log.map(l => (
                      <tr key={l.id} className="text-gray-700">
                        <td className="whitespace-nowrap px-2 py-1.5">{new Date(l.at).toLocaleString(ar ? 'ar-AE' : 'en-GB')}</td>
                        <td className="px-2 py-1.5">{l.userName || '—'}</td>
                        <td className="px-2 py-1.5">{l.host}</td>
                        <td className="max-w-[340px] truncate px-2 py-1.5 font-mono text-[11px]" dir="ltr" title={decodeURIComponent(l.path)}>{decodeURIComponent(l.path)}</td>
                        <td className={`px-2 py-1.5 font-semibold ${l.status >= 200 && l.status < 300 ? 'text-[#2e7556]' : 'text-amber-600'}`}>{l.status || 'no reply'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
