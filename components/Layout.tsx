
import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { MockService } from '../services/mockService';
import { useLanguage } from '../context/LanguageContext';
import { LogOut, Home, FileText, Settings, Globe, Menu, Users, ShieldAlert, FileClock, Mail, Calendar, ChevronRight, ChevronLeft, FolderOpen, Search, Archive as ArchiveIcon } from 'lucide-react';
import { useNavigate, useLocation, Outlet } from 'react-router-dom';
import { format, isPast, isFuture, parseISO } from 'date-fns';

// Fixed: Replaced manual logic with React Router hooks and Outlet
export default function Layout({ children }: { children?: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const { language, setLanguage, t, dir } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  
  const [globalUpdates, setGlobalUpdates] = useState<any[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  
  const currentPath = location.pathname;
  const [pendingUsers, setPendingUsers] = useState(0);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    const load = () => MockService.pendingCount().then(setPendingUsers);
    load();
    window.addEventListener('irv2-users-changed', load);
    return () => window.removeEventListener('irv2-users-changed', load);
  }, [user?.role, location.pathname]);

  useEffect(() => {
    fetchEvents();
  }, [location.pathname]);

  const fetchEvents = async () => {
    try {
      const res = await fetch('/api/mou/updates/all');
      if (res.ok) {
        const data = await res.json();
        setGlobalUpdates(data);
      }
    } catch (err) {
      console.error('Error fetching global events:', err);
    } finally {
      setLoadingEvents(false);
    }
  };

  const handleLogout = () => {
    signOut();
    navigate('/login');
  };

  const upcomingEvents = globalUpdates.filter(u => u.date && isFuture(parseISO(u.date))).sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime()).slice(0, 3);
  const previousEvents = globalUpdates.filter(u => u.date && isPast(parseISO(u.date))).sort((a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime()).slice(0, 3);

  // Builder screens get a slim icon rail so the editor and preview have room
  const compact = /^\/(builder|wizard)(\/|$)/.test(currentPath);
  const [drafts, setDrafts] = useState(0);
  useEffect(() => {
    MockService.getReports().then(rs => setDrafts(rs.filter((r: any) => r.status !== 'completed').length)).catch(() => {});
  }, [location.pathname]);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  const [q, setQ] = useState('');
  const searchRef = React.useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const runSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    navigate(term ? `/reports?q=${encodeURIComponent(term)}` : '/reports');
  };

  const ar = language === 'ar';
  const initials = (user?.fullName || user?.email || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

  const NavItem = ({ icon: Icon, label, path, badge, badgeText }: { icon: any, label: string, path: string, badge?: number, badgeText?: string }) => {
    const active = currentPath === path || (path !== '/' && currentPath.startsWith(path)) || (path === '/reports' && compact);
    return (
      <button
        onClick={() => navigate(path)}
        title={compact ? label : undefined}
        aria-label={compact ? label : undefined}
        data-nav={path}
        className={`relative w-full flex items-center gap-3 rounded-lg text-sm transition-colors min-h-[44px]
          ${compact ? 'justify-center px-0' : 'px-3.5'}
          ${active ? 'bg-white/10 text-white font-semibold' : 'text-[#c3d0de] hover:bg-white/[.06] hover:text-white'}
        `}
      >
        {active && <span className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-accent" aria-hidden="true" />}
        <Icon size={18} strokeWidth={1.8} />
        {!compact && <span>{label}</span>}
        {!compact && !!badge && <span className="ms-auto rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">{badge} {badgeText}</span>}
        {compact && !!badge && <span className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full bg-accent" aria-hidden="true" />}
      </button>
    );
  };

  const nav = (
    <>
      <nav className={`flex-1 overflow-y-auto ${compact ? 'px-2' : 'px-3.5'} pt-4 space-y-0.5`}>
        <NavItem icon={Home} label={ar ? 'الرئيسية' : 'Home'} path="/dashboard" />
        <div className="relative">
          <NavItem icon={FileText} label={t('reports')} path="/reports" />
          {!compact && drafts > 0 && <span className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-xs text-accent-light">{drafts} {ar ? 'مسودة' : drafts === 1 ? 'draft' : 'drafts'}</span>}
        </div>
        <NavItem icon={FolderOpen} label={ar ? 'ملفات الدول' : 'Country files'} path="/countries" />
        <NavItem icon={Globe} label={t('mouTracker')} path="/mous" />
        {/* Letter Log hidden from the menu (data kept; still reachable at #/letters) */}

        {user?.role === 'admin' && (
          <div className="pt-5">
            {!compact && <div className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[.12em] text-[#8ea6c1]">{ar ? 'الإدارة' : 'Admin'}</div>}
            {compact && <div className="mx-3 mb-2 h-px bg-white/10" />}
            <div className="space-y-0.5">
              <NavItem icon={Users} label={ar ? 'المستخدمون' : 'Users'} path="/admin/users" badge={pendingUsers} badgeText={ar ? 'بانتظار' : 'waiting'} />
              <NavItem icon={ArchiveIcon} label={ar ? 'الأرشيف' : 'Archive'} path="/archive" />
              <NavItem icon={FileClock} label={ar ? 'سجل النظام' : 'System logs'} path="/admin/logs" />
            </div>
          </div>
        )}
        <div className="pt-5"><NavItem icon={Settings} label={ar ? 'الإعدادات والذكاء الاصطناعي' : 'Settings & AI'} path="/account" /></div>
      </nav>

      <div className={`mt-auto border-t border-white/10 ${compact ? 'px-2 py-3 flex flex-col items-center gap-2' : 'px-3.5 py-3.5 flex items-center gap-2.5'}`}>
        {compact && <button data-rail-lang onClick={() => setLanguage(ar ? 'en' : 'ar')} aria-label={ar ? 'English' : 'العربية'} title={ar ? 'English' : 'العربية'} className={`flex h-11 w-11 items-center justify-center rounded-lg text-[13px] text-[#c3d0de] hover:bg-white/10 hover:text-white ${ar ? '' : 'font-arabic'}`}>{ar ? 'EN' : 'ع'}</button>}
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-bold text-white" title={user?.fullName}>{initials}</div>
        {!compact && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user?.fullName}</p>
            <p className="truncate text-xs capitalize text-[#8ea6c1]">{user?.role === 'admin' ? (ar ? 'مسؤول' : 'Admin') : (ar ? 'مستخدم' : 'User')}</p>
          </div>
        )}
        <button onClick={handleLogout} aria-label={t('logout')} title={t('logout')} className="flex h-11 w-11 items-center justify-center rounded-lg text-[#c3d0de] hover:bg-white/10 hover:text-white">
          <LogOut size={18} strokeWidth={1.8} className="rtl:rotate-180" />
        </button>
      </div>
    </>
  );

  const brand = compact ? (
    <button onClick={() => navigate('/dashboard')} aria-label={t('ministry')} className="mx-auto mt-5 flex h-9 w-9 items-center justify-center rounded-lg border border-accent text-xs font-bold text-accent-light">IR</button>
  ) : (
    <div className="shrink-0 px-6 pt-6 pb-5 border-b border-white/10">
      <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-accent-light">{ar ? 'الموارد البشرية والتوطين · العلاقات الدولية' : 'MOHRE · IR'}</div>
      <div className="mt-1 text-lg font-bold leading-tight">{ar ? 'التقارير الثنائية' : 'Bilateral Reports'}</div>
      <div className="mt-3 h-0.5 w-9 bg-accent" />
    </div>
  );

  return (
    <div className="min-h-screen bg-background flex" dir={dir}>
      {/* Sidebar */}
      <aside data-sidebar className={`${compact ? 'w-16' : 'w-64'} bg-primary text-white hidden md:flex flex-col z-20 sticky top-0 h-screen shrink-0 transition-[width] duration-200`}>
        {brand}
        {nav}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden" onClick={() => setMobileOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 start-0 w-64 bg-primary text-white flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="shrink-0 px-6 pt-6 pb-5 border-b border-white/10">
              <div className="text-lg font-bold">{ar ? 'التقارير الثنائية' : 'Bilateral Reports'}</div>
              <div className="mt-3 h-0.5 w-9 bg-accent" />
            </div>
            {nav}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 bg-background">
        {!compact && (
          <header className="bg-white border-b border-border h-16 flex items-center gap-4 px-4 md:px-8">
            <button className="md:hidden flex h-11 w-11 items-center justify-center text-gray-600" aria-label="Menu" onClick={() => setMobileOpen(true)}><Menu /></button>
            <form onSubmit={runSearch} className="min-w-0 flex-1 max-w-[520px]" role="search">
              <label className="flex h-[42px] items-center gap-2.5 rounded-[10px] border border-border bg-background px-3.5 text-sm text-muted-foreground focus-within:border-primary-light">
                <Search size={16} />
                <input ref={searchRef} value={q} onChange={e => setQ(e.target.value)} data-global-search aria-label={ar ? 'بحث' : 'Search'}
                  placeholder={ar ? 'ابحث في الدول والتقارير…' : 'Search countries and reports…'}
                  className="min-w-0 flex-1 bg-transparent outline-none text-foreground placeholder:text-muted-foreground" />
                <span className="hidden sm:inline rounded-[5px] border border-input px-1.5 text-[11px]">Ctrl K</span>
              </label>
            </form>
            <div className="ms-auto flex shrink-0 overflow-hidden rounded-lg border border-border text-[13px]" role="group" aria-label="Language">
              <button onClick={() => setLanguage('en')} aria-pressed={!ar} className={`h-9 px-3 sm:px-3.5 ${!ar ? 'bg-primary text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>EN</button>
              <button onClick={() => setLanguage('ar')} aria-pressed={ar} className={`h-9 px-3 sm:px-3.5 font-arabic ${ar ? 'bg-primary text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>عربي</button>
            </div>
          </header>
        )}

        {/* Page Content */}
        <div className={`flex-1 overflow-y-auto ${compact ? '' : 'p-4 md:p-8'}`}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
