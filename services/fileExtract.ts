/* Read an attached file in the browser so its text (or, for pictures and scans, an image) can go
   to Core42 Compass with a chat message. Nothing is uploaded anywhere else, and the file itself is
   not stored. No extra packages: Word / Excel / PowerPoint are read with a small built-in zip reader,
   PDFs with Mozilla PDF.js (shipped with the app under /vendor/pdfjs). */

export interface Attachment {
  name: string;
  kind: 'text' | 'image';
  text?: string;          // extracted text (documents, spreadsheets, PDFs with text)
  images?: string[];      // data: URLs (pictures, scanned PDF pages)
  note?: string;          // e.g. "first 4 pages", "trimmed"
  size: number;
}

const MAX_TEXT = 60000;
const MAX_IMAGE_SIDE = 1600;
export const ACCEPT = '.pdf,.docx,.xlsx,.pptx,.csv,.tsv,.txt,.md,.json,.xml,.html,.htm,.png,.jpg,.jpeg,.webp,.gif';

const clip = (t: string) => (t.length > MAX_TEXT ? { text: t.slice(0, MAX_TEXT), note: 'trimmed' } : { text: t, note: undefined });
const ext = (n: string) => (n.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '');

/* ---------- zip (docx / xlsx / pptx) ---------- */
async function unzip(buf: ArrayBuffer, wanted: (name: string) => boolean): Promise<Record<string, string>> {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This file could not be opened (not a valid Office file).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: Record<string, string> = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nlen));
    p += 46 + nlen + xlen + clen;
    if (!wanted(name)) continue;
    const lnl = dv.getUint16(local + 26, true), lxl = dv.getUint16(local + 28, true);
    const data = new Uint8Array(buf, local + 30 + lnl + lxl, csize);
    if (method === 0) out[name] = dec.decode(data);
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new (window as any).DecompressionStream('deflate-raw'));
      out[name] = await new Response(stream).text();
    }
  }
  return out;
}
const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const byTag = (el: Document | Element, tag: string) => Array.from(el.getElementsByTagName(tag));

async function readDocx(buf: ArrayBuffer) {
  const f = await unzip(buf, n => n === 'word/document.xml');
  const doc = xml(f['word/document.xml'] || '');
  const body = byTag(doc, 'w:body')[0];
  const lines: string[] = [];
  const para = (p: Element) => byTag(p, 'w:t').map(t => t.textContent).join('');
  Array.from(body?.children || []).forEach(el => {
    if (el.tagName === 'w:p') { const t = para(el).trim(); if (t) lines.push(t); }
    else if (el.tagName === 'w:tbl') {
      byTag(el, 'w:tr').forEach(tr => lines.push(byTag(tr, 'w:tc').map(tc => byTag(tc, 'w:p').map(para).join(' ').trim()).join(' | ')));
      lines.push('');
    }
  });
  return lines.join('\n');
}

async function readXlsx(buf: ArrayBuffer) {
  const f = await unzip(buf, n => n === 'xl/workbook.xml' || n === 'xl/sharedStrings.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = f['xl/sharedStrings.xml'] ? byTag(xml(f['xl/sharedStrings.xml']), 'si').map(si => byTag(si, 't').map(t => t.textContent).join('')) : [];
  const rels: Record<string, string> = {};
  if (f['xl/_rels/workbook.xml.rels']) byTag(xml(f['xl/_rels/workbook.xml.rels']), 'Relationship').forEach(r => { rels[r.getAttribute('Id') || ''] = (r.getAttribute('Target') || '').replace(/^\/?xl\//, ''); });
  const sheets = f['xl/workbook.xml'] ? byTag(xml(f['xl/workbook.xml']), 'sheet').map(s => ({ name: s.getAttribute('name') || 'Sheet', file: `xl/${rels[s.getAttribute('r:id') || ''] || ''}` })) : [];
  const list = sheets.length ? sheets : Object.keys(f).filter(k => k.startsWith('xl/worksheets/')).map((k, i) => ({ name: `Sheet ${i + 1}`, file: k }));
  const out: string[] = [];
  list.forEach(s => {
    if (!f[s.file]) return;
    out.push(`## Sheet: ${s.name}`);
    byTag(xml(f[s.file]), 'row').slice(0, 500).forEach(row => {
      const cells = byTag(row, 'c').map(c => {
        const t = c.getAttribute('t'); const v = byTag(c, 'v')[0]?.textContent ?? '';
        if (t === 's') return shared[Number(v)] ?? '';
        if (t === 'inlineStr') return byTag(c, 't').map(x => x.textContent).join('');
        return v;
      });
      if (cells.some(x => String(x).trim())) out.push(cells.join(' | '));
    });
    out.push('');
  });
  return out.join('\n');
}

async function readPptx(buf: ArrayBuffer) {
  const f = await unzip(buf, n => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  return Object.keys(f).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
    .map((k, i) => `## Slide ${i + 1}\n${byTag(xml(f[k]), 'a:p').map(p => byTag(p, 'a:t').map(t => t.textContent).join('')).filter(Boolean).join('\n')}`).join('\n\n');
}

/* ---------- PDF ---------- */
let pdfjs: any = null;
async function loadPdfJs() {
  if (!pdfjs) {
    const url = '/vendor/pdfjs/pdf.min.mjs';
    pdfjs = await import(/* @vite-ignore */ url);
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  }
  return pdfjs;
}
async function readPdf(buf: ArrayBuffer): Promise<{ text: string; images: string[]; note?: string }> {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(buf), cMapUrl: '/vendor/pdfjs/cmaps/', cMapPacked: true }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let lastY: number | null = null; let line = ''; const lines: string[] = [];
    tc.items.forEach((it: any) => {
      const y = Math.round(it.transform?.[5] ?? 0);
      if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(line.trim()); line = ''; }
      line += (line && !line.endsWith(' ') ? ' ' : '') + it.str; lastY = y;
    });
    if (line.trim()) lines.push(line.trim());
    pages.push(`## Page ${i}\n${lines.filter(Boolean).join('\n')}`);
  }
  const text = pages.join('\n\n');
  const letters = text.replace(/## Page \d+/g, '').replace(/\s/g, '').length;
  if (letters > 40 * Math.min(doc.numPages, 60)) return { text, images: [], note: doc.numPages > 60 ? 'first 60 pages' : undefined };
  // scanned PDF: send pictures of the first pages instead
  const images: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
    const page = await doc.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, MAX_IMAGE_SIDE / Math.max(v1.width, v1.height)) });
    const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
    images.push(canvas.toDataURL('image/jpeg', 0.82));
  }
  return { text: '', images, note: `scanned — first ${images.length} page${images.length === 1 ? '' : 's'} sent as pictures` };
}

/* ---------- pictures ---------- */
async function readImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This picture could not be opened.')); i.src = url; });
    const k = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

export async function readAttachment(file: File): Promise<Attachment> {
  if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name}: files up to 25 MB.`);
  const e = ext(file.name);
  const base = { name: file.name, size: file.size };
  if (/^(png|jpe?g|webp|gif)$/.test(e) || file.type.startsWith('image/')) return { ...base, kind: 'image', images: [await readImage(file)] };
  if (e === 'pdf') { const r = await readPdf(await file.arrayBuffer()); return r.images.length ? { ...base, kind: 'image', images: r.images, note: r.note } : { ...base, kind: 'text', ...clip(r.text), ...(r.note ? { note: r.note } : {}) }; }
  if (e === 'docx') return { ...base, kind: 'text', ...clip(await readDocx(await file.arrayBuffer())) };
  if (e === 'xlsx') return { ...base, kind: 'text', ...clip(await readXlsx(await file.arrayBuffer())) };
  if (e === 'pptx') return { ...base, kind: 'text', ...clip(await readPptx(await file.arrayBuffer())) };
  if (/^(csv|tsv|txt|md|json|xml)$/.test(e)) return { ...base, kind: 'text', ...clip(await file.text()) };
  if (/^html?$/.test(e)) return { ...base, kind: 'text', ...clip(new DOMParser().parseFromString(await file.text(), 'text/html').body.innerText || '') };
  if (/^(doc|xls|ppt)$/.test(e)) throw new Error(`${file.name}: old Office format — please save it as .docx / .xlsx / .pptx (or PDF) and attach again.`);
  throw new Error(`${file.name}: this file type is not supported.`);
}
