import type { Classifier } from './classifier';
import { applyFingerprintBatch, applyPermissions, createSession, recordCompleted, recordError, recordRequestStart, type RuleMatcher } from './session';
import type { CookieInfo, TabSession } from './types';
import { summarizeCookies } from './cookies';

/**
 * SYNTHETIC demonstration data. Clearly flagged (`synthetic: true`) and rendered with a
 * persistent banner. Never mixed with real observations and never persisted as a real session.
 */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const DEMO_HOSTS: [string, string, number, boolean][] = [
  // host, resource type, weight, blocked-when-protected
  ['www.demo-news.example', 'script', 30, false],
  ['static.demo-news.example', 'image', 40, false],
  ['cdnjs.cloudflare.com', 'script', 6, false],
  ['fonts.gstatic.com', 'font', 5, false],
  ['securepubads.g.doubleclick.net', 'script', 14, true],
  ['pagead2.googlesyndication.com', 'image', 10, true],
  ['www.google-analytics.com', 'ping', 8, true],
  ['connect.facebook.net', 'script', 4, false],
  ['static.criteo.net', 'script', 6, true],
  ['ib.adnxs.com', 'xmlhttprequest', 7, true],
  ['cdn.taboola.com', 'script', 5, true],
  ['script.hotjar.com', 'script', 3, true],
  ['js.stripe.com', 'script', 2, false],
  ['api.demo-widgets.example', 'xmlhttprequest', 4, false],
  ['comments.demo-forum.example', 'sub_frame', 2, false],
  ['cdn.segment.com', 'script', 3, true],
];

export function makeDemoSession(classifier: Classifier, protectedMode = false, now = Date.now()): { session: TabSession; cookies: CookieInfo[] } {
  const r = rng(protectedMode ? 7 : 42);
  const start = now - 95_000;
  const session = createSession(-1, 'https://www.demo-news.example/world/today', classifier, start);
  session.synthetic = true;
  const matcher: RuleMatcher = ({ classification }) =>
    protectedMode && classification.tracker && classification.category !== 'social' ? { kind: 'category', label: `${classification.category} protection` } : null;
  let id = 0;
  for (const [host, type, weight, blockable] of DEMO_HOSTS) {
    for (let i = 0; i < weight; i++) {
      const ts = start + Math.floor(r() * 90_000);
      const rid = `demo${id++}`;
      const rec = recordRequestStart(
        session,
        { requestId: rid, url: `https://${host}/asset/${i}`, type, method: type === 'xmlhttprequest' ? 'POST' : 'GET', frameId: type === 'sub_frame' ? 0 : r() > 0.9 ? 3 : 0, initiator: host.includes('doubleclick') ? 'https://securepubads.g.doubleclick.net' : 'https://www.demo-news.example', timeStamp: ts },
        classifier,
        matcher,
        1500,
      );
      if (!rec) continue;
      if (protectedMode && blockable) recordError(session, rid, 'net::ERR_BLOCKED_BY_CLIENT', ts + 3);
      else recordCompleted(session, rid, 200, r() > 0.7, ts + Math.floor(20 + r() * 300));
    }
  }
  // Chained ad-tech (observed initiator relationships in the synthetic scenario).
  if (!protectedMode) {
    for (const [h, init] of [
      ['cm.g.doubleclick.net', 'https://ib.adnxs.com'],
      ['sync.taboola.com', 'https://static.criteo.net'],
      ['match.adsrvr.org', 'https://ib.adnxs.com'],
    ] as const) {
      const rid = `demo${id++}`;
      recordRequestStart(session, { requestId: rid, url: `https://${h}/sync`, type: 'image', method: 'GET', frameId: 0, initiator: init, timeStamp: start + 40_000 }, classifier, matcher, 1500);
      recordCompleted(session, rid, 200, false, start + 40_100);
    }
  }
  session.requests.sort((a, b) => a.ts - b.ts);
  applyFingerprintBatch(
    session,
    {
      d: protectedMode
        ? { 'navigator.userAgent': 4, 'screen.width': 2, 'intl.resolvedOptions': 1 }
        : {
            'navigator.userAgent': 12, 'navigator.platform': 3, 'navigator.languages': 4, 'navigator.hardwareConcurrency': 2, 'navigator.deviceMemory': 2,
            'screen.width': 6, 'screen.height': 6, 'screen.colorDepth': 2, 'window.devicePixelRatio': 3, 'intl.resolvedOptions': 2, 'date.getTimezoneOffset': 5,
            'canvas.toDataURL': 2, 'canvas2d.fillText': 4, 'webgl.getParameter': 34, 'webgl.getExtension': 3, 'navigator.plugins': 1, 'media.enumerateDevices': 1,
            'audio.OfflineAudioContext': 1, 'audio.createOscillator': 1, 'audio.createDynamicsCompressor': 1, 'navigator.maxTouchPoints': 1, 'uaData.getHighEntropyValues': 1,
          },
      s: protectedMode ? {} : { 'canvas.toDataURL': ['static.criteo.net'], 'webgl.getParameter': ['securepubads.g.doubleclick.net'], 'audio.OfflineAudioContext': ['cdn.taboola.com'] },
      x: protectedMode ? {} : { canvasTextDraws: 4, canvasReadbacks: 2, canvasTextReadbacks: 2, webglDebugInfo: 2, webglParams: 34, offlineAudio: 1, oscillators: 1, compressors: 1 },
    },
    true,
    now,
  );
  applyPermissions(session, {
    states: { camera: 'prompt', microphone: 'prompt', geolocation: 'denied', notifications: 'prompt', 'clipboard-read': 'prompt', 'clipboard-write': 'granted' },
    available: { camera: true, microphone: true, geolocation: true, notifications: true, 'clipboard-read': true, 'clipboard-write': true },
    policy: { camera: true, microphone: true, geolocation: true },
    secureContext: true,
    updatedAt: now,
  });
  session.updatedAt = now;
  const mk = (name: string, domain: string, opts: Partial<CookieInfo>): CookieInfo => ({
    key: `demo|${domain}|${name}`,
    name,
    domain,
    path: '/',
    hostOnly: false,
    secure: true,
    httpOnly: false,
    sameSite: 'lax',
    session: false,
    lifetimeDays: 395,
    partitioned: false,
    storeId: '0',
    site: domain.split('.').slice(-2).join('.'),
    thirdParty: !domain.endsWith('demo-news.example'),
    tracking: { known: false },
    hint: null,
    ...opts,
  });
  const cookies: CookieInfo[] = [
    mk('session_id', 'www.demo-news.example', { session: true, httpOnly: true, hint: 'auth', lifetimeDays: undefined }),
    mk('consent_v2', 'demo-news.example', { hint: 'consent', lifetimeDays: 180 }),
    mk('_ga', 'demo-news.example', { tracking: { known: true, reason: 'Cookie name matches a documented Google Analytics identifier', entity: 'Google Analytics' }, lifetimeDays: 400 }),
    mk('_fbp', 'demo-news.example', { tracking: { known: true, reason: 'Cookie name matches a documented Meta Pixel identifier', entity: 'Meta Pixel' }, lifetimeDays: 90 }),
    ...(protectedMode
      ? []
      : [
          mk('IDE', 'doubleclick.net', { sameSite: 'no_restriction', tracking: { known: true, reason: 'Cookie name matches a documented Google advertising identifier', entity: 'Google' }, lifetimeDays: 390 }),
          mk('uuid2', 'adnxs.com', { sameSite: 'no_restriction', tracking: { known: true, reason: 'Cookie name matches a documented Xandr identifier', entity: 'Xandr' }, lifetimeDays: 90 }),
          mk('cto_bundle', 'criteo.net', { sameSite: 'no_restriction', tracking: { known: true, reason: 'Cookie name matches a documented Criteo identifier', entity: 'Criteo' }, lifetimeDays: 396 }),
        ]),
    mk('theme', 'www.demo-news.example', { hint: 'preference', secure: false, lifetimeDays: 365 }),
    mk('__Host-csrf', 'www.demo-news.example', { session: true, httpOnly: true, sameSite: 'strict', hint: 'security', lifetimeDays: undefined }),
  ];
  session.cookies = summarizeCookies(cookies, true, now);
  return { session, cookies };
}
