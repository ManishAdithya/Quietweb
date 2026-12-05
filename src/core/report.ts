import { CATEGORY_INFO } from './categories';
import type { Classifier } from './classifier';
import { analyzeFingerprinting } from './fingerprint';
import { recommend } from './recommendations';
import { EXPOSURE_LABEL, FACTORS, METHODOLOGY_VERSION } from './score';
import type { CookieInfo, ScoreResult, Settings, TabSession } from './types';
import { escapeHtml, formatDuration } from './util';

/**
 * Privacy report generation. Reports intentionally exclude cookie values, URLs' query
 * strings, request bodies, page titles and any browsing beyond the analysed page.
 */

export interface PrivacyReport {
  format: 'quietweb-report';
  formatVersion: 1;
  generatedAt: string;
  generator: string;
  synthetic: boolean;
  website: { host: string; site: string; url: string };
  analysis: { startedAt: string; durationMs: number; requestsObserved: number; recordsRetained: number; navigations: number };
  score: ScoreResult & { methodology: Record<string, { label: string; max: number; rule: string }> };
  trackers: { host: string; organisation?: string; category: string; requests: number; blocked: number; synthetic?: boolean }[];
  connections: { site: string; hosts: string[]; category: string; requests: number; thirdParty: boolean }[];
  fingerprinting: {
    instrumentationActive: boolean;
    signals: { title: string; level: string; confidence: string; reasoning: string[]; scripts: string[] }[];
    observedApis: { api: string; count: number }[];
  };
  cookies: { summary: TabSession['cookies']; list: Omit<CookieInfo, 'key' | 'storeId'>[] };
  permissions: TabSession['permissions'];
  blocking: {
    protectionEnabled: boolean;
    categories: Settings['protection']['categories'];
    blockedByQuietWeb: number;
    blockedByOther: number;
    matchedButLoaded: number;
  };
  recommendations: { title: string; detail: string; impact: string }[];
  limitations: string[];
  dataset: { version: string; source: string; license: string };
}

export const REPORT_LIMITATIONS = [
  'The score is an estimate based only on activity observable inside this browser during the analysis window. It is not a definitive assessment of the website’s privacy practices.',
  'Server-to-server data sharing, tracking after sign-in, and data collected by first-party code are not visible to browser extensions.',
  'Requests made by service workers or before QuietWeb started observing the tab may be missing.',
  'API instrumentation runs in page frames only: Web Workers, Worklets and pages that load before the extension is ready are not instrumented.',
  'Tracker classification relies on the Disconnect list and QuietWeb’s service catalogue; unknown domains are reported as unclassified, not as harmless or harmful.',
  'Permission states come from the Permissions API in the page context and may be "unknown" or "unsupported" where the browser does not expose them.',
];

export function buildReport(input: {
  session: TabSession;
  cookieList: CookieInfo[];
  score: ScoreResult;
  settings: Settings;
  classifier: Classifier;
  now?: number;
}): PrivacyReport {
  const { session, cookieList, score, settings, classifier } = input;
  const now = input.now ?? Date.now();
  const fp = analyzeFingerprinting(session, classifier);
  const doms = Object.values(session.domains);
  const bySite = new Map<string, PrivacyReport['connections'][number]>();
  for (const d of doms) {
    const e = bySite.get(d.site) ?? { site: d.site, hosts: [], category: d.category, requests: 0, thirdParty: d.thirdParty && !d.sameEntity };
    if (e.hosts.length < 15) e.hosts.push(d.host);
    e.requests += d.requests;
    bySite.set(d.site, e);
  }
  const lastActivity = Math.max(session.updatedAt, session.startedAt);
  return {
    format: 'quietweb-report',
    formatVersion: 1,
    generatedAt: new Date(now).toISOString(),
    generator: 'QuietWeb',
    synthetic: !!session.synthetic,
    website: { host: session.host, site: session.site, url: session.url },
    analysis: {
      startedAt: new Date(session.startedAt).toISOString(),
      durationMs: Math.max(0, lastActivity - session.startedAt),
      requestsObserved: session.counters.total,
      recordsRetained: session.requests.length,
      navigations: session.navigations.length,
    },
    score: { ...score, methodology: FACTORS },
    trackers: doms
      .filter((d) => d.tracker)
      .sort((a, b) => b.requests - a.requests)
      .map((d) => ({ host: d.host, organisation: d.entity, category: d.category, requests: d.requests, blocked: d.blocked, synthetic: d.synthetic })),
    connections: [...bySite.values()].sort((a, b) => b.requests - a.requests),
    fingerprinting: {
      instrumentationActive: fp.instrumentationActive,
      signals: fp.signals.map((s) => ({ title: s.title, level: s.level, confidence: s.confidence, reasoning: s.reasoning, scripts: s.scripts })),
      observedApis: fp.observedApis.map((a) => ({ api: a.info.label, count: a.count })),
    },
    cookies: {
      summary: session.cookies,
      list: cookieList.map(({ key: _k, storeId: _s, ...rest }) => rest),
    },
    permissions: session.permissions,
    blocking: {
      protectionEnabled: settings.protection.enabled,
      categories: settings.protection.categories,
      blockedByQuietWeb: session.counters.blocked,
      blockedByOther: session.counters.blockedOther,
      matchedButLoaded: doms.reduce((s, d) => s + d.matchedNotBlocked, 0),
    },
    recommendations: recommend(session, score, fp, settings).map(({ title, detail, impact }) => ({ title, detail, impact })),
    limitations: REPORT_LIMITATIONS,
    dataset: { version: classifier.meta.version, source: classifier.meta.source, license: classifier.meta.license },
  };
}

const css = `
*{box-sizing:border-box}body{font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0f172a;margin:0;background:#f8fafc}
.wrap{max-width:900px;margin:0 auto;padding:40px 32px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:18px;margin:32px 0 12px;padding-bottom:6px;border-bottom:2px solid #0ea5e9}
.muted{color:#64748b}.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:.08em;color:#0369a1;text-transform:uppercase;font-size:12px}
.hero{display:flex;gap:28px;align-items:center;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;margin-top:20px}
.score{font-size:56px;font-weight:800;line-height:1}.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:12px;font-weight:600;background:#e0f2fe;color:#075985}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;font-size:13px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #f1f5f9;vertical-align:top}th{background:#f1f5f9;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.tile{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px}
.tile b{display:block;font-size:22px}.warn{background:#fef3c7;border:1px solid #fcd34d;border-radius:10px;padding:10px 14px}
ul{margin:6px 0 0 18px;padding:0}li{margin:2px 0}.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}
@media print{body{background:#fff}.wrap{padding:0}.hero,table,.tile{break-inside:avoid}h2{break-after:avoid}}
`;

/** Self-contained, print-friendly HTML. Every interpolated value is escaped. */
export function reportToHtml(r: PrivacyReport): string {
  const e = escapeHtml;
  const sc = r.score;
  const tiles: [string, string | number][] = [
    ['Requests observed', r.analysis.requestsObserved],
    ['Known tracker domains', r.trackers.length],
    ['Third-party sites', r.connections.filter((c) => c.thirdParty).length],
    ['Cookies', r.cookies.summary?.total ?? '—'],
    ['Fingerprinting patterns', r.fingerprinting.signals.filter((s) => s.level === 'pattern').length],
    ['Blocked by QuietWeb', r.blocking.blockedByQuietWeb],
    ['Tracking cookies', r.cookies.summary?.tracking ?? '—'],
    ['Duration', formatDuration(r.analysis.durationMs)],
  ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>QuietWeb report — ${e(r.website.host)}</title><style>${css}</style></head><body><div class="wrap">
<div class="brand">◆ QuietWeb · Privacy report</div>
<h1>${e(r.website.host)}</h1>
<div class="muted">Generated ${e(new Date(r.generatedAt).toLocaleString())} · Analysis started ${e(new Date(r.analysis.startedAt).toLocaleString())} · Observed for ${e(formatDuration(r.analysis.durationMs))}</div>
${r.synthetic ? '<p class="warn"><b>Synthetic demonstration data.</b> This report was generated from QuietWeb’s demo mode, not from real browsing.</p>' : ''}
<div class="hero"><div><div class="score">${sc.score ?? '—'}</div><div class="muted">/ 100</div></div>
<div><div class="pill">${e(sc.exposure ? EXPOSURE_LABEL[sc.exposure] : 'Insufficient data')}</div>
<p style="margin:8px 0 0">${sc.status === 'ok' ? `Coverage: ${e(sc.coverage.level)} (${sc.coverage.percent}%). Methodology v${e(METHODOLOGY_VERSION)}.` : e(sc.insufficientReason ?? '')}</p>
<p class="muted" style="margin:6px 0 0;font-size:12px">This score is an estimate based on observable browser activity, not a definitive assessment of the website’s privacy practices.</p></div></div>
<h2>Summary</h2><div class="grid">${tiles.map(([k, v]) => `<div class="tile"><b>${e(v)}</b><span class="muted">${e(k)}</span></div>`).join('')}</div>
<h2>Score deductions</h2>${
    sc.deductions.length
      ? `<table><tr><th>Factor</th><th>Points</th><th>Reasons</th></tr>${sc.deductions
          .map((d) => `<tr><td>${e(d.label)}</td><td>−${d.points} <span class="muted">(max ${d.max})</span></td><td><ul>${d.reasons.map((x) => `<li>${e(x)}</li>`).join('')}</ul></td></tr>`)
          .join('')}</table>`
      : '<p class="muted">No deductions.</p>'
  }
<h2>Methodology</h2><table><tr><th>Factor</th><th>Rule</th></tr>${Object.values(r.score.methodology)
    .map((f) => `<tr><td>${e(f.label)} <span class="muted">(max ${f.max})</span></td><td>${e(f.rule)}</td></tr>`)
    .join('')}</table>
<h2>Known trackers</h2>${
    r.trackers.length
      ? `<table><tr><th>Domain</th><th>Organisation</th><th>Category</th><th>Requests</th><th>Blocked</th></tr>${r.trackers
          .map(
            (t) =>
              `<tr><td>${e(t.host)}${t.synthetic ? ' <span class="pill">synthetic</span>' : ''}</td><td>${e(t.organisation ?? '—')}</td><td><span class="dot" style="background:${e(CATEGORY_INFO[t.category as keyof typeof CATEGORY_INFO]?.color ?? '#999')}"></span>${e(CATEGORY_INFO[t.category as keyof typeof CATEGORY_INFO]?.label ?? t.category)}</td><td>${t.requests}</td><td>${t.blocked}</td></tr>`,
          )
          .join('')}</table>`
      : '<p class="muted">No known trackers observed.</p>'
  }
<h2>External connections</h2><table><tr><th>Site</th><th>Category</th><th>Requests</th><th>Hosts</th></tr>${r.connections
    .filter((c) => c.thirdParty)
    .map((c) => `<tr><td>${e(c.site)}</td><td>${e(CATEGORY_INFO[c.category as keyof typeof CATEGORY_INFO]?.label ?? c.category)}</td><td>${c.requests}</td><td class="muted">${e(c.hosts.join(', '))}</td></tr>`)
    .join('') || '<tr><td colspan="4" class="muted">No third-party connections.</td></tr>'}</table>
<h2>Fingerprinting observations</h2>
<p class="muted">Instrumentation ${r.fingerprinting.instrumentationActive ? 'was active' : 'did not report'} on this page. Evidence levels: observed API access → pattern consistent with fingerprinting → confirmed known provider.</p>
${
    r.fingerprinting.signals.length
      ? `<table><tr><th>Signal</th><th>Level</th><th>Reasoning</th></tr>${r.fingerprinting.signals
          .map((s) => `<tr><td>${e(s.title)}</td><td>${e(s.level)} · ${e(s.confidence)}</td><td><ul>${s.reasoning.map((x) => `<li>${e(x)}</li>`).join('')}</ul>${s.scripts.length ? `<div class="muted">Scripts: ${e(s.scripts.join(', '))}</div>` : ''}</td></tr>`)
          .join('')}</table>`
      : '<p class="muted">No fingerprinting signals.</p>'
  }
${r.fingerprinting.observedApis.length ? `<p class="muted">Observed APIs: ${e(r.fingerprinting.observedApis.slice(0, 40).map((a) => `${a.api} (${a.count})`).join(', '))}</p>` : ''}
<h2>Cookies</h2>${
    r.cookies.summary
      ? `<p>${r.cookies.summary.total} cookies · ${r.cookies.summary.thirdParty} third-party · ${r.cookies.summary.persistent} persistent · ${r.cookies.summary.tracking} known tracking · ${r.cookies.summary.partitioned} partitioned. <span class="muted">Cookie values are never read into reports.</span></p>`
      : '<p class="muted">Cookies were not analysed.</p>'
  }
${
    r.cookies.list.length
      ? `<table><tr><th>Name</th><th>Domain</th><th>Type</th><th>Flags</th><th>Tracking</th></tr>${r.cookies.list
          .slice(0, 300)
          .map(
            (c) =>
              `<tr><td>${e(c.name)}</td><td>${e(c.domain)}${c.thirdParty ? ' <span class="pill">3rd</span>' : ''}</td><td>${c.session ? 'Session' : `Persistent (${c.lifetimeDays ?? '?'}d)`}</td><td>${[c.secure && 'Secure', c.httpOnly && 'HttpOnly', `SameSite=${c.sameSite}`, c.partitioned && 'Partitioned'].filter(Boolean).map((x) => e(x)).join(', ')}</td><td>${c.tracking.known ? e(c.tracking.reason ?? 'yes') : '—'}</td></tr>`,
          )
          .join('')}</table>`
      : ''
  }
<h2>Permissions</h2>${
    r.permissions
      ? `<table><tr><th>Capability</th><th>Permission state</th><th>API available</th></tr>${Object.entries(r.permissions.states)
          .map(([k, v]) => `<tr><td>${e(k)}</td><td>${e(v)}</td><td>${e(r.permissions?.available[k as keyof typeof r.permissions.available] ?? 'unknown')}</td></tr>`)
          .join('')}</table>`
      : '<p class="muted">Permission states unavailable for this page.</p>'
  }
<h2>Blocking</h2><p>Protection ${r.blocking.protectionEnabled ? 'enabled' : 'disabled'} · ${r.blocking.blockedByQuietWeb} requests confirmed blocked by QuietWeb · ${r.blocking.blockedByOther} blocked by another client/extension · ${r.blocking.matchedButLoaded} matched a rule but loaded (exception applied).</p>
<h2>Recommendations</h2>${r.recommendations.length ? `<ul>${r.recommendations.map((x) => `<li><b>${e(x.title)}</b> — ${e(x.detail)}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}
<h2>Limitations</h2><ul>${r.limitations.map((x) => `<li>${e(x)}</li>`).join('')}</ul>
<p class="muted" style="margin-top:28px;font-size:12px">Tracker data: ${e(r.dataset.source)} (${e(r.dataset.license)}), version ${e(r.dataset.version)}. Generated locally by QuietWeb — no data left your device.</p>
</div></body></html>`;
}
