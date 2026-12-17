import React, { useEffect, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { FolderOpen, Plus, ChevronDown, ExternalLink } from 'lucide-react';
import { MockService } from '../../services/mockService';
import { CountryFiles, FilePoint, FileContact, keyOf, mergePoints, mergeContacts, normTitle } from '../../services/countryFile';

/* Suggestions from the country file, shown in the builder above Points for Discussion,
   Previous Agreements & Work Updates, and the partner delegation. Nothing is added
   unless the user clicks Add. */

type Mode = 'points' | 'agreed' | 'contacts';
const S = {
  en: {
    head: { points: (n: number, c: string) => `${n} open point${n === 1 ? '' : 's'} in the ${c} country file`, agreed: (n: number, c: string) => `${n} agreed point${n === 1 ? '' : 's'} in the ${c} country file`, contacts: (n: number, c: string) => `${n} contact${n === 1 ? '' : 's'} in the ${c} country file` } as Record<Mode, (n: number, c: string) => string>,
    add: 'Add', addAll: 'Add all', open: 'Open the file', followup: 'Follow-up', carried: (n: number) => `raised in ${n} round${n === 1 ? '' : 's'}`,
  },
  ar: {
    head: { points: (n: number, c: string) => `${n} محاور مفتوحة في ملف ${c}`, agreed: (n: number, c: string) => `${n} محاور متفق عليها في ملف ${c}`, contacts: (n: number, c: string) => `${n} جهات اتصال في ملف ${c}` } as Record<Mode, (n: number, c: string) => string>,
    add: 'إضافة', addAll: 'إضافة الكل', open: 'فتح الملف', followup: 'متابعة', carried: (n: number) => `طُرح في ${n} جولات`,
  },
};

export default function CountryFileSuggest({ country, reportId, mode, existing, onAdd, uiLang }: {
  country: string; reportId: string; mode: Mode; existing: string[]; uiLang: 'en' | 'ar';
  onAdd: (rows: any[]) => void;
}) {
  const s = S[uiLang];
  const [points, setPoints] = useState<FilePoint[]>([]);
  const [contacts, setContacts] = useState<FileContact[]>([]);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!country.trim()) return;
    let live = true;
    Promise.all([MockService.getReports(), CountryFiles.get(country).catch(() => ({ items: [], activity: [] }))]).then(([rs, f]) => {
      if (!live) return;
      const mine = rs.filter(r => r.id !== reportId && keyOf(r.data?.country || '') === keyOf(country));
      setPoints(mergePoints(mine, f.items));
      setContacts(mergeContacts(mine, f.items));
    });
    return () => { live = false; };
  }, [country, reportId]);

  const have = new Set(existing.map(normTitle));
  const plain = (h: string) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const rows: { key: string; title: string; sub: string; tag?: string; make: () => any }[] =
    mode === 'contacts'
      ? contacts.filter(c => c.side !== 'uae' && !have.has(normTitle(c.name))).map(c => ({
        key: c.key, title: c.name, sub: [c.title, c.org].filter(Boolean).join(' · '),
        make: () => ({ id: uuidv4(), name: c.name, title: c.title || '', imageUrl: c.imageUrl || '', bio: '', metBefore: !!c.round, metWhen: '', metShow: true }),
      }))
      : points.filter(p => (mode === 'points' ? p.status === 'open' || p.status === 'followup' : p.status === 'agreed') && !have.has(normTitle(p.title))).map(p => ({
        key: p.key, title: p.title, sub: plain(mode === 'agreed' ? p.outcome || p.body : p.body).slice(0, 140),
        tag: p.status === 'followup' ? s.followup : p.rounds.length ? s.carried(p.rounds.length) : undefined,
        make: () => (mode === 'points'
          ? { id: uuidv4(), title: p.title, content: p.body || '' }
          : { id: uuidv4(), title: p.title, content: p.outcome ? `<p>${p.outcome.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!))}</p>` : (p.body || ''), status: 'done' }),
      }));

  if (!country.trim() || rows.length === 0) return null;
  return (
    <div data-file-suggest={mode} className="mb-4 rounded-xl border border-[#e4d3ad] bg-[#fbf6ec] dark:border-amber-900/50 dark:bg-amber-950/20">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <button onClick={() => setOpen(o => !o)} className="flex min-w-0 flex-1 items-center gap-2 text-start text-sm font-semibold text-[#5c4a22] dark:text-amber-200">
          <FolderOpen size={16} className="shrink-0 text-[#a3803f]" />
          <span className="truncate">{s.head[mode](rows.length, country)}</span>
          <ChevronDown size={15} className={`shrink-0 transition ${open ? 'rotate-180' : ''}`} />
        </button>
        <a href={`#/countries/${encodeURIComponent(keyOf(country))}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[#7a5f2c] hover:underline">{s.open}<ExternalLink size={12} /></a>
        {rows.length > 1 && <button data-add-all onClick={() => onAdd(rows.map(r => r.make()))} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0d2c4f] px-3 text-xs font-semibold text-white hover:bg-[#24527f]"><Plus size={13} />{s.addAll}</button>}
      </div>
      {open && (
        <ul className="divide-y divide-[#efe3c8] border-t border-[#efe3c8] dark:divide-amber-900/40 dark:border-amber-900/40">
          {rows.map(r => (
            <li key={r.key} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{r.title}</span>{r.tag && <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-semibold text-[#7a5f2c]">{r.tag}</span>}</div>
                {r.sub && <div className="truncate text-xs text-slate-500">{r.sub}</div>}
              </div>
              <button data-add-one onClick={() => onAdd([r.make()])} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#d9c49a] bg-white px-2.5 text-xs font-semibold text-[#0d2c4f] hover:bg-[#fffaf0]"><Plus size={13} />{s.add}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
