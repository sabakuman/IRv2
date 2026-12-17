/*
 * Report assistant (chat): the user describes or pastes information in plain words, the AI
 * proposes changes to the report, and the user applies the ones they want. Nothing changes
 * until the user presses Apply, and every field can still be edited by hand afterwards.
 *
 * The AI may only touch the fields listed here (FIELDS / LISTS). Every proposed change is
 * checked against this list and cleaned before it is shown or applied.
 */
import { v4 as uuidv4 } from 'uuid';
import { ReportData } from '../types';
import { PROFILE_FIELDS, PARTNER_FIELDS } from './reportAI';
import { aiContext } from './aiProviders';
import { Attachment } from './fileExtract';
import { MOU } from '../types_mou';
import { TRACKER_OPS, TrackerOp, UPDATE_TYPES, MOU_STATUSES, MOU_TYPES } from './mouTracker';

type Lang = 'en' | 'ar';
type Kind = 'text' | 'rich' | 'number' | 'numtext' | 'date' | 'bool' | 'stringList' | 'nameValueList' | 'destinationList';

interface FieldSpec { path: string; kind: Kind; en: string; ar: string; hint?: string }
interface ListSpec {
  path: string; en: string; ar: string; max?: number;
  item: Record<string, { kind: 'text' | 'rich' | 'date' | 'number' | 'bool'; options?: string[]; hint?: string }>;
  make: () => any;             // empty item with defaults (id etc.)
  titleKey: string;            // field used to describe an item
  stringItems?: boolean;       // list of plain strings
}

const L = (en: string, ar: string) => ({ en, ar });

/* ---------- single fields ---------- */
const AI_LABELS: Record<string, [string, string]> = {
  countryOfficialName: ['Official country name', 'الاسم الرسمي للدولة'], capital: ['Capital', 'العاصمة'], officialLanguage: ['Official language', 'اللغة الرسمية'],
  population: ['Population', 'عدد السكان'], currency: ['Currency', 'العملة'], gdp: ['GDP', 'الناتج المحلي الإجمالي'], hdi: ['Human Development Index', 'مؤشر التنمية البشرية'],
  crimeRate: ['Crime level', 'مستوى الجريمة'], literacyRate: ['Literacy rate', 'معدل الإلمام بالقراءة والكتابة'], governmentType: ['System of government', 'نظام الحكم'],
  workforceMinistry: ['Labour ministry', 'الوزارة المعنية بالعمل'], directFlight: ['Direct flights', 'رحلات مباشرة'], unemploymentRate: ['Unemployment rate', 'معدل البطالة'],
  'economicStats.inflation': ['Inflation', 'التضخم'], 'economicStats.tipRank': ['TIP report tier', 'تصنيف تقرير الاتجار بالبشر'],
  'economicStats.remittancesFromUAE': ['Remittances from the UAE', 'التحويلات المالية من الدولة'], 'economicStats.totalImportsFromUAE': ['UAE exports to the country', 'صادرات الدولة إليها'],
  'economicStats.totalExportsToUAE': ['UAE imports from the country', 'واردات الدولة منها'], 'economicStats.topImportProducts': ['Top UAE exports', 'أبرز صادرات الدولة'],
  'economicStats.topExportProducts': ['Top UAE imports', 'أبرز واردات الدولة'], 'educationStats.primaryEnrollment': ['Primary enrolment', 'الالتحاق بالتعليم الابتدائي'],
  'educationStats.higherEducationEnrollment': ['Higher education enrolment', 'الالتحاق بالتعليم العالي'], 'educationStats.topUniversities': ['Top universities', 'أبرز الجامعات'],
  'workforceStats.totalWorkforce': ['Total labour force', 'إجمالي القوى العاملة'], averageWage: ['Average wage', 'متوسط الأجر'], minimumWage: ['Minimum wage', 'الحد الأدنى للأجور'],
  'workforceStats.participationMale': ['Male participation %', 'مشاركة الذكور %'], 'workforceStats.participationFemale': ['Female participation %', 'مشاركة الإناث %'],
  'workforceStats.migrationDestinations': ['Main migration destinations', 'أبرز وجهات الهجرة'], 'workforceStats.topSectors': ['Main employment sectors', 'أبرز قطاعات التوظيف'],
  'workforceStats.availableSkills': ['Available skills', 'المهارات المتاحة'],
};
const KIND_OF: Record<string, Kind> = { string: 'text', number: 'number', boolean: 'bool', stringList: 'stringList', nameValueList: 'nameValueList', destinationList: 'destinationList' };

const M = 'uaeWorkforceStats.mohre.';
export const FIELDS: FieldSpec[] = [
  { path: 'executiveSummary', kind: 'rich', ...L('Executive summary', 'الملخص التنفيذي'), hint: 'one short paragraph, 50-80 words' },
  { path: 'reportDate', kind: 'date', ...L('Report / meeting date', 'تاريخ التقرير / الاجتماع') },
  { path: 'updatesTitle', kind: 'text', ...L('Title of the Previous Agreements & Work Updates page', 'عنوان صفحة أبرز ما تم الاتفاق عليه') },
  { path: 'uaeEmbassyLocation', kind: 'text', ...L('UAE embassy location', 'مقر سفارة الدولة') },
  { path: 'foreignEmbassyLocation', kind: 'text', ...L('Their embassy in the UAE', 'مقر سفارتهم في الدولة') },
  ...[...PROFILE_FIELDS, ...PARTNER_FIELDS].map(f => ({ path: f.path, kind: KIND_OF[f.type], en: AI_LABELS[f.path]?.[0] || f.path, ar: AI_LABELS[f.path]?.[1] || f.path, hint: f.hint })),
  { path: `${M}totalPrivate.value`, kind: 'numtext', ...L('MOHRE labour workers (private sector)', 'عمالة الوزارة (القطاع الخاص)') },
  { path: `${M}totalDomestic.value`, kind: 'numtext', ...L('MOHRE domestic workers', 'العمالة المساعدة لدى الوزارة') },
  { path: 'uaeWorkforceStats.icp.totalWorkers', kind: 'numtext', ...L('ICP workers', 'عمالة الهيئة الاتحادية للهوية والجنسية') },
  { path: `${M}insuranceUnemploymentCoveredNum`, kind: 'numtext', ...L('Unemployment insurance — covered', 'التأمين ضد التعطل — مشمولون') },
  { path: `${M}insuranceUnemploymentCoveredPct`, kind: 'numtext', ...L('Unemployment insurance — covered %', 'التأمين ضد التعطل — نسبة المشمولين') },
  { path: `${M}insuranceUnemploymentExposedNum`, kind: 'numtext', ...L('Unemployment insurance — not covered', 'التأمين ضد التعطل — غير مشمولين') },
  { path: `${M}insuranceUnemploymentExposedPct`, kind: 'numtext', ...L('Unemployment insurance — not covered %', 'التأمين ضد التعطل — نسبة غير المشمولين') },
  { path: `${M}insuranceRightsCoveredNum`, kind: 'numtext', ...L('Worker rights insurance — covered', 'التأمين على حقوق العمالة — مشمولون') },
  { path: `${M}insuranceRightsCoveredPct`, kind: 'numtext', ...L('Worker rights insurance — covered %', 'التأمين على حقوق العمالة — نسبة المشمولين') },
  { path: `${M}insuranceRightsExposedNum`, kind: 'numtext', ...L('Worker rights insurance — not covered', 'التأمين على حقوق العمالة — غير مشمولين') },
  { path: `${M}insuranceRightsExposedPct`, kind: 'numtext', ...L('Worker rights insurance — not covered %', 'التأمين على حقوق العمالة — نسبة غير المشمولين') },
  { path: `${M}wpsWageTransferNum`, kind: 'numtext', ...L('Workers paid through WPS (3 months)', 'العمال المحوّلة أجورهم عبر نظام حماية الأجور') },
  { path: `${M}workersLaborStrikes`, kind: 'numtext', ...L('Workers in labour strikes (this year)', 'المشاركون في إضرابات (هذا العام)') },
  { path: `${M}totalComplaintsCurrentYear`, kind: 'numtext', ...L('Labour complaints this year', 'الشكاوى العمالية هذا العام') },
  { path: `${M}laborComplaintsResolved`, kind: 'numtext', ...L('Complaints resolved', 'الشكاوى التي تم حلها') },
  { path: `${M}skilledPartnerWage`, kind: 'numtext', ...L('Skilled wage (this nationality)', 'أجر العمالة الماهرة (هذه الجنسية)') },
  { path: `${M}skilledUaeWage`, kind: 'numtext', ...L('Skilled wage (UAE average)', 'أجر العمالة الماهرة (متوسط الدولة)') },
  { path: `${M}unskilledPartnerWage`, kind: 'numtext', ...L('Unskilled wage (this nationality)', 'أجر العمالة غير الماهرة (هذه الجنسية)') },
  { path: `${M}unskilledUaeWage`, kind: 'numtext', ...L('Unskilled wage (UAE average)', 'أجر العمالة غير الماهرة (متوسط الدولة)') },
  { path: `${M}byEmirate`, kind: 'nameValueList', ...L('MOHRE workers by emirate', 'عمالة الوزارة حسب الإمارة'), hint: 'names in English: Abu Dhabi, Dubai, Sharjah, Ajman, Umm Al Quwain, Ras Al Khaimah, Fujairah' },
  { path: `${M}bySector`, kind: 'nameValueList', ...L('MOHRE workers by sector', 'عمالة الوزارة حسب القطاع') },
  { path: 'uaeWorkforceStats.icp.byEmirate', kind: 'nameValueList', ...L('ICP workers by emirate', 'عمالة الهيئة حسب الإمارة'), hint: 'names in English: Abu Dhabi, Dubai, Sharjah, Ajman, Umm Al Quwain, Ras Al Khaimah, Fujairah' },
  { path: 'uaeWorkforceStats.icp.bySector', kind: 'nameValueList', ...L('ICP workers by sector', 'عمالة الهيئة حسب القطاع') },
];

/* ---------- lists (add items, edit an item) ---------- */
export const LISTS: ListSpec[] = [
  { path: 'meetingObjectives', ...L('Main objectives of the meeting', 'الأهداف الرئيسية للاجتماع'), max: 6, stringItems: true, item: {}, make: () => '', titleKey: '' },
  { path: 'lastInteractions', ...L('Last interactions (summary page)', 'آخر التواصلات (صفحة الملخص)'), max: 2, titleKey: 'title',
    item: { kind: { kind: 'text', options: ['meeting', 'letter'] }, title: { kind: 'text' }, date: { kind: 'date' }, brief: { kind: 'text', hint: 'max 220 characters' }, status: { kind: 'text', options: ['done', 'pending'] } },
    make: () => ({ kind: 'meeting', title: '', date: '', brief: '', status: 'pending' }) },
  { path: 'bilateralAgreements', ...L('Bilateral agreements & MoUs', 'الاتفاقيات ومذكرات التفاهم'), titleKey: 'title',
    item: { title: { kind: 'text' }, date: { kind: 'date' }, status: { kind: 'text', options: ['active', 'pending'] }, summary: { kind: 'rich' }, party: { kind: 'text', options: ['mohre', 'uae_gov'], hint: 'mohre = signed by MOHRE; uae_gov = by another UAE entity' } },
    make: () => ({ title: '', date: '', status: 'active', summary: '', party: 'mohre' }) },
  { path: 'recentInteractions', ...L('Relationship summary', 'ملخص العلاقة'), titleKey: 'title',
    item: { title: { kind: 'text' }, date: { kind: 'date' }, type: { kind: 'text', hint: 'e.g. Meeting, Visit, Call, Letter, JCM' }, details: { kind: 'rich' }, party: { kind: 'text', options: ['mohre', 'uae_gov'] } },
    make: () => ({ id: uuidv4(), title: '', date: '', type: '', details: '', party: 'mohre' }) },
  { path: 'pointsOfDiscussion', ...L('Points for discussion', 'محاور النقاش'), titleKey: 'title',
    item: { title: { kind: 'text' }, content: { kind: 'rich', hint: 'may use "- " bullets, "  - " sub-bullets, **bold** and "| a | b |" table rows (max 4 columns, 8 rows)' } },
    make: () => ({ id: uuidv4(), title: '', content: '' }) },
  { path: 'previousAgreementsAndUpdates', ...L('Previous agreements & work updates', 'أبرز ما تم الاتفاق عليه ومستجدات العمل'), titleKey: 'title',
    item: { title: { kind: 'text' }, content: { kind: 'rich' }, status: { kind: 'text', options: ['done', 'pending'] } },
    make: () => ({ id: uuidv4(), title: '', content: '', status: 'pending' }) },
  { path: 'delegations.partner', ...L('Partner delegation', 'وفد الدولة الشريكة'), titleKey: 'name',
    item: { name: { kind: 'text' }, title: { kind: 'text', hint: 'position' }, bio: { kind: 'rich' }, metBefore: { kind: 'bool' }, metWhen: { kind: 'text', hint: 'when/where we met, if metBefore' } },
    make: () => ({ id: uuidv4(), name: '', title: '', imageUrl: '', bio: '', metBefore: false, metWhen: '', metShow: true }) },
  { path: 'delegations.uae', ...L('UAE side of the delegation', 'الجانب الإماراتي'), titleKey: 'name',
    item: { name: { kind: 'text' }, title: { kind: 'text', hint: 'e.g. UAE Ambassador, Consul General' }, bio: { kind: 'rich' } },
    make: () => ({ id: uuidv4(), name: '', title: '', imageUrl: '', bio: '' }) },
  { path: 'customPages', ...L('Custom pages', 'الصفحات المخصصة'), max: 8, titleKey: 'title',
    item: { title: { kind: 'text' }, intro: { kind: 'text', hint: 'optional short intro line' }, content: { kind: 'rich', hint: 'the whole page; bullets, sub-bullets, **bold**, "| a | b |" tables (max 4 columns, 8 rows); must fit on one A4 page' } },
    make: () => ({ id: uuidv4().slice(0, 8), title: '', intro: '', content: '' }) },
  { path: 'uaeWorkforceStats.trend', ...L('MOHRE workers by year', 'عمالة الوزارة حسب السنة'), max: 3, titleKey: 'year',
    item: { year: { kind: 'text' }, privateSector: { kind: 'number', hint: 'MOHRE labour' }, domestic: { kind: 'number', hint: 'MOHRE domestic' } },
    make: () => ({ year: '', privateSector: undefined, domestic: undefined }) },
  { path: 'uaeWorkforceStats.protectionKpis', ...L('Custom worker-protection rows', 'صفوف حماية العمال المخصصة'), max: 4, titleKey: 'label',
    item: { label: { kind: 'text', hint: 'max 40 characters' }, value: { kind: 'text' }, pct: { kind: 'text', hint: 'optional %' } },
    make: () => ({ label: '', value: '' }) },
];

const FIELD_BY = new Map(FIELDS.map(f => [f.path, f]));
const LIST_BY = new Map(LISTS.map(l => [l.path, l]));
export const AI_PILL_PATHS = new Set([...PROFILE_FIELDS, ...PARTNER_FIELDS].map(f => f.path));

export const getIn = (o: any, path: string) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const setIn = (obj: any, path: string, value: any): any => {
  const [k, ...rest] = path.split('.');
  if (!rest.length) return Array.isArray(obj) ? Object.assign([...obj], { [k]: value }) : { ...(obj || {}), [k]: value };
  const cur = obj?.[k];
  const next = setIn(cur ?? (/^\d+$/.test(rest[0]) ? [] : {}), rest.join('.'), value);
  return Array.isArray(obj) ? Object.assign([...obj], { [k]: next }) : { ...(obj || {}), [k]: next };
};

/* ---------- proposed changes ---------- */
export interface Change {
  action: 'set' | 'add' | 'edit' | 'tracker';
  path: string;            // field or list path
  index?: number;          // for edit
  value: any;
  summary: string;         // one line from the AI, shown to the user
  label: string;           // field label (filled by us)
  preview: string;         // short text of the value (filled by us)
}

const str = (v: any) => (v === undefined || v === null ? '' : String(v)).trim();
const num = (v: any) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : undefined; };
const isoDate = (v: any) => { const s = str(v); const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : s; };

function cleanScalar(kind: Kind, v: any): any {
  switch (kind) {
    case 'text': case 'rich': return str(v);
    case 'numtext': { const n = num(v); return n === undefined ? str(v) : String(n); }
    case 'number': return num(v);
    case 'date': return isoDate(v);
    case 'bool': return v === true || /^(true|yes|نعم)$/i.test(str(v));
    case 'stringList': return (Array.isArray(v) ? v : str(v).split(/\n|,|،/)).map(str).filter(Boolean).slice(0, 12);
    case 'nameValueList': return (Array.isArray(v) ? v : []).map((x: any) => ({ name: str(x?.name), value: num(x?.value) ?? 0 })).filter((x: any) => x.name).slice(0, 12);
    case 'destinationList': return (Array.isArray(v) ? v : []).map((x: any) => ({ country: str(x?.country), count: str(x?.count) })).filter((x: any) => x.country).slice(0, 6);
  }
}

function cleanItem(spec: ListSpec, v: any, base?: any): any {
  if (spec.stringItems) return str(v);
  const out: any = { ...(base ?? spec.make()) };
  Object.entries(spec.item).forEach(([k, f]) => {
    if (v?.[k] === undefined) return;
    let x: any = f.kind === 'number' ? num(v[k]) : f.kind === 'bool' ? cleanScalar('bool', v[k]) : f.kind === 'date' ? isoDate(v[k]) : str(v[k]);
    if (f.options && !f.options.includes(x)) return;
    if (k === 'brief') x = String(x).slice(0, 220);
    if (k === 'label') x = String(x).slice(0, 40);
    out[k] = x;
  });
  return out;
}

const short = (v: any, max = 160): string => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'boolean') return v ? '✓' : '✗';
  if (Array.isArray(v)) return v.map(x => (typeof x === 'object' ? Object.values(x).filter(y => y !== '' && y !== undefined).join(': ') : String(x))).join(' · ').slice(0, max);
  if (typeof v === 'object') return Object.entries(v).filter(([k, y]) => k !== 'id' && k !== 'imageUrl' && y !== '' && y !== undefined && y !== null && k !== 'metShow').map(([, y]) => String(y)).join(' — ').slice(0, max);
  const s = String(v); return s.length > max ? `${s.slice(0, max)}…` : s;
};

/** Check AI output against the allowed fields; returns only changes that can be applied. */
export function validateChanges(raw: any[], data: ReportData, lang: Lang, mous: MOU[] = []): Change[] {
  const out: Change[] = [];
  (Array.isArray(raw) ? raw : []).forEach(c => {
    const action = c?.action; const path = str(c?.path);
    let value: any = c?.value;
    if (value === undefined && typeof c?.valueJson === 'string') { try { value = JSON.parse(c.valueJson); } catch { value = c.valueJson; } }
    const summary = str(c?.summary);
    if (action === 'tracker' && TRACKER_OPS.includes(path as TrackerOp)) {
      const v = value && typeof value === 'object' ? value : {};
      const mou = mous.find(m => m.id === v.mouId);
      if (path !== 'mou.create' && !mou) return;
      if (path === 'mou.setStatus' && !MOU_STATUSES.includes(v.status)) return;
      if (path !== 'mou.setStatus' && !str(v.title)) return;
      const clean: any = {
        'mou.addUpdate': { mouId: v.mouId, title: str(v.title), description: str(v.description), type: UPDATE_TYPES.includes(v.type) ? v.type : 'general', date: isoDate(v.date) },
        'mou.addAction': { mouId: v.mouId, title: str(v.title), assigned_to: str(v.assigned_to), due_date: isoDate(v.due_date), notes: str(v.notes) },
        'mou.setStatus': { mouId: v.mouId, status: v.status },
        'mou.create': { title: str(v.title), organization: str(v.organization), type: str(v.type), signed_date: isoDate(v.signed_date), expiry_date: isoDate(v.expiry_date), status: MOU_STATUSES.includes(v.status) ? v.status : 'pending', notes: str(v.notes) },
      }[path];
      const name = mou ? ((lang === 'ar' ? mou.title_ar || mou.title_en : mou.title_en || mou.title_ar) || '') : '';
      const what: Record<string, [string, string]> = { 'mou.addUpdate': ['new update', 'مستجد جديد'], 'mou.addAction': ['new action item', 'إجراء جديد'], 'mou.setStatus': ['status', 'الحالة'], 'mou.create': ['new MoU', 'مذكرة جديدة'] };
      out.push({ action: 'tracker', path, value: clean, summary,
        label: `${lang === 'ar' ? 'متتبع مذكرات التفاهم' : 'MOU tracker'} · ${what[path][lang === 'ar' ? 1 : 0]}${name ? ` · ${name}` : ''}`,
        preview: short(Object.fromEntries(Object.entries(clean).filter(([k]) => k !== 'mouId'))) });
      return;
    }
    if (action === 'set' && FIELD_BY.has(path)) {
      const f = FIELD_BY.get(path)!;
      const v = cleanScalar(f.kind, value);
      if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) return;
      out.push({ action, path, value: v, summary, label: lang === 'ar' ? f.ar : f.en, preview: short(v) });
    } else if ((action === 'add' || action === 'edit') && LIST_BY.has(path)) {
      const l = LIST_BY.get(path)!;
      const list: any[] = getIn(data, path) || [];
      if (action === 'edit') {
        const i = Number(c?.index);
        if (!Number.isInteger(i) || i < 0 || i >= list.length) return;
        const v = cleanItem(l, value, list[i]);
        out.push({ action, path, index: i, value: v, summary, label: `${lang === 'ar' ? l.ar : l.en} #${i + 1}`, preview: short(v) });
      } else {
        const v = cleanItem(l, value);
        if (l.stringItems ? !v : !str(l.titleKey ? v[l.titleKey] : '') && !Object.values(v).some(x => typeof x === 'string' && x.trim())) return;
        out.push({ action, path, value: v, summary, label: `${lang === 'ar' ? l.ar : l.en} +`, preview: short(v) });
      }
    }
  });
  return out;
}

/** Apply the chosen changes. Respects list limits; AI-fetched fields get the "AI · verify" pill. */
export function applyChanges(data: ReportData, changes: Change[]): { next: ReportData; applied: number; skipped: number } {
  let next: any = data; let applied = 0; let skipped = 0;
  const flagged = new Set<string>((data as any).aiFields || []);
  changes.forEach(c => {
    if (c.action === 'tracker') return;   // tracker changes are saved through the MOU tracker, not into the report
    if (c.action === 'set') {
      next = setIn(next, c.path, c.value);
      if (AI_PILL_PATHS.has(c.path)) flagged.add(c.path);
      applied++;
    } else {
      const l = LIST_BY.get(c.path)!;
      const list: any[] = [...(getIn(next, c.path) || [])];
      if (c.action === 'edit' && c.index !== undefined && c.index < list.length) { list[c.index] = c.value; next = setIn(next, c.path, list); applied++; }
      else if (c.action === 'add') {
        if (l.max && list.length >= l.max) { skipped++; return; }
        const item = l.stringItems ? c.value : { ...c.value, ...(c.value.id === undefined && 'id' in (l.make() || {}) ? { id: uuidv4() } : {}) };
        list.push(item); next = setIn(next, c.path, list); applied++;
        if (c.path === 'delegations.uae') next = { ...next, showUaeDelegation: true };
      } else skipped++;
    }
  });
  return { next: { ...next, aiFields: [...flagged] }, applied, skipped };
}

/* ---------- the conversation ---------- */
export interface ChatMsg { role: 'user' | 'assistant'; content: string; changes?: Change[]; applied?: boolean; error?: boolean; sources?: { title: string; url: string; publisher: string }[]; files?: Attachment[] }

/* A question about current / official figures: the server reads public web data first (one-way, only the country name goes out) */
const WANTS_WEB = /(latest|current|recent|today|official|statistic|figure|data|population|gdp|inflation|unemploy|wage|labou?r force|search|look ?up|find|web|online|أحدث|حالي|الحالية|رسمي|إحصائ|أرقام|بيانات|ابحث|بحث|السكان|الناتج|التضخم|البطالة|الأجور|القوى العاملة)/i;

const trimDeep = (v: any, max = 220): any => {
  if (typeof v === 'string') return v.length > max ? `${v.slice(0, max)}…` : v;
  if (Array.isArray(v)) return v.slice(0, 15).map(x => trimDeep(x, max));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'id' && k !== 'imageUrl' && k !== 'metShow').map(([k, x]) => [k, trimDeep(x, max)]));
  return v;
};

function snapshot(data: ReportData) {
  const fields: Record<string, any> = {};
  FIELDS.forEach(f => { const v = getIn(data, f.path); if (v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) fields[f.path] = trimDeep(v); });
  const lists: Record<string, any> = {};
  LISTS.forEach(l => { lists[l.path] = trimDeep(getIn(data, l.path) || []); });
  return { country: data.country, fields, lists };
}

function systemPrompt(data: ReportData, contentLang: Lang, mous: MOU[] = []) {
  const language = contentLang === 'ar' ? 'Arabic' : 'English';
  const fieldDoc = FIELDS.map(f => `- ${f.path} [${f.kind}] ${f.en}${f.hint ? ` — ${f.hint}` : ''}`).join('\n');
  const listDoc = LISTS.map(l => `- ${l.path}${l.max ? ` (max ${l.max} items)` : ''} — ${l.en}. Item: ${l.stringItems ? 'a plain string' : JSON.stringify(Object.fromEntries(Object.entries(l.item).map(([k, f]) => [k, f.options ? f.options.join('|') : `${f.kind}${f.hint ? ` (${f.hint})` : ''}`])))}`).join('\n');
  return `You are the report assistant inside MOHRE's (UAE Ministry of Human Resources & Emiratisation) bilateral country report builder. The report is about ${data.country || 'a partner country'}.
The user tells you information (or pastes notes, minutes, letters, statistics) and you turn it into changes to the report. The user reviews every change and applies it, and can still edit any field by hand.

Rules:
- Use ONLY information the user gave you in this conversation, or the report data below. If the user explicitly asks you to look up well-known public facts, you may propose them, but never invent figures, names, dates or outcomes. If something is unclear or missing, ask one short question and propose no changes.
- Write all report content in ${language}, formal government register, concise. Dates as YYYY-MM-DD. Numbers as plain digits (no thousands separators) in number fields.
- Rich text fields may use "- " bullets, "  - " sub-bullets, **bold**, and simple tables as "| a | b |" rows (first row = headings, max 4 columns and 8 rows).
- To fill or replace a single field use action "set". To add a new entry to a list use "add". To change an existing list entry use "edit" with its 0-based index (give the full updated item).
- Do not repeat entries that already exist; prefer "edit" for them. Respect the list limits.
- When the user attaches files (documents, spreadsheets, PDFs, pictures), read them carefully and propose changes for every figure or fact in them that belongs in the report (e.g. workforce numbers, wages, agreements, meeting outcomes). In each change summary say where the value came from (file name, and sheet/page/table if known). If a figure in a file differs from what the report has, propose the update and mention the old value. Never guess values that are not in the files.
- "reply" is a short message to the user (1-3 sentences) in the language the user writes in, saying what you propose or what you need.
- Each change has a one-line "summary" in the user's language, and "valueJson": the value as a JSON string (a string, number, boolean, array or object as the field needs).

Single fields (action "set"):
${fieldDoc}

Lists (action "add" or "edit"):
${listDoc}

MOU tracker (MOHRE's register of MoUs; its MoUs for this country already appear in the report's agreements section):
${JSON.stringify(mous.map(m => ({ mouId: m.id, title: m.title_en || m.title_ar, title_ar: m.title_ar, status: m.status, signed: m.signed_date, expiry: m.expiry_date, organization: m.organization_name_en || m.organization_name_ar })))}
To change the tracker use action "tracker" with path:
- "mou.addUpdate": log an update or meeting on an MoU. valueJson {"mouId","title","description","type": ${UPDATE_TYPES.join('|')},"date"}
- "mou.setStatus": change an MoU's status. valueJson {"mouId","status": ${MOU_STATUSES.join('|')}}
- "mou.addAction": add a follow-up action item. valueJson {"mouId","title","assigned_to","due_date"}
- "mou.create": register a new MoU for this country. valueJson {"title","organization","type": ${MOU_TYPES.join('|')},"signed_date","expiry_date","status","notes"}
Prefer the tracker for MOHRE MoUs; use "bilateralAgreements" only for agreements that are not MOHRE MoUs (e.g. other UAE Government agreements). Never duplicate a tracker MoU into bilateralAgreements.

Current report data (JSON, long texts shortened):
${JSON.stringify(snapshot(data))}`;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    changes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          action: { type: 'STRING' }, path: { type: 'STRING' }, index: { type: 'NUMBER' },
          valueJson: { type: 'STRING' }, summary: { type: 'STRING' },
        },
      },
    },
  },
};

export async function askAssistant(history: ChatMsg[], data: ReportData, contentLang: Lang, uiLang: Lang, apiKey: string, mous: MOU[] = []): Promise<{ reply: string; changes: Change[]; provider?: string; sources?: ChatMsg['sources'] }> {
  const kept = history.filter(m => !m.error).slice(-12);
  const lastUser = kept.map(m => m.role).lastIndexOf('user');
  const messages = kept.map((m, i) => {
    let content = m.role === 'assistant' && m.changes?.length ? `${m.content}\n[Proposed changes: ${m.changes.map(c => `${c.action} ${c.path}${c.index !== undefined ? `#${c.index}` : ''}`).join(', ')}${m.applied ? ' — applied by the user' : ''}]` : m.content;
    // attached files: full text with the newest message, a shorter excerpt for earlier ones; pictures only with the newest
    (m.files || []).forEach(f => {
      if (f.text) content += `\n\n[Attached file: ${f.name}${f.note ? ` (${f.note})` : ''}]\n${i === lastUser ? f.text : `${f.text.slice(0, 3000)}${f.text.length > 3000 ? '\n…(earlier attachment, shortened)' : ''}`}`;
      else if (f.images?.length) content += `\n\n[Attached picture${f.images.length > 1 ? 's' : ''}: ${f.name}${f.note ? ` (${f.note})` : ''}${i === lastUser ? '' : ' — shown earlier'}]`;
    });
    const images = i === lastUser ? (m.files || []).flatMap(f => f.images || []).slice(0, 6) : [];
    return { role: m.role, content, ...(images.length ? { images } : {}) };
  });
  const res = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...aiContext(kept[lastUser]?.files?.length ? 'chat + file' : 'chat'),
      ...(data.country?.trim() && WANTS_WEB.test(history.filter(m => m.role === 'user').pop()?.content || '') ? { web: { country: data.country, topic: 'all' } } : {}),
      system: systemPrompt(data, contentLang, mous),
      messages,
      config: { responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA, temperature: 0.2 },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'The AI service returned an error.');
  let text = String(json.text || '').trim();
  if (text.startsWith('```')) text = text.replace(/^```(json)?\s*/i, '').replace(/\s*```$/, '');
  let out: any;
  try { out = JSON.parse(text); } catch {
    const m = text.match(/\{[\s\S]*\}/);
    try { out = m ? JSON.parse(m[0]) : null; } catch { out = null; }
  }
  if (!out) return { reply: text || (uiLang === 'ar' ? 'لم أتمكن من فهم الرد.' : 'I could not read the reply.'), changes: [], provider: json.provider, sources: json.sources };
  return { reply: str(out.reply), changes: validateChanges(out.changes, data, contentLang, mous), provider: json.provider, sources: json.sources };
}
