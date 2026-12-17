
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Button, Input, Card } from '../components/ui/LayoutComponents';
import { LogIn, AlertCircle, UserPlus, CheckCircle2, ArrowLeft } from 'lucide-react';
import { MockService } from '../services/mockService';

export default function Login() {
  const { signIn } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'sent'>('login');
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirm: '', note: '' });
  const ar = language === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) { setError(L('The password must be at least 8 characters.', 'يجب ألا تقل كلمة المرور عن 8 أحرف.')); return; }
    if (form.password !== form.confirm) { setError(L('The passwords do not match.', 'كلمتا المرور غير متطابقتين.')); return; }
    setIsLoggingIn(true);
    try {
      await MockService.signUp({ fullName: form.fullName.trim(), email: form.email.trim(), password: form.password, note: form.note.trim() });
      setMode('sent');
      setForm({ fullName: '', email: '', password: '', confirm: '', note: '' });
    } catch (err: any) {
      setError(err.message || L('Could not send the request.', 'تعذر إرسال الطلب.'));
    } finally { setIsLoggingIn(false); }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoggingIn(true);
    
    // Trim spaces to prevent copy-paste errors
    const result = await signIn(email.trim(), password);

    if (result.ok) {
      navigate('/dashboard');
    } else {
      setError(result.code === 'pending'
        ? L('Your account is waiting for administrator approval.', 'حسابك بانتظار موافقة المسؤول.')
        : result.code === 'rejected'
          ? L('Your account request was not approved. Please contact an administrator.', 'لم تتم الموافقة على طلب حسابك. يرجى التواصل مع المسؤول.')
          : result.code === 'invalid'
            ? L('Invalid username or password.', 'اسم المستخدم أو كلمة المرور غير صحيحة.')
            : (result.error || L('The server is not reachable.', 'تعذر الوصول إلى الخادم.')));
      setIsLoggingIn(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-secondary relative overflow-hidden">
      {/* Background Decor */}
      <div className="absolute top-0 left-0 w-full h-64 bg-primary"></div>
      <div className="absolute top-48 left-0 right-0 h-32 bg-gradient-to-b from-primary to-secondary opacity-50"></div>

      <div className="relative z-10 w-full max-w-md px-4">
        <div className="text-center mb-8">
           <div className="w-20 h-20 bg-white rounded-full mx-auto flex items-center justify-center shadow-diplomatic mb-4">
              <img src="https://flagcdn.com/w80/ae.png" className="w-12 h-auto" alt="UAE Emblem" />
           </div>
           <h1 className="text-white text-3xl font-serif font-bold tracking-wide">{t('ministry')}</h1>
           <p className="text-primary-light mt-2 text-sm uppercase tracking-widest font-semibold">{t('loginTitle')}</p>
        </div>

        <Card className="shadow-diplomatic">
           {mode === 'login' ? (
           <form onSubmit={handleLogin} className="space-y-6">
             <div className="text-center pb-4 border-b border-gray-100">
               <h2 className="text-xl font-semibold text-foreground">{t('welcome')}</h2>
               <p className="text-sm text-gray-500">{t('loginSubtitle')}</p>
             </div>
             
             {error && (
               <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm flex items-center gap-2">
                 <AlertCircle size={16} /> {error}
               </div>
             )}
             
             <div className="space-y-4">
               <Input 
                 label="Username or Email" 
                 type="text" 
                 placeholder="admin" 
                 value={email}
                 onChange={(e) => setEmail(e.target.value)}
                 required
               />
               <Input 
                 label="Password" 
                 type="password" 
                 placeholder="••••••••" 
                 value={password}
                 onChange={(e) => setPassword(e.target.value)}
                 required
               />
             </div>

             <div className="pt-2">
               <Button 
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full py-3 text-lg bg-primary-dark hover:bg-primary"
                >
                 {isLoggingIn ? 'Authenticating...' : <><LogIn size={18} /> Login Securely</>}
               </Button>
             </div>
             <p className="text-center text-sm text-gray-500">
               {L('No account yet?', 'ليس لديك حساب؟')}{' '}
               <button type="button" onClick={() => { setMode('signup'); setError(''); }} className="font-semibold text-primary hover:underline">{L('Request access', 'اطلب حساباً')}</button>
             </p>
           </form>
           ) : mode === 'signup' ? (
           <form onSubmit={handleSignup} className="space-y-5" dir={ar ? 'rtl' : 'ltr'}>
             <div className="text-center pb-4 border-b border-gray-100">
               <h2 className="text-xl font-semibold text-foreground">{L('Request an account', 'طلب حساب جديد')}</h2>
               <p className="text-sm text-gray-500">{L('An administrator will review your request before you can log in.', 'سيراجع المسؤول طلبك قبل أن تتمكن من تسجيل الدخول.')}</p>
             </div>
             {error && (
               <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm flex items-center gap-2">
                 <AlertCircle size={16} /> {error}
               </div>
             )}
             <div className="space-y-4">
               <Input label={L('Full name', 'الاسم الكامل')} value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })} required maxLength={100} />
               <Input label={L('Work email', 'البريد الإلكتروني للعمل')} type="email" placeholder="name@mohre.gov.ae" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
               <Input label={L('Password (at least 8 characters)', 'كلمة المرور (8 أحرف على الأقل)')} type="password" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required />
               <Input label={L('Confirm password', 'تأكيد كلمة المرور')} type="password" autoComplete="new-password" value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} required />
               <Input label={L('Department / reason (optional)', 'الإدارة / سبب الطلب (اختياري)')} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} maxLength={300} />
             </div>
             <Button type="submit" disabled={isLoggingIn} className="w-full py-3 text-lg bg-primary-dark hover:bg-primary">
               {isLoggingIn ? L('Sending…', 'جارٍ الإرسال…') : <><UserPlus size={18} /> {L('Send request', 'إرسال الطلب')}</>}
             </Button>
             <button type="button" onClick={() => { setMode('login'); setError(''); }} className="mx-auto flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-primary"><ArrowLeft size={14} className="rtl:rotate-180" /> {L('Back to login', 'العودة لتسجيل الدخول')}</button>
           </form>
           ) : (
           <div className="space-y-5 text-center" dir={ar ? 'rtl' : 'ltr'}>
             <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-50 text-green-600"><CheckCircle2 size={30} /></div>
             <h2 className="text-xl font-semibold text-foreground">{L('Request sent', 'تم إرسال الطلب')}</h2>
             <p className="text-sm text-gray-500">{L('An administrator will review it. You can log in once your account is approved.', 'سيراجع المسؤول طلبك، ويمكنك تسجيل الدخول بعد الموافقة على حسابك.')}</p>
             <Button type="button" onClick={() => setMode('login')} className="w-full">{L('Back to login', 'العودة لتسجيل الدخول')}</Button>
           </div>
           )}

           <div className="mt-6 flex justify-center gap-4">
              <button 
                onClick={() => setLanguage('en')} 
                className={`text-sm font-medium ${language === 'en' ? 'text-primary' : 'text-gray-400'}`}
              >
                English
              </button>
              <span className="text-gray-300">|</span>
              <button 
                onClick={() => setLanguage('ar')} 
                className={`text-sm font-medium ${language === 'ar' ? 'text-primary' : 'text-gray-400'}`}
              >
                العربية
              </button>
           </div>
        </Card>
      </div>
    </div>
  );
}
