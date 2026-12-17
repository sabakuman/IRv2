/*
 * Web lookups — one way only.
 *
 * The server reads public data so Compass can answer with current, sourced figures.
 * What leaves the server: plain GET requests to a fixed list of public sources, carrying only
 * the country name (or its ISO code) and fixed indicator codes / fixed search phrases.
 * Nothing from a report, a note, a user or the database is ever put in these requests.
 * Every request is logged (time, who triggered it, source, path) and admins can switch lookups off.
 */
import crypto from 'crypto';
import { sessionUser, isAdminRequest } from './auth.js';

const ALLOWED = new Set(['restcountries.com', 'api.worldbank.org', 'en.wikipedia.org', 'ar.wikipedia.org']);
const TIMEOUT_MS = 9000;

const all = (db, sql, p = []) => new Promise((ok, no) => db.all(sql, p, (e, r) => (e ? no(e) : ok(r))));
const get = (db, sql, p = []) => new Promise((ok, no) => db.get(sql, p, (e, r) => (e ? no(e) : ok(r))));
const run = (db, sql, p = []) => new Promise((ok, no) => db.run(sql, p, function (e) { e ? no(e) : ok(this); }));

export function initWebResearch(db) {
  db.run(`CREATE TABLE IF NOT EXISTS web_log (id TEXT PRIMARY KEY, at TEXT, userName TEXT, host TEXT, path TEXT, status INTEGER, ms INTEGER)`);
}

export async function webEnabled(db) {
  const r = await get(db, "SELECT value FROM app_settings WHERE key = 'webEnabled'").catch(() => null);
  try { return r ? JSON.parse(r.value) !== false : true; } catch { return true; }
}

/* Only a country/place name may go out: letters, spaces, hyphen, apostrophe, dot, comma, brackets. */
const cleanCountry = (s) => {
  const t = String(s || '').replace(/[^\p{L}\p{M} .'()-]/gu, ' ').replace(/\s+/g, ' ').trim();
  // a country name is short: anything longer than 6 words is not sent at all
  return t && t.split(' ').length <= 6 && t.length <= 60 ? t : '';
};

async function getJSON(db, url, who) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !ALLOWED.has(u.hostname)) throw new Error(`Blocked host ${u.hostname}`);
  const ctl = new AbortController();
  const t0 = Date.now();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let status = 0;
  try {
    // Tests only: IRV2_WEB_FAKE points every allowed host at a local stand-in (never set in production)
    const target = process.env.IRV2_WEB_FAKE ? `${process.env.IRV2_WEB_FAKE}/${u.hostname}${u.pathname}${u.search}` : u;
    const r = await fetch(target, { method: 'GET', signal: ctl.signal, headers: { accept: 'application/json', 'user-agent': 'MOHRE-IR-Reports/1.0 (internal; one-way public data lookup)' } });
    status = r.status;
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
  finally {
    clearTimeout(timer);
    run(db, 'INSERT INTO web_log (id, at, userName, host, path, status, ms) VALUES (?,?,?,?,?,?,?)',
      [crypto.randomBytes(6).toString('hex'), new Date().toISOString(), who || '', u.hostname, (u.pathname + u.search).slice(0, 300), status, Date.now() - t0]).catch(() => {});
  }
}

/* World Bank indicators: code -> label (most recent non-empty value) */
const WB = {
  profile: {
    'SP.POP.TOTL': 'Population', 'NY.GDP.MKTP.CD': 'GDP (current US$)', 'FP.CPI.TOTL.ZG': 'Inflation, consumer prices (annual %)',
    'SL.UEM.TOTL.ZS': 'Unemployment (% of labour force, ILO estimate)', 'SE.ADT.LITR.ZS': 'Adult literacy rate (%)',
    'SE.PRM.NENR': 'Primary school net enrolment (%)', 'SE.TER.ENRR': 'Tertiary school gross enrolment (%)',
    'VC.IHR.PSRC.P5': 'Intentional homicides (per 100,000 people)', 'BX.TRF.PWKR.CD.DT': 'Personal remittances received, all countries (current US$)',
  },
  labour: {
    'SL.TLF.TOTL.IN': 'Labour force, total', 'SL.TLF.CACT.MA.ZS': 'Labour force participation, male (%)', 'SL.TLF.CACT.FE.ZS': 'Labour force participation, female (%)',
    'SL.UEM.TOTL.ZS': 'Unemployment (% of labour force, ILO estimate)', 'SL.AGR.EMPL.ZS': 'Employment in agriculture (% of employment)',
    'SL.IND.EMPL.ZS': 'Employment in industry (% of employment)', 'SL.SRV.EMPL.ZS': 'Employment in services (% of employment)',
    'SM.POP.TOTL': 'International migrant stock (people living in the country)',
  },
};
/* Fixed Wikipedia searches: only {c} (the country name) varies */
const WIKI = {
  profile: ['{c}', 'Politics of {c}', 'Ministry of Labour {c}'],
  labour: ['Labour in {c}', 'Minimum wage {c}', '{c} diaspora migrant workers'],
};

/** Gather public data about a country. topic: 'profile' | 'labour' | 'all' */
export async function research(db, countryRaw, topic, who) {
  const country = cleanCountry(countryRaw);
  if (!country) return { context: '', sources: [] };
  const topics = topic === 'all' ? ['profile', 'labour'] : [topic === 'labour' ? 'labour' : 'profile'];
  const sources = [];
  const lines = [];

  // 1) REST Countries: official name, capital, languages, currency, ISO code
  const rc = await getJSON(db, `https://restcountries.com/v3.1/name/${encodeURIComponent(country)}?fields=name,cca3,capital,languages,currencies,population`, who);
  const c = Array.isArray(rc) ? (rc.find(x => x.name?.common?.toLowerCase() === country.toLowerCase() || x.name?.official?.toLowerCase() === country.toLowerCase()) || rc[0]) : null;
  const iso3 = c?.cca3;
  if (c) {
    const cur = Object.entries(c.currencies || {}).map(([k, v]) => `${v.name} (${k})`).join(', ');
    lines.push(`[REST Countries] Official name: ${c.name?.official}; capital: ${(c.capital || []).join(', ')}; languages: ${Object.values(c.languages || {}).join(', ')}; currency: ${cur}`);
    sources.push({ title: 'REST Countries', url: `https://restcountries.com/v3.1/alpha/${iso3}`, publisher: 'REST Countries' });
  }

  // 2) World Bank open data
  if (iso3) {
    const codes = Object.assign({}, ...topics.map(t => WB[t]));
    const results = await Promise.all(Object.entries(codes).map(async ([code, label]) => {
      const j = await getJSON(db, `https://api.worldbank.org/v2/country/${iso3}/indicator/${code}?format=json&mrnev=1`, who);
      const row = Array.isArray(j) && Array.isArray(j[1]) ? j[1][0] : null;
      return row && row.value !== null ? { code, label, value: row.value, year: row.date } : null;
    }));
    const got = results.filter(Boolean);
    if (got.length) {
      got.forEach(r => lines.push(`[World Bank ${r.year}] ${r.label}: ${typeof r.value === 'number' ? (Math.abs(r.value) >= 1000 ? Math.round(r.value).toLocaleString('en-US') : Math.round(r.value * 100) / 100) : r.value}`));
      sources.push({ title: 'World Bank Open Data', url: `https://data.worldbank.org/country/${iso3}`, publisher: 'World Bank' });
    }
  }

  // 3) Wikipedia: fixed searches, intro text of the best match
  const phrases = [...new Set(topics.flatMap(t => WIKI[t]))].map(p => p.replace('{c}', c?.name?.common || country));
  const pages = await Promise.all(phrases.map(async q => {
    const s = await getJSON(db, `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&srsearch=${encodeURIComponent(q)}`, who);
    const title = s?.query?.search?.[0]?.title;
    if (!title) return null;
    const e = await getJSON(db, `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`, who);
    const page = e?.query?.pages ? Object.values(e.query.pages)[0] : null;
    const text = String(page?.extract || '').replace(/\s+/g, ' ').trim();
    return text ? { title, text: text.slice(0, 1800) } : null;
  }));
  const seen = new Set();
  pages.filter(Boolean).forEach(p => {
    if (seen.has(p.title)) return; seen.add(p.title);
    lines.push(`[Wikipedia: ${p.title}] ${p.text}`);
    sources.push({ title: `Wikipedia — ${p.title}`, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`, publisher: 'Wikipedia' });
  });

  const context = lines.length
    ? `PUBLIC WEB DATA fetched just now for ${c?.name?.common || country} (one-way lookup; prefer these figures over memory, keep their year in mind; if a field is not covered here, use your knowledge only if confident):\n${lines.join('\n')}`
    : '';
  return { context, sources };
}

export function createWebRoutes(app, db) {
  app.get('/api/web/settings', async (_req, res) => res.json({ webEnabled: await webEnabled(db) }));
  app.put('/api/web/settings', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can change this.' });
    if (typeof req.body?.webEnabled === 'boolean') await run(db, 'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', ['webEnabled', JSON.stringify(req.body.webEnabled)]);
    res.json({ webEnabled: await webEnabled(db) });
  });
  app.get('/api/web/log', async (req, res) => {
    if (!(await isAdminRequest(db, req))) return res.status(403).json({ error: 'Only administrators can see the web lookup log.' });
    res.json(await all(db, 'SELECT * FROM web_log ORDER BY at DESC LIMIT 200'));
  });
  // Preview what a lookup returns (logged-in users) — shows exactly which public sources were read
  app.get('/api/web/research', async (req, res) => {
    const u = await sessionUser(db, req);
    if (!u) return res.status(401).json({ error: 'Please log in again.' });
    if (!(await webEnabled(db))) return res.status(403).json({ error: 'Web lookups are turned off by an administrator.', code: 'web_off' });
    res.json(await research(db, req.query.country, String(req.query.topic || 'profile'), u.fullName));
  });
}
