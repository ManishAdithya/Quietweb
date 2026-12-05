import type { Classifier } from './classifier';
import { registrableDomain } from './domain';
import type { CookieInfo, CookieSummary } from './types';

/** Minimal cookie shape we accept from chrome.cookies — the value field is never read. */
export interface RawCookie {
  name: string;
  domain: string;
  path: string;
  hostOnly: boolean;
  secure: boolean;
  httpOnly: boolean;
  sameSite: string;
  session: boolean;
  expirationDate?: number;
  storeId: string;
  partitionKey?: { topLevelSite?: string; hasCrossSiteAncestor?: boolean };
}

/** Well-known tracking cookie names (evidence-based, documented by the vendors). */
const KNOWN_TRACKING_COOKIES: [RegExp, string][] = [
  [/^_ga($|_)/, 'Google Analytics'],
  [/^_gid$/, 'Google Analytics'],
  [/^_gat/, 'Google Analytics'],
  [/^__utm[abcz]$/, 'Google Analytics (legacy)'],
  [/^_gcl_(au|aw|dc|gb)$/, 'Google Ads conversion linker'],
  [/^(IDE|DSID|test_cookie|__gads|__gpi|__eoi)$/, 'Google advertising (DoubleClick/AdSense)'],
  [/^_fb[pc]$/, 'Meta Pixel'],
  [/^(fr|datr)$/, 'Meta (Facebook)'],
  [/^_uet(sid|vid)$/, 'Microsoft Advertising'],
  [/^(MUID|_clck|_clsk|CLID)$/, 'Microsoft Clarity / Bing'],
  [/^_hj(id|SessionUser_.*|Session_.*|FirstSeen|AbsoluteSessionInProgress)$/, 'Hotjar'],
  [/^(_pin_unauth|_pinterest_ct_ua|_pinterest_sess)$/, 'Pinterest'],
  [/^(_ttp|tt_.*|_tt_enable_cookie)$/, 'TikTok'],
  [/^(_scid|_sctr|sc_at)$/, 'Snap'],
  [/^(li_sugr|bcookie|lidc|UserMatchHistory|AnalyticsSyncHistory|li_fat_id)$/, 'LinkedIn'],
  [/^(__hstc|hubspotutk|__hssc|__hssrc)$/, 'HubSpot'],
  [/^ajs_(anonymous_id|user_id)$/, 'Segment'],
  [/^mp_.*_mixpanel$/, 'Mixpanel'],
  [/^(amplitude_id.*|AMP_.*)$/, 'Amplitude'],
  [/^_rdt_uuid$/, 'Reddit Pixel'],
  [/^__qca$/, 'Quantcast'],
  [/^(_cc_id|_cc_cc|_cc_aud)$/, 'Lotame'],
  [/^(personalization_id|guest_id|muc_ads)$/, 'X (Twitter)'],
  [/^(_lr_.*)$/, 'LiveRamp'],
  [/^(uuid2|anj)$/, 'Xandr / AppNexus'],
  [/^(_kuid_)$/, 'Salesforce DMP (Krux)'],
  [/^(criteo_.*|cto_bundle|cto_bidid)$/, 'Criteo'],
  [/^(_quietweb_lab_uid|lab_ad_id)$/, 'QuietWeb Lab synthetic tracker'],
];

const AUTH_HINT = /(^|[_.-])(sess(ion)?|sid|auth|token|login|logged|jwt|remember|user_?id|account|identity|connect\.sid|phpsessid|jsessionid|asp\.net_sessionid|laravel_session|xsrf|csrf)([_.-]|$)/i;
const SECURITY_HINT = /(csrf|xsrf|__host-|__secure-|cf_clearance|__cf_bm|captcha|bot)/i;
const CONSENT_HINT = /(consent|cookieconsent|euconsent|cookie_?notice|optanon|cmp|gdpr|ccpa|usprivacy|didomi|OptanonAlertBoxClosed)/i;
const PREF_HINT = /(lang|locale|theme|pref|currency|timezone|tz|dark)/i;

export function sameSiteOf(v: string): CookieInfo['sameSite'] {
  return v === 'no_restriction' || v === 'lax' || v === 'strict' ? v : 'unspecified';
}

export function cookieKey(c: Pick<RawCookie, 'name' | 'domain' | 'path' | 'storeId'> & { partitionKey?: RawCookie['partitionKey'] }): string {
  return [c.storeId, c.domain, c.path, c.name, c.partitionKey?.topLevelSite ?? ''].join('|');
}

export function classifyCookie(raw: RawCookie, pageSite: string, classifier: Classifier, now = Date.now()): CookieInfo {
  const domain = raw.domain.replace(/^\./, '').toLowerCase();
  const site = registrableDomain(domain);
  const thirdParty = site !== pageSite;
  let tracking: CookieInfo['tracking'] = { known: false };
  for (const [re, who] of KNOWN_TRACKING_COOKIES) {
    if (re.test(raw.name)) {
      tracking = { known: true, reason: `Cookie name matches a documented ${who} identifier`, entity: who };
      break;
    }
  }
  if (!tracking.known) {
    const c = classifier.classify(domain);
    if (c.tracker && thirdParty) {
      tracking = {
        known: true,
        reason: `Set on ${c.matchedDomain}, which the dataset classifies as ${c.category}`,
        entity: c.entity,
      };
    }
  }
  let hint: CookieInfo['hint'] = null;
  if (SECURITY_HINT.test(raw.name)) hint = 'security';
  else if (AUTH_HINT.test(raw.name)) hint = 'auth';
  else if (CONSENT_HINT.test(raw.name)) hint = 'consent';
  else if (PREF_HINT.test(raw.name)) hint = 'preference';

  const lifetimeDays =
    !raw.session && raw.expirationDate ? Math.max(0, Math.round((raw.expirationDate * 1000 - now) / 86_400_000)) : undefined;

  return {
    key: cookieKey(raw),
    name: raw.name.slice(0, 200),
    domain,
    path: raw.path.slice(0, 200),
    hostOnly: raw.hostOnly,
    secure: raw.secure,
    httpOnly: raw.httpOnly,
    sameSite: sameSiteOf(raw.sameSite),
    session: raw.session,
    expirationDate: raw.expirationDate,
    lifetimeDays,
    partitioned: !!raw.partitionKey?.topLevelSite,
    partitionTopLevelSite: raw.partitionKey?.topLevelSite,
    storeId: raw.storeId,
    site,
    thirdParty,
    tracking,
    hint,
  };
}

export function summarizeCookies(list: CookieInfo[], pageIsHttps: boolean, now = Date.now()): CookieSummary {
  const s: CookieSummary = {
    total: list.length,
    firstParty: 0,
    thirdParty: 0,
    session: 0,
    persistent: 0,
    tracking: 0,
    insecure: 0,
    httpOnly: 0,
    sameSiteNone: 0,
    partitioned: 0,
    longLived: 0,
    fetchedAt: now,
  };
  for (const c of list) {
    if (c.thirdParty) s.thirdParty++;
    else s.firstParty++;
    if (c.session) s.session++;
    else s.persistent++;
    if (c.tracking.known) s.tracking++;
    if (!c.secure && pageIsHttps) s.insecure++;
    if (c.httpOnly) s.httpOnly++;
    if (c.sameSite === 'no_restriction') s.sameSiteNone++;
    if (c.partitioned) s.partitioned++;
    if ((c.lifetimeDays ?? 0) > 395) s.longLived++;
  }
  return s;
}

/** Plain-language explanations of each attribute, used by UI and reports. */
export const COOKIE_ATTRIBUTE_HELP = {
  session: 'Deleted when the browser closes. Lower persistence, so less useful for long-term tracking.',
  persistent: 'Kept until its expiry date, so it can recognise you across visits for its whole lifetime.',
  secure: 'Only sent over HTTPS, protecting it from network eavesdroppers.',
  httpOnly: 'Hidden from page JavaScript, which limits theft through injected scripts (XSS). Does not affect tracking by the server.',
  sameSiteStrict: 'Only sent when you are on the same site — never on cross-site requests.',
  sameSiteLax: 'Sent on top-level navigation to the site but not on most cross-site sub-requests. Chrome’s default.',
  sameSiteNone: 'Sent on cross-site requests too — required for third-party tracking cookies (must also be Secure).',
  partitioned: 'CHIPS: stored in a separate jar per top-level site, so it cannot follow you across different sites.',
  thirdParty: 'Belongs to a different site than the one you are visiting. Third-party cookies are the classic cross-site tracking mechanism.',
  longLived: 'Expires more than ~13 months from now — longer than many privacy regulators recommend for consent-based cookies.',
} as const;

export function removalWarning(c: Pick<CookieInfo, 'hint' | 'thirdParty' | 'name'>): string | null {
  if (c.hint === 'auth') return `“${c.name}” looks like a sign-in/session cookie. Removing it will probably log you out of this site.`;
  if (c.hint === 'security') return `“${c.name}” looks like a security/anti-bot cookie. Removing it may trigger extra verification or break forms.`;
  if (c.hint === 'consent') return `“${c.name}” stores your consent choices. Removing it will likely show the cookie banner again.`;
  if (c.hint === 'preference') return `“${c.name}” stores a preference (language, theme…). The site may reset to defaults.`;
  return null;
}
