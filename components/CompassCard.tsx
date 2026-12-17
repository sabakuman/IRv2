import React, { useEffect, useState } from 'react';
import { Loader2, CheckCircle2, AlertCircle, Play, Save, Power, ScrollText, X, Eye, EyeOff, Unplug } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Compass, CompassStatus, AppSettings } from '../services/aiProviders';

/* Settings > AI connections. Core42 Compass is the only AI the app uses:
   field fetches, the summary draft and the report assistant chat all go through it. */

const T = {
  en: {
    connected: 'Connected', notConnected: 'Not connected', model: 'Model', address: 'Address', key: 'API key',
    notConnectedUser: 'An administrator needs to connect Core42 Compass before AI features work.',
    connectLede: 'Paste the API key from your Compass account. The key is kept on the server and never shown again.',
    modelHelp: 'A model your Compass subscription includes, e.g. gpt-4.1, gpt-4o or jais.', addressHelp: (d: string) => `Leave empty for ${d}. Change it only if your organisation uses its own Compass address.`,
    keyKeep: (h: string) => `Leave empty to keep the saved key (${h}).`, test: 'Test', save: 'Save', connect: 'Connect Compass', disconnect: 'Disconnect',
    disconnectQ: 'Disconnect Compass? AI features stop working until it is connected again.', saved: 'Saved.', ok: (r: string, s: string) => `Compass replied “${r}” in ${s}s.`,
    on: 'AI is ON', off: 'AI is OFF', switchLede: 'When off, nothing is sent to Compass and all AI buttons and the report assistant are disabled. Single reports can also be marked “Confidential — no AI”.',
    turnOff: 'Turn AI off', turnOn: 'Turn AI on', offQ: 'Turn AI off for everyone?', offUser: 'AI is turned off for this app by an administrator.',
    showLog: 'Show recent AI use', logTitle: 'Recent AI use (last 200)', none: 'No AI requests yet.', cols: ['When', 'Who', 'AI', 'For', 'Report', 'Size', 'Result'],
  },
  ar: {
    connected: 'متصل', notConnected: 'غير متصل', model: 'النموذج', address: 'العنوان', key: 'مفتاح API',
    notConnectedUser: 'يجب أن يربط المسؤول Core42 Compass قبل أن تعمل ميزات الذكاء الاصطناعي.',
    connectLede: 'ألصق مفتاح API من حساب Compass. يُحفظ المفتاح على الخادم ولا يُعرض مرة أخرى.',
    modelHelp: 'نموذج متاح في اشتراك Compass، مثل gpt-4.1 أو gpt-4o أو jais.', addressHelp: (d: string) => `اتركه فارغاً لاستخدام ${d}. غيّره فقط إذا كان لجهتك عنوان Compass خاص.`,
    keyKeep: (h: string) => `اتركه فارغاً للإبقاء على المفتاح المحفوظ (${h}).`, test: 'اختبار', save: 'حفظ', connect: 'ربط Compass', disconnect: 'فصل',
    disconnectQ: 'فصل Compass؟ تتوقف ميزات الذكاء الاصطناعي حتى يُربط مجدداً.', saved: 'تم الحفظ.', ok: (r: string, s: string) => `ردّ Compass بـ «${r}» خلال ${s} ث.`,
    on: 'الذكاء الاصطناعي مفعّل', off: 'الذكاء الاصطناعي متوقف', switchLede: 'عند الإيقاف لا يُرسل أي شيء إلى Compass وتتعطل أزرار الذكاء الاصطناعي ومساعد التقرير. ويمكن أيضاً وسم تقرير بعينه بأنه «سري — بدون ذكاء اصطناعي».',
    turnOff: 'إيقاف', turnOn: 'تفعيل', offQ: 'إيقاف الذكاء الاصطناعي للجميع؟', offUser: 'أوقف المسؤول الذكاء الاصطناعي في هذا التطبيق.',
    showLog: 'عرض آخر استخدامات الذكاء الاصطناعي', logTitle: 'آخر الاستخدامات (آخر 200)', none: 'لا توجد طلبات بعد.', cols: ['الوقت', 'المستخدم', 'الذكاء', 'الغرض', 'التقرير', 'الحجم', 'النتيجة'],
  },
};

const inputCls = 'w-full rounded-lg border border-input bg-white px-3 py-2.5 text-sm outline-none focus:border-primary-light';
const primaryBtn = 'inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-light disabled:opacity-50';
const btnCls = 'inline-flex h-10 items-center gap-1.5 rounded-lg border border-input bg-white px-3.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';

export default function CompassCard() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ar = language === 'ar';
  const t = T[ar ? 'ar' : 'en'];
  const isAdmin = user?.role === 'admin';
  const [st, setSt] = useState<CompassStatus | null>(null);
  const [form, setForm] = useState({ model: '', baseUrl: '', apiKey: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'test' | 'del'>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiOn, setAiOn] = useState(true);
  const [log, setLog] = useState<any[] | null>(null);

  const load = async () => { const s = await Compass.get(); setSt(s); setForm({ model: s.model, baseUrl: s.baseUrl, apiKey: '' }); };
  useEffect(() => { load().catch(e => setMsg({ ok: false, text: e.message })); AppSettings.get().then(r => setAiOn(r.aiEnabled)); }, []);

  const run = async (k: 'save' | 'test' | 'del', fn: () => Promise<void>) => { setBusy(k); setMsg(null); try { await fn(); } catch (e: any) { setMsg({ ok: false, text: e.message || String(e) }); } finally { setBusy(''); } };
  const save = () => run('save', async () => { await Compass.save(form); await load(); setMsg({ ok: true, text: t.saved }); });
  const test = () => run('test', async () => { const r = await Compass.test(form); setMsg(r.ok ? { ok: true, text: t.ok(r.reply || '', ((r.ms || 0) / 1000).toFixed(1)) } : { ok: false, text: r.error || 'Failed.' }); });
  const disconnect = () => { if (window.confirm(t.disconnectQ)) run('del', async () => { await Compass.disconnect(); await load(); }); };
  const toggleAI = async () => { if (aiOn && !window.confirm(t.offQ)) return; try { const r = await AppSettings.setAI(!aiOn); setAiOn(r.aiEnabled); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };

  if (!st) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={15} className="animate-spin" />…</div>;

  return (
    <div data-compass className="space-y-5">
      <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border p-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0d2c4f] text-sm font-bold text-[#e4c486]">C42</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-gray-900">Core42 Compass</span>
            <span data-compass-status={st.connected ? 'on' : 'off'} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.connected ? 'bg-[#e7f2ec] text-[#2e7556]' : 'bg-[#fbf1e2] text-[#8a5414]'}`}>{st.connected ? t.connected : t.notConnected}</span></div>
          <div className="mt-0.5 text-xs text-muted-foreground">{st.connected ? `${t.model}: ${st.model}${st.baseUrl ? ` · ${st.baseUrl.replace(/^https?:\/\//, '')}` : ''} · ${t.key} ${st.keyHint}` : isAdmin ? t.connectLede : t.notConnectedUser}</div>
        </div>
        {isAdmin && st.connected && <button onClick={disconnect} disabled={!!busy} className={btnCls}><Unplug size={15} />{t.disconnect}</button>}
      </div>

      {isAdmin && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-gray-600">{t.key}
            <div className="relative mt-1"><input data-compass-key type={show ? 'text' : 'password'} value={form.apiKey} onChange={e => setForm({ ...form, apiKey: e.target.value })} autoComplete="off" placeholder={st.connected ? st.keyHint : ''} className={`${inputCls} pe-11`} />
              <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide' : 'Show'} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-gray-400 hover:text-gray-700">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
            {st.connected && <span className="mt-1 block font-normal text-muted-foreground">{t.keyKeep(st.keyHint)}</span>}
          </label>
          <label className="text-xs font-semibold text-gray-600">{t.model}<input data-compass-model value={form.model} onChange={e => setForm({ ...form, model: e.target.value })} list="compass-models" className={`${inputCls} mt-1`} />
            <span className="mt-1 block font-normal text-muted-foreground">{t.modelHelp}</span>
            <datalist id="compass-models"><option value="gpt-4.1" /><option value="gpt-4o" /><option value="gpt-4o-mini" /><option value="jais-30b-chat" /></datalist></label>
          <label className="text-xs font-semibold text-gray-600 sm:col-span-2">{t.address}<input value={form.baseUrl} onChange={e => setForm({ ...form, baseUrl: e.target.value })} placeholder={st.defaultBase} dir="ltr" className={`${inputCls} mt-1`} />
            <span className="mt-1 block font-normal text-muted-foreground">{t.addressHelp(st.defaultBase || '')}</span></label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button data-compass-test onClick={test} disabled={!!busy || (!st.connected && !form.apiKey)} className={btnCls}>{busy === 'test' ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}{t.test}</button>
            <button data-compass-save onClick={save} disabled={!!busy || (!st.connected && !form.apiKey)} className={primaryBtn}>{busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}{st.connected ? t.save : t.connect}</button>
          </div>
        </div>
      )}
      {msg && <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-[#eef6f1] text-[#1f5a40]' : 'bg-red-50 text-red-700'}`}>{msg.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}<span className="break-words">{msg.text}</span></p>}

      {isAdmin ? (
        <div data-ai-master className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${aiOn ? 'border-[#bfdccb] bg-[#f3faf6]' : 'border-red-200 bg-red-50'}`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-semibold text-gray-900"><Power size={16} className={aiOn ? 'text-[#2e7556]' : 'text-red-600'} />{aiOn ? t.on : t.off}</div>
            <p className="mt-0.5 text-xs text-muted-foreground">{t.switchLede}</p>
          </div>
          <button onClick={toggleAI} className={aiOn ? btnCls : primaryBtn}>{aiOn ? t.turnOff : t.turnOn}</button>
        </div>
      ) : !aiOn ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{t.offUser}</p> : null}

      {isAdmin && (log === null
        ? <button onClick={() => AppSettings.log().then(setLog).catch(e => setMsg({ ok: false, text: e.message }))} className={btnCls}><ScrollText size={15} />{t.showLog}</button>
        : (
          <div data-ai-log className="rounded-lg border border-border">
            <div className="flex items-center justify-between border-b border-border px-3 py-2"><span className="text-sm font-semibold text-gray-900">{t.logTitle}</span><button onClick={() => setLog(null)} aria-label="Close" className="text-gray-400 hover:text-gray-600"><X size={15} /></button></div>
            {log.length === 0 ? <p className="p-3 text-sm text-muted-foreground">{t.none}</p> : (
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#f5f7f9] text-gray-500"><tr>{t.cols.map((c, i) => <th key={c} className={`px-2 py-1.5 ${i === 5 ? 'text-end' : 'text-start'}`}>{c}</th>)}</tr></thead>
                  <tbody className="divide-y divide-[#e9edf2]">
                    {log.map(l => (
                      <tr key={l.id} className="text-gray-700">
                        <td className="whitespace-nowrap px-2 py-1.5">{new Date(l.at).toLocaleString(ar ? 'ar-AE' : 'en-GB')}</td>
                        <td className="px-2 py-1.5">{l.userName || '—'}</td>
                        <td className="px-2 py-1.5">{l.provider || '—'}</td>
                        <td className="px-2 py-1.5">{l.purpose}</td>
                        <td className="max-w-[180px] truncate px-2 py-1.5" title={l.reportTitle || l.reportId || ''}>{l.reportTitle || l.reportId || '—'}</td>
                        <td className="px-2 py-1.5 text-end">{Math.round((l.chars || 0) / 100) / 10}k</td>
                        <td className={`whitespace-nowrap px-2 py-1.5 font-semibold ${String(l.outcome).startsWith('blocked') ? 'text-red-600' : l.outcome === 'ok' ? 'text-[#2e7556]' : 'text-amber-600'}`}>{l.outcome}</td>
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
