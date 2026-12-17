/*
 * AI in this app: Core42 Compass only.
 *
 * Every AI request — field fetches, the summary draft, the report assistant chat and the classic
 * wizard — goes through callCompass(). There is no other AI: no built-in Gemini, no personal keys,
 * no other providers. If Compass is not connected, AI features say so instead of using anything else.
 * The Compass key is stored on the server only and is never sent to the browser.
 * An administrator connects Compass in Settings > AI connections.
 */
import { isAdminRequest } from './auth.js';

const DEFAULT_BASE = 'https://api.core42.ai/v1';
const DEFAULT_MODEL = 'gpt-4.1';

export function initAIProviders(db) {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS ai_providers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, model TEXT, baseUrl TEXT, apiKey TEXT,
      enabled INTEGER DEFAULT 1, isDefault INTEGER DEFAULT 0, createdAt TEXT, updatedAt TEXT
    )`);
    // Compass only: keys for any other AI service are removed, as are personal Gemini keys
    db.run("DELETE FROM ai_providers WHERE kind != 'compass'", () => {});
    db.run("UPDATE users SET apiKey = '' WHERE apiKey IS NOT NULL AND apiKey != ''", () => {});
  });
}

/* ---------- helpers ---------- */
const get = (db, sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const run = (db, sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok(this); }));

/* Gemini-style responseSchema (OBJECT/STRING/...) -> standard JSON Schema (object/string/...) */
export function toJsonSchema(s) {
  if (!s || typeof s !== 'object') return s;
  if (Array.isArray(s)) return s.map(toJsonSchema);
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'type' && typeof v === 'string') out.type = v.toLowerCase();
    else if (k === 'properties' && v && typeof v === 'object') out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toJsonSchema(pv)]));
    else if (k === 'items') out.items = toJsonSchema(v);
    else if (k === 'propertyOrdering' || k === 'nullable') continue;
    else out[k] = v;
  }
  return out;
}
const stripFences = (t) => String(t || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
async function httpError(res) {
  let detail = '';
  try { const j = await res.json(); detail = j.error?.message || j.message || j.error || JSON.stringify(j).slice(0, 300); } catch { try { detail = (await res.text()).slice(0, 300); } catch { /* ignore */ } }
  const e = new Error(`Core42 Compass returned ${res.status}${detail ? `: ${detail}` : ''}`);
  e.status = res.status;
  return e;
}

/** The Compass connection, or null when it is not connected. */
export async function getCompass(db) {
  const p = await get(db, "SELECT * FROM ai_providers WHERE kind = 'compass' ORDER BY isDefault DESC, updatedAt DESC LIMIT 1").catch(() => null);
  return p && p.apiKey && p.enabled ? p : null;
}

/** One request to Compass (OpenAI-style chat completions). */
export async function callCompass(p, input) {
  const { prompt, system, schema } = input;
  if (!p?.apiKey) throw new Error('Core42 Compass has no API key.');
  const messages = Array.isArray(input.messages) && input.messages.length
    ? input.messages.map(m => {
      const role = m.role === 'assistant' ? 'assistant' : 'user';
      // pictures attached in the chat (screenshots, scanned pages): sent to Compass as image parts
      const imgs = role === 'user' && Array.isArray(m.images) ? m.images.filter(u => typeof u === 'string' && /^data:image\/(jpeg|png|webp|gif);base64,/.test(u) && u.length < 6e6).slice(0, 6) : [];
      return imgs.length
        ? { role, content: [{ type: 'text', text: String(m.content ?? '') }, ...imgs.map(url => ({ type: 'image_url', image_url: { url } }))] }
        : { role, content: String(m.content ?? '') };
    })
    : [{ role: 'user', content: String(prompt ?? '') }];
  const jsonRule = schema
    ? `Respond with a single JSON object only — no markdown, no code fences, no text before or after it. It must match this JSON Schema:\n${JSON.stringify(toJsonSchema(schema))}`
    : '';
  const sys = [system, jsonRule].filter(Boolean).join('\n\n');
  const base = (p.baseUrl || DEFAULT_BASE).replace(/\/+$/, '');
  const url = /\/chat\/completions(\?|$)/.test(base) ? base : `${base}/chat/completions`;
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${p.apiKey}`, 'api-key': p.apiKey }; // Compass accepts either header
  const body = {
    model: p.model || DEFAULT_MODEL,
    temperature: typeof input.temperature === 'number' ? input.temperature : 0.2,
    messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...messages],
  };
  const send = (b) => fetch(url, { method: 'POST', headers, body: JSON.stringify(b) });
  let res = await send(schema ? { ...body, response_format: { type: 'json_object' } } : body);
  if (!res.ok && schema && res.status === 400) res = await send(body);                 // model without JSON mode
  if (!res.ok && res.status === 400) { const { temperature: _t, ...noTemp } = body; res = await send(noTemp); } // model without temperature
  if (!res.ok) {
    const e = await httpError(res);
    if (messages.some(m => Array.isArray(m.content))) e.message += ' — The chosen Compass model may not read pictures; pick one that does (e.g. gpt-4o) in Settings > AI (Compass), or attach the file as PDF/Word/Excel text.';
    throw e;
  }
  const j = await res.json();
  const text = j.choices?.[0]?.message?.content || '';
  return { text: schema ? stripFences(text) : text };
}

const view = (p) => p ? ({
  connected: !!(p.apiKey && p.enabled), model: p.model || DEFAULT_MODEL, baseUrl: p.baseUrl || '',
  keyHint: p.apiKey && p.apiKey.length > 8 ? `••••${p.apiKey.slice(-4)}` : (p.apiKey ? '••••' : ''), updatedAt: p.updatedAt,
}) : { connected: false, model: DEFAULT_MODEL, baseUrl: '', keyHint: '', updatedAt: null };

export function createAIProviderRoutes(app, db) {
  const row = () => get(db, "SELECT * FROM ai_providers WHERE kind = 'compass' ORDER BY isDefault DESC, updatedAt DESC LIMIT 1");

  // Everyone: is Compass connected? (no key)
  app.get('/api/ai/compass', async (_req, res) => {
    try { res.json({ ...view(await row()), defaultBase: DEFAULT_BASE }); } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Admin: connect / update Compass. apiKey empty = keep the stored key.
  app.put('/api/ai/compass', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can connect Compass.' });
    const b = req.body || {};
    const cur = await row();
    const model = String(b.model || '').trim().slice(0, 120) || DEFAULT_MODEL;
    const baseUrl = String(b.baseUrl || '').trim().slice(0, 500);
    if (baseUrl && !/^https?:\/\//i.test(baseUrl)) return res.status(400).json({ error: 'The address must start with https://' });
    const apiKey = String(b.apiKey || '').trim() || cur?.apiKey || '';
    if (!apiKey) return res.status(400).json({ error: 'Enter the Compass API key.' });
    const now = new Date().toISOString();
    if (cur) await run(db, 'UPDATE ai_providers SET model=?, baseUrl=?, apiKey=?, enabled=1, isDefault=1, updatedAt=? WHERE id=?', [model, baseUrl, apiKey, now, cur.id]);
    else await run(db, "INSERT INTO ai_providers (id,name,kind,model,baseUrl,apiKey,enabled,isDefault,createdAt,updatedAt) VALUES (?, 'Core42 Compass', 'compass', ?, ?, ?, 1, 1, ?, ?)", [`aip-compass`, model, baseUrl, apiKey, now, now]);
    res.json(view(await row()));
  });

  // Admin: disconnect (removes the stored key)
  app.delete('/api/ai/compass', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can disconnect Compass.' });
    await run(db, "DELETE FROM ai_providers WHERE kind = 'compass'");
    res.json(view(null));
  });

  // Admin: test the saved connection, or the values typed in the form
  app.post('/api/ai/compass/test', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can test Compass.' });
    const b = req.body || {};
    const cur = await row();
    const p = { model: String(b.model || '').trim() || cur?.model || DEFAULT_MODEL, baseUrl: String(b.baseUrl ?? cur?.baseUrl ?? '').trim(), apiKey: String(b.apiKey || '').trim() || cur?.apiKey || '' };
    if (!p.apiKey) return res.status(400).json({ ok: false, error: 'Enter the Compass API key.' });
    const t0 = Date.now();
    try {
      const r = await callCompass(p, { prompt: 'Reply with the word OK only.', temperature: 0 });
      res.json({ ok: true, reply: String(r.text || '').trim().slice(0, 80), ms: Date.now() - t0 });
    } catch (e) { res.status(400).json({ ok: false, error: e.message || String(e) }); }
  });
}
