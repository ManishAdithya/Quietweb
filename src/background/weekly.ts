import { REPORT_URL, addPage, buildReport, emptyTally, weekStart, type WeekTally } from '../core/weekly';
import type { TabSession } from '../core/types';

/**
 * Weekly counts: a running tally on this computer, and (if the person allows it, which is the
 * default) one small report a day to the QuietWeb website so the owner can see how many people
 * use it. The report holds a random install ID, totals and the top five tracking companies;
 * never website names or browsing history.
 */

const TALLY = 'weeklyTally';
const PREV = 'weeklyTallyPrev';
const ID = 'installId';

let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const p = queue.then(fn, fn);
  queue = p.catch(() => undefined);
  return p;
};

function isTally(v: unknown): v is WeekTally {
  return !!v && typeof v === 'object' && typeof (v as WeekTally).week === 'string' && Array.isArray((v as WeekTally).siteHashes);
}

/** Loads this week's tally, moving last week's aside when a new week starts. */
async function current(now = Date.now()): Promise<WeekTally> {
  const got = await chrome.storage.local.get([TALLY]);
  const t = got[TALLY];
  const week = weekStart(now);
  if (!isTally(t)) return emptyTally(week);
  if (t.week !== week) {
    await chrome.storage.local.set({ [PREV]: t, [TALLY]: emptyTally(week) });
    return emptyTally(week);
  }
  return t;
}

/** Called when a page visit ends (navigating away or closing the tab). */
export function recordWeeklyPage(s: TabSession): void {
  if (s.synthetic || s.status !== 'monitoring' || !s.site) return;
  const companies = Object.values(s.domains)
    .filter((d) => d.tracker && d.thirdParty)
    .map((d) => d.entity ?? d.site);
  void serial(async () => {
    const t = await current();
    await chrome.storage.local.set({ [TALLY]: addPage(t, s.site, s.counters.blocked, companies) });
  }).catch(() => undefined);
}

/** This week's totals for the dashboard. */
export function weeklySummary(): Promise<{ week: string; blocked: number; sites: number; pages: number }> {
  return serial(async () => {
    const t = await current();
    return { week: t.week, blocked: t.blocked, sites: t.siteHashes.length, pages: t.pages };
  });
}

async function installId(): Promise<string> {
  const got = await chrome.storage.local.get([ID]);
  if (typeof got[ID] === 'string') return got[ID] as string;
  const id = crypto.randomUUID();
  await chrome.storage.local.set({ [ID]: id });
  return id;
}

async function post(body: unknown): Promise<boolean> {
  try {
    // text/plain keeps this a "simple" request (no CORS preflight); credentials are never sent
    const r = await fetch(REPORT_URL, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' }, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    return r.ok;
  } catch {
    return false;
  }
}

/** Sends this week's (and, once, last week's final) counts. Does nothing when sharing is off. */
export function sendWeeklyReport(enabled: boolean): Promise<void> {
  return serial(async () => {
    if (!enabled) return;
    const version = chrome.runtime.getManifest().version;
    const id = await installId();
    const t = await current();
    const prev = (await chrome.storage.local.get([PREV]))[PREV];
    if (isTally(prev) && (await post(buildReport(id, prev, version)))) await chrome.storage.local.remove(PREV);
    await post(buildReport(id, t, version));
  });
}
