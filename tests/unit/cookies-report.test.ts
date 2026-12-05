import { describe, expect, it } from 'vitest';
import { classifyCookie, removalWarning, summarizeCookies, type RawCookie } from '../../src/core/cookies';
import { buildReport, reportToHtml } from '../../src/core/report';
import { computeScore } from '../../src/core/score';
import { makeDemoSession } from '../../src/core/demo';
import { escapeHtml } from '../../src/core/util';
import { T0, classifier, req, session, settings } from './helpers';

const raw = (p: Partial<RawCookie> & { value?: string }): RawCookie =>
  ({ name: 'x', domain: 'news.example.com', path: '/', hostOnly: true, secure: true, httpOnly: false, sameSite: 'lax', session: true, storeId: '0', ...p }) as RawCookie;

describe('cookie classification', () => {
  it('recognises documented tracking cookie names', () => {
    const c = classifyCookie(raw({ name: '_ga', session: false, expirationDate: T0 / 1000 + 400 * 86400 }), 'example.com', classifier, T0);
    expect(c.tracking).toMatchObject({ known: true, entity: 'Google Analytics' });
    expect(c.lifetimeDays).toBe(400);
  });
  it('flags cookies set by tracker domains as third-party tracking', () => {
    const c = classifyCookie(raw({ name: 'IDX', domain: '.doubleclick.net', sameSite: 'no_restriction' }), 'example.com', classifier, T0);
    expect(c).toMatchObject({ thirdParty: true, sameSite: 'no_restriction', domain: 'doubleclick.net' });
    expect(c.tracking.known).toBe(true);
  });
  it('never copies the cookie value', () => {
    const c = classifyCookie(raw({ name: 'sid', value: 'SUPER-SECRET' }), 'example.com', classifier, T0);
    expect(JSON.stringify(c)).not.toContain('SUPER-SECRET');
  });
  it('detects partitioned cookies and gives removal warnings', () => {
    const c = classifyCookie(raw({ name: 'session_id', partitionKey: { topLevelSite: 'https://example.com' } }), 'example.com', classifier, T0);
    expect(c.partitioned).toBe(true);
    expect(c.hint).toBe('auth');
    expect(removalWarning(c)).toMatch(/log you out/);
    expect(removalWarning({ hint: null, thirdParty: true, name: 'z' })).toBeNull();
  });
  it('summarises attributes', () => {
    const list = [
      classifyCookie(raw({ name: '_fbp', secure: false, session: false, expirationDate: T0 / 1000 + 500 * 86400 }), 'example.com', classifier, T0),
      classifyCookie(raw({ name: 'theme', httpOnly: true }), 'example.com', classifier, T0),
    ];
    expect(summarizeCookies(list, true, T0)).toMatchObject({ total: 2, tracking: 1, insecure: 1, longLived: 1, httpOnly: 1, session: 1, persistent: 1 });
  });
});

describe('reports', () => {
  it('escape hostile values in HTML output', () => {
    const s = session('https://evil.example/');
    s.host = '<img src=x onerror=alert(1)>';
    for (let i = 0; i < 4; i++) req(s, `https://evil.example/${i}.js`);
    const score = computeScore({ session: s, classifier, now: T0 + 5000 });
    const html = reportToHtml(buildReport({ session: s, cookieList: [], score, settings: settings(), classifier, now: T0 + 5000 }));
    expect(html).not.toContain('<img src=x');
    expect(html).toContain(escapeHtml('<img src=x onerror=alert(1)>'));
    expect(html).toContain("default-src 'none'");
  });
  it('contain limitations, methodology and no cookie values or store ids', () => {
    const { session: s, cookies } = makeDemoSession(classifier, false, T0);
    const score = computeScore({ session: s, classifier, now: T0 + 60_000 });
    const r = buildReport({ session: s, cookieList: cookies, score, settings: settings(), classifier, now: T0 + 60_000 });
    expect(r.synthetic).toBe(true);
    expect(r.limitations.length).toBeGreaterThan(3);
    expect(r.score.methodology.known_trackers.max).toBe(40);
    const json = JSON.stringify(r);
    expect(json).not.toMatch(/"value"/);
    expect(json).not.toMatch(/"storeId"/);
    expect(reportToHtml(r)).toMatch(/Synthetic demonstration data/);
  });
  it('demo mode with protection blocks trackers', () => {
    const off = makeDemoSession(classifier, false, T0).session;
    const on = makeDemoSession(classifier, true, T0).session;
    expect(on.counters.blocked).toBeGreaterThan(0);
    expect(off.counters.blocked).toBe(0);
    const sOff = computeScore({ session: off, classifier, now: T0 + 60_000 }).score!;
    const sOn = computeScore({ session: on, classifier, now: T0 + 60_000 }).score!;
    expect(sOn).toBeGreaterThan(sOff);
  });
});
