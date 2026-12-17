import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import CountryFileSuggest from '../components/report/CountryFileSuggest';
import { normTitle } from '../services/countryFile';
import {
  ArrowLeft, Save, Sparkles, Loader2, Eye, EyeOff, FileDown, CheckCircle2, Check, Plus, Trash2, ChevronUp, ChevronDown,
  AlertTriangle, Bold, List, ListTree, Table2, ChevronLeft, ChevronRight, UploadCloud, X, Globe, BarChart3, Users, MessageSquare, ListChecks, History, FileText, UserRound, Settings2, LayoutDashboard, FilePlus2, RotateCcw, LayoutList, Lock, GitBranchPlus, ShieldOff, History as HistoryIcon, MoreHorizontal,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { MockService } from '../services/mockService';
import { EMPTY_REPORT_DATA, Report, ReportData } from '../types';
import ReportDocument, { SectionKey, PageKey, DEFAULT_ORDER, pageOrder, MAX_TABLE_COLS, MAX_TABLE_ROWS } from '../components/report/ReportDocument';
import { COPY, Lang, isBlank, wpsStats, protectionBudget, protRowKey } from '../components/report/reportCopy';
import { PROFILE_FIELDS, PARTNER_FIELDS, fetchFields, draftSummary, WebSource } from '../services/reportAI';
import { fromClassic } from '../components/report/classicAdapter';
import ReportAssistant from '../components/report/ReportAssistant';
import { setAIReport, AppSettings } from '../services/aiProviders';
import { listMous, trackerForCountry, shownTracker } from '../services/mouTracker';
import { MOU } from '../types_mou';
import { ReportVersion } from '../services/mockService';
import { VERSION_KIND, kindLabel } from '../components/report/versionLabels';

/* =====================================================================
   Report Builder — one page to prepare the bilateral report.
   Each section maps to a report page and says where its data comes from:
     Auto (built from the report) · AI-fetched (verify) · Your input.
   Left: sections · Middle: form · Right: live A4 preview.
   ===================================================================== */

type Source = 'auto' | 'ai' | 'user';
type SecId = 'setup' | SectionKey | PageKey;

const UI = {
  en: {
    back: 'Reports', untitled: 'Untitled report', draft: 'Draft', completed: 'Completed', pageN: (n: string) => `Page ${n}`, save: 'Save draft', saving: 'Saving…', saved: 'Saved', unsaved: 'Unsaved changes',
    complete: 'Mark complete', more: 'More actions', assistant: 'Assistant', webSources: 'Public sources read', sectionsLbl: 'Sections', ready: (a: number, b: number) => `${a} of ${b} ready`, pdf: 'Open PDF', preview: 'Preview', hidePreview: 'Hide preview',
    src: { auto: 'Built from report', ai: 'AI-fetched', user: 'Your input' } as Record<Source, string>,
    srcHint: {
      auto: 'Figures are calculated from the other sections. Write the summary yourself or draft it with AI.',
      ai: 'Fetch with AI, then check each value. Amber fields are AI values not yet verified.',
      user: 'Enter this section yourself — AI is not used here.',
    } as Record<Source, string>,
    fetchAI: 'Fetch with AI', refetchAI: 'Fetch again', fetching: 'Fetching…', verify: 'Verify', verifyAll: 'Mark all verified',
    aiPending: (n: number) => `${n} AI value${n === 1 ? '' : 's'} to verify`,
    aiKeepNote: 'AI only fills empty fields and fields it filled before; values you typed are kept.',
    needCountry: 'Enter the country in Report setup first.',
    draftAI: 'Draft with AI from report data', drafting: 'Drafting…', include: 'Include in report', hiddenTag: 'Hidden', showBlock: 'Show in report', highlights: 'Automatic highlights', hlDist: 'Highlights on the emirate & sector page', hlWage: 'Highlights on the wages page', hlHint: 'Calculated from your figures (largest emirate, largest sector, wage gaps).', trade: 'Bilateral trade', partnerFacts: 'Key labour market facts', gender: 'Labour force participation by gender', hiddenNote: 'This section is switched off and will not appear in the report. You can keep editing it and switch it back on at any time.',
    add: 'Add', remove: 'Remove', moveUp: 'Move up', moveDown: 'Move down',
    overflow: (p: number[]) => `Content does not fit on page ${p.join(', ')}. Shorten the text in that section.`,
    completeWarn: (n: number) => `${n} AI value(s) are not verified yet.`, completeAnyway: 'Complete anyway', cancel: 'Cancel',
    required: 'Country and report date are required.',
    setup: 'Report setup', setupLede: 'Basic details used on the cover and running headers.',
    title: 'Report title (internal)', date: 'Report date', asOf: 'Workforce data as of', country: 'Country', contentLang: 'Report language',
    flag: 'Flag', uploadFlag: 'Upload', resetFlag: 'Reset', flagUrl: 'or paste image URL', officialName: 'Official country name (shown on the cover)', lookup: 'Find flag & official name', looking: 'Looking up…', flagFound: 'Flag and official name found automatically — please check them.', flagMissing: 'The flag could not be found automatically. Please upload it or paste an image link.',
    en: 'English', ar: 'Arabic',
    autoFigures: 'Calculated figures (from other sections)',
    objectivesHint: 'Type the objectives for this meeting.', objectivePh: 'An objective for this meeting', addObjective: 'Add objective', copyFromPoints: 'Copy from Points for Discussion', lastHint: 'Up to two recent meetings or letters, shown on the summary page.', slot: 'Interaction', brief: 'Brief', briefPh: 'One or two short lines', summaryText: 'Summary text', summaryPh: '2–3 sentences (about 50–80 words): the state of the relationship, protection and the main open item. Use **bold** for key figures.', objectivesNote: 'Main objectives on this page are the titles from Points for Discussion.',
    messages: 'Key messages', messagePh: 'One-sentence message for decision-makers',
    trend: 'MOHRE workers over the last 3 years', trendHint: 'MOHRE only (no ICP). Oldest year first. Total = labour + domestic unless you enter a total. The report shows each year\'s total and the increase.',
    year: 'Year', privateN: 'MOHRE labour', domesticN: 'MOHRE domestic', totalN: 'Total (optional)',
    totals: 'Headline totals', totalOverride: 'Override total (optional)', totalOverrideHint: 'Only if the official total differs from the calculated one.',
    protection: 'Worker protection', covered: 'covered', notCovered: 'not covered', pct: '%',
    wpsAuto: 'Calculated: workers paid through WPS ÷ total MOHRE workers (labour + domestic). Enter the MOHRE totals in Headline totals.', wpsNeedTotals: 'Enter the MOHRE labour and domestic totals above to calculate this.',
    remitHint: 'In dirhams (AED). A USD figure is converted at 3.6725 in the report.',
    tableBtn: 'Insert a table (or edit the table where the cursor is)', tableBtnShort: 'Table', tableTitle: 'Table', tableCol: 'column', tableRow: 'row', tableHead: 'Heading', tableSave: 'Insert table', tableRemove: 'Remove table', tableLimit: (c: number, r: number) => `Up to ${c} columns and ${r} rows so it fits on the page. First row is the heading.`,
    pageTitle: 'Page title', pageTitleHint: 'Leave empty to use the standard title shown in grey. Changes this page and its line in the contents.', resetTitle: 'Use standard title',
    history: 'History', historyHint: 'Saved copies of this report', historyLede: 'A copy is kept on save (saves within 10 minutes count as one), and always when the report is completed, its PDF is opened or printed, or its round is closed.', historyEmpty: 'No saved copies yet. Save the report to create the first one.', view: 'View', restore: 'Restore',
    restoreConfirm: 'Restore this copy? The current version is saved as a copy first, so nothing is lost.', restoreUnsaved: 'You have unsaved changes. They will be lost if you restore without saving. Continue?',
    closedRound: 'Closed round (record)', roundN: (n: number) => `Round ${n}`, nextRound: 'Start next round', nextRoundHint: 'Close this meeting round as a record and start the next one for this country',
    nextRoundTitle: (n: number) => `Start round ${n}`, nextRoundLede: (n: number) => `Round ${n} will be closed and kept as a read-only record. Nothing in it is lost. Tell me what happened to each discussion point:`,
    roundPointsQ: 'Points for discussion', roundNoPoints: 'This report has no discussion points.', outDone: 'Agreed / done', outCarry: 'Carry forward', outDrop: 'Dropped',
    keepUpdates: 'Keep the existing "Previous agreements & work updates" in the new round',
    roundWhat: ['Agreed points move to Previous Agreements & Work Updates (marked done).', 'Carried points stay in Points for Discussion.', 'Dropped points stay only in the closed record.', 'This meeting is added to the Relationship Summary and Last interactions.', 'Profile, workforce figures, agreements and delegation are copied; date, objectives and summary start empty.'],
    nextRoundGo: (n: number) => `Close this round and start round ${n}`,
    frozenNote: (n: number, d: string, by: string) => `Closed meeting round ${n}${d ? ` (closed ${d}${by ? ` by ${by}` : ''})` : ''}. It is kept as a read-only record and cannot be changed.`,
    goNextRound: 'Open the next round', reopen: 'Reopen (admin)', reopenConfirm: 'Reopen this closed round for editing? Its record will no longer be locked.',
    privacyTitle: 'Privacy', confidentialLabel: 'Confidential — no AI', confidentialTag: 'No AI',
    confidentialHint: 'When on, nothing from this report is sent to any AI service: the AI buttons and the report assistant are switched off for it, and the server refuses AI requests for it.',
    aiBlocked: { off: 'AI is turned off for the whole app by an administrator.', confidential: 'This report is marked "Confidential — no AI".', frozen: 'Closed rounds are read-only.' },
    trackerTitle: 'From the MOU tracker', trackerOpen: 'Open MOU tracker', trackerHint: 'MoUs recorded in the MOU tracker for this country appear in the report automatically. Switch off any you do not want in this report. Changes in the tracker (status, updates) flow into the report.',
    trackerNone: (c: string) => `No MoUs for "${c}" in the MOU tracker yet. Add them there, or ask the report assistant.`, trackerNeedCountry: 'Enter the country in Report setup first.',
    otherAgreements: 'Other agreements (typed or AI-fetched)', otherAgreementsHint: 'Agreements not in the tracker, for example UAE Government agreements or ones the AI found. They show together with the tracker MoUs.',
    pagesTitle: 'Pages & order', pagesHint: 'Move sections up or down, hide what you do not need, or add your own page. The contents page and section numbers follow this order.', pagesAdd: 'Add a page', pagesReset: 'Standard order', customTag: 'Custom',
    customUntitled: 'Untitled page', customTitle: 'Page title', customTitlePh: 'e.g. Recruitment pilot — key figures', customIntro: 'Short intro line (optional)', optional: 'Optional', customContent: 'Content', customContentPh: 'Write anything: paragraphs, "- " bullets, sub-bullets, **bold**, and tables with the Table button.', customOnePage: 'One page in the report. If it does not fit, split it into two pages.', customImage: 'Picture (optional)', customCaption: 'Caption (optional)', customRemoveImage: 'Remove picture', customDelete: 'Delete this page', customDeleteConfirm: 'Delete this page and its content?',
    complaints: 'Labour complaints', complaintsYear: 'Complaints this year', complaintsResolved: 'Resolved so far',
    customKpis: 'Custom rows', customKpisHint: 'Your own indicators, added at the end of this table. Title and number are needed; % is optional (with a %, the coverage bar is shown too). Hide a row above to make room for more.', kpiTitle: 'Title', kpiValue: 'Number', kpiPct: '% (optional)', kpiLimit: 'The table is full. Hide or remove a row to add another.', kpiOver: 'Not shown: the table is full. Hide another row to show it.',
    wages: 'Median monthly wage (AED)', emirates: 'Workers by emirate', sectorsAll: 'Workers by sector', sectorsM: 'Workers by sector — MOHRE', sectorsI: 'Workers by sector — ICP',
    salary: 'Median wage by sector (AED)', sector: 'Sector', market: 'Labour market', nationals: 'Nationals',
    addStdSectors: 'Add standard sectors',
    name: 'Name', value: 'Value', countryCol: 'Country', countCol: 'Workers',
    party: 'UAE side', partyMohre: 'MOHRE', partyGov: 'UAE Government',
    typeCol: 'Type', titleCol: 'Title', details: 'Details', content: 'Details',
    status: 'Status', pending: 'Pending', done: 'Done', active: 'Active',
    isMohre: 'Is this a MOHRE agreement?', yes: 'Yes', no: 'No', mohreAgr: 'Yes — MOHRE', govAgr: 'No — UAE Government',
    summaryCol: 'Summary', photo: 'Photo', role: 'Position', metBefore: 'Have we met before?', metWhen: 'When / where', metShow: 'Show “first meeting” in the report', metShowHint: 'Turn off to leave this line out of the report.', bio: 'Notes / bio',
    addEngagement: 'Add engagement', addPoint: 'Add point', addUpdate: 'Add update', addAgreement: 'Add agreement', addMember: 'Add member', addUaeMember: 'Add UAE representative', uaeSide: 'UAE side (optional)', uaeSideHint: 'Ambassador, Consul General or anyone else attending for the UAE. Shown in the report only when switched on.', uaeEmpty: 'No UAE representatives added.', uaeRolePh: 'e.g. UAE Ambassador', uaeRoles: ['UAE Ambassador', 'UAE Consul General', 'Deputy Head of Mission', 'Labour Attaché'],
    empty: 'Nothing added yet.',
    typeSuggestions: ['Meeting', 'Official visit', 'Joint Committee (JCM)', 'Call', 'Correspondence', 'Workshop'],
  },
  ar: {
    back: 'التقارير', untitled: 'تقرير بدون عنوان', draft: 'مسودة', completed: 'معتمد', pageN: (n: string) => `الصفحة ${n}`, save: 'حفظ كمسودة', saving: 'جارٍ الحفظ…', saved: 'تم الحفظ', unsaved: 'تغييرات غير محفوظة',
    complete: 'اعتماد التقرير', more: 'إجراءات أخرى', assistant: 'المساعد', webSources: 'المصادر العامة المستخدمة', sectionsLbl: 'الأقسام', ready: (a: number, b: number) => `${a} من ${b} جاهزة`, pdf: 'فتح PDF', preview: 'معاينة', hidePreview: 'إخفاء المعاينة',
    src: { auto: 'من بيانات التقرير', ai: 'بالذكاء الاصطناعي', user: 'إدخال المستخدم' } as Record<Source, string>,
    srcHint: {
      auto: 'تُحسب الأرقام من الأقسام الأخرى. اكتب الملخص بنفسك أو استعن بالذكاء الاصطناعي لصياغة مسودة.',
      ai: 'اجلب البيانات بالذكاء الاصطناعي ثم راجع كل قيمة. الحقول البرتقالية قيم لم يتم التحقق منها بعد.',
      user: 'يُدخل هذا القسم يدوياً — لا يُستخدم الذكاء الاصطناعي هنا.',
    } as Record<Source, string>,
    fetchAI: 'جلب بالذكاء الاصطناعي', refetchAI: 'جلب مجدداً', fetching: 'جارٍ الجلب…', verify: 'تأكيد', verifyAll: 'تأكيد الكل',
    aiPending: (n: number) => `${n} قيمة بحاجة إلى تحقق`,
    aiKeepNote: 'يملأ الذكاء الاصطناعي الحقول الفارغة أو التي سبق أن ملأها فقط؛ ولا يغيّر ما أدخلته.',
    needCountry: 'أدخل اسم الدولة في إعدادات التقرير أولاً.',
    draftAI: 'صياغة مسودة من بيانات التقرير', drafting: 'جارٍ الصياغة…', include: 'إظهار في التقرير', hiddenTag: 'مخفي', showBlock: 'إظهار في التقرير', highlights: 'المؤشرات التلقائية', hlDist: 'مؤشرات صفحة الإمارات والقطاعات', hlWage: 'مؤشرات صفحة الأجور', hlHint: 'تُحسب من أرقامك (الإمارة الأعلى، القطاع الأعلى، فجوات الأجور).', trade: 'التبادل التجاري', partnerFacts: 'أبرز مؤشرات سوق العمل', gender: 'المشاركة في القوى العاملة حسب الجنس', hiddenNote: 'هذا القسم متوقف ولن يظهر في التقرير. يمكنك مواصلة تعديله وإعادة تفعيله في أي وقت.',
    add: 'إضافة', remove: 'حذف', moveUp: 'لأعلى', moveDown: 'لأسفل',
    overflow: (p: number[]) => `المحتوى لا يتسع في الصفحة ${p.join('، ')}. يرجى اختصار النص في هذا القسم.`,
    completeWarn: (n: number) => `هناك ${n} قيمة من الذكاء الاصطناعي لم يتم التحقق منها.`, completeAnyway: 'اعتماد على أي حال', cancel: 'إلغاء',
    required: 'الدولة وتاريخ التقرير مطلوبان.',
    setup: 'إعدادات التقرير', setupLede: 'البيانات الأساسية التي تظهر في الغلاف وترويسة الصفحات.',
    title: 'عنوان التقرير (داخلي)', date: 'تاريخ التقرير', asOf: 'تاريخ بيانات القوى العاملة', country: 'الدولة', contentLang: 'لغة التقرير',
    flag: 'العلم', uploadFlag: 'رفع', resetFlag: 'إعادة', flagUrl: 'أو الصق رابط الصورة', officialName: 'الاسم الرسمي للدولة (يظهر في الغلاف)', lookup: 'جلب العلم والاسم الرسمي', looking: 'جارٍ البحث…', flagFound: 'تم جلب العلم والاسم الرسمي تلقائياً — يرجى التحقق منهما.', flagMissing: 'تعذّر جلب العلم تلقائياً. يرجى رفعه أو لصق رابط الصورة.',
    en: 'الإنجليزية', ar: 'العربية',
    autoFigures: 'أرقام محسوبة (من الأقسام الأخرى)',
    objectivesHint: 'اكتب أهداف هذا الاجتماع.', objectivePh: 'هدف من أهداف الاجتماع', addObjective: 'إضافة هدف', copyFromPoints: 'نسخ من محاور النقاش', lastHint: 'حتى اجتماعين أو رسالتين حديثتين، تظهر في صفحة الملخص.', slot: 'التواصل', brief: 'نبذة', briefPh: 'سطر أو سطران', summaryText: 'نص الملخص', summaryPh: 'جملتان أو ثلاث (حوالي 50–80 كلمة): وضع العلاقة والحماية وأبرز ملف مفتوح. استخدم **النص الغامق** للأرقام المهمة.', objectivesNote: 'الأهداف الرئيسية في هذه الصفحة هي عناوين محاور النقاش.',
    messages: 'الرسائل الرئيسية', messagePh: 'رسالة من جملة واحدة لمتخذي القرار',
    trend: 'عمالة الوزارة خلال آخر 3 سنوات', trendHint: 'بيانات الوزارة فقط (دون الهوية والجنسية). ابدأ بالسنة الأقدم. الإجمالي = العمالة + المساعدة ما لم تُدخل إجمالياً. يعرض التقرير إجمالي كل سنة ونسبة الزيادة.',
    year: 'السنة', privateN: 'عمالة الوزارة', domesticN: 'مساعدة الوزارة', totalN: 'الإجمالي (اختياري)',
    totals: 'الأرقام الرئيسية', totalOverride: 'تعديل الإجمالي (اختياري)', totalOverrideHint: 'فقط إذا اختلف الإجمالي الرسمي عن الإجمالي المحسوب.',
    protection: 'حماية العمال', covered: 'مشمولون', notCovered: 'غير مشمولين', pct: '%',
    wpsAuto: 'محسوبة: العمال المحوّلة أجورهم عبر النظام ÷ إجمالي عمالة الوزارة (العمالة + المساعدة). أدخل إجماليات الوزارة في الأرقام الرئيسية.', wpsNeedTotals: 'أدخل إجمالي عمالة الوزارة والعمالة المساعدة أعلاه لحساب النسبة.',
    remitHint: 'بالدرهم الإماراتي. أي رقم بالدولار يُحوَّل في التقرير بسعر 3.6725.',
    tableBtn: 'إدراج جدول (أو تعديل الجدول عند موضع المؤشر)', tableBtnShort: 'جدول', tableTitle: 'جدول', tableCol: 'عمود', tableRow: 'صف', tableHead: 'عنوان', tableSave: 'إدراج الجدول', tableRemove: 'حذف الجدول', tableLimit: (c: number, r: number) => `بحد أقصى ${c} أعمدة و${r} صفوف حتى يتسع في الصفحة. الصف الأول هو العناوين.`,
    pageTitle: 'عنوان الصفحة', pageTitleHint: 'اتركه فارغاً لاستخدام العنوان الافتراضي الظاهر بالرمادي. يغيّر عنوان هذه الصفحة وسطرها في الفهرس.', resetTitle: 'العنوان الافتراضي',
    history: 'السجل', historyHint: 'النسخ المحفوظة من هذا التقرير', historyLede: 'تُحفظ نسخة عند الحفظ (عمليات الحفظ خلال 10 دقائق تُعد نسخة واحدة)، ودائماً عند اكتمال التقرير أو فتح ملف PDF أو طباعته أو إغلاق الجولة.', historyEmpty: 'لا توجد نسخ محفوظة بعد. احفظ التقرير لإنشاء أول نسخة.', view: 'عرض', restore: 'استعادة',
    restoreConfirm: 'استعادة هذه النسخة؟ ستُحفظ النسخة الحالية أولاً، فلا يُفقد شيء.', restoreUnsaved: 'لديك تغييرات غير محفوظة وستُفقد إذا استعدت دون حفظ. هل تريد المتابعة؟',
    closedRound: 'جولة مغلقة (سجل)', roundN: (n: number) => `الجولة ${n}`, nextRound: 'بدء الجولة التالية', nextRoundHint: 'إغلاق جولة الاجتماع هذه كسجل وبدء الجولة التالية لهذه الدولة',
    nextRoundTitle: (n: number) => `بدء الجولة ${n}`, nextRoundLede: (n: number) => `ستُغلق الجولة ${n} وتُحفظ كسجل للقراءة فقط، ولن يُفقد منها شيء. حدد ما آل إليه كل محور نقاش:`,
    roundPointsQ: 'محاور النقاش', roundNoPoints: 'لا توجد محاور نقاش في هذا التقرير.', outDone: 'تم الاتفاق', outCarry: 'يُستكمل', outDrop: 'لم يعد مطروحاً',
    keepUpdates: 'الإبقاء على «أبرز ما تم الاتفاق عليه ومستجدات العمل» الحالية في الجولة الجديدة',
    roundWhat: ['تنتقل المحاور المتفق عليها إلى أبرز ما تم الاتفاق عليه (بحالة منجز).', 'تبقى المحاور المستكملة في محاور النقاش.', 'تبقى المحاور التي لم تعد مطروحة في السجل المغلق فقط.', 'يُضاف هذا الاجتماع إلى ملخص العلاقة وآخر التواصلات.', 'تُنسخ بيانات الدولة والعمالة والاتفاقيات والوفد، ويبدأ التاريخ والأهداف والملخص فارغة.'],
    nextRoundGo: (n: number) => `إغلاق هذه الجولة وبدء الجولة ${n}`,
    frozenNote: (n: number, d: string, by: string) => `جولة اجتماع مغلقة رقم ${n}${d ? ` (أُغلقت في ${d}${by ? ` بواسطة ${by}` : ''})` : ''}. محفوظة كسجل للقراءة فقط ولا يمكن تعديلها.`,
    goNextRound: 'فتح الجولة التالية', reopen: 'إعادة الفتح (للمسؤول)', reopenConfirm: 'هل تريد إعادة فتح هذه الجولة المغلقة للتعديل؟ لن يبقى سجلها مقفلاً.',
    privacyTitle: 'الخصوصية', confidentialLabel: 'سري — بدون ذكاء اصطناعي', confidentialTag: 'بدون ذكاء اصطناعي',
    confidentialHint: 'عند التفعيل لا يُرسل أي شيء من هذا التقرير إلى أي خدمة ذكاء اصطناعي: تتوقف أزرار الذكاء الاصطناعي ومساعد التقرير لهذا التقرير، ويرفض الخادم أي طلب ذكاء اصطناعي له.',
    aiBlocked: { off: 'الذكاء الاصطناعي متوقف للتطبيق بالكامل من قبل المسؤول.', confidential: 'هذا التقرير مصنف «سري — بدون ذكاء اصطناعي».', frozen: 'الجولات المغلقة للقراءة فقط.' },
    trackerTitle: 'من متتبع مذكرات التفاهم', trackerOpen: 'فتح متتبع مذكرات التفاهم', trackerHint: 'تظهر مذكرات التفاهم المسجلة في المتتبع لهذه الدولة في التقرير تلقائياً. أوقف ما لا تريده في هذا التقرير. أي تغيير في المتتبع (الحالة، المستجدات) ينعكس على التقرير.',
    trackerNone: (c: string) => `لا توجد مذكرات تفاهم لـ«${c}» في المتتبع بعد. أضفها هناك أو اطلب ذلك من مساعد التقرير.`, trackerNeedCountry: 'أدخل الدولة في إعداد التقرير أولاً.',
    otherAgreements: 'اتفاقيات أخرى (مُدخلة أو مجلوبة بالذكاء الاصطناعي)', otherAgreementsHint: 'اتفاقيات غير موجودة في المتتبع، مثل اتفاقيات حكومة الدولة أو ما وجده الذكاء الاصطناعي. تظهر مع مذكرات المتتبع.',
    pagesTitle: 'الصفحات وترتيبها', pagesHint: 'حرّك الأقسام للأعلى أو للأسفل، وأخفِ ما لا تحتاجه، أو أضف صفحة خاصة بك. يتبع الفهرس وأرقام الأقسام هذا الترتيب.', pagesAdd: 'إضافة صفحة', pagesReset: 'الترتيب الافتراضي', customTag: 'مخصصة',
    customUntitled: 'صفحة بدون عنوان', customTitle: 'عنوان الصفحة', customTitlePh: 'مثال: المشروع التجريبي للاستقدام — أبرز الأرقام', customIntro: 'سطر تمهيدي قصير (اختياري)', optional: 'اختياري', customContent: 'المحتوى', customContentPh: 'اكتب ما تريد: فقرات، نقاط "- "، نقاط فرعية، **عريض**، وجداول عبر زر الجدول.', customOnePage: 'صفحة واحدة في التقرير. إذا لم يتسع المحتوى، قسّمه على صفحتين.', customImage: 'صورة (اختياري)', customCaption: 'تعليق على الصورة (اختياري)', customRemoveImage: 'حذف الصورة', customDelete: 'حذف هذه الصفحة', customDeleteConfirm: 'هل تريد حذف هذه الصفحة ومحتواها؟',
    complaints: 'الشكاوى العمالية', complaintsYear: 'الشكاوى هذا العام', complaintsResolved: 'تم حلها حتى الآن',
    customKpis: 'صفوف مخصصة', customKpisHint: 'مؤشرات تضيفها بنفسك في آخر هذا الجدول. العنوان والرقم مطلوبان، والنسبة اختيارية (عند إدخالها يظهر شريط التغطية). أخفِ صفاً أعلاه لإتاحة مساحة لصفوف أكثر.', kpiTitle: 'العنوان', kpiValue: 'الرقم', kpiPct: '% (اختياري)', kpiLimit: 'الجدول ممتلئ. أخفِ صفاً أو احذفه لإضافة آخر.', kpiOver: 'لن يظهر: الجدول ممتلئ. أخفِ صفاً آخر لإظهاره.',
    wages: 'وسيط الأجر الشهري (درهم)', emirates: 'العمال حسب الإمارة', sectorsAll: 'العمال حسب القطاع', sectorsM: 'العمال حسب القطاع — الوزارة', sectorsI: 'العمال حسب القطاع — الهوية',
    salary: 'وسيط الأجور حسب القطاع (درهم)', sector: 'القطاع', market: 'سوق العمل', nationals: 'الجنسية',
    addStdSectors: 'إضافة القطاعات الأساسية',
    name: 'الاسم', value: 'القيمة', countryCol: 'الدولة', countCol: 'عدد العمال',
    party: 'الجانب الإماراتي', partyMohre: 'الوزارة', partyGov: 'حكومة الإمارات',
    typeCol: 'النوع', titleCol: 'العنوان', details: 'التفاصيل', content: 'التفاصيل',
    status: 'الحالة', pending: 'قيد المتابعة', done: 'منجز', active: 'سارية',
    isMohre: 'هل هذه اتفاقية خاصة بالوزارة؟', yes: 'نعم', no: 'لا', mohreAgr: 'نعم — الوزارة', govAgr: 'لا — حكومة الإمارات',
    summaryCol: 'الملخص', photo: 'الصورة', role: 'المنصب', metBefore: 'هل سبق اللقاء؟', metWhen: 'متى / أين', metShow: 'إظهار «أول لقاء» في التقرير', metShowHint: 'أوقفه لعدم إظهار هذا السطر في التقرير.', bio: 'ملاحظات / نبذة',
    addEngagement: 'إضافة تواصل', addPoint: 'إضافة محور', addUpdate: 'إضافة مستجد', addAgreement: 'إضافة اتفاقية', addMember: 'إضافة عضو', addUaeMember: 'إضافة ممثل عن الدولة', uaeSide: 'الجانب الإماراتي (اختياري)', uaeSideHint: 'السفير أو القنصل العام أو أي ممثل آخر عن دولة الإمارات. يظهر في التقرير فقط عند تفعيله.', uaeEmpty: 'لم تتم إضافة ممثلين عن الدولة.', uaeRolePh: 'مثال: سفير الدولة', uaeRoles: ['سفير دولة الإمارات', 'القنصل العام لدولة الإمارات', 'نائب رئيس البعثة', 'الملحق العمالي'],
    empty: 'لم تتم إضافة أي عنصر بعد.',
    typeSuggestions: ['اجتماع', 'زيارة رسمية', 'اللجنة المشتركة', 'اتصال', 'مراسلة', 'ورشة عمل'],
  },
};

/* ---------- immutable path helpers ---------- */
const getIn = (obj: any, path: string) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const setIn = (obj: any, path: string, value: any): any => {
  const [k, ...rest] = path.split('.');
  const clone = Array.isArray(obj) ? [...obj] : { ...(obj || {}) };
  clone[k] = rest.length ? setIn(obj?.[k], rest.join('.'), value) : value;
  return clone;
};

const EMIRATES = ['Abu Dhabi', 'Dubai', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];
const STD_SECTORS = ['Construction', 'Retail', 'Services', 'Hospitality', 'Manufacturing', 'Transportation'];

/* Normalise older reports so every field the builder touches exists. */
const normalise = (raw: any): ReportData => {
  const d: any = fromClassic(raw);
  const base: any = JSON.parse(JSON.stringify(EMPTY_REPORT_DATA));
  const out: any = { ...base, ...d };
  out.uaeWorkforceStats = { ...base.uaeWorkforceStats, ...(d?.uaeWorkforceStats || {}) };
  out.uaeWorkforceStats.mohre = { ...base.uaeWorkforceStats.mohre, ...(d?.uaeWorkforceStats?.mohre || {}) };
  out.uaeWorkforceStats.icp = { ...base.uaeWorkforceStats.icp, ...(d?.uaeWorkforceStats?.icp || {}) };
  out.workforceStats = { ...base.workforceStats, ...(d?.workforceStats || {}) };
  out.economicStats = { ...base.economicStats, ...(d?.economicStats || {}) };
  out.educationStats = { ...base.educationStats, ...(d?.educationStats || {}) };
  out.delegations = { ...base.delegations, ...(d?.delegations || {}) };
  if (!out.uaeWorkforceStats.trend?.length) {
    const y = new Date(out.reportDate || Date.now()).getFullYear();
    out.uaeWorkforceStats.trend = [y - 2, y - 1, y].map(v => ({ year: String(v) }));
  }
  if (!out.contentLanguage) {
    const sample = [out.country, out.capital, out.executiveSummary, ...(out.recentInteractions || []).map((i: any) => i.title)].join(' ');
    out.contentLanguage = /[\u0600-\u06FF]/.test(sample) ? 'ar' : (sample.trim() ? 'en' : undefined);
  }
  ['recentInteractions', 'pointsOfDiscussion', 'previousAgreementsAndUpdates', 'bilateralAgreements', 'keyMessages', 'aiFields', 'customPages'].forEach(k => { if (!Array.isArray(out[k])) out[k] = []; });
  return out as ReportData;
};

/* ---------- small UI pieces ---------- */
const SrcChip: React.FC<{ kind: Source; label: string }> = ({ kind, label }) => {
  const cls = kind === 'ai' ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:border-amber-700'
    : kind === 'auto' ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-900/30 dark:text-sky-200 dark:border-sky-700'
      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600';
  const Icon = kind === 'ai' ? Sparkles : kind === 'auto' ? LayoutDashboard : UserRound;
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}><Icon size={11} />{label}</span>;
};

const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#24527f] focus:ring-2 focus:ring-[#24527f]/15 dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const labelCls = 'mb-1 block text-[13px] font-semibold text-slate-700 dark:text-slate-300';

const Segmented: React.FC<{ value: any; options: { v: any; label: string }[]; onChange: (v: any) => void }> = ({ value, options, onChange }) => (
  <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 dark:border-slate-600 dark:bg-slate-800">
    {options.map(o => (
      <button key={String(o.v)} type="button" onClick={() => onChange(o.v)}
        className={`rounded-md px-3 py-1.5 text-[13px] font-semibold transition ${value === o.v ? 'bg-[#0d2c4f] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'}`}>
        {o.label}
      </button>
    ))}
  </div>
);

/* Table block inside a text field: "| a | b |" lines. Returns the block around the caret, if any. */
const tableAt = (value: string, pos: number) => {
  const lines = value.split('\n');
  let off = 0, idx = -1;
  for (let i = 0; i < lines.length; i++) { if (pos <= off + lines[i].length) { idx = i; break; } off += lines[i].length + 1; }
  const isRow = (l?: string) => !!l && /^\s*\|.*\|\s*$/.test(l);
  if (idx < 0 || !isRow(lines[idx])) return null;
  let a = idx, b = idx;
  while (a > 0 && isRow(lines[a - 1])) a--;
  while (b < lines.length - 1 && isRow(lines[b + 1])) b++;
  const start = lines.slice(0, a).reduce((n, l) => n + l.length + 1, 0);
  const end = start + lines.slice(a, b + 1).join('\n').length;
  const grid = lines.slice(a, b + 1).map(l => l.trim().slice(1, -1).split('|').map(c => c.trim())).filter(r => !r.every(c => /^:?-{2,}:?$/.test(c)));
  return { start, end, grid };
};
const toTableText = (g: string[][]) => g.map(r => `| ${r.map(c => c.replace(/\|/g, '/').replace(/\n/g, ' ').trim() || ' ').join(' | ')} |`).join('\n');

const TableEditor: React.FC<{ initial: string[][]; dir?: string; ui: any; onSave: (g: string[][]) => void; onRemove?: () => void; onClose: () => void }> = ({ initial, dir, ui, onSave, onRemove, onClose }) => {
  const norm = (g: string[][]) => { const c = Math.min(MAX_TABLE_COLS, Math.max(2, ...g.map(r => r.length))); return g.slice(0, MAX_TABLE_ROWS + 1).map(r => Array.from({ length: c }, (_, i) => r[i] ?? '')); };
  const [g, setG] = useState<string[][]>(norm(initial.length ? initial : [['', ''], ['', '']]));
  const cols = g[0].length, rows = g.length;
  const cell = (r: number, c: number, v: string) => setG(p => p.map((row, i) => i === r ? row.map((x, j) => j === c ? v : x) : row));
  const btn = 'rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800';
  return (
    <div className="border-b border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="me-1 text-xs font-bold text-slate-600 dark:text-slate-300">{ui.tableTitle}</span>
        <button type="button" className={btn} disabled={cols >= MAX_TABLE_COLS} onClick={() => setG(p => p.map(r => [...r, '']))}>+ {ui.tableCol}</button>
        <button type="button" className={btn} disabled={cols <= 2} onClick={() => setG(p => p.map(r => r.slice(0, -1)))}>− {ui.tableCol}</button>
        <button type="button" className={btn} disabled={rows - 1 >= MAX_TABLE_ROWS} onClick={() => setG(p => [...p, Array(cols).fill('')])}>+ {ui.tableRow}</button>
        <button type="button" className={btn} disabled={rows <= 2} onClick={() => setG(p => p.slice(0, -1))}>− {ui.tableRow}</button>
        <span className="ms-auto text-[11px] text-slate-400">{ui.tableLimit(MAX_TABLE_COLS, MAX_TABLE_ROWS)}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <tbody>
            {g.map((row, r) => (
              <tr key={r}>
                {row.map((v, c) => (
                  <td key={c} className="p-0.5">
                    <input dir={dir} value={v} placeholder={r === 0 ? ui.tableHead : ''} onChange={e => cell(r, c, e.target.value)}
                      className={`w-full min-w-[80px] rounded border px-2 py-1 text-sm outline-none focus:border-[#24527f] dark:bg-slate-900 dark:text-white ${r === 0 ? 'border-[#24527f]/40 bg-[#eef3f9] font-semibold dark:border-sky-700' : 'border-slate-300 bg-white dark:border-slate-600'}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={() => onSave(g)} className="rounded-md bg-[#0d2c4f] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#173d68]">{ui.tableSave}</button>
        <button type="button" onClick={onClose} className={btn}>{ui.cancel}</button>
        {onRemove && <button type="button" onClick={onRemove} className="ms-auto text-xs font-semibold text-red-600 hover:underline">{ui.tableRemove}</button>}
      </div>
    </div>
  );
};

const RichArea: React.FC<{ value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; dir?: string; tables?: boolean }> = ({ value, onChange, placeholder, rows = 5, dir, tables }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { ui } = React.useContext(BuilderCtx);
  const [tbl, setTbl] = useState<null | { start: number; end: number; grid: string[][]; edit: boolean }>(null);
  const openTable = () => {
    const el = ref.current; const pos = el ? el.selectionStart : value.length;
    const found = tableAt(value, pos);
    setTbl(found ? { ...found, edit: true } : { start: pos, end: pos, grid: [], edit: false });
  };
  const saveTable = (g: string[][]) => {
    if (!tbl) return;
    const txt = toTableText(g);
    const before = value.slice(0, tbl.start), after = value.slice(tbl.end);
    const pre = tbl.edit || !before || before.endsWith('\n') ? '' : '\n';
    const post = tbl.edit || !after || after.startsWith('\n') ? '' : '\n';
    onChange(before + pre + txt + post + after);
    setTbl(null);
  };
  const removeTable = () => { if (!tbl) return; onChange((value.slice(0, tbl.start) + value.slice(tbl.end)).replace(/\n{3,}/g, '\n\n')); setTbl(null); };
  const wrap = (kind: 'bold' | 'bullet' | 'sub') => {
    const el = ref.current; if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b);
    const nl = a > 0 && value[a - 1] !== '\n' ? '\n' : '';
    const ins = kind === 'bold' ? `**${sel || '…'}**` : kind === 'sub' ? `${nl}  - ${sel}` : `${nl}- ${sel}`;
    onChange(value.slice(0, a) + ins + value.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + ins.length, a + ins.length); });
  };
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 focus-within:border-[#24527f] focus-within:ring-2 focus-within:ring-[#24527f]/15 dark:border-slate-600">
      <div className="flex gap-1 border-b border-slate-200 bg-slate-50 px-1.5 py-1 dark:border-slate-700 dark:bg-slate-800">
        <button type="button" title="Bold" onClick={() => wrap('bold')} className="rounded p-1 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"><Bold size={14} /></button>
        <button type="button" title="Bullet" onClick={() => wrap('bullet')} className="rounded p-1 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"><List size={14} /></button>
        <button type="button" title="Sub-bullet (under the bullet above). Tip: Tab on a bullet line indents it, Shift+Tab moves it back." onClick={() => wrap('sub')} className="rounded p-1 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"><ListTree size={14} /></button>
        {tables && <button type="button" title={ui.tableBtn} onClick={openTable} className={`ms-1 flex items-center gap-1 rounded px-1.5 py-1 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 ${tbl ? 'bg-slate-200 text-[#0d2c4f] dark:bg-slate-700 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}><Table2 size={14} />{ui.tableBtnShort}</button>}
      </div>
      {tbl && <TableEditor key={`${tbl.start}-${tbl.edit}`} initial={tbl.grid} dir={dir} ui={ui} onSave={saveTable} onRemove={tbl.edit ? removeTable : undefined} onClose={() => setTbl(null)} />}
      <textarea ref={ref} dir={dir} rows={rows} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          const el = e.currentTarget; const pos = el.selectionStart;
          const start = value.lastIndexOf('\n', pos - 1) + 1;
          const end = value.indexOf('\n', pos) === -1 ? value.length : value.indexOf('\n', pos);
          const line = value.slice(start, end);
          const m = line.match(/^(\s*)([-•◦])\s/);
          const put = (next: string, caret: number) => { onChange(next); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(caret, caret); }); };
          if (e.key === 'Tab' && m) {
            e.preventDefault();
            if (e.shiftKey) { if (m[1].length) put(value.slice(0, start) + line.replace(/^\s+/, '') + value.slice(end), Math.max(start, pos - m[1].length)); }
            else if (!m[1].length) put(value.slice(0, start) + '  ' + line + value.slice(end), pos + 2);
          } else if (e.key === 'Enter' && !e.shiftKey && m) {
            e.preventDefault();
            if (line.trim() === m[2]) { put(value.slice(0, start) + value.slice(end), start); return; } // empty bullet ends the list
            const prefix = `${m[1]}- `;
            put(value.slice(0, pos) + '\n' + prefix + value.slice(pos), pos + 1 + prefix.length);
          }
        }}
        className="block w-full resize-y bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none dark:bg-slate-900 dark:text-white" />
    </div>
  );
};

/* Small on/off switch */
const Switch: React.FC<{ on: boolean; onClick: () => void; label: string }> = ({ on, onClick, label }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} onClick={onClick} data-block-toggle
    className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'start-[18px]' : 'start-0.5'}`} />
  </button>
);

/* Card; with `block`, it gets a "Show in report" switch for that part of the report */
const Card: React.FC<{ title?: string; hint?: string; right?: React.ReactNode; block?: string; children: React.ReactNode }> = ({ title, hint, right, block, children }) => {
  const ctx = React.useContext(BuilderCtx);
  const shown = !block || !ctx?.hidden.has(block);
  return (
    <div className={`rounded-xl border p-4 shadow-sm transition ${shown ? 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/60' : 'border-dashed border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/30'}`}>
      {(title || right || block) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className={shown ? '' : 'opacity-60'}>
            {title && <h3 className="text-[15px] font-bold text-[#0d2c4f] dark:text-white">{title}{!shown && <span className="ms-2 rounded bg-slate-200 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:bg-slate-700 dark:text-slate-300">{ctx.ui.hiddenTag}</span>}</h3>}
            {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
          </div>
          <div className="flex items-center gap-3">
            {shown && right}
            {block && <span className="flex items-center gap-2 text-xs font-semibold text-slate-500"><span className="hidden sm:inline">{ctx.ui.showBlock}</span><Switch on={shown} onClick={() => ctx.toggle(block)} label={ctx.ui.showBlock} /></span>}
          </div>
        </div>
      )}
      <div className={shown ? '' : 'pointer-events-none opacity-40'} aria-hidden={!shown}>{children}</div>
    </div>
  );
};

/* Repeating list with add / remove / reorder */
function ListEditor<T>({ items, onChange, make, render, addLabel, emptyText, ui }: {
  items: T[]; onChange: (v: T[]) => void; make: () => T; render: (item: T, set: (patch: Partial<T>) => void, i: number) => React.ReactNode;
  addLabel: string; emptyText: string; ui: typeof UI.en;
}) {
  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= items.length) return;
    const next = [...items]; [next[i], next[j]] = [next[j], next[i]]; onChange(next);
  };
  return (
    <div className="space-y-3">
      {!items.length && <div className="rounded-lg border border-dashed border-slate-300 py-6 text-center text-sm text-slate-400 dark:border-slate-600">{emptyText}</div>}
      {items.map((it, i) => (
        <div key={(it as any).id || i} className="relative rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/60">
          <div className="absolute end-2 top-2 flex gap-0.5">
            <button type="button" title={ui.moveUp} onClick={() => move(i, -1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><ChevronUp size={15} /></button>
            <button type="button" title={ui.moveDown} onClick={() => move(i, 1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"><ChevronDown size={15} /></button>
            <button type="button" title={ui.remove} onClick={() => onChange(items.filter((_, k) => k !== i))} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30"><Trash2 size={15} /></button>
          </div>
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">#{i + 1}</div>
          {render(it, patch => onChange(items.map((x, k) => (k === i ? { ...x, ...patch } : x))), i)}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, make()])}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 py-2.5 text-sm font-semibold text-[#24527f] transition hover:border-[#24527f] hover:bg-[#24527f]/5 dark:border-slate-600 dark:text-sky-300">
        <Plus size={16} />{addLabel}
      </button>
    </div>
  );
}

/* ---------- Context-bound field components (module level → stable identity, inputs keep focus) ---------- */
interface Ctx { data: ReportData; update: (p: string, v: any) => void; verify: (p: string[]) => void; aiSet: Set<string>; dir: string; ui: typeof UI.en; hidden: Set<string>; toggle: (k: string) => void }
const BuilderCtx = React.createContext<Ctx>(null as any);

const VerifyPill: React.FC<{ path: string }> = ({ path }) => {
  const { verify, ui } = React.useContext(BuilderCtx);
  return (
    <button type="button" onClick={() => verify([path])} className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-200">
      <Sparkles size={10} />AI · {ui.verify}<Check size={11} />
    </button>
  );
};

const Field: React.FC<{ path: string; label: string; type?: 'text' | 'number' | 'date'; placeholder?: string; hint?: string; list?: 'lines' }> = ({ path, label, type = 'text', placeholder, hint, list }) => {
  const { data, update, aiSet, dir } = React.useContext(BuilderCtx);
  const v = getIn(data, path);
  const flagged = aiSet.has(path);
  const ring = flagged ? 'border-amber-400 bg-amber-50/60 dark:bg-amber-900/10' : '';
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{label}</label>
        {flagged && <VerifyPill path={path} />}
      </div>
      {list === 'lines' ? (
        <textarea dir={dir} rows={5} className={`${inputCls} ${ring}`} value={Array.isArray(v) ? v.join('\n') : ''} placeholder={placeholder}
          onChange={e => update(path, e.target.value.split('\n'))} onBlur={e => update(path, e.target.value.split('\n').map(x => x.trim()).filter(Boolean))} />
      ) : (
        <input dir={type === 'text' ? dir : undefined} type={type} className={`${inputCls} ${ring}`} value={v ?? ''} placeholder={placeholder}
          onChange={e => update(path, type === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value)} />
      )}
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
};

const NumRow: React.FC<{ label: string; path: string }> = ({ label, path }) => {
  const { data, update } = React.useContext(BuilderCtx);
  return (
    <div className="grid grid-cols-[1fr_110px] items-center gap-2">
      <span className="text-sm text-slate-700 dark:text-slate-300">{label}</span>
      <input type="number" className={`${inputCls} py-1.5 text-end`} value={getIn(data, path) || ''} onChange={e => update(path, e.target.value === '' ? 0 : Number(e.target.value))} />
    </div>
  );
};

const NameValueEditor: React.FC<{ path: string; nameLabel: string; valueLabel: string; valueKey?: string; nameKey?: string; textValue?: boolean }> = ({ path, nameLabel, valueLabel, valueKey = 'value', nameKey = 'name', textValue }) => {
  const { data, update, aiSet, dir, ui } = React.useContext(BuilderCtx);
  const rows: any[] = getIn(data, path) || [];
  const flagged = aiSet.has(path);
  return (
    <div className={flagged ? 'rounded-lg ring-2 ring-amber-300 ring-offset-2 dark:ring-offset-slate-900' : ''}>
      {flagged && <div className="mb-2 flex justify-end"><VerifyPill path={path} /></div>}
      <div className="mb-1 grid grid-cols-[1fr_120px_28px] gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-400"><span>{nameLabel}</span><span>{valueLabel}</span><span /></div>
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_120px_28px] items-center gap-2">
            <input dir={dir} className={`${inputCls} py-1.5`} value={r[nameKey] || ''} onChange={e => update(path, rows.map((x, k) => k === i ? { ...x, [nameKey]: e.target.value } : x))} />
            <input type={textValue ? 'text' : 'number'} className={`${inputCls} py-1.5 text-end`} value={r[valueKey] ?? ''} onChange={e => update(path, rows.map((x, k) => k === i ? { ...x, [valueKey]: textValue ? e.target.value : Number(e.target.value) } : x))} />
            <button type="button" onClick={() => update(path, rows.filter((_, k) => k !== i))} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X size={15} /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => update(path, [...rows, { [nameKey]: '', [valueKey]: textValue ? '' : 0 }])} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#24527f] hover:underline dark:text-sky-300"><Plus size={14} />{ui.add}</button>
    </div>
  );
};

/* Label line for a row of the Worker protection table, with its own show/hide switch */
const RowHead: React.FC<{ label: string; rowKey: string }> = ({ label, rowKey }) => {
  const { hidden, toggle, ui } = React.useContext(BuilderCtx);
  const k = protRowKey(rowKey);
  const shown = !hidden.has(k);
  return (
    <div className="mb-1.5 flex items-center justify-between gap-3">
      <span className={`text-sm font-semibold text-slate-700 dark:text-slate-300 ${shown ? '' : 'line-through opacity-50'}`}>{label}</span>
      <span className="flex items-center gap-1.5 text-[11px] text-slate-400">{shown ? ui.showBlock : ui.hiddenTag}<Switch on={shown} onClick={() => toggle(k)} label={`${ui.showBlock}: ${label}`} /></span>
    </div>
  );
};

const ProtectionRow: React.FC<{ label: string; rowKey: string; cn: string; cp: string; nn?: string; np?: string }> = ({ label, rowKey, cn, cp, nn, np }) => {
  const { data, update, ui, hidden } = React.useContext(BuilderCtx);
  const inp = (key: string, ph: string) => {
    const path = `uaeWorkforceStats.mohre.${key}`;
    return <input className={`${inputCls} py-1.5 text-end`} placeholder={ph} value={getIn(data, path) || ''} onChange={e => update(path, e.target.value)} />;
  };
  return (
    <div className={`border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800 ${hidden.has(protRowKey(rowKey)) ? 'opacity-60' : ''}`}>
      <RowHead label={label} rowKey={rowKey} />
      <div className="grid grid-cols-[90px_1fr_64px] items-center gap-x-2 gap-y-1.5">
        <span className="text-xs text-slate-500">{ui.covered}</span>{inp(cn, '0')}{inp(cp, '%')}
        {nn && <><span className="text-xs text-slate-500">{ui.notCovered}</span>{inp(nn, '0')}{np ? inp(np, '%') : <span />}</>}
      </div>
    </div>
  );
};

const WpsRow: React.FC<{ label: string }> = ({ label }) => {
  const { data, update, ui, hidden } = React.useContext(BuilderCtx);
  const m = data.uaeWorkforceStats.mohre;
  const w = wpsStats(m);
  const ro = `${inputCls} py-1.5 text-end bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`;
  return (
    <div className={`border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800 ${hidden.has(protRowKey('wps')) ? 'opacity-60' : ''}`}>
      <RowHead label={label} rowKey="wps" />
      <div className="grid grid-cols-[90px_1fr_64px] items-center gap-x-2 gap-y-1.5">
        <span className="text-xs text-slate-500">{ui.covered}</span>
        <input type="number" className={`${inputCls} py-1.5 text-end`} placeholder="0" value={m.wpsWageTransferNum || ''} onChange={e => update('uaeWorkforceStats.mohre.wpsWageTransferNum', e.target.value)} />
        <input readOnly tabIndex={-1} className={ro} value={w.computed ? w.pct : (w.pct || '')} placeholder="%" />
        <span className="text-xs text-slate-500">{ui.notCovered}</span>
        <input readOnly tabIndex={-1} className={ro} value={w.computed ? Number(w.notPaid).toLocaleString('en-US') : ''} placeholder="—" />
        <input readOnly tabIndex={-1} className={ro} value={w.computed ? w.notPct || '' : ''} placeholder="%" />
      </div>
      <p className="mt-1 text-[11px] text-slate-500">{w.total > 0 ? ui.wpsAuto : ui.wpsNeedTotals}</p>
    </div>
  );
};

const ProtectionNumRow: React.FC<{ label: string; rowKey: string; path: string }> = ({ label, rowKey, path }) => {
  const { data, update, hidden } = React.useContext(BuilderCtx);
  return (
    <div className={`border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800 ${hidden.has(protRowKey(rowKey)) ? 'opacity-60' : ''}`}>
      <RowHead label={label} rowKey={rowKey} />
      <input className={`${inputCls} py-1.5 text-end`} placeholder="0" value={getIn(data, path) ?? ''} onChange={e => update(path, e.target.value)} />
    </div>
  );
};

const ProtectionKpiEditor: React.FC = () => {
  const { data, update, dir, ui, hidden } = React.useContext(BuilderCtx);
  const rows = data.uaeWorkforceStats.protectionKpis || [];
  const set = (next: { label: string; value: string; pct?: string }[]) => update('uaeWorkforceStats.protectionKpis', next);
  const { maxCustom } = protectionBudget(data.uaeWorkforceStats.mohre, hidden);
  const full = rows.length >= maxCustom;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{ui.customKpis}</span>
        <span className={`text-[11px] font-semibold ${rows.length > maxCustom ? 'text-amber-600' : 'text-slate-400'}`}>{rows.length}/{maxCustom}</span>
      </div>
      <p className="mb-2 text-[11px] text-slate-500">{ui.customKpisHint}</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className={`rounded-lg border border-slate-200 p-2 dark:border-slate-700 ${i >= maxCustom ? 'opacity-50' : ''}`} title={i >= maxCustom ? ui.kpiOver : undefined}>
            <div className="flex items-center gap-2">
              <input dir={dir} maxLength={40} className={`${inputCls} py-1.5`} value={r.label} placeholder={ui.kpiTitle}
                onChange={e => set(rows.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
              <button type="button" aria-label={ui.remove} onClick={() => set(rows.filter((_, j) => j !== i))} className="shrink-0 rounded p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
            </div>
            <div className="mt-1.5 grid grid-cols-[1fr_80px] gap-2">
              <input maxLength={14} className={`${inputCls} py-1.5 text-end`} value={r.value} placeholder={ui.kpiValue}
                onChange={e => set(rows.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
              <input maxLength={6} className={`${inputCls} py-1.5 text-end`} value={r.pct || ''} placeholder={ui.kpiPct}
                onChange={e => set(rows.map((x, j) => j === i ? { ...x, pct: e.target.value } : x))} />
            </div>
            {i >= maxCustom && <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">{ui.kpiOver}</p>}
          </div>
        ))}
      </div>
      {full
        ? <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">{ui.kpiLimit}</p>
        : <button type="button" onClick={() => set([...rows, { label: '', value: '' }])} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#24527f] hover:underline dark:text-sky-300"><Plus size={14} />{ui.add}</button>}
    </div>
  );
};

/* =====================================================================
   Page
   ===================================================================== */
function StateDot({ st }: { st: 'done' | 'part' | 'empty' | 'hidden' }) {
  if (st === 'done') return <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white" aria-hidden="true"><Check size={11} strokeWidth={3} /></span>;
  if (st === 'part') return <span className="mt-0.5 h-[18px] w-[18px] shrink-0 rounded-full border-2 border-[#a3803f]" style={{ background: 'linear-gradient(90deg,#a3803f 50%,transparent 50%)' }} aria-hidden="true" />;
  if (st === 'hidden') return <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center text-slate-400" aria-hidden="true"><EyeOff size={14} /></span>;
  return <span className="mt-0.5 h-[18px] w-[18px] shrink-0 rounded-full border-2 border-slate-300" aria-hidden="true" />;
}

export default function ReportBuilder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { user } = useAuth();
  const uiLang: Lang = language === 'ar' ? 'ar' : 'en';
  const ui = UI[uiLang];

  const [reportId, setReportId] = useState<string>(id || `r-${uuidv4().slice(0, 8)}`);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<'draft' | 'completed'>('draft');
  const [params] = useSearchParams();
  const [data, setData] = useState<ReportData>(() => normalise({ ...EMPTY_REPORT_DATA, contentLanguage: uiLang, ...(!id && params.get('country') ? { country: params.get('country')! } : {}) }));
  const [loading, setLoading] = useState(!!id);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [moreOpen, setMoreOpen] = useState(false);
  const [section, setSection] = useState<SecId>('setup');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [overflow, setOverflow] = useState<number[]>([]);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [appAI, setAppAI] = useState(true);
  const [roundOpen, setRoundOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<ReportVersion[] | null>(null);
  const openHistory = async () => { setHistoryOpen(true); setVersions(null); setVersions(await MockService.listVersions(reportId)); };
  const [roundChoice, setRoundChoice] = useState<('done' | 'carry' | 'dropped')[]>([]);
  const [keepUpdates, setKeepUpdates] = useState(true);
  useEffect(() => { AppSettings.get().then(r => setAppAI(r.aiEnabled)); }, []);
  /* MOU tracker: MoUs for this country; the ones switched on are saved into the report as a snapshot */
  const [allMous, setAllMous] = useState<MOU[]>([]);
  const loadMous = useCallback(() => { listMous().then(setAllMous); }, []);
  useEffect(() => { loadMous(); window.addEventListener('irv2-tracker-changed', loadMous); return () => window.removeEventListener('irv2-tracker-changed', loadMous); }, [loadMous]);
  useEffect(() => { setAIReport(reportId); return () => setAIReport(''); }, [reportId]);

  const lang: Lang = (data.contentLanguage as Lang) || uiLang;
  const R = COPY[lang]; // report labels in the report's language
  const contentDir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    if (!id) return;
    MockService.getReportById(id).then(r => {
      if (r) {
        setData(normalise(r.data));
        setTitle(r.title);
        setStatus(r.status);
        setReportId(r.id);
      }
      setLoading(false);
    });
  }, [id]);

  /* ---------- updates & provenance ---------- */
  const aiSet = useMemo(() => new Set(data.aiFields || []), [data.aiFields]);
  const update = useCallback((path: string, value: any) => {
    setData(prev => {
      let next = setIn(prev, path, value);
      if ((prev.aiFields || []).includes(path)) next = { ...next, aiFields: (prev.aiFields || []).filter(p => p !== path) };
      return next;
    });
    setDirty(true);
  }, []);
  const verify = (paths: string[]) => { setData(prev => ({ ...prev, aiFields: (prev.aiFields || []).filter(p => !paths.includes(p)) })); setDirty(true); };

  /* ---------- show / hide report sections ---------- */
  const hiddenSet = new Set<string>((data as any).hiddenSections || []);
  if ((data as any).showEducation !== true) hiddenSet.add('profile.education'); // education: hidden unless switched on
  const toggleSection = (id: string) => {
    if (id === 'profile.education') {
      setData(prev => {
        const cur = new Set<string>((prev as any).hiddenSections || []);
        cur.delete('profile.education');
        return { ...prev, showEducation: (prev as any).showEducation !== true, hiddenSections: [...cur] } as ReportData;
      });
      setDirty(true);
      return;
    }
    setData(prev => {
      const cur = new Set<string>((prev as any).hiddenSections || []);
      cur.has(id) ? cur.delete(id) : cur.add(id);
      return { ...prev, hiddenSections: [...cur] } as ReportData;
    });
    setDirty(true);
  };

  /* ---------- page order & custom pages ---------- */
  const setOrder = (next: string[]) => { setData(prev => ({ ...prev, sectionOrder: next } as ReportData)); setDirty(true); };
  const movePage = (k: string, dir: -1 | 1) => {
    const cur = pageOrder(data as any) as string[];
    const i = cur.indexOf(k), j = i + dir;
    if (i < 0 || j < 0 || j >= cur.length) return;
    const next = [...cur]; [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
  };
  const addCustomPage = () => {
    const id = uuidv4().slice(0, 8);
    setData(prev => ({ ...prev, customPages: [...((prev as any).customPages || []), { id, title: '', intro: '', content: '' }], sectionOrder: [...(pageOrder(prev as any) as string[]), `custom:${id}`] } as ReportData));
    setDirty(true);
    setSection(`custom:${id}` as SecId);
  };
  const removeCustomPage = (id: string) => {
    if (!window.confirm(ui.customDeleteConfirm)) return;
    setData(prev => ({
      ...prev,
      customPages: ((prev as any).customPages || []).filter((c: any) => c.id !== id),
      sectionOrder: (pageOrder(prev as any) as string[]).filter(k => k !== `custom:${id}`),
      hiddenSections: ((prev as any).hiddenSections || []).filter((k: string) => k !== `custom:${id}`),
    } as ReportData));
    setDirty(true);
    setSection('setup');
  };

  /* ---------- AI ---------- */
  const runFetch = async (scope: 'profile' | 'partner') => {
    if (!data.country.trim()) { setError(ui.needCountry); return; }
    setBusy(scope); setError(null);
    try {
      const fields = scope === 'profile' ? PROFILE_FIELDS : PARTNER_FIELDS;
      const topic = scope === 'profile' ? 'country profile, economy, bilateral trade with the UAE and education' : 'labour market, wages, outward labour migration and skills';
      let sources: WebSource[] = [];
      const result = await fetchFields(data.country, fields, lang, user?.apiKey || '', topic, s => { sources = s; });
      setData(prev => {
        let next: any = { ...prev, webSources: { ...((prev as any).webSources || {}), [scope]: { at: new Date().toISOString(), sources } } };
        const flagged = new Set(prev.aiFields || []);
        Object.entries(result).forEach(([path, v]) => {
          const cur = getIn(prev, path);
          const curEmpty = cur === undefined || cur === null || cur === '' || (Array.isArray(cur) && !cur.length) || cur === 0 || (path === 'directFlight' && !flagged.has(path));
          if (curEmpty || flagged.has(path)) { next = setIn(next, path, v); flagged.add(path); }
        });
        return { ...next, aiFields: [...flagged] };
      });
      setDirty(true);
    } catch (e: any) { setError(e.message || String(e)); } finally { setBusy(null); }
  };

  /* Flag + official name via the existing restcountries proxy (works without the AI key) */
  const [flagStatus, setFlagStatus] = useState<'idle' | 'loading' | 'found' | 'missing'>('idle');
  const lookupCountry = async (force = false) => {
    const name = data.country.trim();
    if (!name) return;
    if (!force && data.flagUrl && (data as any).countryOfficialName) return;
    setFlagStatus('loading');
    try {
      const res = await fetch(`/api/proxy-flag?country=${encodeURIComponent(name)}&fullText=true`);
      const list = res.ok ? await res.json() : [];
      const c = Array.isArray(list) ? list[0] : null;
      if (!c) { setFlagStatus(data.flagUrl ? 'idle' : 'missing'); return; }
      const official = lang === 'ar' ? (c.translations?.ara?.official || '') : (c.name?.official || '');
      const flagUrl = c.flags?.png || c.flags?.svg || '';
      setData(prev => {
        let next: any = prev; const flagged = new Set(prev.aiFields || []);
        if (flagUrl && (force || !prev.flagUrl)) { next = { ...next, flagUrl }; flagged.add('flagUrl'); }
        if (official && (force || !(prev as any).countryOfficialName)) { next = { ...next, countryOfficialName: official }; flagged.add('countryOfficialName'); }
        return { ...next, aiFields: [...flagged] };
      });
      setDirty(true);
      setFlagStatus(flagUrl ? 'found' : 'missing');
    } catch { setFlagStatus(data.flagUrl ? 'idle' : 'missing'); }
  };

  const facts = useMemo(() => {
    const m = data.uaeWorkforceStats.mohre;
    const trend = (data.uaeWorkforceStats.trend || []).filter(t => t.year && ((t.privateSector || 0) + (t.domestic || 0) + (t.total || 0)) > 0)
      .map(t => ({ year: t.year, total: t.total || (Number(t.privateSector) || 0) + (Number(t.domestic) || 0) }));
    const sumEm = (l: any[]) => l.reduce((a, c) => a + (Number(c.value) || 0), 0);
    const num = (v: any) => parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')) || 0;
    const icpTotal = (data.uaeWorkforceStats.icp as any).totalWorkers;
    const total = data.uaeWorkforceStats.totalWorkersOverride || (num(m.totalPrivate?.value) + num(m.totalDomestic?.value) + num(icpTotal)) || (sumEm(m.byEmirate) + sumEm(data.uaeWorkforceStats.icp.byEmirate));
    const activeMohre = [...(((data as any).trackerAgreements || []) as any[]), ...data.bilateralAgreements].filter(a => (a.status || 'active') === 'active' && (a.party || 'mohre') === 'mohre').length;
    const latest = [...data.recentInteractions].sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
    return {
      country: data.country, totalWorkforceInUAE: total || null, workforceTrend: trend,
      mohreLabour: m.totalPrivate?.value, mohreDomestic: m.totalDomestic?.value, icpWorkers: (data.uaeWorkforceStats.icp as any).totalWorkers, workforceTrendNote: 'trend covers MOHRE workers only (labour + domestic)',
      wpsPct: wpsStats(m).pct, complaintsThisYear: m.totalComplaintsCurrentYear, complaintsResolved: m.laborComplaintsResolved, unemploymentInsurancePct: m.insuranceUnemploymentCoveredPct, strikes: m.workersLaborStrikes,
      activeMohreAgreements: activeMohre,
      agreements: data.bilateralAgreements.map(a => ({ title: a.title, status: a.status, side: a.party || 'mohre' })),
      latestEngagement: latest ? { date: latest.date, title: latest.title, side: latest.party } : null,
      pointsOfDiscussion: data.pointsOfDiscussion.map(p => p.title),
      pendingUpdates: (data.previousAgreementsAndUpdates || []).filter(u => u.status !== 'done').map(u => u.title),
    };
  }, [data]);

  const runSummary = async () => {
    setBusy('summary'); setError(null);
    try {
      const out = await draftSummary(data, facts, lang, user?.apiKey || '');
      setData(prev => ({ ...prev, executiveSummary: out.summary, aiFields: Array.from(new Set([...(prev.aiFields || []), 'executiveSummary'])) }));
      setDirty(true);
    } catch (e: any) { setError(e.message || String(e)); } finally { setBusy(null); }
  };

  /* ---------- save ---------- */
  const buildReport = (st: 'draft' | 'completed'): Report => ({
    id: reportId, userId: user?.id || 'u-admin',
    title: title.trim() || `${data.country || ui.untitled}${data.reportDate ? ` — ${data.reportDate}` : ''}`,
    status: st, updatedAt: new Date().toISOString(), data,
  });
  const save = async (st: 'draft' | 'completed' = status, markComplete = false) => {
    if ((data as any).frozen) return;
    setSaving('saving');
    try { await MockService.saveReport(buildReport(st), markComplete ? { versionKind: 'completed' } : undefined); }
    catch (e: any) { setSaving('idle'); setError(e.message || String(e)); throw e; }
    setStatus(st); setDirty(false); setSaving('saved');
    // first save of a new report: put the id in the address without reloading the builder
    if (!id) window.history.replaceState(window.history.state, '', `#/wizard/${reportId}`);
    setTimeout(() => setSaving('idle'), 1500);
  };
  /* ---------- MOU tracker in the report ---------- */
  /* a tracker MoU with the same title as one typed in this report (e.g. synced from it) is not shown twice */
  const manualAgreementKeys = useMemo(() => new Set(data.bilateralAgreements.map(a => normTitle(a.title)).filter(Boolean)), [data.bilateralAgreements]);
  const countryMous = useMemo(() => trackerForCountry(allMous, data.country, data.countryOfficialName || '')
    .filter(m => !manualAgreementKeys.has(normTitle(m.title_en || '')) && !manualAgreementKeys.has(normTitle(m.title_ar || ''))), [allMous, data.country, data.countryOfficialName, manualAgreementKeys]);
  useEffect(() => {
    if (loading || (data as any).frozen) return;               // closed rounds keep the MoUs they showed
    const next = shownTracker(countryMous, (data as any).trackerSelection, lang);
    if (JSON.stringify(next) !== JSON.stringify((data as any).trackerAgreements || [])) {
      setData(prev => ({ ...prev, trackerAgreements: next } as ReportData));
      if (!allMous.length && !((data as any).trackerAgreements || []).length) return;
      setDirty(true);
    }
  }, [countryMous, (data as any).trackerSelection, lang, loading]);
  const toggleTracker = (mouId: string) => {
    setData(prev => ({ ...prev, trackerSelection: { ...((prev as any).trackerSelection || {}), [mouId]: ((prev as any).trackerSelection || {})[mouId] === false } } as ReportData));
    setDirty(true);
  };

  /* ---------- meeting rounds ---------- */
  const frozen = !!(data as any).frozen;
  const roundNo = Number((data as any).round?.number) || 1;
  const aiBlocked: null | 'off' | 'confidential' | 'frozen' = !appAI ? 'off' : (data as any).confidential ? 'confidential' : frozen ? 'frozen' : null;
  const openNextRound = () => { setRoundChoice(data.pointsOfDiscussion.map(() => 'carry')); setKeepUpdates(true); setRoundOpen(true); };
  const startNextRound = async () => {
    setBusy('round'); setError(null);
    try {
      await save();                                   // the round closes with what is on screen
      const newId = await MockService.startNextRound(reportId, roundChoice, keepUpdates);
      setRoundOpen(false);
      navigate(`/wizard/${newId}`);
    } catch (e: any) { setError(e.message || String(e)); } finally { setBusy(null); }
  };
  const reopenRound = async () => {
    if (!window.confirm(ui.reopenConfirm)) return;
    try { await MockService.reopenRound(reportId); const r = await MockService.getReportById(reportId); if (r) setData(normalise(r.data)); }
    catch (e: any) { setError(e.message || String(e)); }
  };

  const complete = async (force = false) => {
    if (!data.country.trim() || !data.reportDate) { setError(ui.required); return; }
    if (!force && aiSet.size) { setConfirmComplete(true); return; }
    setConfirmComplete(false);
    await save('completed', true);
  };
  const openPdf = async () => {
    if (dirty || !id) await save();
    window.open(`${window.location.origin}${window.location.pathname}#/print/${reportId}?lang=${lang}`, '_blank');
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /* ---------- preview scaling & scroll ---------- */
  const previewBox = useRef<HTMLDivElement>(null);
  const previewInner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.55);
  const [innerH, setInnerH] = useState(0);
  useEffect(() => {
    const box = previewBox.current, inner = previewInner.current;
    if (!box || !inner) return;
    const ro = new ResizeObserver(() => {
      setScale(Math.min(1, (box.clientWidth - 32) / 794));
      setInnerH(inner.scrollHeight);
    });
    ro.observe(box); ro.observe(inner);
    return () => ro.disconnect();
  }, [showPreview, loading]);
  useEffect(() => {
    const box = previewBox.current, inner = previewInner.current;
    if (!box || !inner) return;
    const target = inner.querySelector<HTMLElement>(`.rpt-doc > section[data-section="${section === 'setup' ? 'cover' : section}"]`);
    if (target) box.scrollTo({ top: target.offsetTop * scale, behavior: 'smooth' });
  }, [section, scale, showPreview]);

  /* ---------- section definitions ---------- */
  const mohre = data.uaeWorkforceStats.mohre;
  const count = (paths: string[]) => paths.filter(p => !isBlank(getIn(data, p)) && !(Array.isArray(getIn(data, p)) && !getIn(data, p).length)).length;
  const aiIn = (paths: string[]) => paths.filter(p => aiSet.has(p));
  const profilePaths = PROFILE_FIELDS.map(f => f.path);
  const partnerPaths = PARTNER_FIELDS.map(f => f.path);

  type SecDef = { id: SecId; title: string; source: Source; icon: any; page?: string; done: string; ai?: number };
  const BASE_SECTIONS: SecDef[] = [
    { id: 'setup', title: ui.setup, source: 'user', icon: Settings2, done: `${count(['country', 'reportDate'])}/2` },
    { id: 'summary', title: R.summary, source: 'auto', icon: LayoutDashboard, done: data.executiveSummary?.trim() ? '✓' : '—', ai: aiIn(['executiveSummary', 'keyMessages']).length },
    { id: 'profile', title: R.profile, source: 'ai', icon: Globe, done: `${count(profilePaths)}/${profilePaths.length}`, ai: aiIn(profilePaths).length },
    { id: 'uae', title: R.uaeWorkforce, source: 'user', icon: BarChart3, done: `${count(['uaeWorkforceStats.mohre.totalPrivate.value', 'uaeWorkforceStats.mohre.totalDomestic.value', 'uaeWorkforceStats.icp.totalWorkers'])}/3` },
    { id: 'partner', title: R.partnerWorkforce(data.country || '…'), source: 'ai', icon: Users, done: `${count(partnerPaths)}/${partnerPaths.length}`, ai: aiIn(partnerPaths).length },
    { id: 'agreements', title: R.agreements, source: 'user', icon: FileText, done: String(data.bilateralAgreements.length) },
    { id: 'relationship', title: R.relationship, source: 'user', icon: MessageSquare, done: String(data.recentInteractions.length) },
    { id: 'points', title: R.points, source: 'user', icon: ListChecks, done: String(data.pointsOfDiscussion.length) },
    { id: 'updates', title: R.updates, source: 'user', icon: History, done: String((data.previousAgreementsAndUpdates || []).length) },
    { id: 'delegations', title: R.delegations, source: 'user', icon: UserRound, done: String(data.delegations.partner.length + ((data as any).showUaeDelegation ? (data.delegations.uae || []).length : 0)) },
  ];
  /* Sections follow the report's page order (setup first); custom pages appear where they are placed */
  const customPages = (data as any).customPages || [];
  const order = pageOrder(data as any);
  let pageNo = 0;
  const SECTIONS: SecDef[] = [BASE_SECTIONS[0], ...order.map(k => {
    const def: SecDef = k.startsWith('custom:')
      ? (() => { const cp = customPages.find((c: any) => `custom:${c.id}` === k); return { id: k, title: cp?.title?.trim() || ui.customUntitled, source: 'user' as Source, icon: FilePlus2, done: cp?.content?.trim() || cp?.imageUrl ? '✓' : '—' }; })()
      : { ...BASE_SECTIONS.find(x => x.id === k)! };
    def.page = hiddenSet.has(k) ? undefined : String(++pageNo);
    return def;
  })];
  const current = SECTIONS.find(s => s.id === section)!;
  const currentIdx = SECTIONS.findIndex(s => s.id === section);
  /* Section marker: ready / partly filled / empty / hidden — read from the same counts shown under each title */
  const secState = (x: SecDef): 'done' | 'part' | 'empty' | 'hidden' => {
    if (hiddenSet.has(x.id)) return 'hidden';
    const d = (x.done || '').trim();
    if (d === '✓') return 'done';
    if (d === '' || d === '—' || d === '0') return 'empty';
    const m = d.match(/^(\d+)\/(\d+)$/);
    if (m) return +m[1] === 0 ? 'empty' : +m[1] >= +m[2] ? 'done' : 'part';
    return /^\d+$/.test(d) && +d > 0 ? 'done' : 'empty';
  };

  const readImage = (file: File, cb: (url: string) => void) => { const r = new FileReader(); r.onloadend = () => cb(r.result as string); r.readAsDataURL(file); };

  /* ---------- section bodies ---------- */
  const renderSection = () => {
    if (String(section).startsWith('custom:')) {
      const id = String(section).slice(7);
      const idx = customPages.findIndex((c: any) => c.id === id);
      if (idx < 0) return null;
      const cp = customPages[idx];
      const base = `customPages.${idx}`;
      return (
        <div className="space-y-4">
          <Card>
            <div className="space-y-4">
              <div><label className={labelCls}>{ui.customTitle}</label><input dir={contentDir} maxLength={90} className={inputCls} value={cp.title || ''} placeholder={ui.customTitlePh} onChange={e => update(`${base}.title`, e.target.value)} /></div>
              <div><label className={labelCls}>{ui.customIntro}</label><input dir={contentDir} maxLength={200} className={inputCls} value={cp.intro || ''} placeholder={ui.optional} onChange={e => update(`${base}.intro`, e.target.value)} /></div>
              <div>
                <label className={labelCls}>{ui.customContent}</label>
                <RichArea tables dir={contentDir} rows={12} value={cp.content || ''} onChange={v => update(`${base}.content`, v)} placeholder={ui.customContentPh} />
                <p className="mt-1 text-[11px] text-slate-500">{ui.customOnePage}</p>
              </div>
            </div>
          </Card>
          <Card title={ui.customImage}>
            <div className="flex flex-wrap items-start gap-4">
              <label className="flex h-28 w-44 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400 hover:border-[#24527f] dark:border-slate-600 dark:bg-slate-800">
                {cp.imageUrl ? <img src={cp.imageUrl} className="h-full w-full object-contain" alt="" /> : <><UploadCloud size={20} /><span className="mt-1">{ui.photo}</span></>}
                <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) readImage(f, u => update(`${base}.imageUrl`, u)); }} />
              </label>
              <div className="min-w-[200px] flex-1 space-y-2">
                <input dir={contentDir} maxLength={160} className={inputCls} value={cp.imageCaption || ''} placeholder={ui.customCaption} onChange={e => update(`${base}.imageCaption`, e.target.value)} />
                {cp.imageUrl && <button type="button" onClick={() => update(`${base}.imageUrl`, '')} className="text-xs font-semibold text-red-600 hover:underline">{ui.customRemoveImage}</button>}
              </div>
            </div>
          </Card>
          <div className="flex justify-end">
            <button type="button" onClick={() => removeCustomPage(id)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-900/20"><Trash2 size={15} />{ui.customDelete}</button>
          </div>
        </div>
      );
    }
    switch (section) {
      case 'setup':
        return (
          <div className="space-y-4">
            <Card>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className={labelCls}>{ui.title}</label>
                  <input className={inputCls} value={title} placeholder={`${data.country || ui.untitled}${data.reportDate ? ` — ${data.reportDate}` : ''}`} onChange={e => { setTitle(e.target.value); setDirty(true); }} />
                </div>
                <div onBlur={() => lookupCountry()}><Field path="country" label={ui.country} placeholder="e.g. Kenya" /></div>
                <div>
                  <label className={labelCls}>{ui.contentLang}</label>
                  <Segmented value={lang} onChange={v => update('contentLanguage', v)} options={[{ v: 'en', label: ui.en }, { v: 'ar', label: ui.ar }]} />
                </div>
                <div className="md:col-span-2"><Field path="countryOfficialName" label={ui.officialName} placeholder={lang === 'ar' ? 'جمهورية كينيا' : 'Republic of Kenya'} /></div>
                <Field path="reportDate" label={ui.date} type="date" />
                <Field path="reportMonthYear" label={ui.asOf} placeholder={lang === 'ar' ? 'سبتمبر 2026' : 'September 2026'} />
              </div>
            </Card>
            <Card title={ui.pagesTitle}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="max-w-md text-xs text-slate-500">{ui.pagesHint}</p>
                <div className="flex items-center gap-2">
                  {(data as any).sectionOrder?.length > 0 && <button type="button" onClick={() => setOrder([...DEFAULT_ORDER, ...customPages.map((c: any) => `custom:${c.id}`)])} className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><RotateCcw size={13} />{ui.pagesReset}</button>}
                  <button type="button" data-add-page onClick={addCustomPage} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0d2c4f] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#24527f]"><FilePlus2 size={15} />{ui.pagesAdd}</button>
                </div>
              </div>
              <div data-page-order className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {SECTIONS.slice(1).map((sec, i, arr) => {
                  const k = String(sec.id); const off = hiddenSet.has(k); const isCustom = k.startsWith('custom:');
                  return (
                    <div key={k} className={`flex items-center gap-2 px-2.5 py-2 ${off ? 'bg-slate-50 dark:bg-slate-800/40' : ''}`}>
                      <span className="w-6 text-center text-xs font-bold text-slate-400">{sec.page || '–'}</span>
                      <sec.icon size={15} className={`shrink-0 ${off ? 'text-slate-300' : 'text-[#24527f] dark:text-sky-300'}`} />
                      <button type="button" onClick={() => setSection(sec.id)} className={`min-w-0 flex-1 truncate text-start text-sm font-semibold hover:underline ${off ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100'}`}>{sec.title}</button>
                      {isCustom && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">{ui.customTag}</span>}
                      <button type="button" aria-label={ui.moveUp} disabled={i === 0} onClick={() => movePage(k, -1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-slate-800"><ChevronUp size={16} /></button>
                      <button type="button" aria-label={ui.moveDown} disabled={i === arr.length - 1} onClick={() => movePage(k, 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-slate-800"><ChevronDown size={16} /></button>
                      <Switch on={!off} onClick={() => toggleSection(k)} label={`${ui.showBlock}: ${sec.title}`} />
                      {isCustom ? <button type="button" aria-label={ui.customDelete} onClick={() => removeCustomPage(k.slice(7))} className="rounded p-1 text-slate-400 hover:text-red-600"><Trash2 size={15} /></button> : <span className="w-[23px]" />}
                    </div>
                  );
                })}
              </div>
            </Card>
            <Card title={ui.privacyTitle}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100"><ShieldOff size={16} className="text-red-600" />{ui.confidentialLabel}</div>
                  <p className="mt-1 max-w-lg text-xs text-slate-500">{ui.confidentialHint}</p>
                  {!appAI && <p className="mt-2 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{ui.aiBlocked.off}</p>}
                </div>
                <span data-confidential-switch><Switch on={!!(data as any).confidential} onClick={() => update('confidential', !(data as any).confidential)} label={ui.confidentialLabel} /></span>
              </div>
            </Card>
            <Card title={ui.flag} right={
              <button type="button" disabled={flagStatus === 'loading' || !data.country.trim()} onClick={() => lookupCountry(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200">
                {flagStatus === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <Globe size={15} />}{flagStatus === 'loading' ? ui.looking : ui.lookup}
              </button>}>
              {flagStatus === 'missing' && !data.flagUrl && <div className="mb-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300"><AlertTriangle size={15} />{ui.flagMissing}</div>}
              {flagStatus === 'found' && <div className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200"><Sparkles size={15} />{ui.flagFound}{aiSet.has('flagUrl') && <span className="ms-auto"><VerifyPill path="flagUrl" /></span>}</div>}
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-20 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  {data.flagUrl ? <img src={data.flagUrl} className="h-full w-full object-cover" alt="" /> : <Globe className="text-slate-300" />}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200">
                  <UploadCloud size={15} />{ui.uploadFlag}
                  <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) readImage(f, u => update('flagUrl', u)); }} />
                </label>
                {data.flagUrl && <button type="button" onClick={() => update('flagUrl', '')} className="text-sm font-semibold text-slate-500 hover:text-red-600">{ui.resetFlag}</button>}
                <input className={`${inputCls} flex-1`} placeholder={ui.flagUrl} value={data.flagUrl?.startsWith('http') ? data.flagUrl : ''} onChange={e => update('flagUrl', e.target.value)} />
              </div>
            </Card>
          </div>
        );

      case 'summary':
        return (
          <div className="space-y-4">
            <Card title={ui.autoFigures} block="summary.kpis">
              <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                {[
                  [R.glanceWorkers, facts.totalWorkforceInUAE ? Number(facts.totalWorkforceInUAE).toLocaleString('en-US') : '—'],
                  [R.privateSector, facts.mohreLabour || '—'],
                  [R.glanceProtected, facts.wpsPct ? `${String(facts.wpsPct).replace('%', '')}%` : '—'],
                  [R.glanceAgreements, String(facts.activeMohreAgreements)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                    <dt className="text-[11px] text-slate-500">{k}</dt>
                    <dd className="mt-0.5 text-lg font-bold text-[#0d2c4f] dark:text-white">{v}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <Card title={ui.summaryText} block="summary.text" right={
              <button type="button" disabled={busy === 'summary' || !!aiBlocked} title={aiBlocked ? ui.aiBlocked[aiBlocked] : undefined} onClick={runSummary} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-600 disabled:opacity-60">
                {busy === 'summary' ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}{busy === 'summary' ? ui.drafting : ui.draftAI}
              </button>}>
              {aiSet.has('executiveSummary') && <div className="mb-2"><VerifyPill path="executiveSummary" /></div>}
              <RichArea dir={contentDir} rows={4} value={data.executiveSummary || ''} placeholder={ui.summaryPh} onChange={v => update('executiveSummary', v)} />
            </Card>
            <Card title={R.objectives} hint={ui.objectivesHint} block="summary.objectives"
              right={data.pointsOfDiscussion.some(p => p.title?.trim()) && !(data as any).meetingObjectives?.length ? (
                <button type="button" onClick={() => update('meetingObjectives', data.pointsOfDiscussion.map(p => p.title).filter(Boolean))} className="text-sm font-semibold text-[#24527f] hover:underline dark:text-sky-300">{ui.copyFromPoints}</button>) : undefined}>
              <div className="space-y-2">
                {(((data as any).meetingObjectives || []) as string[]).map((m, i, arr) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0d2c4f] text-xs font-bold text-white">{i + 1}</span>
                    <input dir={contentDir} className={inputCls} value={m} placeholder={ui.objectivePh} onChange={e => update('meetingObjectives', arr.map((x, k) => k === i ? e.target.value : x))} />
                    <button type="button" onClick={() => update('meetingObjectives', arr.filter((_, k) => k !== i))} className="rounded p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
                  </div>
                ))}
                {(((data as any).meetingObjectives || []) as string[]).length < 6 && (
                  <button type="button" onClick={() => update('meetingObjectives', [...((data as any).meetingObjectives || []), ''])} className="inline-flex items-center gap-1 text-sm font-semibold text-[#24527f] hover:underline dark:text-sky-300"><Plus size={14} />{ui.addObjective}</button>
                )}
              </div>
            </Card>
            <Card title={R.lastInteractions} hint={ui.lastHint} block="summary.last">
              <div className="grid gap-4 lg:grid-cols-2">
                {[0, 1].map(i => {
                  const list = (((data as any).lastInteractions || []) as any[]);
                  const x = list[i] || { kind: 'meeting', title: '', date: '', brief: '', status: 'pending' };
                  const set = (patch: any) => { const next = [...list]; while (next.length <= i) next.push({ kind: 'meeting', title: '', date: '', brief: '', status: 'pending' }); next[i] = { ...x, ...patch }; update('lastInteractions', next); };
                  return (
                    <div key={i} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{ui.slot} {i + 1}</div>
                      <div className="flex flex-wrap gap-2">
                        <Segmented value={x.kind} onChange={v => set({ kind: v })} options={[{ v: 'meeting', label: R.kindMeeting }, { v: 'letter', label: R.kindLetter }]} />
                        <Segmented value={x.status} onChange={v => set({ status: v })} options={[{ v: 'pending', label: R.stPending }, { v: 'done', label: R.stDone }]} />
                      </div>
                      <div><label className={labelCls}>{R.colDate}</label><input type="date" className={inputCls} value={x.date} onChange={e => set({ date: e.target.value })} /></div>
                      <div><label className={labelCls}>{ui.titleCol}</label><input dir={contentDir} className={inputCls} value={x.title} onChange={e => set({ title: e.target.value })} /></div>
                      <div><label className={labelCls}>{ui.brief}</label><textarea dir={contentDir} rows={2} maxLength={220} className={inputCls} value={x.brief} placeholder={ui.briefPh} onChange={e => set({ brief: e.target.value })} /></div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        );

      case 'profile':
        return (
          <div className="space-y-4">
            <Card title={R.profile} block="profile.facts">
              <div className="grid gap-4 md:grid-cols-2">
                <Field path="capital" label={R.capital} />
                <Field path="population" label={R.population} />
                <Field path="currency" label={R.currency} />
                <Field path="hdi" label={R.hdi} />
                <Field path="governmentType" label={R.government} />
                <Field path="workforceMinistry" label={R.labourAuthority} />
                <Field path="officialLanguage" label={R.language} />
                <div>
                  <div className="mb-1 flex items-center justify-between"><label className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{R.flights}</label>
                    {aiSet.has('directFlight') && <VerifyPill path="directFlight" />}</div>
                  <Segmented value={!!data.directFlight} onChange={v => update('directFlight', v)} options={[{ v: true, label: R.yes }, { v: false, label: R.no }]} />
                </div>
                <Field path="unemploymentRate" label={R.unemployment} />
                <Field path="literacyRate" label={R.literacy} />
                <Field path="crimeRate" label={R.crime} />
                <Field path="totalWorkersInUae" label={R.nationalsInUae} hint={lang === 'ar' ? 'بيانات الوزارة — اتركه فارغاً لاستخدام الإجمالي من قسم القوى العاملة.' : 'MOHRE figure — leave empty to use the total from the Workforce section.'} />
              </div>
            </Card>
            <Card title={R.economy} block="profile.economy">
              <div className="grid gap-4 md:grid-cols-2">
                <Field path="gdp" label={R.gdp} />
                <Field path="economicStats.inflation" label={R.inflation} />
                <Field path="economicStats.remittancesFromUAE" label={R.remittances} hint={ui.remitHint} />
                <Field path="economicStats.tipRank" label={R.tip} />
              </div>
            </Card>
            <Card title={ui.trade} block="profile.trade">
              <div className="grid gap-4 md:grid-cols-2">
                <Field path="economicStats.totalImportsFromUAE" label={R.uaeExportsTo(data.country || '…')} />
                <Field path="economicStats.totalExportsToUAE" label={R.uaeImportsFrom(data.country || '…')} />
                <Field path="economicStats.topImportProducts" list="lines" label={`${R.uaeExportsTo(data.country || '…')} — top 5`} />
                <Field path="economicStats.topExportProducts" list="lines" label={`${R.uaeImportsFrom(data.country || '…')} — top 5`} />
              </div>
            </Card>
            <Card title={R.education} block="profile.education">
              <div className="grid gap-4 md:grid-cols-2">
                <Field path="educationStats.higherEducationEnrollment" label={R.tertiary} />
                <Field path="educationStats.primaryEnrollment" label={R.primary} />
                <div className="md:col-span-2"><Field path="educationStats.topUniversities" list="lines" label={R.universities} /></div>
              </div>
            </Card>
          </div>
        );

      case 'uae': {
        const trend = data.uaeWorkforceStats.trend || [];
        const setTrend = (i: number, k: string, v: any) => update('uaeWorkforceStats.trend', trend.map((t, j) => j === i ? { ...t, [k]: v } : t));
        return (
          <div className="space-y-4">
            <Card title={ui.totals} block="uae.kpis">
              <div className="grid gap-4 md:grid-cols-2">
                <Field path="uaeWorkforceStats.mohre.totalPrivate.value" label={`${R.entMohre} — ${R.catWorkers}`} />
                <Field path="uaeWorkforceStats.mohre.totalDomestic.value" label={`${R.entMohre} — ${R.catDomestic}`} />
                <div className="md:col-span-2"><Field path="uaeWorkforceStats.icp.totalWorkers" label={`${R.entIcp} — ${R.catWorkers}`} /></div>
                <div>
                  <label className={labelCls}>{R.totalWorkforce}</label>
                  <div className="flex h-[38px] items-center rounded-lg bg-slate-100 px-3 text-sm font-bold text-[#0d2c4f] dark:bg-slate-800 dark:text-white">{facts.totalWorkforceInUAE ? Number(facts.totalWorkforceInUAE).toLocaleString('en-US') : '—'}</div>
                </div>
                <Field path="uaeWorkforceStats.totalWorkersOverride" type="number" label={ui.totalOverride} hint={ui.totalOverrideHint} />
              </div>
            </Card>
            <Card title={ui.trend} hint={ui.trendHint} block="uae.trend">
              <div className="mb-1 grid grid-cols-[90px_1fr_1fr_1fr_28px] gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-400"><span>{ui.year}</span><span>{ui.privateN}</span><span>{ui.domesticN}</span><span>{ui.totalN}</span><span /></div>
              <div className="space-y-1.5">
                {trend.map((t, i) => (
                  <div key={i} className="grid grid-cols-[90px_1fr_1fr_1fr_28px] items-center gap-2">
                    <input className={`${inputCls} py-1.5`} value={t.year} onChange={e => setTrend(i, 'year', e.target.value)} />
                    <input type="number" className={`${inputCls} py-1.5 text-end`} value={t.privateSector ?? ''} onChange={e => setTrend(i, 'privateSector', e.target.value === '' ? undefined : Number(e.target.value))} />
                    <input type="number" className={`${inputCls} py-1.5 text-end`} value={t.domestic ?? ''} onChange={e => setTrend(i, 'domestic', e.target.value === '' ? undefined : Number(e.target.value))} />
                    <input type="number" className={`${inputCls} py-1.5 text-end`} placeholder={String((t.privateSector || 0) + (t.domestic || 0) || '')} value={t.total ?? ''} onChange={e => setTrend(i, 'total', e.target.value === '' ? undefined : Number(e.target.value))} />
                    <button type="button" onClick={() => update('uaeWorkforceStats.trend', trend.filter((_, j) => j !== i))} className="rounded p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
                  </div>
                ))}
              </div>
              {trend.length < 3 && <button type="button" onClick={() => update('uaeWorkforceStats.trend', [...trend, { year: String((Number(trend[trend.length - 1]?.year) || new Date().getFullYear() - 1) + 1) }])} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#24527f] hover:underline dark:text-sky-300"><Plus size={14} />{ui.add}</button>}
            </Card>
            <Card title={ui.protection} block="uae.protection">
              <ProtectionRow rowKey="unemp" label={R.unempIns} cn="insuranceUnemploymentCoveredNum" cp="insuranceUnemploymentCoveredPct" nn="insuranceUnemploymentExposedNum" np="insuranceUnemploymentExposedPct" />
              <ProtectionRow rowKey="rights" label={R.rightsIns} cn="insuranceRightsCoveredNum" cp="insuranceRightsCoveredPct" nn="insuranceRightsExposedNum" np="insuranceRightsExposedPct" />
              <WpsRow label={R.wps} />
              <ProtectionNumRow rowKey="strikes" label={R.strikesShort} path="uaeWorkforceStats.mohre.workersLaborStrikes" />
              <ProtectionNumRow rowKey="complaints" label={R.complaintsYear} path="uaeWorkforceStats.mohre.totalComplaintsCurrentYear" />
              <ProtectionNumRow rowKey="resolved" label={R.complaintsResolved} path="uaeWorkforceStats.mohre.laborComplaintsResolved" />
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800"><ProtectionKpiEditor /></div>
            </Card>
            <Card title={ui.highlights} hint={ui.hlHint}>
              <div className="space-y-2.5">
                {[['uae.distTakeaways', ui.hlDist], ['uae.wageTakeaways', ui.hlWage]].map(([k, l]) => (
                  <label key={k} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <span>{l}</span><Switch on={!hiddenSet.has(k)} onClick={() => toggleSection(k)} label={l} />
                  </label>
                ))}
              </div>
            </Card>
            <Card title={ui.wages} block="uae.wagesSkill">
              <div className="grid gap-4 md:grid-cols-2">
                <Field path="uaeWorkforceStats.mohre.skilledPartnerWage" label={`${R.skilled} — ${R.nationals(data.country || '…')}`} />
                <Field path="uaeWorkforceStats.mohre.skilledUaeWage" label={`${R.skilled} — ${R.market}`} />
                <Field path="uaeWorkforceStats.mohre.unskilledPartnerWage" label={`${R.unskilled} — ${R.nationals(data.country || '…')}`} />
                <Field path="uaeWorkforceStats.mohre.unskilledUaeWage" label={`${R.unskilled} — ${R.market}`} />
              </div>
            </Card>
            <Card title={ui.emirates} block="uae.emirates">
              <div className="grid gap-6 lg:grid-cols-2">
                <div><div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">MOHRE</div>
                  <div className="space-y-1.5">{EMIRATES.map(e => { const i = mohre.byEmirate.findIndex(x => x.name === e); return <NumRow key={e} label={e} path={`uaeWorkforceStats.mohre.byEmirate.${i}.value`} />; })}</div></div>
                <div><div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">ICP</div>
                  <div className="space-y-1.5">{EMIRATES.map(e => { const i = data.uaeWorkforceStats.icp.byEmirate.findIndex(x => x.name === e); return <NumRow key={e} label={e} path={`uaeWorkforceStats.icp.byEmirate.${i}.value`} />; })}</div></div>
              </div>
            </Card>
            <Card title={ui.sectorsAll} block="uae.sectors">
              <div className="grid gap-6 lg:grid-cols-2">
                <div><div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">MOHRE</div><NameValueEditor path="uaeWorkforceStats.mohre.bySector" nameLabel={ui.sector} valueLabel={ui.value} /></div>
                <div><div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">ICP</div><NameValueEditor path="uaeWorkforceStats.icp.bySector" nameLabel={ui.sector} valueLabel={ui.value} /></div>
              </div>
            </Card>
            <Card title={ui.salary} block="uae.wagesSector" right={!(data.uaeWorkforceStats.salaryBySector || []).length ? (
              <button type="button" onClick={() => update('uaeWorkforceStats.salaryBySector', STD_SECTORS.map(n => ({ name: n, uaeValue: 0, partnerValue: 0 })))} className="text-sm font-semibold text-[#24527f] hover:underline dark:text-sky-300">{ui.addStdSectors}</button>) : undefined}>
              <div className="mb-1 grid grid-cols-[1fr_120px_120px_28px] gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-400"><span>{ui.sector}</span><span>{ui.market}</span><span>{ui.nationals}</span><span /></div>
              <div className="space-y-1.5">
                {(data.uaeWorkforceStats.salaryBySector || []).map((s, i, arr) => (
                  <div key={i} className="grid grid-cols-[1fr_120px_120px_28px] items-center gap-2">
                    <input className={`${inputCls} py-1.5`} value={s.name} onChange={e => update('uaeWorkforceStats.salaryBySector', arr.map((x, k) => k === i ? { ...x, name: e.target.value } : x))} />
                    <input type="number" className={`${inputCls} py-1.5 text-end`} value={s.uaeValue || ''} onChange={e => update('uaeWorkforceStats.salaryBySector', arr.map((x, k) => k === i ? { ...x, uaeValue: Number(e.target.value) } : x))} />
                    <input type="number" className={`${inputCls} py-1.5 text-end`} value={s.partnerValue || ''} onChange={e => update('uaeWorkforceStats.salaryBySector', arr.map((x, k) => k === i ? { ...x, partnerValue: Number(e.target.value) } : x))} />
                    <button type="button" onClick={() => update('uaeWorkforceStats.salaryBySector', arr.filter((_, k) => k !== i))} className="rounded p-1 text-slate-400 hover:text-red-600"><X size={15} /></button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => update('uaeWorkforceStats.salaryBySector', [...(data.uaeWorkforceStats.salaryBySector || []), { name: '', uaeValue: 0, partnerValue: 0 }])} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#24527f] hover:underline dark:text-sky-300"><Plus size={14} />{ui.add}</button>
            </Card>
          </div>
        );
      }

      case 'partner':
        return (
          <div className="space-y-4">
            <Card title={ui.partnerFacts} block="partner.facts">
              <div className="grid gap-4 md:grid-cols-3">
                <Field path="workforceStats.totalWorkforce" label={R.labourForce} />
                <Field path="averageWage" label={R.avgWage} />
                <Field path="minimumWage" label={R.minWage} />
              </div>
            </Card>
            <Card title={ui.gender} block="partner.gender">
              <div className="grid gap-4 md:grid-cols-2">
                <Field path="workforceStats.participationMale" type="number" label={`${R.men} (%)`} />
                <Field path="workforceStats.participationFemale" type="number" label={`${R.women} (%)`} />
              </div>
            </Card>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title={R.destinations} block="partner.destinations"><NameValueEditor path="workforceStats.migrationDestinations" nameKey="country" valueKey="count" textValue nameLabel={ui.countryCol} valueLabel={ui.countCol} /></Card>
              <Card title={R.sectors} block="partner.sectors"><NameValueEditor path="workforceStats.topSectors" nameLabel={ui.sector} valueLabel="%" /></Card>
            </div>
            <Card title={R.skills} block="partner.skills"><Field path="workforceStats.availableSkills" list="lines" label={R.skills} /></Card>
          </div>
        );

      case 'relationship':
        return (
          <ListEditor ui={ui} items={data.recentInteractions} onChange={v => update('recentInteractions', v)} addLabel={ui.addEngagement} emptyText={ui.empty}
            make={() => ({ id: uuidv4(), title: '', date: new Date().toISOString().slice(0, 10), type: ui.typeSuggestions[0], details: '', party: 'mohre' as const })}
            render={(it, set) => (
              <div className="grid gap-3 md:grid-cols-[150px_1fr]">
                <div><label className={labelCls}>{R.colDate}</label><input type="date" className={inputCls} value={it.date} onChange={e => set({ date: e.target.value })} /></div>
                <div><label className={labelCls}>{ui.titleCol}</label><input dir={contentDir} className={inputCls} value={it.title} onChange={e => set({ title: e.target.value })} /></div>
                <div>
                  <label className={labelCls}>{ui.party}</label>
                  <Segmented value={it.party || 'mohre'} onChange={v => set({ party: v })} options={[{ v: 'mohre', label: ui.partyMohre }, { v: 'uae_gov', label: ui.partyGov }]} />
                </div>
                <div>
                  <label className={labelCls}>{ui.typeCol}</label>
                  <input dir={contentDir} list="engagement-types" className={inputCls} value={it.type} onChange={e => set({ type: e.target.value })} />
                </div>
                <div className="md:col-span-2"><label className={labelCls}>{ui.details}</label><RichArea tables dir={contentDir} rows={4} value={it.details} onChange={v => set({ details: v })} /></div>
              </div>
            )} />
        );

      case 'points':
        return (
          <>
          {!frozen && <CountryFileSuggest country={data.country} reportId={reportId} mode="points" uiLang={uiLang} existing={data.pointsOfDiscussion.map(p => p.title)}
            onAdd={rows => update('pointsOfDiscussion', [...data.pointsOfDiscussion, ...rows])} />}
          <ListEditor ui={ui} items={data.pointsOfDiscussion} onChange={v => update('pointsOfDiscussion', v)} addLabel={ui.addPoint} emptyText={ui.empty}
            make={() => ({ id: uuidv4(), title: '', content: '' })}
            render={(it, set) => (
              <div className="space-y-3">
                <div><label className={labelCls}>{ui.titleCol}</label><input dir={contentDir} className={inputCls} value={it.title} onChange={e => set({ title: e.target.value })} /></div>
                <div><label className={labelCls}>{ui.content}</label><RichArea tables dir={contentDir} rows={4} value={it.content} onChange={v => set({ content: v })} /></div>
              </div>
            )} />
          </>
        );

      case 'updates':
        return (
          <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/60">
            <label className={labelCls}>{ui.pageTitle}</label>
            <div className="flex gap-2">
              <input dir={contentDir} maxLength={90} className={inputCls} value={(data as any).updatesTitle || ''} placeholder={COPY[lang].updates}
                onChange={e => update('updatesTitle', e.target.value)} />
              {!isBlank((data as any).updatesTitle) && <button type="button" onClick={() => update('updatesTitle', '')} className="shrink-0 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">{ui.resetTitle}</button>}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{ui.pageTitleHint}</p>
          </div>
          {!frozen && <CountryFileSuggest country={data.country} reportId={reportId} mode="agreed" uiLang={uiLang} existing={(data.previousAgreementsAndUpdates || []).map(p => p.title)}
            onAdd={rows => update('previousAgreementsAndUpdates', [...(data.previousAgreementsAndUpdates || []), ...rows])} />}
          <ListEditor ui={ui} items={data.previousAgreementsAndUpdates || []} onChange={v => update('previousAgreementsAndUpdates', v)} addLabel={ui.addUpdate} emptyText={ui.empty}
            make={() => ({ id: uuidv4(), title: '', content: '', status: 'pending' as const })}
            render={(it, set) => (
              <div className="space-y-3">
                <div className="grid gap-3 md:grid-cols-[1fr_auto]">
                  <div><label className={labelCls}>{ui.titleCol}</label><input dir={contentDir} className={inputCls} value={it.title} onChange={e => set({ title: e.target.value })} /></div>
                  <div><label className={labelCls}>{ui.status}</label><Segmented value={it.status || 'pending'} onChange={v => set({ status: v })} options={[{ v: 'pending', label: ui.pending }, { v: 'done', label: ui.done }]} /></div>
                </div>
                <div><label className={labelCls}>{ui.content}</label><RichArea tables dir={contentDir} rows={3} value={it.content} onChange={v => set({ content: v })} /></div>
              </div>
            )} />
          </div>
        );

      case 'agreements':
        return (
          <div className="space-y-5">
          <Card title={ui.trackerTitle} right={<button type="button" onClick={() => navigate('/mous')} className="text-xs font-semibold text-[#24527f] hover:underline dark:text-sky-300">{ui.trackerOpen}</button>}>
            <p className="mb-3 text-xs text-slate-500">{ui.trackerHint}</p>
            {countryMous.length === 0 ? (
              <p className="text-sm text-slate-500">{data.country.trim() ? ui.trackerNone(data.country) : ui.trackerNeedCountry}</p>
            ) : (
              <div data-tracker-list className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {countryMous.map(m => {
                  const on = ((data as any).trackerSelection || {})[m.id] !== false;
                  const t = (lang === 'ar' ? m.title_ar || m.title_en : m.title_en || m.title_ar) || '—';
                  return (
                    <div key={m.id} className={`flex items-center gap-3 px-3 py-2.5 ${on ? '' : 'bg-slate-50 dark:bg-slate-800/40'}`}>
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => navigate(`/mous/${m.id}`)} className={`block truncate text-start text-sm font-semibold hover:underline ${on ? 'text-slate-800 dark:text-slate-100' : 'text-slate-400 line-through'}`}>{t}</button>
                        <div className="text-xs text-slate-500">{[m.status, m.signed_date, m.organization_name_en || m.organization_name_ar].filter(Boolean).join(' · ')}</div>
                      </div>
                      <Switch on={on} onClick={() => toggleTracker(m.id)} label={`${ui.showBlock}: ${t}`} />
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          <div>
          <h3 className="mb-1 text-[15px] font-bold text-[#0d2c4f] dark:text-white">{ui.otherAgreements}</h3>
          <p className="mb-3 text-xs text-slate-500">{ui.otherAgreementsHint}</p>
          <ListEditor ui={ui} items={data.bilateralAgreements} onChange={v => update('bilateralAgreements', v)} addLabel={ui.addAgreement} emptyText={ui.empty}
            make={() => ({ title: '', date: '', status: 'active' as const, summary: '', party: 'mohre' as const })}
            render={(it, set) => (
              <div className="space-y-3">
                <div className="grid gap-3 md:grid-cols-[1fr_170px]">
                  <div><label className={labelCls}>{R.colAgreement}</label><input dir={contentDir} className={inputCls} value={it.title} onChange={e => set({ title: e.target.value })} /></div>
                  <div><label className={labelCls}>{R.colDate}</label><input type="date" className={inputCls} value={it.date} onChange={e => set({ date: e.target.value })} /></div>
                </div>
                <div className="flex flex-wrap gap-6">
                  <div><label className={labelCls}>{ui.isMohre}</label><Segmented value={it.party || 'mohre'} onChange={v => set({ party: v })} options={[{ v: 'mohre', label: ui.mohreAgr }, { v: 'uae_gov', label: ui.govAgr }]} /></div>
                  <div><label className={labelCls}>{ui.status}</label><Segmented value={it.status === 'pending' ? 'pending' : 'active'} onChange={v => set({ status: v })} options={[{ v: 'active', label: ui.active }, { v: 'pending', label: R.pending }]} /></div>
                </div>
                <div><label className={labelCls}>{ui.summaryCol}</label><RichArea dir={contentDir} rows={3} value={it.summary} onChange={v => set({ summary: v })} /></div>
              </div>
            )} />
          </div>
          </div>
        );

      case 'delegations': {
        const uaeOn = (data as any).showUaeDelegation === true;
        const setUaeOn = (v: boolean) => { setData(prev => ({ ...prev, showUaeDelegation: v } as ReportData)); setDirty(true); };
        return (
          <div className="space-y-5">
            <div>
            <h3 className="mb-3 text-[15px] font-bold text-[#0d2c4f] dark:text-white">{R.partnerDelegation(data.country || '…')}</h3>
          {!frozen && <CountryFileSuggest country={data.country} reportId={reportId} mode="contacts" uiLang={uiLang} existing={data.delegations.partner.map(d => d.name)}
            onAdd={rows => update('delegations.partner', [...data.delegations.partner, ...rows])} />}
          <ListEditor ui={ui} items={data.delegations.partner} onChange={v => update('delegations.partner', v)} addLabel={ui.addMember} emptyText={ui.empty}
            make={() => ({ id: uuidv4(), name: '', title: '', imageUrl: '', bio: '', metBefore: false, metWhen: '', metShow: true })}
            render={(d, set) => (
              <div className="grid gap-4 md:grid-cols-[110px_1fr]">
                <label className="flex h-[136px] w-[110px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400 hover:border-[#24527f] dark:border-slate-600 dark:bg-slate-800">
                  {d.imageUrl ? <img src={d.imageUrl} className="h-full w-full object-cover" alt="" /> : <><UploadCloud size={20} /><span className="mt-1">{ui.photo}</span></>}
                  <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) readImage(f, u => set({ imageUrl: u })); }} />
                </label>
                <div className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div><label className={labelCls}>{ui.name}</label><input dir={contentDir} className={inputCls} value={d.name} onChange={e => set({ name: e.target.value })} /></div>
                    <div><label className={labelCls}>{ui.role}</label><input dir={contentDir} className={inputCls} value={d.title} onChange={e => set({ title: e.target.value })} /></div>
                  </div>
                  <div className="flex flex-wrap items-end gap-4">
                    <div><label className={labelCls}>{ui.metBefore}</label><Segmented value={!!d.metBefore} onChange={v => set({ metBefore: v })} options={[{ v: true, label: ui.yes }, { v: false, label: ui.no }]} /></div>
                    {!d.metBefore && (
                      <label className="flex cursor-pointer items-center gap-2.5 pb-1.5" title={ui.metShowHint}>
                        <button type="button" role="switch" aria-checked={d.metShow !== false} onClick={() => set({ metShow: d.metShow === false })}
                          className={`relative h-6 w-11 shrink-0 rounded-full transition ${d.metShow !== false ? 'bg-[#0d2c4f]' : 'bg-slate-300 dark:bg-slate-600'}`}>
                          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${d.metShow !== false ? 'start-[22px]' : 'start-0.5'}`} />
                        </button>
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{ui.metShow}</span>
                      </label>
                    )}
                    {d.metBefore && <div className="min-w-[220px] flex-1"><label className={labelCls}>{ui.metWhen}</label><input dir={contentDir} className={inputCls} value={d.metWhen || ''} placeholder={lang === 'ar' ? 'اجتماع اللجنة المشتركة، مارس 2026' : 'JCM, March 2026'} onChange={e => set({ metWhen: e.target.value })} /></div>}
                  </div>
                  <div><label className={labelCls}>{ui.bio}</label><RichArea dir={contentDir} rows={3} value={d.bio} onChange={v => set({ bio: v })} /></div>
                </div>
              </div>
            )} />
            </div>
            <div className={`rounded-xl border p-4 shadow-sm ${uaeOn ? 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/60' : 'border-dashed border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/30'}`}>
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-bold text-[#0d2c4f] dark:text-white">{ui.uaeSide}{!uaeOn && <span className="ms-2 rounded bg-slate-200 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:bg-slate-700 dark:text-slate-300">{ui.hiddenTag}</span>}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{ui.uaeSideHint}</p>
                </div>
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-500"><span className="hidden sm:inline">{ui.showBlock}</span><Switch on={uaeOn} onClick={() => setUaeOn(!uaeOn)} label={ui.uaeSide} /></span>
              </div>
              <ListEditor ui={ui} items={data.delegations.uae || []} onChange={v => { update('delegations.uae', v); if (!uaeOn && v.length > (data.delegations.uae || []).length) setUaeOn(true); }} addLabel={ui.addUaeMember} emptyText={ui.uaeEmpty}
                make={() => ({ id: uuidv4(), name: '', title: '', imageUrl: '', bio: '' })}
                render={(d, set) => (
                  <div className="grid gap-4 md:grid-cols-[110px_1fr]">
                    <label className="flex h-[136px] w-[110px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400 hover:border-[#24527f] dark:border-slate-600 dark:bg-slate-800">
                      {d.imageUrl ? <img src={d.imageUrl} className="h-full w-full object-cover" alt="" /> : <><UploadCloud size={20} /><span className="mt-1">{ui.photo}</span></>}
                      <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) readImage(f, u => set({ imageUrl: u })); }} />
                    </label>
                    <div className="space-y-3">
                      <div className="grid gap-3 md:grid-cols-2">
                        <div><label className={labelCls}>{ui.name}</label><input dir={contentDir} className={inputCls} value={d.name} onChange={e => set({ name: e.target.value })} /></div>
                        <div><label className={labelCls}>{ui.role}</label><input dir={contentDir} list="uae-roles" className={inputCls} value={d.title} placeholder={ui.uaeRolePh} onChange={e => set({ title: e.target.value })} /></div>
                      </div>
                      <div><label className={labelCls}>{ui.bio}</label><RichArea dir={contentDir} rows={2} value={d.bio} onChange={v => set({ bio: v })} /></div>
                    </div>
                  </div>
                )} />
              <datalist id="uae-roles">{ui.uaeRoles.map((r: string) => <option key={r} value={r} />)}</datalist>
            </div>
          </div>
        );
      }
    }
    return null;
  };

  if (loading) return <div className="flex h-96 items-center justify-center"><Loader2 className="animate-spin text-[#24527f]" /></div>;

  const previewReport: Report = buildReport(status);
  const sectionAi = current.id === 'profile' ? aiIn(profilePaths) : current.id === 'partner' ? aiIn(partnerPaths) : current.id === 'summary' ? aiIn(['executiveSummary', 'keyMessages']) : [];

  return (
    <BuilderCtx.Provider value={{ data, update, verify, aiSet, dir: contentDir, ui, hidden: hiddenSet, toggle: toggleSection }}>
    <div className="flex h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <datalist id="engagement-types">{ui.typeSuggestions.map(t => <option key={t} value={t} />)}</datalist>

      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <button onClick={() => navigate('/reports')} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
          <ArrowLeft size={16} className="rtl:rotate-180" />{ui.back}
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold text-[#0d2c4f] dark:text-white">{title || data.country || ui.untitled}</div>
          <div className="text-xs text-slate-500">
            {(data as any).frozen ? <span className="font-semibold text-sky-700 dark:text-sky-300">🔒 {ui.closedRound}</span> : status === 'completed' ? <span className="font-semibold text-emerald-600">● {ui.completed}</span> : <span>● {ui.draft}</span>}
            {' · '}{saving === 'saving' ? ui.saving : saving === 'saved' ? ui.saved : dirty ? <span className="font-semibold text-amber-700">{ui.unsaved}</span> : ''}
          </div>
        </div>
        {(roundNo > 1 || frozen) && <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">{ui.roundN(roundNo)}</span>}
        {(data as any).confidential && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700 dark:bg-red-900/40 dark:text-red-200"><ShieldOff size={12} />{ui.confidentialTag}</span>}
        {aiSet.size > 0 && <span className="hidden items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 md:inline-flex dark:bg-amber-900/40 dark:text-amber-200"><Sparkles size={12} />{ui.aiPending(aiSet.size)}</span>}
        <button onClick={() => setShowPreview(p => !p)} className="hidden items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 lg:inline-flex dark:border-slate-600 dark:text-slate-200">
          {showPreview ? <EyeOff size={15} /> : <Eye size={15} />}{showPreview ? ui.hidePreview : ui.preview}
        </button>
        {!frozen && <button onClick={() => save().catch(() => {})} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200"><Save size={15} />{ui.save}</button>}
        <button data-assistant-top onClick={() => window.dispatchEvent(new Event('irv2-open-assistant'))} className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9c49a] bg-[#fbf6ec] px-3 py-1.5 text-sm font-semibold text-[#5c4a22] hover:bg-[#f6ecd6]"><Sparkles size={15} className="text-[#a3803f]" />{ui.assistant}</button>
        <button data-history onClick={openHistory} title={ui.historyHint} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200"><HistoryIcon size={15} />{ui.history}</button>
        <button onClick={openPdf} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200"><FileDown size={15} />{ui.pdf}</button>
        {!frozen && (
          <div className="relative">
            <button data-more onClick={() => setMoreOpen(o => !o)} aria-label={ui.more} title={ui.more} aria-expanded={moreOpen} className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200"><MoreHorizontal size={16} /></button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMoreOpen(false)} />
                <div className="absolute end-0 top-10 z-40 w-64 rounded-xl border border-slate-200 bg-white p-1.5 text-sm shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <button data-next-round onClick={() => { setMoreOpen(false); openNextRound(); }} disabled={!data.country.trim()} className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-start hover:bg-slate-50 disabled:opacity-40 dark:hover:bg-slate-800">
                    <GitBranchPlus size={16} className="mt-0.5 shrink-0 text-[#24527f]" /><span><span className="block font-semibold text-slate-800 dark:text-slate-100">{ui.nextRound}</span><span className="block text-xs text-slate-500">{ui.nextRoundHint}</span></span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {!frozen && <button onClick={() => complete()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2c4f] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#24527f]"><CheckCircle2 size={15} />{ui.complete}</button>}
      </header>

      {frozen && (
        <div data-frozen className="flex flex-wrap items-center gap-3 border-b border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900 dark:border-sky-800 dark:bg-sky-900/30 dark:text-sky-100">
          <Lock size={16} className="shrink-0" />
          <span className="min-w-0 flex-1">{ui.frozenNote(roundNo, (data as any).frozenAt ? new Date((data as any).frozenAt).toLocaleDateString() : '', (data as any).frozenBy || '')}</span>
          {(data as any).nextRoundId && <button onClick={() => navigate(`/wizard/${(data as any).nextRoundId}`)} className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800">{ui.goNextRound}</button>}
          {user?.role === 'admin' && <button onClick={reopenRound} className="text-xs font-semibold text-sky-800 underline dark:text-sky-200">{ui.reopen}</button>}
        </div>
      )}

      {historyOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setHistoryOpen(false)}>
          <div data-history-panel className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl dark:bg-slate-900" onClick={e => e.stopPropagation()}>
            <div className="flex items-start gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <HistoryIcon size={18} className="mt-0.5 text-[#24527f]" />
              <div className="min-w-0 flex-1"><div className="font-bold text-[#0d2c4f] dark:text-white">{ui.history}</div><p className="text-xs text-slate-500">{ui.historyLede}</p></div>
              <button onClick={() => setHistoryOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18} /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {versions === null ? <div className="flex items-center gap-2 p-3 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" />…</div>
                : versions.length === 0 ? <p className="p-3 text-sm text-slate-500">{ui.historyEmpty}</p>
                : versions.map(v => (
                  <div key={v.id} data-version className="mb-1.5 flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${(VERSION_KIND[v.kind] || VERSION_KIND.save).cls}`}>{kindLabel(v.kind, uiLang)}</span>
                        <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{new Date(v.at).toLocaleString(uiLang === 'ar' ? 'ar-AE' : 'en-GB')}</span>
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">{v.userName || '—'} · {v.title}</div>
                    </div>
                    <button onClick={() => window.open(`#/version/${v.id}?lang=${lang}`, '_blank')} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200">{ui.view}</button>
                    {!frozen && <button data-restore onClick={async () => {
                      if (dirty && !window.confirm(ui.restoreUnsaved)) return;
                      if (!window.confirm(ui.restoreConfirm)) return;
                      try { await MockService.restoreVersion(v.id); const r = await MockService.getReportById(reportId); if (r) { setData(normalise(r.data)); setTitle(r.title); setStatus(r.status); setDirty(false); } setHistoryOpen(false); }
                      catch (e: any) { setError(e.message || String(e)); }
                    }} className="rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-200">{ui.restore}</button>}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {roundOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div data-round-modal className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-700">
              <h2 className="text-lg font-bold text-[#0d2c4f] dark:text-white">{ui.nextRoundTitle(roundNo + 1)}</h2>
              <p className="mt-1 text-sm text-slate-500">{ui.nextRoundLede(roundNo)}</p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{ui.roundPointsQ}</div>
              {data.pointsOfDiscussion.length === 0 && <p className="text-sm text-slate-500">{ui.roundNoPoints}</p>}
              <div className="space-y-2">
                {data.pointsOfDiscussion.map((p, i) => (
                  <div key={p.id || i} data-round-point={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
                    <span className="min-w-[180px] flex-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{p.title || `#${i + 1}`}</span>
                    <Segmented value={roundChoice[i] || 'carry'} onChange={v => setRoundChoice(c => c.map((x, j) => (j === i ? v as any : x)))}
                      options={[{ v: 'done', label: ui.outDone }, { v: 'carry', label: ui.outCarry }, { v: 'dropped', label: ui.outDrop }]} />
                  </div>
                ))}
              </div>
              <label className="mt-4 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input type="checkbox" checked={keepUpdates} onChange={e => setKeepUpdates(e.target.checked)} className="accent-[#0d2c4f]" />{ui.keepUpdates}
              </label>
              <ul className="mt-4 list-disc space-y-1 ps-5 text-xs text-slate-500">
                {ui.roundWhat.map((t: string) => <li key={t}>{t}</li>)}
              </ul>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-700">
              <button onClick={() => setRoundOpen(false)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">{ui.cancel}</button>
              <button data-round-confirm onClick={startNextRound} disabled={busy === 'round'} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2c4f] px-4 py-1.5 text-sm font-bold text-white hover:bg-[#24527f] disabled:opacity-50">{busy === 'round' ? <Loader2 size={15} className="animate-spin" /> : <GitBranchPlus size={15} />}{ui.nextRoundGo(roundNo + 1)}</button>
            </div>
          </div>
        </div>
      )}

      {(error || confirmComplete || overflow.length > 0) && (
        <div className="space-y-1 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
          {error && <div className="flex items-center gap-2 text-sm text-red-700"><AlertTriangle size={15} />{error}<button className="ms-auto text-slate-400" onClick={() => setError(null)}><X size={14} /></button></div>}
          {confirmComplete && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-amber-800"><AlertTriangle size={15} />{ui.completeWarn(aiSet.size)}
              <button onClick={() => complete(true)} className="rounded-md bg-amber-500 px-2.5 py-1 text-xs font-bold text-white">{ui.completeAnyway}</button>
              <button onClick={() => setConfirmComplete(false)} className="text-xs font-semibold text-slate-500">{ui.cancel}</button>
            </div>
          )}
          {overflow.length > 0 && <div className="flex items-center gap-2 text-sm text-red-700"><AlertTriangle size={15} />{ui.overflow(overflow)}</div>}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Section nav */}
        <nav data-builder-nav className="hidden w-64 shrink-0 overflow-y-auto border-e border-slate-200 bg-white p-3 md:block dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 px-2.5 pb-3 pt-1">
            <span className="text-[11px] font-semibold uppercase tracking-[.12em] text-slate-500">{ui.sectionsLbl}</span>
            <span data-ready className="ms-auto text-xs font-semibold text-emerald-700">{ui.ready(SECTIONS.filter(x => secState(x) === 'done').length, SECTIONS.filter(x => !hiddenSet.has(x.id)).length)}</span>
          </div>
          {SECTIONS.map((s, i) => {
            const st = secState(s);
            const active = section === s.id;
            return (
            <button key={s.id} onClick={() => setSection(s.id)} data-sec-state={st}
              className={`relative mb-0.5 flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-start transition ${active ? 'bg-[#eef2f7] text-[#0d2c4f] dark:bg-slate-800 dark:text-white' : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
              {active && <span className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-[#0d2c4f]" aria-hidden="true" />}
              <StateDot st={st} />
              <span className={`min-w-0 flex-1 ${st === 'hidden' && !active ? 'opacity-75' : ''}`}>
                <span className={`block truncate text-[13px] font-semibold ${st === 'hidden' ? 'line-through decoration-1' : ''}`}>{s.page ? `${s.page}. ` : ''}{s.title}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                  {st === 'hidden' ? <b className="font-semibold">{ui.hiddenTag}</b> : <>{ui.src[s.source]}{s.done && <> · {s.done}</>}</>}
                </span>
              </span>
              {!!s.ai && <span className="mt-0.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-amber-950" title={ui.aiPending(s.ai)}>{s.ai}</span>}
            </button>
          ); })}
        </nav>

        {/* Form */}
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-5 md:px-6">
            <select className={`${inputCls} mb-4 md:hidden`} value={section} onChange={e => setSection(e.target.value as SecId)}>
              {SECTIONS.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="mb-1 flex items-center gap-2"><SrcChip kind={current.source} label={ui.src[current.source]} />{current.page && <span className="text-xs text-slate-400">{ui.pageN(current.page)}</span>}</div>
                <h1 className="text-xl font-bold text-[#0d2c4f] dark:text-white">{current.title}</h1>
                <p className="mt-1 max-w-xl text-sm text-slate-500">{current.id === 'setup' ? ui.setupLede : ui.srcHint[current.source]}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
              {current.id !== 'setup' && (
                <label className="flex cursor-pointer items-center gap-2.5">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{ui.include}</span>
                  <button data-section-toggle type="button" role="switch" aria-checked={!hiddenSet.has(current.id)} onClick={() => toggleSection(current.id)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${!hiddenSet.has(current.id) ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${!hiddenSet.has(current.id) ? 'start-[22px]' : 'start-0.5'}`} />
                  </button>
                </label>
              )}
              {(current.id === 'profile' || current.id === 'partner') && !hiddenSet.has(current.id) && (
                <div className="flex flex-col items-end gap-1.5">
                  <button data-ai-fetch type="button" disabled={!!busy || !!aiBlocked} title={aiBlocked ? ui.aiBlocked[aiBlocked] : undefined} onClick={() => runFetch(current.id as 'profile' | 'partner')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-600 disabled:opacity-60">
                    {busy === current.id ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                    {busy === current.id ? ui.fetching : (current.done.startsWith('0/') ? ui.fetchAI : ui.refetchAI)}
                  </button>
                  {sectionAi.length > 0 && <button type="button" onClick={() => verify(sectionAi)} className="text-xs font-semibold text-amber-700 hover:underline">{ui.verifyAll} ({sectionAi.length})</button>}
                  {(() => { const ws = (data as any).webSources?.[current.id]; return ws?.sources?.length ? (
                    <div data-web-sources className="max-w-[280px] text-end text-[11px] leading-snug text-slate-500">
                      {ui.webSources}: {ws.sources.map((s: WebSource, i: number) => <React.Fragment key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer" className="text-[#24527f] hover:underline">{s.publisher === 'Wikipedia' ? s.title.replace('Wikipedia — ', 'Wikipedia: ') : s.publisher}</a></React.Fragment>)}
                    </div>) : null; })()}
                </div>
              )}
              </div>
            </div>
            {current.id !== 'setup' && hiddenSet.has(current.id) && <div className="mb-4 flex items-start gap-2 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2.5 text-sm text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"><EyeOff size={16} className="mt-0.5 shrink-0" />{ui.hiddenNote}</div>}
            {current.source === 'ai' && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">{ui.aiKeepNote}</p>}

            <fieldset disabled={frozen} className="m-0 min-w-0 border-0 p-0">
            {renderSection()}
            </fieldset>

            <div className="mt-6 flex justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
              <button disabled={currentIdx === 0} onClick={() => setSection(SECTIONS[currentIdx - 1].id)} className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"><ChevronLeft size={16} className="rtl:rotate-180" />{SECTIONS[currentIdx - 1]?.title || ''}</button>
              <button disabled={currentIdx === SECTIONS.length - 1} onClick={() => setSection(SECTIONS[currentIdx + 1].id)} className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold text-[#24527f] hover:bg-slate-100 disabled:opacity-30 dark:text-sky-300 dark:hover:bg-slate-800">{SECTIONS[currentIdx + 1]?.title || ''}<ChevronRight size={16} className="rtl:rotate-180" /></button>
            </div>
          </div>
        </main>

        {/* Live preview */}
        {showPreview && (
          <aside ref={previewBox} className="hidden w-[44%] max-w-[720px] shrink-0 overflow-y-auto border-s border-slate-200 bg-slate-200/70 p-4 lg:block dark:border-slate-800 dark:bg-slate-900">
            <div style={{ height: innerH * scale, position: 'relative' }}>
              <div ref={previewInner} style={{ width: 794, transform: `scale(${scale})`, transformOrigin: uiLang === 'ar' ? 'top right' : 'top left', position: 'absolute', top: 0, [uiLang === 'ar' ? 'right' : 'left']: 0 }}>
                <ReportDocument report={previewReport} lang={lang} onOverflow={p => setOverflow(prev => (prev.join() === p.join() ? prev : p))} />
              </div>
            </div>
          </aside>
        )}
      </div>
      {!loading && <ReportAssistant blocked={aiBlocked ? ui.aiBlocked[aiBlocked] : ''} initialOpen={params.get('assistant') === '1'} trackerMous={countryMous} userName={user?.fullName || ''} data={data} setData={setData} onChanged={() => setDirty(true)} uiLang={uiLang} contentLang={lang} apiKey={user?.apiKey || ''} />}
    </div>
    </BuilderCtx.Provider>
  );
}
