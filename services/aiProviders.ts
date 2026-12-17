/* AI in this app is Core42 Compass only. Every AI request goes to the server (/api/ai/generate),
   which sends it to Compass; the key never reaches the browser. Admins connect Compass in Settings. */

export interface CompassStatus { connected: boolean; model: string; baseUrl: string; keyHint: string; updatedAt: string | null; defaultBase?: string }

async function json<T>(res: Response): Promise<T> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as any).error || `Request failed (${res.status})`);
  return j as T;
}
const send = (method: string, body?: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });

export const Compass = {
  get: async (): Promise<CompassStatus> => json(await fetch('/api/ai/compass')),
  save: async (v: { model: string; baseUrl: string; apiKey?: string }): Promise<CompassStatus> => json(await fetch('/api/ai/compass', send('PUT', v))),
  disconnect: async (): Promise<CompassStatus> => json(await fetch('/api/ai/compass', send('DELETE'))),
  test: async (v: { model?: string; baseUrl?: string; apiKey?: string }): Promise<{ ok: boolean; reply?: string; ms?: number; error?: string }> => {
    const res = await fetch('/api/ai/compass/test', send('POST', v));
    const j = await res.json().catch(() => ({}));
    return res.ok ? j : { ok: false, error: j.error || `Request failed (${res.status})` };
  },
};

/* Which report the builder is working on: sent with every AI request so the server can refuse
   a report marked "Confidential — no AI" and log the request against it. */
let currentReportId = '';
export const setAIReport = (id: string) => { currentReportId = id || ''; };
export const aiContext = (purpose: string) => ({ reportId: currentReportId || undefined, purpose });

/* App-wide AI switch (admins turn it off in Settings) */
export const AppSettings = {
  get: async (): Promise<{ aiEnabled: boolean }> => { try { const r = await fetch('/api/app-settings'); return r.ok ? r.json() : { aiEnabled: true }; } catch { return { aiEnabled: true }; } },
  setAI: async (aiEnabled: boolean): Promise<{ aiEnabled: boolean }> => json(await fetch('/api/app-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aiEnabled }) })),
  log: async (): Promise<any[]> => json(await fetch('/api/ai/log')),
};

/* One-way web lookups (public data read by the server; only the country name goes out) */
export const WebLookups = {
  get: async (): Promise<{ webEnabled: boolean }> => { try { const r = await fetch('/api/web/settings'); return r.ok ? r.json() : { webEnabled: true }; } catch { return { webEnabled: true }; } },
  set: async (webEnabled: boolean): Promise<{ webEnabled: boolean }> => json(await fetch('/api/web/settings', send('PUT', { webEnabled }))),
  log: async (): Promise<any[]> => json(await fetch('/api/web/log')),
};
