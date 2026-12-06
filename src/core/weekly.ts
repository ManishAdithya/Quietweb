/**
 * Weekly usage counts. QuietWeb sends one small report a week (unless the person switches it off):
 * a random install ID, how many trackers were blocked, on how many websites, and the five tracking
 * companies seen most often. Never website names, URLs, history or anything personal.
 * Shared by the extension (building the report) and the server (checking it).
 */

export const REPORT_URL = 'https://quietweb.vercel.app/api/report';

export interface CompanyCount {
  name: string;
  count: number;
}

/** Running totals for one week, kept in chrome.storage.local on the person's computer. */
export interface WeekTally {
  week: string; // Monday of the week, YYYY-MM-DD (UTC)
  blocked: number;
  pages: number;
  /** Short one-way hashes of sites, only to count distinct sites. Cleared every week. */
  siteHashes: string[];
  companies: Record<string, number>;
}

export interface WeeklyReport {
  id: string;
  week: string;
  blocked: number;
  sites: number;
  pages: number;
  top: CompanyCount[];
  version: string;
}

const DAY = 86_400_000;

/** Monday (UTC) of the week containing `t`, as YYYY-MM-DD. */
export function weekStart(t: number): string {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day * DAY).toISOString().slice(0, 10);
}

export function emptyTally(week: string): WeekTally {
  return { week, blocked: 0, pages: 0, siteHashes: [], companies: {} };
}

/** Small non-reversible hash used only to tell sites apart within one week. */
export function siteHash(site: string): string {
  let h = 2166136261;
  for (let i = 0; i < site.length; i++) h = Math.imul(h ^ site.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Adds one finished page visit to the tally. */
export function addPage(t: WeekTally, site: string, blocked: number, companies: string[]): WeekTally {
  const hash = siteHash(site);
  const siteHashes = t.siteHashes.includes(hash) || t.siteHashes.length >= 5000 ? t.siteHashes : [...t.siteHashes, hash];
  const c = { ...t.companies };
  for (const name of new Set(companies)) {
    const n = cleanName(name);
    if (n) c[n] = (c[n] ?? 0) + 1;
  }
  return { ...t, blocked: t.blocked + Math.max(0, blocked), pages: t.pages + 1, siteHashes, companies: c };
}

export function topCompanies(companies: Record<string, number>, n = 5): CompanyCount[] {
  return Object.entries(companies)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([name, count]) => ({ name, count }));
}

export function buildReport(id: string, t: WeekTally, version: string): WeeklyReport {
  return { id, week: t.week, blocked: t.blocked, sites: t.siteHashes.length, pages: t.pages, top: topCompanies(t.companies), version };
}

function cleanName(s: string): string | null {
  const n = s.trim().slice(0, 60);
  return /^[\p{L}\p{N} .,&'()+-]{1,60}$/u.test(n) ? n : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX = 10_000_000;
const okCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX;

/** Server-side check. Returns a clean report, or null if anything looks wrong. */
export function parseReport(raw: unknown, now = Date.now()): WeeklyReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !UUID.test(r.id)) return null;
  if (typeof r.week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.week) || weekStart(Date.parse(r.week)) !== r.week) return null;
  const age = now - Date.parse(r.week);
  if (age < -DAY || age > 35 * DAY) return null;
  if (!okCount(r.blocked) || !okCount(r.sites) || !okCount(r.pages) || r.sites > r.pages + 1) return null;
  if (typeof r.version !== 'string' || !/^[0-9][0-9a-z.+-]{0,19}$/i.test(r.version)) return null;
  if (!Array.isArray(r.top) || r.top.length > 5) return null;
  const top: CompanyCount[] = [];
  for (const c of r.top as unknown[]) {
    if (!c || typeof c !== 'object') return null;
    const { name, count } = c as Record<string, unknown>;
    const n = typeof name === 'string' ? cleanName(name) : null;
    if (!n || !okCount(count)) return null;
    top.push({ name: n, count });
  }
  return { id: r.id, week: r.week, blocked: r.blocked, sites: r.sites, pages: r.pages, top, version: r.version };
}
