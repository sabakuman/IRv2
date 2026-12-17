import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Link2 } from 'lucide-react';

/* Reports that mention this MoU (shown in a report, created from one, or same title for the same country) */
export default function MOUReportLinks({ mouId, ar, source, sourceReportId }: { mouId: string; ar: boolean; source?: string; sourceReportId?: string }) {
  const navigate = useNavigate();
  const [links, setLinks] = useState<{ id: string; title: string; status: string; round: number; date: string; created: boolean }[]>([]);
  useEffect(() => { fetch('/api/mou-links').then(r => (r.ok ? r.json() : {})).then((m: any) => setLinks(m[mouId] || [])).catch(() => {}); }, [mouId]);
  if (!links.length && source !== 'report') return null;
  return (
    <div data-mou-links className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-8 py-3 text-sm">
      <span className="inline-flex items-center gap-1.5 font-semibold text-gray-600"><Link2 size={15} />{ar ? 'في التقارير:' : 'In reports:'}</span>
      {links.map(l => (
        <button key={l.id} onClick={() => navigate(`/wizard/${l.id}`)} className="inline-flex items-center gap-1.5 rounded-full border border-[#dde2e8] bg-white px-3 py-1 text-[13px] text-[#0d2c4f] hover:border-[#24527f]">
          <FileText size={13} />{l.title}{l.round > 1 ? ` · ${ar ? 'الجولة' : 'Round'} ${l.round}` : ''}
          {l.created && <span className="rounded-full bg-[#fbf6ec] px-1.5 text-[10px] font-semibold text-[#7a5f2c]">{ar ? 'أضيفت منه' : 'added from it'}</span>}
        </button>
      ))}
      {!links.length && source === 'report' && <span className="text-xs text-gray-500">{ar ? 'أضيفت تلقائياً من تقرير' : 'Added automatically from a report'}{sourceReportId ? '' : ''}</span>}
    </div>
  );
}
