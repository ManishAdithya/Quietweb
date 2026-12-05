import { ESSENTIAL_CATEGORIES } from './categories';
import type { Classifier } from './classifier';
import { analyzeFingerprinting, API_CATALOG } from './fingerprint';
import type { DomainStat, ExposureLevel, FactorId, ScoreDeduction, ScoreResult, TabSession } from './types';
import { clamp } from './util';

export const METHODOLOGY_VERSION = '1.0';

/**
 * QuietWeb Privacy Score — deterministic, explainable, 0–100 (higher = less exposure).
 *
 * Start at 100 and subtract capped factor deductions. Each factor has a hard cap so no
 * single kind of signal can dominate, and correlated signals are assigned to exactly one factor:
 *   - A third-party domain is counted EITHER as a known tracker (by organisation) OR as unclassified exposure.
 *   - Dataset "fingerprinting" organisations count under Fingerprinting, not Known trackers.
 *   - Same-organisation domains (e.g. fbcdn.net on facebook.com) are treated as first party.
 *   - CDN, payment and authentication services are never penalised.
 *   - Requests confirmed blocked by QuietWeb do not count (they never reached the tracker),
 *     but are shown separately as blocking effectiveness.
 */
export const FACTORS: Record<FactorId, { label: string; max: number; rule: string }> = {
  known_trackers: {
    label: 'Known trackers',
    max: 40,
    rule: 'Per tracking organisation that received at least one unblocked request: advertising −6, social −4, analytics −3, cryptomining −10. Capped at 40.',
  },
  fingerprinting: {
    label: 'Fingerprinting',
    max: 25,
    rule: 'Sum of fingerprinting pattern weights (4–10 each, by confidence and third-party attribution) plus −6 per dataset-listed fingerprinting organisation. Capped at 25.',
  },
  third_party_exposure: {
    label: 'Third-party exposure',
    max: 10,
    rule: 'Unclassified or API third-party sites beyond the first 5: −1 each. CDN, payment, auth and same-organisation sites are excluded. Capped at 10.',
  },
  tracking_cookies: {
    label: 'Tracking cookies',
    max: 10,
    rule: 'Cookies matching documented tracking identifiers or set on tracker domains: −2 each. Capped at 10.',
  },
  cookie_security: {
    label: 'Cookie security',
    max: 5,
    rule: 'On HTTPS pages: −1 per 3 cookies missing the Secure flag, −1 per 3 cookies living > 13 months. Capped at 5.',
  },
  sensitive_apis: {
    label: 'Sensitive API access',
    max: 9,
    rule: 'Observed calls requesting camera/microphone, screen capture, location, clipboard read or notifications: −3 per capability. Capped at 9.',
  },
  insecure_transport: {
    label: 'Insecure connections',
    max: 15,
    rule: 'Page loaded over plain HTTP: −10. Each unencrypted sub-request host: −1 (max 5). Localhost is exempt. Capped at 15.',
  },
};

const ORG_WEIGHT: Record<string, number> = { advertising: 6, social: 4, analytics: 3, cryptomining: 10 };

export interface ScoreInputs {
  session: TabSession;
  classifier: Classifier;
  now?: number;
}

export function exposureFor(score: number): ExposureLevel {
  if (score >= 85) return 'low';
  if (score >= 65) return 'moderate';
  if (score >= 40) return 'elevated';
  return 'high';
}

export const EXPOSURE_LABEL: Record<ExposureLevel, string> = {
  low: 'Low exposure',
  moderate: 'Moderate exposure',
  elevated: 'Elevated exposure',
  high: 'High exposure',
};

function isLocal(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]';
}

/** Domains that actually reached the network (at least one non-blocked request). */
function reached(d: DomainStat): boolean {
  return d.requests - d.blocked > 0;
}

export function computeScore({ session, classifier, now = Date.now() }: ScoreInputs): ScoreResult {
  const duration = now - session.startedAt;
  const notes: string[] = [];

  if (session.status !== 'monitoring') {
    return {
      status: 'insufficient',
      score: null,
      exposure: null,
      deductions: [],
      coverage: { level: 'low', percent: 0, notes: [] },
      insufficientReason:
        session.status === 'restricted'
          ? 'This page cannot be analysed by browser extensions.'
          : session.status === 'no_permission'
            ? 'QuietWeb does not have access to this site.'
            : 'No page activity has been observed yet.',
      methodologyVersion: METHODOLOGY_VERSION,
    };
  }
  if (session.counters.total < 3 || duration < 1500) {
    return {
      status: 'insufficient',
      score: null,
      exposure: null,
      deductions: [],
      coverage: { level: 'low', percent: 10, notes: ['Very little activity observed so far.'] },
      insufficientReason: 'Not enough activity observed yet — keep the page open or reload it.',
      methodologyVersion: METHODOLOGY_VERSION,
    };
  }

  const deductions: ScoreDeduction[] = [];
  const add = (factor: FactorId, raw: number, reasons: string[]) => {
    const f = FACTORS[factor];
    const points = clamp(Math.round(raw), 0, f.max);
    if (points > 0) deductions.push({ factor, label: f.label, points, max: f.max, reasons });
  };

  const domains = Object.values(session.domains).filter((d) => d.thirdParty && !d.sameEntity);

  // --- Known trackers (by organisation, excluding fingerprinting orgs) ---
  const orgs = new Map<string, { category: string; hosts: Set<string> }>();
  const fpOrgs = new Map<string, Set<string>>();
  for (const d of domains) {
    if (!d.tracker || !reached(d)) continue;
    const org = d.entity ?? d.site;
    if (d.category === 'fingerprinting') {
      if (!fpOrgs.has(org)) fpOrgs.set(org, new Set());
      fpOrgs.get(org)!.add(d.host);
      continue;
    }
    const prev = orgs.get(org);
    if (!prev || (ORG_WEIGHT[d.category] ?? 0) > (ORG_WEIGHT[prev.category] ?? 0)) {
      orgs.set(org, { category: d.category, hosts: new Set([...(prev?.hosts ?? []), d.host]) });
    } else prev.hosts.add(d.host);
  }
  {
    let raw = 0;
    const reasons: string[] = [];
    const sorted = [...orgs.entries()].sort((a, b) => (ORG_WEIGHT[b[1].category] ?? 0) - (ORG_WEIGHT[a[1].category] ?? 0));
    for (const [org, v] of sorted) {
      const w = ORG_WEIGHT[v.category] ?? 3;
      raw += w;
      reasons.push(`${org} (${v.category}) −${w}: ${[...v.hosts].slice(0, 3).join(', ')}`);
    }
    add('known_trackers', raw, reasons);
  }

  // --- Fingerprinting ---
  const fa = analyzeFingerprinting(session, classifier);
  {
    let raw = 0;
    const reasons: string[] = [];
    for (const s of fa.signals) {
      if (s.weight > 0) {
        raw += s.weight;
        reasons.push(`${s.title} (${s.confidence} confidence) −${s.weight}`);
      }
    }
    for (const [org, hosts] of fpOrgs) {
      raw += 6;
      reasons.push(`${org} — dataset-listed fingerprinting organisation −6: ${[...hosts].slice(0, 3).join(', ')}`);
    }
    add('fingerprinting', raw, reasons);
  }

  // --- Third-party exposure (unclassified / API, not essential, not trackers) ---
  {
    const sites = new Set<string>();
    for (const d of domains) {
      if (d.tracker || ESSENTIAL_CATEGORIES.has(d.category) || !reached(d)) continue;
      sites.add(d.site);
    }
    const over = Math.max(0, sites.size - 5);
    add('third_party_exposure', over, over ? [`${sites.size} non-essential third-party sites contacted (first 5 free): ${[...sites].slice(0, 6).join(', ')}${sites.size > 6 ? '…' : ''}`] : []);
  }

  // --- Cookies ---
  const ck = session.cookies;
  if (ck) {
    add('tracking_cookies', ck.tracking * 2, ck.tracking ? [`${ck.tracking} cookie(s) match known tracking identifiers or tracker domains (−2 each).`] : []);
    if (session.scheme === 'https') {
      const raw = Math.floor(ck.insecure / 3) + Math.floor(ck.longLived / 3);
      const reasons: string[] = [];
      if (ck.insecure >= 3) reasons.push(`${ck.insecure} cookies are missing the Secure flag on an HTTPS site.`);
      if (ck.longLived >= 3) reasons.push(`${ck.longLived} cookies persist for more than 13 months.`);
      add('cookie_security', raw, reasons);
    }
  } else {
    notes.push('Cookies have not been analysed for this page yet (open the popup or Cookies view).');
  }

  // --- Sensitive API access ---
  {
    const caps = new Map<string, string>([
      ['media.getUserMedia', 'camera/microphone'],
      ['media.getDisplayMedia', 'screen capture'],
      ['geo.getCurrentPosition', 'location'],
      ['geo.watchPosition', 'location'],
      ['clipboard.readText', 'clipboard read'],
      ['clipboard.read', 'clipboard read'],
      ['notifications.requestPermission', 'notifications'],
    ]);
    const hit = new Set<string>();
    for (const [k, label] of caps) if ((session.fingerprint.apis[k]?.count ?? 0) > 0 && API_CATALOG[k]?.sensitive) hit.add(label);
    add('sensitive_apis', hit.size * 3, hit.size ? [`Requested: ${[...hit].join(', ')}. Requests are not misuse — but they expose sensitive data if granted.`] : []);
  }

  // --- Insecure transport ---
  {
    let raw = 0;
    const reasons: string[] = [];
    if (session.scheme === 'http' && !isLocal(session.host)) {
      raw += 10;
      reasons.push('The page itself was loaded over unencrypted HTTP.');
    }
    const insecureHosts = Object.values(session.domains).filter((d) => d.insecure > 0 && !isLocal(d.host));
    if (insecureHosts.length) {
      raw += Math.min(5, insecureHosts.length);
      reasons.push(`Unencrypted requests to: ${insecureHosts.slice(0, 5).map((d) => d.host).join(', ')}`);
    }
    add('insecure_transport', raw, reasons);
  }

  const total = deductions.reduce((s, d) => s + d.points, 0);
  const score = clamp(100 - total, 0, 100);

  // --- Coverage & confidence ---
  let percent = 40;
  if (session.instrumentation.active) percent += 25;
  else notes.push('Fingerprinting instrumentation did not report from this page (disabled, blocked by page CSP timing, or the page loaded before QuietWeb).');
  if (session.cookies) percent += 15;
  if (duration > 10_000) percent += 10;
  else notes.push('Observed for less than 10 seconds; trackers that load later may be missing.');
  if (session.counters.total > 20) percent += 10;
  if (session.droppedRequests > 0) notes.push(`${session.droppedRequests} older request records were trimmed (counters remain exact).`);
  notes.push('Server-side tracking, first-party data sharing and activity inside workers cannot be observed by any extension.');
  percent = clamp(percent, 0, 100);

  return {
    status: 'ok',
    score,
    exposure: exposureFor(score),
    deductions: deductions.sort((a, b) => b.points - a.points),
    coverage: { level: percent >= 80 ? 'high' : percent >= 60 ? 'medium' : 'low', percent, notes },
    methodologyVersion: METHODOLOGY_VERSION,
  };
}
