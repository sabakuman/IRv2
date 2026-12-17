import React, { useEffect, useState } from 'react';
import { Plug, Plus, Trash2, Loader2, CheckCircle, XCircle, Star, Play, Pencil, X, Save, Power, ScrollText } from 'lucide-react';
import { Card, Button, Input } from './ui/LayoutComponents';
import { useAuth } from '../context/AuthContext';
import { AIProvider, AIProviders, KIND_INFO, ProviderKind, ProviderInput, getSelectedProvider, setSelectedProvider, AppSettings } from '../services/aiProviders';

const EMPTY: ProviderInput = { name: '', kind: 'openai', model: KIND_INFO.openai.model, baseUrl: '', apiKey: '' };
const selectCls = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white';

/* Settings card: admins connect other AI providers; every user picks which one their reports use. */
export default function AIProvidersCard() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [list, setList] = useState<AIProvider[]>([]);
  const [builtin, setBuiltin] = useState(false);
  const [selected, setSelected] = useState(getSelectedProvider());
  const [form, setForm] = useState<ProviderInput | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [aiOn, setAiOn] = useState(true);
  const [log, setLog] = useState<any[] | null>(null);
  useEffect(() => { AppSettings.get().then(r => setAiOn(r.aiEnabled)); }, []);
  const toggleAI = async () => {
    if (aiOn && !window.confirm('Turn AI off for everyone? All AI buttons and the report assistant stop working, and the server refuses AI requests, until it is turned back on.')) return;
    try { const r = await AppSettings.setAI(!aiOn); setAiOn(r.aiEnabled); } catch (e: any) { setMsg({ ok: false, text: e.message }); }
  };
  const showLog = async () => { try { setLog(await AppSettings.log()); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };

  const load = async () => {
    try { const r = await AIProviders.list(); setList(r.providers); setBuiltin(r.builtin); }
    catch (e: any) { setMsg({ ok: false, text: e.message }); }
  };
  useEffect(() => { load(); }, []);

  const pick = (id: string) => { setSelected(id); setSelectedProvider(id); };
  const startAdd = () => { setEditId(null); setForm({ ...EMPTY }); setMsg(null); };
  const startEdit = (p: AIProvider) => { setEditId(p.id); setForm({ name: p.name, kind: p.kind, model: p.model, baseUrl: p.baseUrl, apiKey: '' }); setMsg(null); };
  const setKind = (kind: ProviderKind) => setForm(f => f && ({ ...f, kind, model: f.model && f.kind === kind ? f.model : KIND_INFO[kind].model, baseUrl: kind === 'azure_openai' || kind === 'openai_compatible' ? f.baseUrl : '' }));

  const save = async () => {
    if (!form || !user) return;
    setBusy('save'); setMsg(null);
    try {
      if (editId) await AIProviders.update(user.id, editId, form);
      else await AIProviders.create(user.id, form);
      setForm(null); setEditId(null); await load();
      setMsg({ ok: true, text: 'Provider saved.' });
    } catch (e: any) { setMsg({ ok: false, text: e.message }); } finally { setBusy(null); }
  };
  const test = async (p?: AIProvider) => {
    if (!user) return;
    setBusy(p ? `test-${p.id}` : 'test-form'); setMsg(null);
    const r = await AIProviders.test(user.id, p ? { id: p.id } : { ...(form || {}), id: editId || undefined });
    setMsg(r.ok ? { ok: true, text: `Connected — replied "${r.reply}" in ${((r.ms || 0) / 1000).toFixed(1)}s.` } : { ok: false, text: r.error || 'Connection failed.' });
    setBusy(null);
  };
  const act = async (key: string, fn: () => Promise<any>) => {
    setBusy(key); setMsg(null);
    try { await fn(); await load(); } catch (e: any) { setMsg({ ok: false, text: e.message }); } finally { setBusy(null); }
  };

  const enabled = list.filter(p => p.enabled);
  const def = list.find(p => p.isDefault && p.enabled);

  return (
    <Card className="dark:bg-secondary dark:border-gray-800 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold mb-1 flex items-center gap-2 dark:text-white">
            <Plug size={20} className="text-primary dark:text-accent" /> Connected AI providers
          </h2>
          <p className="text-sm text-muted-foreground max-w-xl">
            Connect other AI services (OpenAI, Claude, Azure OpenAI, Core42 Compass, or any OpenAI-compatible API such as a local model). They power the AI fetch buttons, the summary draft and the report assistant chat. Keys are stored on the server only.
          </p>
        </div>
        {isAdmin && !form && <Button size="sm" onClick={startAdd} className="gap-1.5"><Plus size={15} /> Add provider</Button>}
      </div>

      {/* Master switch (admins) */}
      {isAdmin ? (
        <div data-ai-master className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${aiOn ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-900/10' : 'border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-900/10'}`}>
          <div>
            <div className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white"><Power size={16} className={aiOn ? 'text-emerald-600' : 'text-red-600'} />AI in this app is {aiOn ? 'ON' : 'OFF'}</div>
            <p className="mt-0.5 text-xs text-muted-foreground">When off, nothing is sent to any AI service: AI buttons and the report assistant are disabled for everyone. Single reports can also be marked “Confidential — no AI” in Report setup.</p>
          </div>
          <Button size="sm" variant={aiOn ? 'outline' : 'primary' as any} onClick={toggleAI}>{aiOn ? 'Turn AI off' : 'Turn AI on'}</Button>
        </div>
      ) : !aiOn ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">AI is turned off for this app by an administrator.</div>
      ) : null}

      {/* Which provider this user's reports use */}
      <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/50">
        <label className="mb-1.5 block text-sm font-semibold text-gray-900 dark:text-white">AI used for my reports</label>
        <select className={selectCls} value={selected} onChange={e => pick(e.target.value)}>
          <option value="">Default{def ? ` — ${def.name}` : (builtin ? ' — built-in Gemini' : '')}</option>
          {builtin && <option value="builtin">Built-in Gemini (server key)</option>}
          {enabled.map(p => <option key={p.id} value={p.id}>{p.name} — {KIND_INFO[p.kind]?.label} {p.model ? `(${p.model})` : ''}</option>)}
        </select>
        <p className="mt-1.5 text-xs text-muted-foreground">Saved in this browser. The default is set by an administrator.</p>
      </div>

      {/* Provider list */}
      {list.length > 0 && (
        <div className="divide-y divide-gray-100 rounded-xl border border-gray-100 dark:divide-gray-700 dark:border-gray-700">
          {list.map(p => (
            <div key={p.id} className={`flex flex-wrap items-center gap-3 p-3 ${p.enabled ? '' : 'opacity-60'}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-gray-900 dark:text-white">{p.name}</span>
                  {p.isDefault && <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800"><Star size={10} /> Default</span>}
                  {!p.enabled && <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gray-600">Off</span>}
                </div>
                <div className="text-xs text-muted-foreground">{KIND_INFO[p.kind]?.label}{p.model ? ` · ${p.model}` : ''}{p.baseUrl ? ` · ${p.baseUrl.replace(/^https?:\/\//, '').slice(0, 40)}` : ''}{p.hasKey ? ` · key ${p.keyHint}` : ' · no key'}</div>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => test(p)} disabled={!!busy}>{busy === `test-${p.id}` ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Test</Button>
                  {!p.isDefault && p.enabled && <Button size="sm" variant="outline" onClick={() => act(`def-${p.id}`, () => AIProviders.update(user!.id, p.id, { isDefault: true }))} disabled={!!busy}>Make default</Button>}
                  <Button size="sm" variant="outline" onClick={() => act(`en-${p.id}`, () => AIProviders.update(user!.id, p.id, { enabled: !p.enabled }))} disabled={!!busy}>{p.enabled ? 'Turn off' : 'Turn on'}</Button>
                  <button type="button" title="Edit" onClick={() => startEdit(p)} className="rounded p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><Pencil size={15} /></button>
                  <button type="button" title="Delete" onClick={() => { if (window.confirm(`Delete the provider "${p.name}"?`)) act(`del-${p.id}`, () => AIProviders.remove(user!.id, p.id)); }} className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 size={15} /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {list.length === 0 && <p className="text-sm text-muted-foreground">No providers connected yet{builtin ? ' — the built-in Gemini key is used.' : '.'}{isAdmin ? '' : ' Ask an administrator to add one.'}</p>}

      {/* Add / edit form (admins) */}
      {isAdmin && form && (
        <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-900 dark:text-white">{editId ? 'Edit provider' : 'Add a provider'}</h3>
            <button type="button" onClick={() => { setForm(null); setEditId(null); }} className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Type</label>
              <select className={selectCls} value={form.kind} onChange={e => setKind(e.target.value as ProviderKind)}>
                {(Object.keys(KIND_INFO) as ProviderKind[]).map(k => <option key={k} value={k}>{KIND_INFO[k].label}</option>)}
              </select>
            </div>
            <Input label="Display name" value={form.name} placeholder={`e.g. ${KIND_INFO[form.kind].label}`} onChange={e => setForm({ ...form, name: e.target.value })} />
            <Input label={form.kind === 'azure_openai' ? 'Model (optional)' : 'Model'} value={form.model} placeholder={KIND_INFO[form.kind].model || 'model name'} onChange={e => setForm({ ...form, model: e.target.value })} />
            <Input label={`API key${KIND_INFO[form.kind].needsKey ? '' : ' (if required)'}`} type="password" autoComplete="new-password" value={form.apiKey || ''}
              placeholder={editId ? 'Leave empty to keep the saved key' : ''} onChange={e => setForm({ ...form, apiKey: e.target.value })} />
            {(form.kind === 'azure_openai' || form.kind === 'openai_compatible' || form.kind === 'anthropic' || form.kind === 'openai' || form.kind === 'compass') && (
              <div className="md:col-span-2">
                <Input label={form.kind === 'azure_openai' ? 'Deployment URL' : form.kind === 'openai_compatible' ? 'API base URL' : 'API base URL (optional, for a proxy or gateway)'}
                  value={form.baseUrl || ''} placeholder={KIND_INFO[form.kind].base || 'Leave empty for the official API'} onChange={e => setForm({ ...form, baseUrl: e.target.value })} />
                {KIND_INFO[form.kind].baseHelp && <p className="mt-1 text-xs text-muted-foreground">{KIND_INFO[form.kind].baseHelp}</p>}
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">The server calls this provider directly, so it must be reachable from the server (for a local model, use the server's own address).</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="gap-1.5" onClick={save} disabled={!!busy || !form.name.trim()}>{busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save</Button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => test()} disabled={!!busy}>{busy === 'test-form' ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Test connection</Button>
          </div>
        </div>
      )}

      {isAdmin && (
        <div>
          {log === null
            ? <Button size="sm" variant="outline" className="gap-1.5" onClick={showLog}><ScrollText size={14} /> Show recent AI use</Button>
            : (
              <div data-ai-log className="rounded-xl border border-gray-100 dark:border-gray-700">
                <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2 dark:border-gray-700">
                  <span className="text-sm font-semibold text-gray-900 dark:text-white">Recent AI use (last 200)</span>
                  <button type="button" onClick={() => setLog(null)} className="text-gray-400 hover:text-gray-600"><X size={15} /></button>
                </div>
                {log.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No AI requests yet.</p> : (
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-gray-50 text-gray-500 dark:bg-gray-800"><tr><th className="px-2 py-1.5 text-start">When</th><th className="px-2 py-1.5 text-start">Who</th><th className="px-2 py-1.5 text-start">AI</th><th className="px-2 py-1.5 text-start">For</th><th className="px-2 py-1.5 text-start">Report</th><th className="px-2 py-1.5 text-end">Size</th><th className="px-2 py-1.5 text-start">Result</th></tr></thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {log.map(l => (
                          <tr key={l.id} className="text-gray-700 dark:text-gray-300">
                            <td className="whitespace-nowrap px-2 py-1.5">{new Date(l.at).toLocaleString()}</td>
                            <td className="px-2 py-1.5">{l.userName || '—'}</td>
                            <td className="px-2 py-1.5">{l.provider || '—'}</td>
                            <td className="px-2 py-1.5">{l.purpose}</td>
                            <td className="max-w-[180px] truncate px-2 py-1.5" title={l.reportTitle || l.reportId || ''}>{l.reportTitle || l.reportId || '—'}</td>
                            <td className="px-2 py-1.5 text-end">{Math.round((l.chars || 0) / 100) / 10}k</td>
                            <td className={`whitespace-nowrap px-2 py-1.5 font-semibold ${String(l.outcome).startsWith('blocked') ? 'text-red-600' : l.outcome === 'ok' ? 'text-emerald-600' : 'text-amber-600'}`}>{l.outcome}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
        </div>
      )}

      {msg && (
        <div className={`flex items-start gap-2 rounded-lg border p-3 text-sm font-semibold ${msg.ok ? 'border-green-100 bg-green-50 text-green-700 dark:border-green-800/50 dark:bg-green-900/20' : 'border-red-100 bg-red-50 text-red-600 dark:border-red-800/50 dark:bg-red-900/20'}`}>
          {msg.ok ? <CheckCircle size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}<span className="break-words">{msg.text}</span>
        </div>
      )}
    </Card>
  );
}
