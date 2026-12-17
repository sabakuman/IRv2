/* Connected AI providers: list (everyone), manage (admins), and the provider this browser uses. */

export type ProviderKind = 'gemini' | 'openai' | 'anthropic' | 'azure_openai' | 'compass' | 'openai_compatible';

export interface AIProvider {
  id: string;
  name: string;
  kind: ProviderKind;
  model: string;
  baseUrl: string;
  enabled: boolean;
  isDefault: boolean;
  hasKey: boolean;
  keyHint: string;
  updatedAt?: string;
}

export interface ProviderInput {
  name: string;
  kind: ProviderKind;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  enabled?: boolean;
  isDefault?: boolean;
}

export const KIND_INFO: Record<ProviderKind, { label: string; model: string; base: string; baseHelp: string; needsKey: boolean }> = {
  gemini:            { label: 'Google Gemini',                 model: 'gemini-2.5-flash',  base: '', baseHelp: '', needsKey: true },
  openai:            { label: 'OpenAI (ChatGPT)',              model: 'gpt-4.1',           base: '', baseHelp: '', needsKey: true },
  anthropic:         { label: 'Anthropic Claude',              model: 'claude-sonnet-5-5', base: '', baseHelp: '', needsKey: true },
  azure_openai:      { label: 'Azure OpenAI',                  model: '',                  base: 'https://<resource>.openai.azure.com/openai/deployments/<deployment>/chat/completions?api-version=2024-10-21', baseHelp: 'Full chat-completions URL of your Azure deployment.', needsKey: true },
  compass:           { label: 'Core42 Compass (UAE)',          model: 'gpt-4.1',           base: '', baseHelp: 'Leave empty for https://api.core42.ai/v1. The model must be one your Compass subscription includes (e.g. gpt-4.1, gpt-4o, jais).', needsKey: true },
  openai_compatible: { label: 'Other (OpenAI-compatible API)', model: 'llama3.1',          base: 'http://localhost:11434/v1', baseHelp: 'Base URL of any OpenAI-compatible API: Ollama, LM Studio, vLLM, Mistral, DeepSeek, Groq, a government AI gateway…', needsKey: false },
};

const SELECT_KEY = 'irv2_ai_provider';

/** Provider this browser uses: an id, 'builtin' (server Gemini key), or '' (use the default). */
export const getSelectedProvider = (): string => { try { return localStorage.getItem(SELECT_KEY) || ''; } catch { return ''; } };
export const setSelectedProvider = (id: string) => { try { id ? localStorage.setItem(SELECT_KEY, id) : localStorage.removeItem(SELECT_KEY); } catch { /* storage blocked */ } };

const adminHeaders = (_userId?: string) => ({ 'Content-Type': 'application/json' }); // session token is added to every /api request

async function json<T>(res: Response): Promise<T> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as any).error || `Request failed (${res.status})`);
  return j as T;
}

export const AIProviders = {
  list: async (): Promise<{ builtin: boolean; providers: AIProvider[] }> => json(await fetch('/api/ai/providers')),
  create: async (userId: string, p: ProviderInput): Promise<AIProvider> =>
    json(await fetch('/api/ai/providers', { method: 'POST', headers: adminHeaders(userId), body: JSON.stringify(p) })),
  update: async (userId: string, id: string, p: Partial<ProviderInput>): Promise<AIProvider> =>
    json(await fetch(`/api/ai/providers/${encodeURIComponent(id)}`, { method: 'PUT', headers: adminHeaders(userId), body: JSON.stringify(p) })),
  remove: async (userId: string, id: string): Promise<void> => {
    await json(await fetch(`/api/ai/providers/${encodeURIComponent(id)}`, { method: 'DELETE', headers: adminHeaders(userId) }));
  },
  test: async (userId: string, p: Partial<ProviderInput> & { id?: string }): Promise<{ ok: boolean; reply?: string; ms?: number; error?: string }> => {
    const res = await fetch('/api/ai/providers/test', { method: 'POST', headers: adminHeaders(userId), body: JSON.stringify(p) });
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
