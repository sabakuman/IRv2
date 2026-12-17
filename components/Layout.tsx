
import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { MockService } from '../services/mockService';
import { useLanguage } from '../context/LanguageContext';
import { LogOut, Home, FileText, Settings, Globe, Menu, Users, ShieldAlert, FileClock, Mail, Calendar, ChevronRight, ChevronLeft, FolderOpen, Archive as ArchiveIcon } from 'lucide-react';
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

  const NavItem = ({ icon: Icon, label, path, badge }: { icon: any, label: string, path: string, badge?: number }) => {
    const active = currentPath === path || (path !== '/' && currentPath.startsWith(path));
    return (
      <button
        onClick={() => navigate(path)}
        className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200
          ${active ? 'bg-primary-light text-white shadow-lg' : 'text-blue-100 hover:bg-primary-dark hover:text-white'}
        `}
      >
        <Icon size={20} />
        <span className="font-medium">{label}</span>
        {!!badge && <span className="ms-auto rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-primary-dark" title="Access requests waiting">{badge}</span>}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-secondary/30 dark:bg-background flex transition-colors duration-300" dir={dir}>
      {/* Sidebar */}
      <aside className="w-64 bg-primary text-white hidden md:flex flex-col shadow-diplomatic z-20 sticky top-0 h-screen border-e border-primary-light">
        <div className="shrink-0 p-6 border-b border-primary-light">
          <h2 className="font-serif font-bold text-lg leading-tight opacity-90">{t('ministry')}</h2>
          <p className="text-xs text-accent mt-2 uppercase tracking-wider font-bold">{language === 'ar' ? 'سجل تقارير العلاقات الدولية' : 'IR REPORT LOG'}</p>
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {/* Standard Navigation */}
          <div className="mb-2 px-4 text-xs font-semibold text-blue-300 uppercase tracking-wider">{language === 'ar' ? 'عام' : 'General'}</div>
          <NavItem icon={Home} label={t('dashboard')} path="/dashboard" />
          <NavItem icon={FileText} label={t('reports')} path="/reports" />
          <NavItem icon={FolderOpen} label={language === 'ar' ? 'ملفات الدول' : 'Country files'} path="/countries" />
          <NavItem icon={Globe} label={t('mouTracker')} path="/mous" />
          {/* Letter Log hidden from the menu (data kept; still reachable at #/letters) */}
          <NavItem icon={Settings} label={t('settings')} path="/account" />

          {/* Admin Navigation */}
          {user?.role === 'admin' && (
            <div className="mt-8 animate-in fade-in">
              <div className="mb-2 px-4 text-xs font-semibold text-accent uppercase tracking-wider flex items-center gap-2">
                <ShieldAlert size={12} /> {language === 'ar' ? 'الإدارة' : 'Administration'}
              </div>
              <div className="space-y-1 bg-primary-dark/30 rounded-xl p-2">
                <NavItem icon={Users} label={language === 'ar' ? 'إدارة المستخدمين' : 'User Management'} path="/admin/users" badge={pendingUsers} />
                <NavItem icon={ArchiveIcon} label={language === 'ar' ? 'الأرشيف' : 'Archive'} path="/archive" />
                <NavItem icon={FileClock} label={language === 'ar' ? 'سجل النظام' : 'System Logs'} path="/admin/logs" />
              </div>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-primary-light bg-primary-dark/20">
          <div className="flex items-center gap-3 mb-4 px-2">
             <img src={user?.avatarUrl} className="w-10 h-10 rounded-full border-2 border-accent" alt="Profile" />
             <div className="overflow-hidden">
               <p className="font-medium text-sm truncate">{user?.fullName}</p>
               <p className="text-xs text-blue-200 truncate capitalize flex items-center gap-1">
                 {user?.role === 'admin' ? <ShieldAlert size={10} className="text-accent" /> : null}
                 {user?.role}
               </p>
             </div>
          </div>
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-200 hover:bg-red-900/20 rounded-lg transition-colors"
          >
            <LogOut size={16} />
            {t('logout')}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 bg-background transition-colors duration-300">
        {/* Top Header */}
        <header className="bg-white dark:bg-secondary border-b dark:border-gray-800 h-16 flex items-center justify-between px-6 shadow-sm transition-colors duration-300">
          <button className="md:hidden text-gray-600 dark:text-gray-300"><Menu /></button>
          
          <div className="ml-auto flex items-center gap-4">
             <button 
               onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
               className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-primary transition-colors"
             >
               <Globe size={16} />
               {language === 'en' ? 'Arabic' : 'English'}
             </button>
          </div>
        </header>

        {/* Page Content */}
        <div className="flex-1 p-6 md:p-8 overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
