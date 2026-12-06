/**
 * Plain-language view of a page, for people with no security background.
 * Pure functions only: the popup's Simple view renders whatever these return.
 */
import { CATEGORY_ORDER } from './categories';
import type { Category, DomainStat } from './types';

/** One outside company the page contacted (its domains grouped together). */
export interface CompanyStat {
  name: string;
  hosts: string[];
  category: Category;
  tracker: boolean;
  requests: number;
  blocked: number;
  synthetic?: boolean;
}

export type CompanyStatus = 'stopped' | 'through' | 'helper';

/** What each kind of company wanted, in everyday words. */
export const PLAIN_PURPOSE: Record<Category, string> = {
  advertising: 'Wanted to follow you around the web to show you ads.',
  analytics: 'Wanted to record what you do on this page.',
  social: 'A social media button. It can tell that network you were here, even if you never click it.',
  fingerprinting: 'Tried to recognise your computer without using cookies.',
  cryptomining: 'Wanted to use your computer to make money for itself.',
  cdn: 'Delivers pictures and files for the site. Normal and harmless.',
  payment: 'Handles payments. Needed for paying on this site.',
  auth: 'Handles signing in. Needed to log in.',
  api: 'A helper service the page uses to work.',
  content: 'Shows embedded videos or documents.',
  first_party: 'The website itself.',
  unknown: "Not on any list, so QuietWeb can't say what it does. Unknown doesn't mean harmful.",
};

/** Group a session's outside domains into companies. The website's own domains are left out. */
export function groupCompanies(domains: DomainStat[]): CompanyStat[] {
  const rank = (c: Category) => CATEGORY_ORDER.indexOf(c);
  const by = new Map<string, CompanyStat>();
  for (const d of domains) {
    if (!d.thirdParty || d.sameEntity) continue;
    const name = d.entity ?? d.site;
    const c = by.get(name);
    if (!c) {
      by.set(name, { name, hosts: [d.host], category: d.category, tracker: d.tracker, requests: d.requests, blocked: d.blocked, synthetic: d.synthetic });
      continue;
    }
    c.hosts.push(d.host);
    c.requests += d.requests;
    c.blocked += d.blocked;
    c.synthetic ||= d.synthetic;
    // a company counts as a tracker if any of its domains is one; show its most serious category
    if ((d.tracker && !c.tracker) || (d.tracker === c.tracker && rank(d.category) < rank(c.category))) c.category = d.category;
    c.tracker ||= d.tracker;
  }
  const order: Record<CompanyStatus, number> = { through: 0, stopped: 1, helper: 2 };
  return [...by.values()].sort((a, b) => order[companyStatus(a)] - order[companyStatus(b)] || rank(a.category) - rank(b.category) || b.requests - a.requests);
}

/** A tracker is "stopped" only when every one of its requests was confirmed blocked. */
export function companyStatus(c: Pick<CompanyStat, 'tracker' | 'requests' | 'blocked'>): CompanyStatus {
  if (!c.tracker) return 'helper';
  return c.requests > 0 && c.blocked >= c.requests ? 'stopped' : 'through';
}

export interface Verdict {
  tone: 'good' | 'warn' | 'bad' | 'calm';
  title: string;
  body: string;
}

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

/** The one-sentence answer to "am I safe on this page?". */
export function plainVerdict(companies: Pick<CompanyStat, 'tracker' | 'requests' | 'blocked'>[], protectedHere: boolean): Verdict {
  const stopped = companies.filter((c) => companyStatus(c) === 'stopped').length;
  const through = companies.filter((c) => companyStatus(c) === 'through').length;
  if (!stopped && !through) return { tone: 'calm', title: 'Nothing is following you here.', body: "This page hasn't contacted any known tracking companies." };
  if (!protectedHere)
    return {
      tone: 'bad',
      title: 'Protection is off on this site.',
      body: `${n(through + stopped, 'tracking company is', 'tracking companies are')} on this page. Turn protection on to stop them following you.`,
    };
  if (!through) return { tone: 'good', title: "You're protected.", body: `QuietWeb stopped ${n(stopped, 'company', 'companies')} from following you on this page.` };
  return {
    tone: 'warn',
    title: stopped ? 'Mostly protected.' : 'Some tracking got through.',
    body: `${stopped ? `QuietWeb stopped ${n(stopped, 'company', 'companies')}. ` : ''}${n(through, 'company', 'companies')} can still see you here. You can block ${through === 1 ? 'it' : 'them'} below.`,
  };
}
