import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { MockService } from '../services/mockService';
import Initials from '../components/ui/Initials';
import AIProvidersCard from '../components/AIProvidersCard';
import { User, KeyRound, MonitorSmartphone, Languages, Sparkles, ShieldCheck, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle, Users, Archive, FileClock, ArrowRight, Play, Save } from 'lucide-react';

type Sec = 'profile' | 'password' | 'devices' | 'language' | 'ai' | 'admin';

const T = {
  en: {
    title: 'Settings', lede: 'Your account, sign-in and how the app works for you.',
    nav: { profile: 'Profile', password: 'Password', devices: 'Signed-in devices', language: 'Language', ai: 'AI connections', admin: 'Administration' } as Record<Sec, string>,
    name: 'Full name', email: 'Username / email', role: 'Role', admin: 'Administrator', user: 'User', save: 'Save', saved: 'Saved.',
    pwLede: 'Use at least 8 characters. Changing it signs you out on your other devices.', current: 'Current password', next: 'New password', confirm: 'Confirm new password',
    change: 'Change password', changed: 'Password changed. Your other devices were signed out.', mismatch: 'The new passwords do not match.',
    strength: ['Too short', 'Weak', 'Fair', 'Good', 'Strong'],
    devLede: 'Each place you are signed in. Sessions end by themselves after a while.', thisDevice: 'This device', since: 'Signed in', until: 'expires',
    signOutOthers: 'Sign out everywhere else', signedOut: (n: number) => (n ? `Signed out of ${n} other session${n === 1 ? '' : 's'}.` : 'No other sessions.'),
    langLede: 'The language of the app. Each report keeps its own language, set in the report.', english: 'English', arabic: 'العربية',
    aiLede: 'Which AI the report assistant uses. Confidential reports are never sent to any AI, and an administrator can turn AI off for everyone.',
    gemini: 'Personal Gemini key (optional)', geminiLede: 'Used instead of the server key for your own requests only.', test: 'Test', testOk: 'Connection works.',
    adminLede: 'Shortcuts for administrators.', users: 'Users & access requests', waiting: (n: number) => `${n} waiting`, archive: 'Archive of saved copies', logs: 'System logs',
  },
  ar: {
    title: 'الإعدادات', lede: 'حسابك وتسجيل الدخول وطريقة عمل التطبيق لك.',
    nav: { profile: 'الملف الشخصي', password: 'كلمة المرور', devices: 'الأجهزة المسجلة', language: 'اللغة', ai: 'اتصالات الذكاء الاصطناعي', admin: 'الإدارة' } as Record<Sec, string>,
    name: 'الاسم الكامل', email: 'اسم المستخدم / البريد', role: 'الدور', admin: 'مسؤول', user: 'مستخدم', save: 'حفظ', saved: 'تم الحفظ.',
    pwLede: 'استخدم 8 أحرف على الأقل. تغييرها يسجّل خروجك من أجهزتك الأخرى.', current: 'كلمة المرور الحالية', next: 'كلمة المرور الجديدة', confirm: 'تأكيد كلمة المرور الجديدة',
    change: 'تغيير كلمة المرور', changed: 'تم تغيير كلمة المرور وتسجيل الخروج من أجهزتك الأخرى.', mismatch: 'كلمتا المرور الجديدتان غير متطابقتين.',
    strength: ['قصيرة جداً', 'ضعيفة', 'مقبولة', 'جيدة', 'قوية'],
    devLede: 'كل مكان سجلت الدخول منه. تنتهي الجلسات تلقائياً بعد فترة.', thisDevice: 'هذا الجهاز', since: 'تسجيل الدخول', until: 'تنتهي',
    signOutOthers: 'تسجيل الخروج من الأجهزة الأخرى', signedOut: (n: number) => (n ? `تم تسجيل الخروج من ${n} جلسات أخرى.` : 'لا توجد جلسات أخرى.'),
    langLede: 'لغة التطبيق. يحتفظ كل تقرير بلغته الخاصة التي تُحدد داخل التقرير.', english: 'English', arabic: 'العربية',
    aiLede: 'الذكاء الاصطناعي الذي يستخدمه مساعد التقرير. التقارير السرية لا تُرسل لأي ذكاء اصطناعي، ويمكن للمسؤول إيقافه للجميع.',
    gemini: 'مفتاح Gemini شخصي (اختياري)', geminiLede: 'يُستخدم بدلاً من مفتاح الخادم لطلباتك فقط.', test: 'اختبار', testOk: 'الاتصال يعمل.',
    adminLede: 'اختصارات للمسؤولين.', users: 'المستخدمون وطلبات الوصول', waiting: (n: number) => `${n} بانتظار`, archive: 'أرشيف النسخ المحفوظة', logs: 'سجل النظام',
  },
};

const inputCls = 'w-full rounded-lg border border-input bg-white px-3 py-2.5 text-sm outline-none focus:border-primary-light';
const primaryBtn = 'inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-light disabled:opacity-50';
const btnCls = 'inline-flex h-10 items-center gap-1.5 rounded-lg border border-input bg-white px-3.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';

const Msg = ({ ok, text }: { ok: boolean; text: string }) => text ? (
  <p className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${ok ? 'bg-[#eef6f1] text-[#1f5a40]' : 'bg-red-50 text-red-700'}`}>{ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}{text}</p>
) : null;

function Section({ id, icon: Icon, title, lede, children }: { id: Sec; icon: any; title: string; lede?: string; children: React.ReactNode }) {
  return (
    <section id={`settings-${id}`} data-settings={id} className="scroll-mt-6 rounded-xl border border-border bg-white p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-primary"><Icon size={18} className="text-accent" />{title}</h2>
      {lede && <p className="mt-1 text-sm text-muted-foreground">{lede}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const strengthOf = (p: string) => (p.length < 8 ? 0 : Math.min(4, 1 + [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(p)).length - (p.length < 10 ? 1 : 0)));

export default function Settings() {
  const { user, updateUser } = useAuth();
  const { language, setLanguage } = useLanguage();
  const ar = language === 'ar';
  const t = T[ar ? 'ar' : 'en'];
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';

  const [name, setName] = useState(user?.fullName || '');
  const [nameMsg, setNameMsg] = useState({ ok: true, text: '' });
  const saveName = async () => {
    setNameMsg({ ok: true, text: '' });
    const r = await fetch('/api/me', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fullName: name }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return setNameMsg({ ok: false, text: b.error || 'Failed.' });
    updateUser({ ...user!, ...b }); setNameMsg({ ok: true, text: t.saved });
  };

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState({ ok: true, text: '' });
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault(); setPwMsg({ ok: true, text: '' });
    if (pw.next !== pw.confirm) return setPwMsg({ ok: false, text: t.mismatch });
    setPwBusy(true);
    try {
      const r = await fetch('/api/me/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: pw.current, password: pw.next }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) return setPwMsg({ ok: false, text: b.error || 'Failed.' });
      setPw({ current: '', next: '', confirm: '' }); setPwMsg({ ok: true, text: t.changed }); loadSessions();
    } finally { setPwBusy(false); }
  };
  const st = strengthOf(pw.next);

  const [sessions, setSessions] = useState<{ createdAt: string; expiresAt: string; current: boolean }[]>([]);
  const [devMsg, setDevMsg] = useState('');
  const loadSessions = () => fetch('/api/me/sessions').then(r => (r.ok ? r.json() : [])).then(setSessions).catch(() => {});
  const signOutOthers = async () => { const r = await fetch('/api/me/sign-out-others', { method: 'POST' }).then(r => r.json()).catch(() => ({})); setDevMsg(t.signedOut(r.signedOut || 0)); loadSessions(); };
  const [pending, setPending] = useState(0);
  useEffect(() => { loadSessions(); if (isAdmin) MockService.pendingCount().then(setPending).catch(() => {}); }, []);
  const fmt = (d: string) => new Date(d).toLocaleString(ar ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const [key, setKey] = useState(user?.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState({ ok: true, text: '' });
  const [keyBusy, setKeyBusy] = useState<'' | 'save' | 'test'>('');
  const saveKey = async () => {
    setKeyBusy('save'); setKeyMsg({ ok: true, text: '' });
    try { const u = await MockService.updateApiKey(user!.id, key.trim()); if (u) { updateUser(u); setKeyMsg({ ok: true, text: t.saved }); } }
    catch (e: any) { setKeyMsg({ ok: false, text: e.message || 'Failed.' }); } finally { setKeyBusy(''); }
  };
  const testKey = async () => {
    setKeyBusy('test'); setKeyMsg({ ok: true, text: '' });
    try {
      const r = await fetch('/api/ai/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-apikey': key.trim() }, body: JSON.stringify({ prompt: 'Respond with the word "OK" only.', model: 'gemini-2.5-flash' }) });
      const b = await r.json().catch(() => ({}));
      setKeyMsg(r.ok && b.text ? { ok: true, text: t.testOk } : { ok: false, text: b.error || 'Failed.' });
    } finally { setKeyBusy(''); }
  };

  const secs: Sec[] = isAdmin ? ['profile', 'password', 'devices', 'language', 'ai', 'admin'] : ['profile', 'password', 'devices', 'language', 'ai'];
  const icons: Record<Sec, any> = { profile: User, password: KeyRound, devices: MonitorSmartphone, language: Languages, ai: Sparkles, admin: ShieldCheck };

  return (
    <div data-settings-page className="mx-auto max-w-[1100px]">
      <div className="mb-6">
        <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-accent">{user?.fullName}</div>
        <h1 className="mt-1.5 text-3xl font-bold text-primary">{t.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.lede}</p>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <nav className="sticky top-4 hidden w-56 shrink-0 space-y-0.5 lg:block">
          {secs.map(s => { const I = icons[s]; return (
            <a key={s} href={`#/account`} onClick={e => { e.preventDefault(); document.getElementById(`settings-${s}`)?.scrollIntoView({ behavior: 'smooth' }); }}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-gray-700 hover:bg-white hover:text-primary"><I size={16} className="text-gray-400" />{t.nav[s]}</a>
          ); })}
        </nav>

        <div className="min-w-0 flex-1 space-y-5">
          <Section id="profile" icon={User} title={t.nav.profile}>
            <div className="flex flex-wrap items-start gap-5">
              <Initials name={name || user?.fullName} size={72} />
              <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-gray-600">{t.name}<input data-name value={name} onChange={e => setName(e.target.value)} maxLength={100} className={`${inputCls} mt-1`} /></label>
                <div className="text-xs font-semibold text-gray-600">{t.email}<div className="mt-1 rounded-lg bg-[#f5f7f9] px-3 py-2.5 text-sm font-normal text-gray-800">{user?.email}</div></div>
                <div className="text-xs font-semibold text-gray-600">{t.role}<div className="mt-1"><span className="rounded-full bg-[#e9edf2] px-2.5 py-1 text-xs font-semibold text-primary">{isAdmin ? t.admin : t.user}</span></div></div>
                <div className="flex items-end justify-end"><button data-save-name onClick={saveName} disabled={!name.trim() || name.trim() === user?.fullName} className={primaryBtn}><Save size={15} />{t.save}</button></div>
              </div>
            </div>
            <div className="mt-3"><Msg {...nameMsg} /></div>
          </Section>

          <Section id="password" icon={KeyRound} title={t.nav.password} lede={t.pwLede}>
            <form onSubmit={changePw} className="grid max-w-xl gap-4">
              <label className="text-xs font-semibold text-gray-600">{t.current}<input data-pw="current" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} className={`${inputCls} mt-1`} required /></label>
              <label className="text-xs font-semibold text-gray-600">{t.next}
                <div className="relative mt-1"><input data-pw="next" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} className={`${inputCls} pe-11`} required />
                  <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide' : 'Show'} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-gray-400 hover:text-gray-700">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
                {pw.next && <div className="mt-2 flex items-center gap-2"><div className="flex flex-1 gap-1">{[0, 1, 2, 3].map(i => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < st ? (st <= 1 ? 'bg-[#9b3434]' : st === 2 ? 'bg-[#a8691b]' : 'bg-[#2e7556]') : 'bg-[#e9edf2]'}`} />)}</div><span className="w-20 text-end font-normal text-muted-foreground">{t.strength[st]}</span></div>}
              </label>
              <label className="text-xs font-semibold text-gray-600">{t.confirm}<input data-pw="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw.confirm} onChange={e => setPw({ ...pw, confirm: e.target.value })} className={`${inputCls} mt-1`} required /></label>
              <div><button data-change-pw type="submit" disabled={pwBusy || pw.next.length < 8} className={primaryBtn}>{pwBusy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}{t.change}</button></div>
              <Msg {...pwMsg} />
            </form>
          </Section>

          <Section id="devices" icon={MonitorSmartphone} title={t.nav.devices} lede={t.devLede}>
            <ul className="divide-y divide-[#e9edf2] rounded-lg border border-border">
              {sessions.map((s, i) => (
                <li key={i} data-session className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <MonitorSmartphone size={16} className="text-gray-400" />
                  <span className="flex-1">{t.since} {fmt(s.createdAt)} · <span className="text-muted-foreground">{t.until} {fmt(s.expiresAt)}</span></span>
                  {s.current && <span className="rounded-full bg-[#e7f2ec] px-2.5 py-0.5 text-xs font-semibold text-[#2e7556]">{t.thisDevice}</span>}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-3"><button data-signout-others onClick={signOutOthers} disabled={sessions.length < 2} className={btnCls}>{t.signOutOthers}</button>{devMsg && <span className="text-sm text-muted-foreground">{devMsg}</span>}</div>
          </Section>

          <Section id="language" icon={Languages} title={t.nav.language} lede={t.langLede}>
            <div className="inline-flex overflow-hidden rounded-lg border border-border text-sm" role="group">
              <button onClick={() => setLanguage('en')} aria-pressed={!ar} className={`h-10 px-5 ${!ar ? 'bg-primary font-semibold text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>{t.english}</button>
              <button onClick={() => setLanguage('ar')} aria-pressed={ar} className={`h-10 px-5 font-arabic ${ar ? 'bg-primary font-semibold text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>{t.arabic}</button>
            </div>
          </Section>

          <Section id="ai" icon={Sparkles} title={t.nav.ai} lede={t.aiLede}>
            <div className="space-y-5">
              <AIProvidersCard />
              <div className="rounded-lg border border-border p-4">
                <div className="text-sm font-semibold text-gray-900">{t.gemini}</div>
                <p className="mt-0.5 text-xs text-muted-foreground">{t.geminiLede}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[240px] flex-1"><input type={showKey ? 'text' : 'password'} value={key} onChange={e => setKey(e.target.value)} placeholder="AIzaSy…" aria-label={t.gemini} className={`${inputCls} pe-11`} />
                    <button type="button" onClick={() => setShowKey(s => !s)} aria-label={showKey ? 'Hide' : 'Show'} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-gray-400 hover:text-gray-700">{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
                  <button onClick={testKey} disabled={!!keyBusy} className={btnCls}>{keyBusy === 'test' ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}{t.test}</button>
                  <button onClick={saveKey} disabled={!!keyBusy} className={primaryBtn}>{keyBusy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}{t.save}</button>
                </div>
                <div className="mt-3"><Msg {...keyMsg} /></div>
              </div>
            </div>
          </Section>

          {isAdmin && (
            <Section id="admin" icon={ShieldCheck} title={t.nav.admin} lede={t.adminLede}>
              <div className="grid gap-3 sm:grid-cols-3">
                {([[Users, t.users, '/admin/users', pending ? t.waiting(pending) : ''], [Archive, t.archive, '/archive', ''], [FileClock, t.logs, '/admin/logs', '']] as const).map(([I, label, to, badge]) => (
                  <button key={to} onClick={() => navigate(to)} className="flex items-center gap-3 rounded-lg border border-border p-4 text-start text-sm hover:border-primary-light/40">
                    <I size={18} className="text-primary-light" /><span className="flex-1 font-semibold text-gray-900">{label}</span>
                    {badge && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">{badge}</span>}
                    <ArrowRight size={15} className="text-gray-400 rtl:rotate-180" />
                  </button>
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
