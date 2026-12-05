import { describe, expect, it } from 'vitest';
import { makeMatcher } from '../../src/core/rules';
import {
  applyFingerprintBatch,
  recordRedirect,
  recordRequestStart,
  recordSpaNavigation,
  reviveSession,
  summarize,
} from '../../src/core/session';
import { T0, classifier, req, session, settings } from './helpers';

describe('request processing', () => {
  it('separates first-party, third-party, trackers and essential services', () => {
    const s = session();
    req(s, 'https://cdn.example.com/app.js');
    req(s, 'https://securepubads.g.doubleclick.net/tag.js?id=123');
    req(s, 'https://www.google-analytics.com/collect?uid=abc', { type: 'ping' });
    req(s, 'https://js.stripe.com/v3/');
    req(s, 'https://unknown-widget.example/w.js');
    expect(s.counters).toMatchObject({ total: 5, firstParty: 1, thirdParty: 4, trackerRequests: 2 });
    expect(s.domains['securepubads.g.doubleclick.net']).toMatchObject({ tracker: true, category: 'advertising', thirdParty: true });
    expect(s.domains['js.stripe.com'].category).toBe('payment');
    expect(s.domains['unknown-widget.example'].category).toBe('unknown');
  });

  it('never stores query strings', () => {
    const s = session();
    req(s, 'https://t.example.net/p.gif?email=alice@example.com&token=xyz');
    expect(JSON.stringify(s)).not.toContain('alice@example.com');
    expect(JSON.stringify(s)).not.toContain('token=xyz');
  });

  it('treats same-organisation domains as first party', () => {
    const s = session('https://www.youtube.com/watch');
    req(s, 'https://www.google.com/x.js');
    const d = s.domains['www.google.com'];
    expect(d.thirdParty).toBe(true);
    expect(d.sameEntity).toBe(true);
    expect(s.counters.thirdParty).toBe(0);
  });

  it('distinguishes QuietWeb blocks from other blockers and matched-but-loaded', () => {
    const s = session();
    req(s, 'https://ad.doubleclick.net/a.js', { outcome: 'blocked' });
    req(s, 'https://unknown-widget.example/w.js', { outcome: 'blocked' });
    req(s, 'https://ad.doubleclick.net/b.js', { outcome: 'ok' });
    expect(s.counters.blocked).toBe(1);
    expect(s.counters.blockedOther).toBe(1);
    expect(s.domains['ad.doubleclick.net']).toMatchObject({ blocked: 1, matchedNotBlocked: 1 });
    expect(s.requests.map((r) => r.state)).toEqual(['blocked', 'blocked_other', 'ok']);
  });

  it('does not mark rule matches when protection is disabled', () => {
    const s = session();
    const st = settings();
    st.protection.enabled = false;
    req(s, 'https://ad.doubleclick.net/a.js', { st, outcome: 'blocked' });
    expect(s.counters.blocked).toBe(0);
    expect(s.counters.blockedOther).toBe(1);
  });

  it('keeps counters exact while trimming the ring buffer', () => {
    const s = session();
    const m = makeMatcher(() => settings());
    for (let i = 0; i < 260; i++)
      recordRequestStart(s, { requestId: `r${i}`, url: `https://img${i % 7}.example.org/${i}.png`, type: 'image', method: 'GET', frameId: 0, timeStamp: T0 + i }, classifier, m, 200);
    expect(s.requests.length).toBe(200);
    expect(s.droppedRequests).toBe(60);
    expect(s.counters.total).toBe(260);
    expect(s.domains['img0.example.org'].requests).toBe(38);
  });

  it('ignores malformed URLs and normalises unknown types/methods', () => {
    const s = session();
    const m = makeMatcher(() => settings());
    expect(recordRequestStart(s, { requestId: 'x', url: '::::', type: 'script', method: 'GET', frameId: 0, timeStamp: T0 }, classifier, m, 100)).toBeNull();
    const r = recordRequestStart(s, { requestId: 'y', url: 'https://a.example.org/', type: 'weird', method: 'get; drop', frameId: 0, timeStamp: T0 }, classifier, m, 100);
    expect(r).toMatchObject({ type: 'other', method: 'OTHER' });
  });

  it('records redirects, insecure requests, frames and initiator relationships', () => {
    const s = session();
    const id = req(s, 'https://ad.doubleclick.net/r', { outcome: 'none' });
    recordRedirect(s, id, 'https://partner.adnxs.com/sync?uid=1', T0 + 200);
    expect(s.requests[0]).toMatchObject({ state: 'redirected', redirectedTo: 'partner.adnxs.com' });
    req(s, 'http://insecure.example.org/x.js');
    expect(s.counters.insecure).toBe(1);
    req(s, 'https://frames.example.net/f', { type: 'sub_frame', frameId: 0 });
    expect(s.frames).toMatchObject({ total: 1, crossOrigin: 1 });
    req(s, 'https://cm.adnxs.com/px', { initiator: 'https://ad.doubleclick.net', frameId: 3 });
    expect(s.domains['cm.adnxs.com'].initiators).toEqual({ 'doubleclick.net': 1 });
    expect(s.domains['cm.adnxs.com'].inSubframe).toBe(true);
  });

  it('tracks SPA navigations without duplicates', () => {
    const s = session();
    recordSpaNavigation(s, 'https://news.example.com/a?x=1', T0 + 1);
    recordSpaNavigation(s, 'https://news.example.com/a?x=2', T0 + 2);
    recordSpaNavigation(s, 'https://news.example.com/b', T0 + 3);
    expect(s.navigations.map((n) => n.url)).toEqual(['https://news.example.com/article/1', 'https://news.example.com/a', 'https://news.example.com/b']);
  });
});

describe('fingerprint batches', () => {
  it('ignores unknown keys and non-finite values', () => {
    const s = session();
    applyFingerprintBatch(s, { d: { 'canvas.toDataURL': 2, 'evil.key': 5, 'navigator.platform': Number.NaN }, s: { 'canvas.toDataURL': ['fp.example.net', 'bad host'] }, x: { canvasTextReadbacks: 1 } }, true, T0);
    expect(Object.keys(s.fingerprint.apis)).toEqual(['canvas.toDataURL']);
    expect(s.fingerprint.apis['canvas.toDataURL'].scripts).toEqual(['fp.example.net']);
    expect(s.fingerprint.extras.canvasTextReadbacks).toBe(1);
    expect(s.instrumentation.active).toBe(true);
  });
});

describe('persistence recovery', () => {
  it('revives a serialised session and rejects junk', () => {
    const s = session();
    req(s, 'https://ad.doubleclick.net/a.js');
    const raw = JSON.parse(JSON.stringify(s));
    delete raw.frames;
    delete raw.fingerprint;
    const revived = reviveSession(raw)!;
    expect(revived.frames).toEqual({ total: 0, crossOrigin: 0, hosts: [] });
    expect(revived.fingerprint.extras.canvasTextReadbacks).toBe(0);
    expect(revived.counters.total).toBe(1);
    expect(reviveSession(null)).toBeNull();
    expect(reviveSession({ v: 2 })).toBeNull();
    expect(reviveSession({ ...raw, requests: 'nope' })).toBeNull();
  });

  it('keeps tabs isolated', () => {
    const a = session('https://a.example.com/');
    const b = session('https://b.example.org/');
    req(a, 'https://ad.doubleclick.net/x');
    expect(summarize(a).trackerDomains).toBe(1);
    expect(summarize(b).trackerDomains).toBe(0);
    expect(b.counters.total).toBe(0);
  });
});
