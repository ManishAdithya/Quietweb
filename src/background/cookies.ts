import { getClassifier } from '../core/classifier';
import { classifyCookie, cookieKey, summarizeCookies, type RawCookie } from '../core/cookies';
import type { CookieInfo, TabSession } from '../core/types';

/**
 * Cookie intelligence. Cookie values are dropped at the API boundary: `toRaw` copies
 * metadata fields explicitly and never touches `value`.
 */

function toRaw(c: chrome.cookies.Cookie): RawCookie {
  const pk = (c as chrome.cookies.Cookie & { partitionKey?: { topLevelSite?: string; hasCrossSiteAncestor?: boolean } }).partitionKey;
  return {
    name: c.name,
    domain: c.domain,
    path: c.path,
    hostOnly: c.hostOnly,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    session: c.session,
    expirationDate: c.expirationDate,
    storeId: c.storeId,
    partitionKey: pk?.topLevelSite ? { topLevelSite: pk.topLevelSite } : undefined,
  };
}

const MAX_THIRD_PARTY_SITES = 80;

export async function collectCookies(session: TabSession): Promise<{ list: CookieInfo[]; errors: string[] }> {
  const errors: string[] = [];
  if (session.status !== 'monitoring' || !session.host || !/^https?$/.test(session.scheme)) return { list: [], errors: ['Cookies are only analysed for http(s) pages.'] };
  const raws: RawCookie[] = [];
  const pageUrl = `${session.scheme}://${session.host}/`;
  const tryGet = async (details: chrome.cookies.GetAllDetails, label: string) => {
    try {
      const got = await chrome.cookies.getAll(details);
      for (const c of got) raws.push(toRaw(c));
    } catch (e) {
      errors.push(`${label}: ${String((e as Error)?.message ?? e)}`);
    }
  };
  await tryGet({ url: pageUrl }, 'first-party');
  const sites = [...new Set(Object.values(session.domains).filter((d) => d.thirdParty && !d.sameEntity).map((d) => d.site))].slice(0, MAX_THIRD_PARTY_SITES);
  await Promise.all(sites.map((site) => tryGet({ domain: site }, site)));
  // CHIPS: cookies partitioned under this top-level site (Chrome 119+). Unsupported browsers just skip.
  await tryGet({ partitionKey: { topLevelSite: `${session.scheme}://${session.site}` } } as chrome.cookies.GetAllDetails, 'partitioned');

  const seen = new Set<string>();
  const list: CookieInfo[] = [];
  const classifier = getClassifier();
  for (const r of raws) {
    const k = cookieKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    list.push(classifyCookie(r, session.site, classifier));
  }
  list.sort((a, b) => Number(b.tracking.known) - Number(a.tracking.known) || Number(b.thirdParty) - Number(a.thirdParty) || a.name.localeCompare(b.name));
  session.cookies = summarizeCookies(list, session.scheme === 'https');
  return { list, errors: errors.filter((e) => !e.startsWith('partitioned')) };
}

export interface CookieRef {
  name: string;
  domain: string;
  path: string;
  storeId: string;
  secure: boolean;
  partitionTopLevelSite?: string;
}

export async function removeCookies(refs: CookieRef[]): Promise<{ removed: number; failed: string[] }> {
  let removed = 0;
  const failed: string[] = [];
  for (const r of refs) {
    const domain = r.domain.replace(/^\./, '');
    const url = `${r.secure ? 'https' : 'http'}://${domain}${r.path.startsWith('/') ? r.path : '/' + r.path}`;
    try {
      const details: chrome.cookies.CookieDetails & { partitionKey?: { topLevelSite: string } } = { url, name: r.name, storeId: r.storeId };
      if (r.partitionTopLevelSite) details.partitionKey = { topLevelSite: r.partitionTopLevelSite };
      const res = await chrome.cookies.remove(details);
      if (res) removed++;
      else failed.push(r.name);
    } catch {
      failed.push(r.name);
    }
  }
  return { removed, failed };
}
