import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Send, Loader2, Check, Undo2, MessageSquareText, Trash2, Paperclip, FileText, Image as ImageIcon } from 'lucide-react';
import { readAttachment, Attachment, ACCEPT } from '../../services/fileExtract';
import { ReportData } from '../../types';
import { askAssistant, applyChanges, ChatMsg, Change } from '../../services/reportAssistant';
import { Compass } from '../../services/aiProviders';
import { applyTrackerChange, TrackerOp } from '../../services/mouTracker';
import { MOU } from '../../types_mou';

type Lang = 'en' | 'ar';

const T = {
  en: {
    open: 'Report assistant', title: 'Report assistant', using: 'Using', builtin: '', change: 'Compass settings',
    intro: 'Tell me what to add, or paste meeting minutes, a letter or figures. I will propose changes; nothing is added until you press Apply. You can still edit everything by hand.',
    examples: [
      'We met the Minister of Labour on 12 May in Abu Dhabi to discuss domestic worker recruitment. Add it to the relationship summary.',
      'Add a discussion point on recruitment fees with a short table of 2025 vs 2026 caps.',
      'MOHRE labour workers are 412,500 and domestic workers 96,300.',
      'Write the executive summary from what is already in the report.',
      'Log the JCM held on 3 December on the domestic workers MoU in the MOU tracker and mark it active.',
    ],
    ph: 'Type, paste or attach a file… (Enter to send)', send: 'Send',
    apply: (n: number) => `Apply ${n} change${n === 1 ? '' : 's'}`, applied: 'Applied', undo: 'Undo', undone: 'Undone',
    none: 'No changes proposed.', thinking: 'Thinking…', clear: 'Clear chat', skipped: (n: number) => `${n} not added (list is full).`,
    replace: 'replaces', add: 'adds', edit: 'updates', tracker: 'saved to the MOU tracker',
    trackerDone: (n: number, errs: string[]) => `${n} change${n === 1 ? '' : 's'} saved in the MOU tracker (edit or undo them there).${errs.length ? ` Failed: ${errs.join('; ')}` : ''}`,
  },
  ar: {
    open: 'مساعد التقرير', title: 'مساعد التقرير', using: 'يعمل باستخدام', builtin: '', change: 'إعدادات Compass',
    intro: 'أخبرني بما تريد إضافته، أو الصق محضر اجتماع أو رسالة أو أرقاماً. سأقترح التعديلات ولن يُضاف شيء حتى تضغط «تطبيق». يمكنك دائماً التعديل يدوياً.',
    examples: [
      'التقينا وزير العمل في 12 مايو في أبوظبي لبحث استقدام العمالة المساعدة. أضفه إلى ملخص العلاقة.',
      'أضف محور نقاش حول رسوم الاستقدام مع جدول قصير يقارن سقف 2025 و2026.',
      'عمالة الوزارة 412,500 والعمالة المساعدة 96,300.',
      'اكتب الملخص التنفيذي مما هو موجود في التقرير.',
      'سجّل اجتماع اللجنة المشتركة في 3 ديسمبر على مذكرة العمالة المساعدة في المتتبع واجعل حالتها سارية.',
    ],
    ph: 'اكتب أو الصق أو أرفق ملفاً… (Enter للإرسال)', send: 'إرسال',
    apply: (n: number) => `تطبيق ${n} ${n === 1 ? 'تعديل' : 'تعديلات'}`, applied: 'تم التطبيق', undo: 'تراجع', undone: 'تم التراجع',
    none: 'لا توجد تعديلات مقترحة.', thinking: 'جارٍ التفكير…', clear: 'مسح المحادثة', skipped: (n: number) => `لم يُضف ${n} (القائمة ممتلئة).`,
    replace: 'يستبدل', add: 'يضيف', edit: 'يحدّث', tracker: 'يُحفظ في متتبع مذكرات التفاهم',
    trackerDone: (n: number, errs: string[]) => `تم حفظ ${n} من التعديلات في متتبع مذكرات التفاهم (يمكن تعديلها أو التراجع عنها هناك).${errs.length ? ` تعذر: ${errs.join('؛ ')}` : ''}`,
  },
};

interface Props {
  data: ReportData;
  setData: (fn: (prev: ReportData) => ReportData) => void;
  onChanged: () => void;
  uiLang: Lang;
  contentLang: Lang;
  apiKey: string;
  trackerMous?: MOU[];
  userName?: string;
  blocked?: string;      // reason AI cannot be used for this report (shown instead of hiding the chat)
  initialOpen?: boolean; // open straight away (e.g. "Open with assistant" from the Reports list)
}

/* Floating chat panel for the report builder. It sits on top of the page and does not change the layout. */
export default function ReportAssistant({ data, setData, onChanged, uiLang, contentLang, apiKey, trackerMous = [], userName = '', blocked = '', initialOpen = false }: Props) {
  const t = T[uiLang];
  const [open, setOpen] = useState(initialOpen);
  const [notConnected, setNotConnected] = useState(false);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [reading, setReading] = useState(0);
  const [fileErr, setFileErr] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const addFiles = async (list: FileList | File[] | null) => {
    const arr = Array.from(list || []).slice(0, 5);
    if (!arr.length) return;
    setFileErr(''); setReading(n => n + arr.length);
    for (const f of arr) {
      try { const a = await readAttachment(f); setFiles(x => [...x, a].slice(-5)); }
      catch (e: any) { setFileErr(e.message || String(e)); }
      finally { setReading(n => n - 1); }
    }
  };
  /* the builder's top-bar "Assistant" button opens the panel */
  useEffect(() => { const o = () => setOpen(true); window.addEventListener('irv2-open-assistant', o); return () => window.removeEventListener('irv2-open-assistant', o); }, []);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState('');
  const [picked, setPicked] = useState<Record<number, boolean[]>>({});
  const [undo, setUndo] = useState<Record<number, { before: ReportData; skipped: number; undone?: boolean }>>({});
  const endRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const dir = uiLang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    if (!open) return;
    Compass.get().then(c => { setProvider(c.connected ? `Core42 Compass (${c.model})` : ''); setNotConnected(!c.connected); }).catch(() => setProvider(''));
    setTimeout(() => boxRef.current?.focus(), 50);
  }, [open]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  const send = async (text?: string) => {
    const typed = (text ?? input).trim();
    if ((!typed && !files.length) || busy || reading) return;
    const content = typed || (uiLang === 'ar' ? 'حدّث التقرير من الملف المرفق.' : 'Update the report from the attached file.');
    const history: ChatMsg[] = [...msgs, { role: 'user', content, ...(files.length ? { files } : {}) }];
    setMsgs(history); setInput(''); setFiles([]); setBusy(true);
    try {
      const r = await askAssistant(history, data, contentLang, uiLang, apiKey, trackerMous);
      if (r.provider) setProvider(r.provider);
      setMsgs(m => {
        const next = [...m, { role: 'assistant' as const, content: r.reply || (r.changes.length ? '' : t.none), changes: r.changes, sources: r.sources }];
        setPicked(p => ({ ...p, [next.length - 1]: r.changes.map(() => true) }));
        return next;
      });
    } catch (e: any) {
      setMsgs(m => [...m, { role: 'assistant', content: e.message || String(e), error: true }]);
    } finally { setBusy(false); }
  };

  const [trackerMsg, setTrackerMsg] = useState<Record<number, string>>({});
  const apply = async (i: number) => {
    const m = msgs[i]; if (!m?.changes) return;
    const chosen = m.changes.filter((_, k) => picked[i]?.[k] !== false);
    if (!chosen.length) return;
    const reportPart = chosen.filter(c => c.action !== 'tracker');
    const trackerPart = chosen.filter(c => c.action === 'tracker');
    const before = data;
    let skipped = 0;
    if (reportPart.length) {
      const r = applyChanges(data, reportPart as Change[]);
      setData(() => r.next);
      onChanged();
      skipped = r.skipped;
    }
    setMsgs(ms => ms.map((x, k) => (k === i ? { ...x, applied: true } : x)));
    if (reportPart.length) setUndo(u => ({ ...u, [i]: { before, skipped } }));
    if (trackerPart.length) {
      let ok = 0; const errs: string[] = [];
      for (const c of trackerPart) {
        try { await applyTrackerChange(c.path as TrackerOp, c.value, { country: data.country, flagUrl: data.flagUrl, user: userName }); ok++; }
        catch (e: any) { errs.push(e.message || String(e)); }
      }
      window.dispatchEvent(new Event('irv2-tracker-changed'));
      setTrackerMsg(x => ({ ...x, [i]: t.trackerDone(ok, errs) }));
    }
  };
  const revert = (i: number) => {
    const u = undo[i]; if (!u || u.undone) return;
    setData(() => u.before); onChanged();
    setUndo(x => ({ ...x, [i]: { ...u, undone: true } }));
  };

  return (
    <>
      {!open && (
        <button type="button" data-assistant-open onClick={() => setOpen(true)}
          className="fixed bottom-5 end-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#0d2c4f] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-slate-900/20 hover:bg-[#24527f]">
          <Sparkles size={17} />{t.open}
        </button>
      )}
      {open && (
        <div dir={dir} data-assistant className="fixed inset-y-0 end-0 z-50 flex w-full flex-col border-s border-slate-200 bg-white shadow-2xl sm:w-[430px] dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-start gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
            <div className="mt-0.5 rounded-lg bg-amber-100 p-1.5 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"><MessageSquareText size={17} /></div>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold text-[#0d2c4f] dark:text-white">{t.title}</div>
              <div className="truncate text-[11px] text-slate-500">{provider ? <>{t.using} <b>{provider}</b></> : <a href="#/account" className="underline">{t.change}</a>}</div>
            </div>
            {msgs.length > 0 && <button type="button" title={t.clear} onClick={() => { setMsgs([]); setPicked({}); setUndo({}); }} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"><Trash2 size={16} /></button>}
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"><X size={18} /></button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {(blocked || notConnected) && (
              <div data-assistant-blocked className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                {blocked || (uiLang === 'ar' ? 'Core42 Compass غير متصل. يمكن للمسؤول ربطه من الإعدادات ← الذكاء الاصطناعي (Compass).' : 'Core42 Compass is not connected. An administrator can connect it in Settings > AI (Compass).')}
              </div>
            )}
            {msgs.length === 0 && !blocked && (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t.intro}</p>
                <div className="space-y-2">
                  {t.examples.map(ex => (
                    <button key={ex} type="button" onClick={() => setInput(ex)} className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-start text-[13px] text-slate-700 hover:border-[#24527f] hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{ex}</button>
                  ))}
                </div>
              </div>
            )}

            {msgs.map((m, i) => m.role === 'user' ? (
              <div key={i} className="flex flex-col items-end gap-1">
                {!!m.files?.length && <div className="flex max-w-[88%] flex-wrap justify-end gap-1">{m.files.map((f, k) => <span key={k} data-sent-file className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600">{f.kind === 'image' ? <ImageIcon size={12} /> : <FileText size={12} />}{f.name}</span>)}</div>}
                <div className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-ee-sm bg-[#0d2c4f] px-3.5 py-2 text-sm text-white">{m.content}</div>
              </div>
            ) : (
              <div key={i} className="space-y-2">
                {m.content && <div className={`max-w-[95%] whitespace-pre-wrap rounded-2xl rounded-es-sm px-3.5 py-2 text-sm ${m.error ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200' : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'}`}>{m.content}</div>}
                {!!m.sources?.length && <div data-chat-sources className="max-w-[95%] text-[11px] text-slate-500">{uiLang === 'ar' ? 'مصادر عامة:' : 'Public sources:'} {m.sources.map((s, k) => <React.Fragment key={s.url}>{k > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer" className="text-[#24527f] hover:underline">{s.publisher === 'Wikipedia' ? s.title.replace('Wikipedia — ', 'Wikipedia: ') : s.publisher}</a></React.Fragment>)}</div>}
                {!!m.changes?.length && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 dark:border-amber-800/60 dark:bg-amber-900/10">
                    <div className="space-y-1.5">
                      {m.changes.map((c, k) => (
                        <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-lg bg-white p-2 text-[13px] shadow-sm dark:bg-slate-900 ${m.applied ? 'cursor-default opacity-80' : ''}`}>
                          <input type="checkbox" className="mt-0.5 accent-[#0d2c4f]" disabled={m.applied} checked={picked[i]?.[k] !== false}
                            onChange={e => setPicked(p => ({ ...p, [i]: (p[i] || m.changes!.map(() => true)).map((v, j) => (j === k ? e.target.checked : v)) }))} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-[#0d2c4f] dark:text-sky-200">{c.label} <span className="font-normal text-slate-400">· {c.action === 'set' ? t.replace : c.action === 'add' ? t.add : c.action === 'tracker' ? t.tracker : t.edit}</span></span>
                            {c.summary && <span className="block text-slate-600 dark:text-slate-300">{c.summary}</span>}
                            {c.preview && <span dir={contentLang === 'ar' ? 'rtl' : 'ltr'} className="mt-0.5 block break-words text-xs text-slate-500">{c.preview}</span>}
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {!m.applied
                        ? <button type="button" data-assistant-apply onClick={() => apply(i)} disabled={!m.changes.some((_, k) => picked[i]?.[k] !== false)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2c4f] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#24527f] disabled:opacity-40"><Check size={14} />{t.apply(m.changes.filter((_, k) => picked[i]?.[k] !== false).length)}</button>
                        : <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400"><Check size={14} />{undo[i]?.undone ? t.undone : t.applied}</span>}
                      {m.applied && undo[i] && !undo[i].undone && <button type="button" onClick={() => revert(i)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"><Undo2 size={13} />{t.undo}</button>}
                      {m.applied && !!undo[i]?.skipped && <span className="text-xs text-amber-700">{t.skipped(undo[i].skipped)}</span>}
                      {trackerMsg[i] && <span className="basis-full text-xs text-slate-600 dark:text-slate-300">{trackerMsg[i]}</span>}
                    </div>
                  </div>
                )}
              </div>
            ))}
            {busy && <div className="inline-flex items-center gap-2 rounded-2xl bg-slate-100 px-3.5 py-2 text-sm text-slate-500 dark:bg-slate-800"><Loader2 size={14} className="animate-spin" />{t.thinking}</div>}
            <div ref={endRef} />
          </div>

          <div className={`border-t border-slate-200 p-3 dark:border-slate-700 ${dragOver ? 'bg-amber-50' : ''}`}
            onDragOver={e => { if (!blocked) { e.preventDefault(); setDragOver(true); } }} onDragLeave={() => setDragOver(false)}
            onDrop={e => { e.preventDefault(); setDragOver(false); if (!blocked) addFiles(e.dataTransfer.files); }}>
            {(files.length > 0 || reading > 0 || fileErr) && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {files.map((f, k) => (
                  <span key={k} data-attachment className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">
                    {f.kind === 'image' ? <ImageIcon size={13} className="shrink-0 text-[#24527f]" /> : <FileText size={13} className="shrink-0 text-[#24527f]" />}
                    <span className="truncate">{f.name}</span>
                    <span className="shrink-0 text-slate-400">{f.kind === 'image' ? `${f.images?.length} ${uiLang === 'ar' ? 'صورة' : f.images?.length === 1 ? 'picture' : 'pictures'}` : `${(f.text?.length || 0) < 1000 ? (f.text?.length || 0) : `${Math.round((f.text?.length || 0) / 100) / 10}k`} ${uiLang === 'ar' ? 'حرف' : 'chars'}`}{f.note ? ` · ${f.note}` : ''}</span>
                    <button type="button" aria-label="Remove" onClick={() => setFiles(x => x.filter((_, j) => j !== k))} className="text-slate-400 hover:text-red-600"><X size={13} /></button>
                  </span>
                ))}
                {reading > 0 && <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Loader2 size={13} className="animate-spin" />{uiLang === 'ar' ? 'جارٍ قراءة الملف…' : 'Reading file…'}</span>}
                {fileErr && <span data-file-error className="text-xs text-red-600">{fileErr}</span>}
              </div>
            )}
            <input ref={fileRef} type="file" multiple accept={ACCEPT} className="hidden" data-file-input onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
            <div className="mb-2 flex items-center gap-2">
              <button type="button" data-attach onClick={() => fileRef.current?.click()} disabled={!!blocked || busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d9c49a] bg-[#fbf6ec] px-3 text-[13px] font-semibold text-[#5c4a22] hover:bg-[#f6ecd6] disabled:opacity-40">
                <Paperclip size={15} className="text-[#a3803f]" />{uiLang === 'ar' ? 'إرفاق ملف' : 'Attach file'}
              </button>
              <span className="text-[11px] text-slate-500">{uiLang === 'ar' ? 'PDF، Word، Excel، صور — أو اسحبها هنا' : 'PDF, Word, Excel, pictures — or drag them here'}</span>
            </div>
            <div className="flex items-end gap-2 rounded-xl border border-slate-300 bg-white p-1.5 focus-within:border-[#24527f] focus-within:ring-2 focus-within:ring-[#24527f]/15 dark:border-slate-600 dark:bg-slate-900">
              <textarea ref={boxRef} rows={2} value={input} placeholder={t.ph} dir="auto" disabled={!!blocked}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                className="max-h-48 min-h-[44px] flex-1 resize-y bg-transparent px-2 py-1.5 text-sm text-slate-900 outline-none dark:text-white" />
              <button type="button" aria-label={t.send} onClick={() => send()} disabled={busy || reading > 0 || (!input.trim() && !files.length) || !!blocked}
                className="rounded-lg bg-[#0d2c4f] p-2.5 text-white hover:bg-[#24527f] disabled:opacity-40"><Send size={16} className="rtl:-scale-x-100" /></button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
