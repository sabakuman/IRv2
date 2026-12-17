/* Country files — shared by the Country files page and the report builder.
   Points come from two places: the reports (every round) and the country file itself.
   A change made in the country file is stored as an item matched to the point by its title,
   so its status wins over what the reports say. */
import { Report } from '../types';

export type PointStatus = 'open' | 'followup' | 'agreed' | 'dropped';
export interface CountryItem {
  id: string; countryKey: string; kind: 'point' | 'note' | 'contact';
  title: string; body?: string; status?: PointStatus | null; outcome?: string;
  closedAt?: string | null; closedBy?: string | null; sourceReportId?: string | null; sourceRound?: number | null;
  extra: Record<string, any>; date?: string | null;
  createdAt: string; createdBy?: string; updatedAt?: string; updatedBy?: string;
}
export interface Activity { id: string; at: string; userName: string; action: string; text: string }
export interface FilePoint {
  key: string; title: string; body: string; status: PointStatus; outcome?: string;
  closedAt?: string | null; closedBy?: string | null;
  rounds: { round: number; reportId: string; date: string }[];
  itemId?: string; fromFile: boolean; carriedCount: number;
}

export const keyOf = (c: string) => String(c || '').trim().toLowerCase().replace(/\s+/g, ' ');
export const normTitle = (t: string) => String(t || '').toLowerCase().replace(/<[^>]+>/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const roundOf = (r: Report) => Number((r.data as any)?.round?.number) || 1;
const dateOf = (r: Report) => r.data?.reportDate || r.updatedAt?.slice(0, 10) || '';
export const isClosed = (s?: string | null) => s === 'agreed' || s === 'dropped';

const j = async (res: Response) => {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
};
const post = (url: string, body: any, method = 'POST') => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(j);

export const CountryFiles = {
  get: (country: string): Promise<{ items: CountryItem[]; activity: Activity[] }> => fetch(`/api/country-files/${encodeURIComponent(keyOf(country))}`).then(j),
  allItems: (): Promise<CountryItem[]> => fetch('/api/country-files').then(j).catch(() => []),
  add: (country: string, item: Partial<CountryItem>): Promise<CountryItem> => post(`/api/country-files/${encodeURIComponent(keyOf(country))}/items`, item),
  update: (id: string, patch: Partial<CountryItem>): Promise<CountryItem> => post(`/api/country-file-items/${id}`, patch, 'PUT'),
  remove: (id: string) => fetch(`/api/country-file-items/${id}`, { method: 'DELETE' }).then(j),
};

/* Every point for one country, newest status wins: reports by round, then the country file */
export function mergePoints(reports: Report[], items: CountryItem[]): FilePoint[] {
  const map = new Map<string, FilePoint>();
  [...reports].sort((a, b) => roundOf(a) - roundOf(b) || dateOf(a).localeCompare(dateOf(b))).forEach(r => {
    const d: any = r.data || {};
    (d.pointsOfDiscussion || []).forEach((p: any, i: number) => {
      const key = normTitle(p.title);
      if (!key) return;
      const out = d.frozen ? (d.roundOutcome?.[i] || 'carry') : 'open';
      const status: PointStatus = out === 'done' ? 'agreed' : out === 'dropped' ? 'dropped' : 'open';
      const prev = map.get(key);
      const rounds = [...(prev?.rounds || []), { round: roundOf(r), reportId: r.id, date: dateOf(r) }];
      map.set(key, { key, title: p.title, body: p.content || prev?.body || '', status, rounds, fromFile: false, carriedCount: rounds.length - 1 });
    });
  });
  items.filter(it => it.kind === 'point').forEach(it => {
    const key = it.extra?.matchKey || normTitle(it.title);
    const prev = map.get(key);
    map.set(key, {
      key, title: it.title, body: it.body ?? prev?.body ?? '', status: (it.status as PointStatus) || 'open', outcome: it.outcome,
      closedAt: it.closedAt, closedBy: it.closedBy, rounds: prev?.rounds || [], itemId: it.id, fromFile: !prev, carriedCount: prev?.carriedCount || 0,
    });
  });
  const order: Record<PointStatus, number> = { followup: 0, open: 1, agreed: 2, dropped: 3 };
  return [...map.values()].sort((a, b) => order[a.status] - order[b.status]);
}

/* Change a point's status/text; creates the country-file item the first time */
export async function savePoint(country: string, p: FilePoint, patch: { status?: PointStatus; outcome?: string; title?: string; body?: string }) {
  if (p.itemId) return CountryFiles.update(p.itemId, patch);
  const last = p.rounds[p.rounds.length - 1];
  return CountryFiles.add(country, {
    kind: 'point', title: patch.title ?? p.title, body: patch.body ?? p.body, status: patch.status ?? p.status, outcome: patch.outcome,
    sourceReportId: last?.reportId, sourceRound: last?.round, extra: { matchKey: p.key },
  } as any);
}

/* Contacts: people met in reports (partner delegation) plus contacts added in the country file */
export interface FileContact { key: string; name: string; title: string; org?: string; email?: string; phone?: string; side?: 'partner' | 'uae'; round?: number; itemId?: string; imageUrl?: string }
export function mergeContacts(reports: Report[], items: CountryItem[]): FileContact[] {
  const map = new Map<string, FileContact>();
  [...reports].sort((a, b) => roundOf(a) - roundOf(b)).forEach(r => (r.data?.delegations?.partner || []).forEach((d: any) => {
    const key = normTitle(d.name); if (!key || map.has(key)) return;
    map.set(key, { key, name: d.name, title: d.title || '', side: 'partner', round: roundOf(r), imageUrl: d.imageUrl || '' });
  }));
  items.filter(it => it.kind === 'contact').forEach(it => {
    const key = normTitle(it.title);
    map.set(key, { ...(map.get(key) || {}), key, name: it.title, title: it.extra?.role || map.get(key)?.title || '', org: it.extra?.org, email: it.extra?.email, phone: it.extra?.phone, side: it.extra?.side || 'partner', itemId: it.id } as FileContact);
  });
  return [...map.values()];
}
