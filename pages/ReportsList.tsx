
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { MockService } from '../services/mockService';
import { Report, UserProfile } from '../types';
import { FLAGS } from '../constants';
import { Card, Button, Badge } from '../components/ui/LayoutComponents';
import { Search, Plus, Edit3, Trash2, Printer, FileText, Lock, RefreshCw, Eye, History } from 'lucide-react';
import { format } from 'date-fns';

export default function ReportsList() {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [reports, setReports] = useState<Report[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [binOpen, setBinOpen] = useState(false);
  const [bin, setBin] = useState<{ id: string; title: string; country: string; deletedAt: string; deletedBy: string }[]>([]);
  const openBin = async () => { setBin(await MockService.getBin()); setBinOpen(true); };
  const binAct = async (fn: () => Promise<void>) => { try { await fn(); setBin(await MockService.getBin()); await fetchData(); } catch (e: any) { alert(e.message || 'Failed.'); } };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [reportsData, usersData] = await Promise.all([
        MockService.getReports(),
        MockService.getUsers()
      ]);
      setReports(reportsData);
      setUsers(usersData);
    } catch (error) {
      console.error("Fetch failed", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleDelete = async (id: string) => {
    if (user?.role !== 'admin') return;
    if (window.confirm(language === 'ar' ? 'نقل هذا التقرير إلى سلة المحذوفات؟ يمكن للمسؤول استعادته لاحقاً.' : 'Move this report to the bin? An administrator can restore it later.')) {
      setDeletingId(id);
      try {
        await MockService.deleteReport(id, user.role);
        await fetchData();
      } catch (error: any) {
        console.error("Delete failed", error);
        alert(error?.message || "Failed to delete report.");
      } finally {
        setDeletingId(null);
      }
    }
  };

  const handleView = (id: string) => {
    navigate(`/print/${id}?lang=${language}`);
  };

  const handlePrint = (id: string) => {
    const href = window.location.href;
    const hashIndex = href.indexOf('#');
    let baseUrl = hashIndex !== -1 ? href.substring(0, hashIndex) : href;
    if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
    const printUrl = `${baseUrl}/#/print/${id}?lang=${language}`;
    try {
      const win = window.open(printUrl, '_blank');
      if (!win || win.closed || typeof win.closed === 'undefined') {
        navigate(`/print/${id}?lang=${language}`);
      }
    } catch (e) {
      navigate(`/print/${id}?lang=${language}`);
    }
  };

  const getUserName = (userId: string) => {
    const found = users.find(u => u.id === userId);
    return found ? found.fullName : 'Unknown User';
  };

  const filteredReports = reports.filter(r => 
    r.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
    r.data.country.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-serif font-bold text-primary-dark dark:text-white">
            {t('reports')}
          </h1>
          <p className="text-muted-foreground mt-1 dark:text-gray-400">
            {t('reportsDescription')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {user?.role === 'admin' && <Button variant="outline" onClick={openBin}><Trash2 size={18} /> {language === 'ar' ? 'سلة المحذوفات' : 'Bin'}</Button>}
        <Button onClick={() => navigate('/wizard')}>
          <Plus size={20} />
          {t('createNew')}
        </Button>
        </div>
      </div>

      <div className="flex items-center gap-4 bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
        <Search className="text-gray-400" size={20} />
        <input 
          placeholder="Search reports by title or country..." 
          className="flex-1 outline-none text-sm bg-transparent dark:text-white"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <button onClick={fetchData} className="text-gray-400 hover:text-primary transition-colors" title="Refresh">
          <RefreshCw size={18} />
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-card overflow-hidden border border-gray-100 dark:border-gray-700">
        {loading ? (
          <div className="p-12 text-center text-gray-500 flex flex-col items-center">
             <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mb-2"></div>
             Loading reports...
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="p-12 text-center text-gray-500 dark:text-gray-400">
            <FileText size={48} className="mx-auto text-gray-300 dark:text-gray-600 mb-4" />
            <p>No reports found.</p>
          </div>
        ) : (
          <table className="w-full text-start">
            <thead className="bg-secondary/50 dark:bg-gray-700/50 border-b dark:border-gray-700">
              <tr>
                <th className="p-4 font-semibold text-sm text-gray-600 dark:text-gray-300">{t('country')}</th>
                <th className="p-4 font-semibold text-sm text-gray-600 dark:text-gray-300">{t('colReportTitle')}</th>
                <th className="p-4 font-semibold text-sm text-gray-600 dark:text-gray-300">{t('colCreatedBy')}</th>
                <th className="p-4 font-semibold text-sm text-gray-600 dark:text-gray-300">{t('colLastModified')}</th>
                <th className="p-4 font-semibold text-sm text-gray-600 dark:text-gray-300">{t('colStatus')}</th>
                <th className="p-4 font-semibold text-sm text-gray-600 dark:text-gray-300 text-end">{t('colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-gray-700">
              {filteredReports.map((report) => {
                const isOwner = user?.id === report.userId;
                const isAdmin = user?.role === 'admin';
                const canEdit = true; // All users can edit
                const canDelete = isAdmin;
                const isDeleting = deletingId === report.id;
                
                const getFlagUrl = (countryName: string, flagUrl?: string) => {
                  if (flagUrl) return flagUrl;
                  const normalized = countryName.trim();
                  if (FLAGS[normalized]) return FLAGS[normalized];
                  
                  // Common fallbacks
                  const lower = normalized.toLowerCase();
                  if (lower.includes('philippines')) return 'https://flagcdn.com/w160/ph.png';
                  if (lower.includes('india')) return 'https://flagcdn.com/w160/in.png';
                  if (lower.includes('pakistan')) return 'https://flagcdn.com/w160/pk.png';
                  if (lower.includes('bangladesh')) return 'https://flagcdn.com/w160/bd.png';
                  if (lower.includes('uae')) return 'https://flagcdn.com/w160/ae.png';
                  
                  return `https://flagcdn.com/w160/ae.png`; // default to UAE flag if unknown
                };

                const flagSrc = getFlagUrl(report.data.country, report.data.flagUrl);

                return (
                  <tr key={report.id} className={`hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors group ${isDeleting ? 'opacity-50 pointer-events-none' : ''}`}>
                    <td className="p-4 font-medium text-primary dark:text-primary-light flex items-center gap-3">
                       <img 
                        src={flagSrc} 
                        className="w-6 h-auto shadow-sm rounded-sm object-cover"
                        alt="flag"
                        onError={(e) => e.currentTarget.style.display = 'none'}
                       />
                       {report.data.country}
                    </td>
                    <td className="p-4 text-sm font-medium dark:text-gray-200">
                      <button 
                        onClick={() => handleView(report.id)}
                        className="text-left font-semibold hover:text-primary transition-colors hover:underline cursor-pointer"
                        title={t('viewReport')}
                      >
                        {report.title}
                      </button>
                    </td>
                    <td className="p-4 text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {getUserName(report.userId)}
                      {isOwner && <span className="ml-2 text-[10px] bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-200 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">You</span>}
                    </td>
                    <td className="p-4 text-sm text-gray-500 dark:text-gray-400">
                      {format(new Date(report.updatedAt), 'MMM dd, yyyy')}
                    </td>
                    <td className="p-4">
                      {(report.data as any).frozen ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300" title={language === 'ar' ? 'جولة مغلقة محفوظة كسجل' : 'Closed meeting round, kept as a record'}>
                          🔒 {language === 'ar' ? `الجولة ${(report.data as any).round?.number || 1} · مغلقة` : `Round ${(report.data as any).round?.number || 1} · closed`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <Badge color={report.status === 'completed' ? 'green' : 'yellow'}>
                            {t(report.status)}
                          </Badge>
                          {Number((report.data as any).round?.number) > 1 && <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">{language === 'ar' ? `الجولة ${(report.data as any).round.number}` : `Round ${(report.data as any).round.number}`}</span>}
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-end">
                      <div className="flex items-center justify-end gap-2">
                         <button 
                           onClick={() => handleView(report.id)}
                           className="p-2 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 rounded-lg text-emerald-600 dark:text-emerald-400 transition-colors"
                           title={t('viewReport')}
                         >
                           <Eye size={16} />
                         </button>

                         <button 
                           onClick={() => navigate(`/wizard/${report.id}`)}
                           className="p-2 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400 transition-colors"
                           title="Edit Report"
                         >
                           <Edit3 size={16} />
                         </button>

                         <button
                           onClick={() => navigate(`/wizard-classic/${report.id}`)}
                           className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-400 dark:text-gray-500 transition-colors"
                           title={language === 'ar' ? 'المعالج القديم' : 'Classic wizard'}
                         >
                           <History size={16} />
                         </button>

                         {canDelete && (
                            <button 
                              onClick={() => handleDelete(report.id)}
                              className="p-2 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg text-red-500 transition-colors"
                              title="Delete Report"
                            >
                              {isDeleting ? <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin"></div> : <Trash2 size={16} />}
                            </button>
                         )}
                        
                        <button 
                          onClick={() => handlePrint(report.id)}
                          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 transition-colors"
                          title="Export PDF"
                        >
                          <Printer size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {binOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setBinOpen(false)}>
          <div data-bin className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl dark:bg-gray-900" onClick={e => e.stopPropagation()}>
            <h2 className="mb-1 text-lg font-bold text-primary-dark dark:text-white">{language === 'ar' ? 'سلة المحذوفات' : 'Bin'}</h2>
            <p className="mb-4 text-sm text-gray-500">{language === 'ar' ? 'التقارير المحذوفة تبقى هنا حتى تستعيدها أو تحذفها نهائياً.' : 'Deleted reports stay here until you restore them or delete them for good.'}</p>
            {bin.length === 0 ? <p className="text-sm text-gray-500">{language === 'ar' ? 'السلة فارغة.' : 'The bin is empty.'}</p> : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {bin.map(b => (
                  <div key={b.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <div className="min-w-0 flex-1"><div className="font-semibold text-gray-900 dark:text-white">{b.title}</div><div className="text-xs text-gray-500">{b.country} · {new Date(b.deletedAt).toLocaleString()} · {b.deletedBy}</div></div>
                    <button onClick={() => binAct(() => MockService.restoreFromBin(b.id))} className="text-xs font-semibold text-primary hover:underline">{language === 'ar' ? 'استعادة' : 'Restore'}</button>
                    <button onClick={() => { if (window.confirm(language === 'ar' ? 'حذف نهائي؟ لا يمكن التراجع.' : 'Delete for good? This cannot be undone.')) binAct(() => MockService.purgeFromBin(b.id)); }} className="text-xs font-semibold text-red-600 hover:underline">{language === 'ar' ? 'حذف نهائي' : 'Delete for good'}</button>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 text-end"><Button variant="outline" onClick={() => setBinOpen(false)}>{language === 'ar' ? 'إغلاق' : 'Close'}</Button></div>
          </div>
        </div>
      )}
    </div>
  );
}
