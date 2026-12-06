import type { Classifier } from './classifier';
import { groupCompanies, type CompanyStat } from './plain';
import { normalizeHost, registrableDomain, safeUrl, sanitizePath, sanitizeUrl } from './domain';
import { API_KEYS, emptyFingerprint, EXTRA_KEYS } from './fingerprint';
import type {
  Category,
  Counters,
  DomainStat,
  FingerprintExtras,
  PermissionSnapshot,
  RequestRecord,
  RequestState,
  ResourceType,
  RuleMatch,
  ScoreResult,
  TabSession,
} from './types';
import { uid } from './util';

/**
 * Pure state transitions for a tab's observation session. The background wires
 * browser events into these functions; tests exercise them directly.
 */

export const MAX_NAVIGATIONS = 50;
export const MAX_INITIATORS = 20;
export const MAX_FRAME_HOSTS = 50;
const MAX_SCRIPTS_PER_API = 6;

export function emptyCounters(): Counters {
  return { total: 0, firstParty: 0, thirdParty: 0, trackerRequests: 0, blocked: 0, blockedOther: 0, insecure: 0, errors: 0, cached: 0, byCategory: {} };
}

export function createSession(tabId: number, url: string, classifier: Classifier, now = Date.now(), status: TabSession['status'] = 'monitoring'): TabSession {
  const u = safeUrl(url);
  const host = u ? (normalizeHost(u.hostname) ?? '') : '';
  const site = host ? registrableDomain(host) : '';
  return {
    v: 1,
    tabId,
    sessionId: uid('s_'),
    url: sanitizeUrl(url),
    host,
    site,
    scheme: u ? u.protocol.replace(':', '') : '',
    entity: host ? classifier.classify(host).entity : undefined,
    startedAt: now,
    updatedAt: now,
    status,
    navigations: [{ ts: now, url: sanitizeUrl(url), kind: 'load' }],
    requests: [],
    droppedRequests: 0,
    counters: emptyCounters(),
    domains: {},
    fingerprint: emptyFingerprint(),
    permissions: null,
    frames: { total: 0, crossOrigin: 0, hosts: [] },
    instrumentation: { active: false, frames: 0, droppedEvents: 0 },
    cookies: null,
    redirectChain: [],
  };
}

export interface RequestStart {
  requestId: string;
  url: string;
  type: string;
  method: string;
  frameId: number;
  initiator?: string;
  timeStamp: number;
}

const RESOURCE_TYPES = new Set<ResourceType>([
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'webtransport', 'webbundle', 'other',
]);

export function normalizeType(t: string): ResourceType {
  return RESOURCE_TYPES.has(t as ResourceType) ? (t as ResourceType) : 'other';
}

export type RuleMatcher = (input: { host: string; site: string; topSite: string; initiatorSite?: string; type: ResourceType; classification: ReturnType<Classifier['classify']> }) => RuleMatch | null;

/** Adds a request to the session. Returns the record, or null if ignored (malformed). */
export function recordRequestStart(
  session: TabSession,
  ev: RequestStart,
  classifier: Classifier,
  matcher: RuleMatcher,
  maxRecords: number,
): RequestRecord | null {
  const u = safeUrl(ev.url);
  if (!u) return null;
  const host = normalizeHost(u.hostname);
  if (!host) return null;
  const site = registrableDomain(host);
  const scheme = u.protocol.replace(':', '');
  const type = normalizeType(ev.type);
  const c = classifier.classify(host);
  const thirdParty = !!session.site && site !== session.site;
  const sameEntity = thirdParty && !!c.entity && !!session.entity && c.entity === session.entity;
  const category: Category = thirdParty && !sameEntity ? c.category : 'first_party';
  const tracker = thirdParty && !sameEntity && c.tracker;

  let initiatorHost: string | undefined;
  let initiatorSite: string | undefined;
  if (ev.initiator && ev.initiator !== 'null') {
    const iu = safeUrl(ev.initiator);
    const ih = iu ? normalizeHost(iu.hostname) : null;
    if (ih) {
      initiatorHost = ih;
      initiatorSite = registrableDomain(ih);
    }
  }

  const rec: RequestRecord = {
    id: ev.requestId,
    ts: ev.timeStamp,
    host,
    site,
    scheme,
    path: sanitizePath(u.pathname),
    type,
    method: /^[A-Z]{3,7}$/.test(ev.method) ? ev.method : 'OTHER',
    thirdParty,
    sameEntity,
    category,
    tracker,
    entity: c.entity,
    initiatorHost,
    initiatorSite,
    frameId: ev.frameId,
    state: 'pending',
    ruleMatch: thirdParty && !sameEntity ? matcher({ host, site, topSite: session.site, initiatorSite, type, classification: c }) : null,
  };

  // Ring buffer: counters stay exact even when old records are trimmed.
  session.requests.push(rec);
  if (session.requests.length > maxRecords) {
    const drop = session.requests.length - maxRecords;
    session.requests.splice(0, drop);
    session.droppedRequests += drop;
  }

  const k = session.counters;
  k.total++;
  if (thirdParty && !sameEntity) k.thirdParty++;
  else k.firstParty++;
  if (tracker) k.trackerRequests++;
  k.byCategory[category] = (k.byCategory[category] ?? 0) + 1;
  const insecure = (scheme === 'http' || scheme === 'ws') && session.scheme === 'https';
  if (insecure) k.insecure++;

  let d = session.domains[host];
  if (!d) {
    d = session.domains[host] = {
      host,
      site,
      category,
      tracker,
      entity: c.entity,
      synthetic: c.synthetic || undefined,
      thirdParty,
      sameEntity,
      requests: 0,
      blocked: 0,
      blockedOther: 0,
      matchedNotBlocked: 0,
      errors: 0,
      insecure: 0,
      types: {},
      initiators: {},
      firstSeen: ev.timeStamp,
      lastSeen: ev.timeStamp,
      inSubframe: false,
    };
  }
  d.requests++;
  d.lastSeen = ev.timeStamp;
  d.types[type] = (d.types[type] ?? 0) + 1;
  if (insecure) d.insecure++;
  if (ev.frameId !== 0) d.inSubframe = true;
  if (initiatorSite && initiatorSite !== site) {
    if (d.initiators[initiatorSite] !== undefined || Object.keys(d.initiators).length < MAX_INITIATORS)
      d.initiators[initiatorSite] = (d.initiators[initiatorSite] ?? 0) + 1;
  }
  if (type === 'sub_frame') {
    session.frames.total++;
    if (thirdParty) session.frames.crossOrigin++;
    if (!session.frames.hosts.includes(host) && session.frames.hosts.length < MAX_FRAME_HOSTS) session.frames.hosts.push(host);
  }
  session.updatedAt = Math.max(session.updatedAt, ev.timeStamp);
  return rec;
}

function findRecord(session: TabSession, requestId: string): RequestRecord | undefined {
  // Search from the end: completions arrive shortly after starts.
  for (let i = session.requests.length - 1, n = 0; i >= 0 && n < 400; i--, n++) {
    if (session.requests[i]!.id === requestId && session.requests[i]!.state === 'pending') return session.requests[i];
  }
  return undefined;
}

export function recordRedirect(session: TabSession, requestId: string, redirectUrl: string, timeStamp: number): void {
  const rec = findRecord(session, requestId);
  const to = safeUrl(redirectUrl);
  if (!rec) return;
  rec.state = 'redirected';
  rec.redirectedTo = to ? (normalizeHost(to.hostname) ?? undefined) : undefined;
  rec.durationMs = Math.max(0, timeStamp - rec.ts);
  // The redirected request is re-issued by the browser with the same requestId and will be
  // recorded again by onBeforeRequest — so a pending record is no longer outstanding.
}

export function recordCompleted(session: TabSession, requestId: string, statusCode: number, fromCache: boolean, timeStamp: number): void {
  const rec = findRecord(session, requestId);
  if (!rec) return;
  rec.state = 'ok';
  rec.statusCode = statusCode;
  rec.fromCache = fromCache;
  rec.durationMs = Math.max(0, timeStamp - rec.ts);
  if (fromCache) session.counters.cached++;
  if (rec.ruleMatch) {
    const d = session.domains[rec.host];
    if (d) d.matchedNotBlocked++;
  }
}

export function recordError(session: TabSession, requestId: string, error: string, timeStamp: number): RequestState | null {
  const rec = findRecord(session, requestId);
  if (!rec) return null;
  const d = session.domains[rec.host];
  rec.durationMs = Math.max(0, timeStamp - rec.ts);
  rec.error = error.slice(0, 80);
  if (error === 'net::ERR_BLOCKED_BY_CLIENT') {
    if (rec.ruleMatch) {
      rec.state = 'blocked';
      session.counters.blocked++;
      if (d) d.blocked++;
    } else {
      rec.state = 'blocked_other';
      session.counters.blockedOther++;
      if (d) d.blockedOther++;
    }
  } else {
    rec.state = 'error';
    session.counters.errors++;
    if (d) d.errors++;
  }
  return rec.state;
}

export function recordSpaNavigation(session: TabSession, url: string, now: number, kind: 'spa' | 'restore' = 'spa'): void {
  const clean = sanitizeUrl(url);
  const last = session.navigations[session.navigations.length - 1];
  if (last && last.url === clean) return;
  session.navigations.push({ ts: now, url: clean, kind });
  if (session.navigations.length > MAX_NAVIGATIONS) session.navigations.splice(0, session.navigations.length - MAX_NAVIGATIONS);
  session.url = clean;
  session.updatedAt = now;
}

export function recordMainFrameRedirect(session: TabSession, fromUrl: string, toUrl: string, classifier: Classifier, now: number): void {
  const from = safeUrl(fromUrl);
  const to = safeUrl(toUrl);
  if (!to) return;
  if (from) session.redirectChain.push(from.hostname);
  if (session.redirectChain.length > 20) session.redirectChain.splice(0, session.redirectChain.length - 20);
  const host = normalizeHost(to.hostname) ?? '';
  session.url = sanitizeUrl(toUrl);
  session.host = host;
  session.site = host ? registrableDomain(host) : '';
  session.scheme = to.protocol.replace(':', '');
  session.entity = host ? classifier.classify(host).entity : undefined;
  session.navigations.push({ ts: now, url: session.url, kind: 'redirect' });
}

/** Instrumentation payload after validation by messages.ts. */
export interface FingerprintBatch {
  d: Record<string, number>;
  s: Record<string, string[]>;
  x: Partial<Record<keyof FingerprintExtras, number>>;
  kinds?: string[];
}

export function applyFingerprintBatch(session: TabSession, batch: FingerprintBatch, isTopFrame: boolean, now: number): void {
  const fp = session.fingerprint ?? (session.fingerprint = emptyFingerprint());
  for (const [key, n] of Object.entries(batch.d)) {
    if (!API_KEYS.has(key) || !Number.isFinite(n) || n <= 0) continue;
    let o = fp.apis[key];
    if (!o) o = fp.apis[key] = { count: 0, firstAt: now, lastAt: now, scripts: [], inTop: false, inSubframe: false };
    o.count += Math.min(n, 1_000_000);
    o.lastAt = now;
    if (isTopFrame) o.inTop = true;
    else o.inSubframe = true;
    for (const h of batch.s[key] ?? []) {
      const host = normalizeHost(h);
      if (host && !o.scripts.includes(host) && o.scripts.length < MAX_SCRIPTS_PER_API) o.scripts.push(host);
    }
  }
  for (const key of EXTRA_KEYS) {
    const v = batch.x[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    if (key === 'fontsDistinct') fp.extras.fontsDistinct = Math.max(fp.extras.fontsDistinct, Math.min(v, 10_000));
    else (fp.extras[key] as number) += Math.min(v, 1_000_000);
  }
  for (const k of batch.kinds ?? []) {
    if ((k === 'audio' || k === 'video') && !fp.extras.mediaStreamKinds.includes(k)) fp.extras.mediaStreamKinds.push(k);
  }
  session.instrumentation.active = true;
  session.instrumentation.lastEventAt = now;
}

export function applyPermissions(session: TabSession, snap: PermissionSnapshot): void {
  session.permissions = snap;
}

/** Shallow summary for the popup — avoids shipping thousands of request records. */
export interface SessionSummary {
  tabId: number;
  host: string;
  site: string;
  url: string;
  status: TabSession['status'];
  restrictedReason?: string;
  startedAt: number;
  updatedAt: number;
  counters: Counters;
  trackerDomains: number;
  trackerOrgs: number;
  thirdPartySites: number;
  recentTrackers: Pick<DomainStat, 'host' | 'entity' | 'category' | 'requests' | 'blocked' | 'lastSeen' | 'synthetic'>[];
  /** Outside companies grouped for the plain-language view (capped). */
  companies: CompanyStat[];
  cookies: TabSession['cookies'];
  instrumentationActive: boolean;
  synthetic?: boolean;
  /** Added by the background for popup subscribers. */
  score?: ScoreResult;
  fp?: { patterns: number; confirmed: number; observed: number };
}

export function summarize(session: TabSession): SessionSummary {
  const doms = Object.values(session.domains);
  const trackers = doms.filter((d) => d.tracker);
  return {
    tabId: session.tabId,
    host: session.host,
    site: session.site,
    url: session.url,
    status: session.status,
    restrictedReason: session.restrictedReason,
    startedAt: session.startedAt,
    updatedAt: session.updatedAt,
    counters: session.counters,
    trackerDomains: trackers.length,
    trackerOrgs: new Set(trackers.map((d) => d.entity ?? d.site)).size,
    thirdPartySites: new Set(doms.filter((d) => d.thirdParty && !d.sameEntity).map((d) => d.site)).size,
    recentTrackers: trackers
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 6)
      .map(({ host, entity, category, requests, blocked, lastSeen, synthetic }) => ({ host, entity, category, requests, blocked, lastSeen, synthetic })),
    companies: groupCompanies(doms).slice(0, 40),
    cookies: session.cookies,
    instrumentationActive: session.instrumentation.active,
    synthetic: session.synthetic,
  };
}

/** Repair a session loaded from storage. Returns null if it is unusable. */
export function reviveSession(raw: unknown): TabSession | null {
  const s = raw as TabSession;
  if (!s || typeof s !== 'object' || s.v !== 1 || typeof s.tabId !== 'number' || typeof s.sessionId !== 'string') return null;
  if (!Array.isArray(s.requests) || !s.counters || typeof s.domains !== 'object' || !s.domains) return null;
  s.fingerprint ??= emptyFingerprint();
  s.fingerprint.extras = { ...emptyFingerprint().extras, ...(s.fingerprint.extras ?? {}) };
  s.navigations ??= [];
  s.frames ??= { total: 0, crossOrigin: 0, hosts: [] };
  s.instrumentation ??= { active: false, frames: 0, droppedEvents: 0 };
  s.redirectChain ??= [];
  s.cookies ??= null;
  s.permissions ??= null;
  // Requests still pending when the worker was suspended may never report completion; they stay
  // "pending" (shown as "no completion observed") rather than being guessed as successful.
  return s;
}
