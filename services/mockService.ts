import { Report, AuditLog, UserProfile, LetterLog, LetterLogNote } from '../types';

const API_URL = '/api';
export interface ReportVersion { id: string; reportId: string; at: string; userName: string; kind: 'save' | 'completed' | 'exported' | 'round-closed' | 'before-restore' | 'restored'; title: string; status: string; country?: string; size: number }
const jsonPost = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ok = async (res: Response) => {
  if (res.ok) return res;
  const j = await res.json().catch(() => ({}));
  throw new Error((j as any).error || `Request failed (${res.status})`);
};

export const MockService = {
  // --- Auth ---
  validateUser: async (emailOrId: string, password: string): Promise<UserProfile | null> => {
    try {
      const res = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailOrId, password })
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) { return null; }
  },

  // --- Reports ---
  getReports: async (): Promise<Report[]> => {
    try {
      const res = await fetch(`${API_URL}/reports`);
      return res.ok ? await res.json() : [];
    } catch (e) {
      console.error('Failed to fetch reports:', e);
      return [];
    }
  },

  getReportById: async (id: string): Promise<Report | undefined> => {
    try {
      const cleanId = id ? id.split('?')[0].split('#')[0] : '';
      if (!cleanId) return undefined;
      const res = await fetch(`${API_URL}/reports/${cleanId}`);
      return res.ok ? await res.json() : undefined;
    } catch (e) {
      console.error(`Failed to fetch report with id ${id}:`, e);
      return undefined;
    }
  },

  saveReport: async (report: Report, opts?: { versionKind?: 'completed' }): Promise<void> => {
    await ok(await fetch(`${API_URL}/reports`, jsonPost({ ...report, ...(opts?.versionKind ? { versionKind: opts.versionKind } : {}) })));
  },

  deleteReport: async (id: string, _role?: string): Promise<void> => {
    await ok(await fetch(`${API_URL}/reports/${id}`, { method: 'DELETE' }));
  },

  /* History: saved copies of a report */
  listVersions: async (reportId: string): Promise<ReportVersion[]> => {
    const r = await fetch(`${API_URL}/reports/${reportId}/versions`); return r.ok ? r.json() : [];
  },
  getVersion: async (vid: string): Promise<(ReportVersion & { data: any }) | null> => {
    const r = await fetch(`${API_URL}/report-versions/${vid}`); return r.ok ? r.json() : null;
  },
  restoreVersion: async (vid: string): Promise<void> => { await ok(await fetch(`${API_URL}/report-versions/${vid}/restore`, jsonPost({}))); },
  markExported: async (reportId: string): Promise<void> => { try { await fetch(`${API_URL}/reports/${reportId}/exported`, jsonPost({})); } catch { /* best effort */ } },
  getArchive: async (): Promise<ReportVersion[]> => { const r = await fetch(`${API_URL}/archive`); return r.ok ? r.json() : []; },

  /* Meeting rounds: close this report as a record and start the next one */
  startNextRound: async (id: string, outcomes: ('done' | 'carry' | 'dropped')[], keepUpdates: boolean): Promise<string> => {
    const res = await ok(await fetch(`${API_URL}/reports/${id}/next-round`, jsonPost({ outcomes, keepUpdates })));
    return (await res.json()).id;
  },
  reopenRound: async (id: string): Promise<void> => { await ok(await fetch(`${API_URL}/reports/${id}/reopen`, jsonPost({}))); },
  getBin: async (): Promise<{ id: string; title: string; country: string; deletedAt: string; deletedBy: string }[]> => {
    const r = await fetch(`${API_URL}/reports-bin`); return r.ok ? r.json() : [];
  },
  restoreFromBin: async (id: string): Promise<void> => { await ok(await fetch(`${API_URL}/reports-bin/${id}/restore`, jsonPost({}))); },
  purgeFromBin: async (id: string): Promise<void> => { await ok(await fetch(`${API_URL}/reports-bin/${id}`, { method: 'DELETE' })); },

  // --- Letter Logs ---
  getLetters: async (): Promise<LetterLog[]> => {
    const res = await fetch(`${API_URL}/letters`);
    return res.ok ? await res.json() : [];
  },

  getLetterById: async (id: string): Promise<LetterLog | undefined> => {
    const res = await fetch(`${API_URL}/letters/${id}`);
    return res.ok ? await res.json() : undefined;
  },

  saveLetter: async (letter: LetterLog): Promise<void> => {
    await fetch(`${API_URL}/letters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(letter)
    });
  },

  deleteLetter: async (id: string): Promise<void> => {
    await fetch(`${API_URL}/letters/${id}`, { method: 'DELETE' });
  },

  getLetterNotes: async (letterId: string): Promise<LetterLogNote[]> => {
    const res = await fetch(`${API_URL}/letters/${letterId}/notes`);
    return res.ok ? await res.json() : [];
  },

  addLetterNote: async (note: LetterLogNote): Promise<void> => {
    await fetch(`${API_URL}/letters/${note.letter_id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(note)
    });
  },

  // --- Audit Logs ---
  getAuditLogs: async (): Promise<AuditLog[]> => {
    const res = await fetch(`${API_URL}/logs`);
    return res.ok ? await res.json() : [];
  },

  addAuditLog: async (log: AuditLog): Promise<void> => {
    await fetch(`${API_URL}/logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(log)
    });
  },

  // --- Users --- (admin calls need a logged-in admin; errors are thrown with the server's message)
  getUsers: async (): Promise<UserProfile[]> => {
    const res = await fetch(`${API_URL}/users`);
    return res.ok ? await res.json() : [];
  },

  addUser: async (user: UserProfile): Promise<void> => { await ok(await fetch(`${API_URL}/users`, jsonPost(user))); },
  deleteUser: async (id: string): Promise<void> => { await ok(await fetch(`${API_URL}/users/${id}`, { method: 'DELETE' })); },
  updatePassword: async (userId: string, newPass: string): Promise<void> => { await ok(await fetch(`${API_URL}/users/${userId}/password`, jsonPost({ password: newPass }))); },
  updateApiKey: async (userId: string, apiKey: string): Promise<UserProfile | null> => {
    const res = await fetch(`${API_URL}/users/${userId}/apikey`, jsonPost({ apiKey }));
    return res.ok ? await res.json() : null;
  },
  updateUserRole: async (userId: string, role: string): Promise<void> => { await ok(await fetch(`${API_URL}/users/${userId}/role`, jsonPost({ role }))); },
  approveUser: async (userId: string, role: 'user' | 'admin'): Promise<void> => { await ok(await fetch(`${API_URL}/users/${userId}/approve`, jsonPost({ role }))); },
  rejectUser: async (userId: string): Promise<void> => { await ok(await fetch(`${API_URL}/users/${userId}/reject`, jsonPost({}))); },
  pendingCount: async (): Promise<number> => {
    try { const r = await fetch(`${API_URL}/users/pending-count`); return r.ok ? (await r.json()).count || 0 : 0; } catch { return 0; }
  },
  signUp: async (form: { fullName: string; email: string; password: string; note?: string }): Promise<void> => { await ok(await fetch(`${API_URL}/signup`, jsonPost(form))); },

  // --- Announcements ---
  getAnnouncement: async (): Promise<any> => {
    const res = await fetch(`${API_URL}/announcement`);
    return res.ok ? await res.json() : {};
  },

  updateAnnouncement: async (data: any): Promise<void> => {
    await fetch(`${API_URL}/announcement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  }
};