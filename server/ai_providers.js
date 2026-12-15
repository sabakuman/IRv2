/*
 * Connected AI providers.
 *
 * Admins add providers in Settings (Gemini, OpenAI, Anthropic Claude, Azure OpenAI, Core42 Compass, or any
 * OpenAI-compatible endpoint such as a local Ollama / LM Studio / vLLM server).
 * API keys are stored on the server only and are never sent back to the browser.
 * Every AI call in the app goes through callProvider(), so the report builder, the classic
 * wizard and the chat assistant all work with whichever provider is chosen.
 */
import { GoogleGenAI } from '@google/genai';

export const PROVIDER_KINDS = ['gemini', 'openai', 'anthropic', 'azure_openai', 'compass', 'openai_compatible'];

const DEFAULT_BASE = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  compass: 'https://api.core42.ai/v1',   // Core42 Compass (G42), UAE-hosted models
};

export function initAIProviders(db) {
  db.run(`CREATE TABLE IF NOT EXISTS ai_providers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    model TEXT,
    baseUrl TEXT,
    apiKey TEXT,
    enabled INTEGER DEFAULT 1,
    isDefault INTEGER DEFAULT 0,
    createdAt TEXT,
    updatedAt TEXT
  )`);
}

/* ---------- helpers ---------- */
const all = (db, sql, p = []) => new Promise((ok, no) => db.all(sql, p, (e, r) => (e ? no(e) : ok(r))));
const get = (db, sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const run = (db, sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok(this); }));

const publicView = (p) => ({
  id: p.id, name: p.name, kind: p.kind, model: p.model || '', baseUrl: p.baseUrl || '',
  enabled: !!p.enabled, isDefault: !!p.isDefault,
  hasKey: !!(p.apiKey && p.apiKey.trim()),
  keyHint: p.apiKey && p.apiKey.length > 8 ? `••••${p.apiKey.slice(-4)}` : (p.apiKey ? '••••' : ''),
  updatedAt: p.updatedAt,
});

/* The app has no server sessions; admin routes check that the caller's user id belongs to an admin. */
async function isAdmin(db, req) {
  const id = String(req.headers['x-user-id'] || '').trim();
  if (!id) return false;
  const u = await get(db, 'SELECT role FROM users WHERE id = ?', [id]).catch(() => null);
  return !!u && u.role === 'admin';
}

/* Gemini responseSchema (OBJECT/STRING/...) -> standard JSON Schema (object/string/...) */
export function toJsonSchema(s) {
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'type' && typeof v === 'string') out.type = v.toLowerCase();
    else if (k === 'properties' && v && typeof v === 'object') out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toJsonSchema(pv)]));
    else if (k === 'items') out.items = toJsonSchema(v);
    else out[k] = v;
  }
  return out;
}

const stripFences = (t) => {
  let s = String(t || '').trim();
  if (s.startsWith('```')) s = s.replace(/^```(json)?\s*/i, '').replace(/\s*```$/, '');
  return s;
};

const httpError = async (res, who) => {
  let body = '';
  try { body = await res.text(); } catch { /* ignore */ }
  let msg = body;
  try { const j = JSON.parse(body); msg = j.error?.message || j.error || j.message || body; } catch { /* not json */ }
  const e = new Error(`${who} returned ${res.status}: ${String(msg).slice(0, 400)}`);
  e.status = res.status;
  return e;
};

/*
 * One call to a provider.
 *   input: { prompt?, system?, messages?: [{role:'user'|'assistant', content}], schema?, temperature? }
 *   returns: { text }   (JSON text when a schema is given)
 */
export async function callProvider(p, input) {
  const { prompt, system, schema } = input;
  const messages = Array.isArray(input.messages) && input.messages.length
    ? input.messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content ?? '') }))
    : [{ role: 'user', content: String(prompt ?? '') }];
  const jsonRule = schema
    ? `Respond with a single JSON object only — no markdown, no code fences, no text before or after it. It must match this JSON Schema:\n${JSON.stringify(toJsonSchema(schema))}`
    : '';
  const sys = [system, jsonRule].filter(Boolean).join('\n\n');
  const temperature = typeof input.temperature === 'number' ? input.temperature : 0.2;

  if (p.kind === 'gemini') {
    if (!p.apiKey) throw new Error('This Gemini provider has no API key.');
    const ai = new GoogleGenAI({ apiKey: p.apiKey });
    const config = { temperature };
    if (system) config.systemInstruction = system;
    if (schema) { config.responseMimeType = 'application/json'; config.responseSchema = schema; }
    const contents = messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const r = await ai.models.generateContent({ model: p.model || 'gemini-2.5-flash', contents, config });
    return { text: r.text || '' };
  }

  if (p.kind === 'anthropic') {
    if (!p.apiKey) throw new Error('This Anthropic provider has no API key.');
    const base = (p.baseUrl || DEFAULT_BASE.anthropic).replace(/\/+$/, '');
    const res = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': p.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: p.model, max_tokens: 8000, temperature, ...(sys ? { system: sys } : {}), messages }),
    });
    if (!res.ok) throw await httpError(res, 'Anthropic');
    const j = await res.json();
    const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    return { text: schema ? stripFences(text) : text };
  }

  // OpenAI, Azure OpenAI and any OpenAI-compatible endpoint (chat completions)
  let url, headers = { 'content-type': 'application/json' };
  if (p.kind === 'azure_openai') {
    if (!p.baseUrl) throw new Error('Azure OpenAI needs the full deployment URL (…/openai/deployments/<name>/chat/completions?api-version=…).');
    url = p.baseUrl;
    if (p.apiKey) headers['api-key'] = p.apiKey;
  } else {
    const base = (p.baseUrl || DEFAULT_BASE[p.kind] || DEFAULT_BASE.openai).replace(/\/+$/, '');
    url = /\/chat\/completions(\?|$)/.test(base) ? base : `${base}/chat/completions`;
    if (p.apiKey) headers.authorization = `Bearer ${p.apiKey}`;
    if (p.kind === 'compass') { if (!p.apiKey) throw new Error('This Core42 Compass provider has no API key.'); headers['api-key'] = p.apiKey; } // Compass accepts either header
    if (p.kind === 'openai' && !p.apiKey) throw new Error('This OpenAI provider has no API key.');
  }
  const body = {
    ...(p.model ? { model: p.model } : {}),
    temperature,
    messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...messages],
  };
  const send = (b) => fetch(url, { method: 'POST', headers, body: JSON.stringify(b) });
  let res = await send(schema ? { ...body, response_format: { type: 'json_object' } } : body);
  // Some compatible servers do not support response_format (or temperature for some models): retry plainly
  if (!res.ok && schema && res.status === 400) res = await send(body);
  if (!res.ok && res.status === 400) { const { temperature: _t, ...noTemp } = body; res = await send(noTemp); }
  if (!res.ok) throw await httpError(res, p.kind === 'azure_openai' ? 'Azure OpenAI' : p.kind === 'compass' ? 'Core42 Compass' : 'The AI provider');
  const j = await res.json();
  const text = j.choices?.[0]?.message?.content || '';
  return { text: schema ? stripFences(text) : text };
}

/* Which provider a request uses: the one asked for, else the default, else none (built-in Gemini). */
export async function resolveProvider(db, providerId) {
  if (providerId && providerId !== 'builtin') {
    const p = await get(db, 'SELECT * FROM ai_providers WHERE id = ?', [providerId]);
    if (p && p.enabled) return p;
  }
  if (providerId === 'builtin') return null;
  return (await get(db, 'SELECT * FROM ai_providers WHERE enabled = 1 AND isDefault = 1')) || null;
}

const clean = (b) => ({
  name: String(b.name || '').trim().slice(0, 80),
  kind: PROVIDER_KINDS.includes(b.kind) ? b.kind : null,
  model: String(b.model || '').trim().slice(0, 120),
  baseUrl: String(b.baseUrl || '').trim().slice(0, 500),
});

export function createAIProviderRoutes(app, db) {
  // Everyone: list providers (no keys) so users can pick one
  app.get('/api/ai/providers', async (req, res) => {
    try {
      const rows = await all(db, 'SELECT * FROM ai_providers ORDER BY isDefault DESC, name');
      const builtin = !!(process.env.GEMINI_API_KEY || process.env.API_KEY);
      res.json({ builtin, providers: rows.map(publicView) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post('/api/ai/providers', async (req, res) => {
    if (!(await isAdmin(db, req))) return res.status(403).json({ error: 'Only administrators can manage AI providers.' });
    const c = clean(req.body || {});
    if (!c.name || !c.kind) return res.status(400).json({ error: 'Name and provider type are required.' });
    if (c.kind !== 'azure_openai' && !c.model) return res.status(400).json({ error: 'Model name is required.' });
    const id = `aip-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const count = (await get(db, 'SELECT COUNT(*) AS n FROM ai_providers')).n;
    try {
      await run(db, 'INSERT INTO ai_providers (id,name,kind,model,baseUrl,apiKey,enabled,isDefault,createdAt,updatedAt) VALUES (?,?,?,?,?,?,1,?,?,?)',
        [id, c.name, c.kind, c.model, c.baseUrl, String(req.body.apiKey || '').trim(), count === 0 ? 1 : 0, now, now]);
      res.json(publicView(await get(db, 'SELECT * FROM ai_providers WHERE id = ?', [id])));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.put('/api/ai/providers/:id', async (req, res) => {
    if (!(await isAdmin(db, req))) return res.status(403).json({ error: 'Only administrators can manage AI providers.' });
    const cur = await get(db, 'SELECT * FROM ai_providers WHERE id = ?', [req.params.id]);
    if (!cur) return res.status(404).json({ error: 'Provider not found.' });
    const b = req.body || {};
    const c = clean({ ...cur, ...b });
    // apiKey: omitted or empty = keep the stored key; "__clear__" = remove it
    const apiKey = b.apiKey === '__clear__' ? '' : (b.apiKey && String(b.apiKey).trim() ? String(b.apiKey).trim() : cur.apiKey);
    const enabled = b.enabled === undefined ? cur.enabled : (b.enabled ? 1 : 0);
    try {
      if (b.isDefault) await run(db, 'UPDATE ai_providers SET isDefault = 0');
      await run(db, 'UPDATE ai_providers SET name=?, kind=?, model=?, baseUrl=?, apiKey=?, enabled=?, isDefault=?, updatedAt=? WHERE id=?',
        [c.name, c.kind || cur.kind, c.model, c.baseUrl, apiKey, enabled, b.isDefault ? 1 : (b.isDefault === false ? 0 : cur.isDefault), new Date().toISOString(), cur.id]);
      res.json(publicView(await get(db, 'SELECT * FROM ai_providers WHERE id = ?', [cur.id])));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.delete('/api/ai/providers/:id', async (req, res) => {
    if (!(await isAdmin(db, req))) return res.status(403).json({ error: 'Only administrators can manage AI providers.' });
    try { await run(db, 'DELETE FROM ai_providers WHERE id = ?', [req.params.id]); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Test a saved provider, or unsaved settings from the form (admin only, since it can use stored keys)
  app.post('/api/ai/providers/test', async (req, res) => {
    if (!(await isAdmin(db, req))) return res.status(403).json({ error: 'Only administrators can test AI providers.' });
    const b = req.body || {};
    let p;
    if (b.id) {
      const cur = await get(db, 'SELECT * FROM ai_providers WHERE id = ?', [b.id]);
      if (!cur) return res.status(404).json({ error: 'Provider not found.' });
      p = { ...cur, ...clean({ ...cur, ...b }), apiKey: b.apiKey && String(b.apiKey).trim() ? String(b.apiKey).trim() : cur.apiKey };
    } else {
      p = { ...clean(b), apiKey: String(b.apiKey || '').trim() };
    }
    const t0 = Date.now();
    try {
      const r = await callProvider(p, { prompt: 'Reply with the word OK only.', temperature: 0 });
      res.json({ ok: true, reply: String(r.text || '').trim().slice(0, 80), ms: Date.now() - t0 });
    } catch (e) { res.status(400).json({ ok: false, error: e.message || String(e) }); }
  });
}
