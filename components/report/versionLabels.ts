/* Names for the kinds of saved copies (History panel, Archive, copy viewer) */
export const VERSION_KIND: Record<string, { en: string; ar: string; cls: string }> = {
  save: { en: 'Saved', ar: 'حفظ', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  completed: { en: 'Completed', ar: 'مكتمل', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  exported: { en: 'Exported (PDF)', ar: 'مُصدَّر (PDF)', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200' },
  'round-closed': { en: 'Round closed', ar: 'إغلاق الجولة', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200' },
  'before-restore': { en: 'Before restore', ar: 'قبل الاستعادة', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  restored: { en: 'Restored', ar: 'مستعاد', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
};
export const kindLabel = (k: string, lang: 'en' | 'ar') => (VERSION_KIND[k] || VERSION_KIND.save)[lang];
