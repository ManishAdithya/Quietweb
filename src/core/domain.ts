import { parse } from 'tldts';

/**
 * Domain utilities. All first-/third-party decisions use the registrable domain
 * (eTLD+1, Public Suffix List incl. private suffixes such as github.io) — never
 * naive string comparison.
 */

const IPV4 = /^(\d{1,3})(\.\d{1,3}){3}$/;
const HOST_RE = /^(?=.{1,253}$)[a-z0-9_]([a-z0-9_-]{0,62})(\.[a-z0-9_]([a-z0-9_-]{0,62}))*\.?$/;

const siteCache = new Map<string, string>();
const SITE_CACHE_MAX = 5000;

export function isIp(host: string): boolean {
  return IPV4.test(host) || host.startsWith('[') || host.includes(':');
}

/** Normalises and validates a hostname. Returns null for anything malformed. */
export function normalizeHost(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let h = input.trim().toLowerCase();
  if (!h || h.length > 253) return null;
  if (h.endsWith('.')) h = h.slice(0, -1);
  if (h.startsWith('[') && h.endsWith(']')) return /^\[[0-9a-f:.]+\]$/.test(h) ? h : null;
  if (IPV4.test(h)) return h.split('.').every((o) => Number(o) <= 255) ? h : null;
  return HOST_RE.test(h) ? h : null;
}

/**
 * Registrable domain ("site") for a host.
 *  - IPs and bare "localhost" are their own site.
 *  - "*.localhost" uses the label before ".localhost" (so the QuietWeb Lab's
 *    adnet-sim.localhost and news.localhost are different sites, like real eTLD+1s).
 *  - Otherwise PSL via tldts, including private suffixes.
 */
export function registrableDomain(hostInput: string): string {
  const host = normalizeHost(hostInput) ?? hostInput.toLowerCase();
  const cached = siteCache.get(host);
  if (cached) return cached;
  let site: string;
  if (isIp(host) || host === 'localhost' || !host.includes('.')) {
    site = host;
  } else if (host.endsWith('.localhost')) {
    const labels = host.split('.');
    site = labels.slice(-2).join('.');
  } else {
    const r = parse(host, { allowPrivateDomains: true, extractHostname: false });
    site = r.domain ?? host;
  }
  if (siteCache.size >= SITE_CACHE_MAX) siteCache.clear();
  siteCache.set(host, site);
  return site;
}

export function isThirdParty(requestHost: string, topHost: string): boolean {
  return registrableDomain(requestHost) !== registrableDomain(topHost);
}

/** Safe URL parse; returns null for invalid or exotic inputs. */
export function safeUrl(input: unknown): URL | null {
  if (typeof input !== 'string' || input.length > 8192) return null;
  try {
    return new URL(input);
  } catch {
    return null;
  }
}

const MAX_PATH = 120;
/**
 * Strip everything that could carry personal data: credentials, query string, fragment.
 * Long paths are truncated. Path segments that look like identifiers (long hex/base64/digit runs, emails) are masked.
 */
export function sanitizePath(pathname: string): string {
  const masked = pathname
    .split('/')
    .map((seg) => {
      if (!seg) return seg;
      let s = seg;
      try {
        s = decodeURIComponent(seg);
      } catch {
        /* keep raw */
      }
      if (/@/.test(s)) return ':email';
      if (/^[0-9a-f-]{16,}$/i.test(s)) return ':id';
      if (/^\d{6,}$/.test(s)) return ':n';
      if (/^[A-Za-z0-9_-]{24,}$/.test(s) && /\d/.test(s)) return ':token';
      return seg;
    })
    .join('/');
  return masked.length > MAX_PATH ? masked.slice(0, MAX_PATH) + '…' : masked;
}

/** origin + sanitised path. Never includes query, fragment or userinfo. */
export function sanitizeUrl(input: string): string {
  const u = safeUrl(input);
  if (!u) return '';
  if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'ws:' || u.protocol === 'wss:') {
    return `${u.protocol}//${u.host}${sanitizePath(u.pathname)}`;
  }
  return `${u.protocol}`;
}

export interface RestrictionCheck {
  restricted: boolean;
  reason?: string;
}

const RESTRICTED_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com', 'microsoftedge.microsoft.com']);

/** Pages where extensions cannot observe or inject (browser-enforced). */
export function checkRestricted(url: string | undefined, fileAccess = false): RestrictionCheck {
  if (!url) return { restricted: true, reason: 'No page is loaded in this tab.' };
  const u = safeUrl(url);
  if (!u) return { restricted: true, reason: 'This tab has no analysable web address.' };
  switch (u.protocol) {
    case 'http:':
    case 'https:':
      if (RESTRICTED_HOSTS.has(u.hostname) && (u.hostname !== 'chrome.google.com' || u.pathname.startsWith('/webstore')))
        return { restricted: true, reason: 'Browser extension stores are protected pages; extensions cannot observe them.' };
      return { restricted: false };
    case 'file:':
      return fileAccess
        ? { restricted: false }
        : { restricted: true, reason: 'Local files need "Allow access to file URLs" enabled for QuietWeb in chrome://extensions.' };
    case 'chrome:':
    case 'edge:':
    case 'brave:':
    case 'opera:':
    case 'vivaldi:':
    case 'about:':
    case 'devtools:':
    case 'view-source:':
    case 'chrome-search:':
    case 'chrome-untrusted:':
      return { restricted: true, reason: 'Internal browser pages cannot be observed by extensions.' };
    case 'chrome-extension:':
    case 'moz-extension:':
    case 'extension:':
      return { restricted: true, reason: 'Extension pages are isolated from other extensions.' };
    case 'data:':
    case 'blob:':
    case 'javascript:':
      return { restricted: true, reason: 'This page has no network origin to analyse.' };
    default:
      return { restricted: true, reason: `The ${u.protocol} scheme is not supported.` };
  }
}

/** Domain entered by a user (custom rules, allowlist). Accepts URLs too. */
export function parseUserDomain(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s) return null;
  if (s.includes('://')) {
    const u = safeUrl(s);
    if (!u) return null;
    s = u.hostname;
  }
  s = s.replace(/^\*\./, '').replace(/\/.*$/, '');
  const h = normalizeHost(s);
  if (!h || !h.includes('.') && h !== 'localhost') return null;
  return h;
}
