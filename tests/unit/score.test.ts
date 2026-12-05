import { describe, expect, it } from 'vitest';
import { computeScore, exposureFor, FACTORS } from '../../src/core/score';
import { applyFingerprintBatch } from '../../src/core/session';
import { analyzeFingerprinting } from '../../src/core/fingerprint';
import { T0, classifier, req, session } from './helpers';

const NOW = T0 + 10_000;

describe('score', () => {
  it('reports insufficient data instead of a number', () => {
    const s = session();
    req(s, 'https://news.example.com/a.js');
    const r = computeScore({ session: s, classifier, now: NOW });
    expect(r.status).toBe('insufficient');
    expect(r.score).toBeNull();
  });

  it('reports insufficient for restricted pages', () => {
    const s = session();
    s.status = 'restricted';
    expect(computeScore({ session: s, classifier, now: NOW }).insufficientReason).toMatch(/cannot be analysed/);
  });

  it('a clean first-party page scores 100', () => {
    const s = session();
    for (let i = 0; i < 5; i++) req(s, `https://news.example.com/${i}.js`);
    s.cookies = { total: 0, firstParty: 0, thirdParty: 0, tracking: 0, session: 0, persistent: 0, longLived: 0, insecure: 0, noSameSite: 0, httpOnly: 0, partitioned: 0, sameSiteNone: 0, analysedAt: NOW } as never;
    const r = computeScore({ session: s, classifier, now: NOW });
    expect(r.score).toBe(100);
    expect(r.exposure).toBe('low');
  });

  it('deducts for trackers, is explainable and stays within caps', () => {
    const s = session();
    for (let i = 0; i < 3; i++) req(s, `https://news.example.com/${i}.js`);
    req(s, 'https://ad.doubleclick.net/a.js');
    req(s, 'https://www.google-analytics.com/g.js');
    req(s, 'https://connect.facebook.net/sdk.js');
    const r = computeScore({ session: s, classifier, now: NOW });
    expect(r.status).toBe('ok');
    const kt = r.deductions.find((d) => d.factor === 'known_trackers')!;
    expect(kt.points).toBeGreaterThan(0);
    expect(kt.points).toBeLessThanOrEqual(FACTORS.known_trackers.max);
    expect(kt.reasons.join(' ')).toMatch(/Google|Meta/);
    expect(r.score).toBe(100 - r.deductions.reduce((a, d) => a + d.points, 0));
  });

  it('blocked trackers do not count against the page', () => {
    const s = session();
    for (let i = 0; i < 3; i++) req(s, `https://news.example.com/${i}.js`);
    req(s, 'https://ad.doubleclick.net/a.js', { outcome: 'blocked' });
    const r = computeScore({ session: s, classifier, now: NOW });
    expect(r.deductions.find((d) => d.factor === 'known_trackers')).toBeUndefined();
  });

  it('fingerprinting patterns deduct points', () => {
    const s = session();
    for (let i = 0; i < 3; i++) req(s, `https://news.example.com/${i}.js`);
    applyFingerprintBatch(s, { d: { 'canvas.toDataURL': 1, 'audio.OfflineAudioContext': 1 }, s: {}, x: { canvasTextReadbacks: 1, offlineAudio: 1, oscillators: 1, compressors: 1 } }, true, T0);
    const r = computeScore({ session: s, classifier, now: NOW });
    expect(r.deductions.find((d) => d.factor === 'fingerprinting')!.points).toBeGreaterThanOrEqual(10);
  });

  it('exposure bands', () => {
    expect(exposureFor(100)).toBe('low');
    expect(exposureFor(85)).toBe('low');
    expect(exposureFor(70)).toBe('moderate');
    expect(exposureFor(45)).toBe('elevated');
    expect(exposureFor(10)).toBe('high');
  });
});

describe('fingerprinting evidence levels', () => {
  it('single API reads are observed, never patterns', () => {
    const s = session();
    applyFingerprintBatch(s, { d: { 'canvas.toDataURL': 1 }, s: {}, x: { canvasReadbacks: 1 } }, true, T0);
    const fa = analyzeFingerprinting(s, classifier);
    expect(fa.signals.every((x) => x.level !== 'pattern' && x.weight === 0)).toBe(true);
  });
  it('canvas text read-back by a third party is a high-confidence pattern', () => {
    const s = session();
    applyFingerprintBatch(s, { d: { 'canvas.toDataURL': 2 }, s: { 'canvas.toDataURL': ['fp.vendor.example'] }, x: { canvasTextReadbacks: 2 } }, true, T0);
    const sig = analyzeFingerprinting(s, classifier).signals.find((x) => x.id === 'canvas-text-readback')!;
    expect(sig).toMatchObject({ level: 'pattern', confidence: 'high' });
  });
  it('the audio pattern requires the full oscillator + compressor graph', () => {
    const s = session();
    applyFingerprintBatch(s, { d: {}, s: {}, x: { offlineAudio: 1 } }, true, T0);
    expect(analyzeFingerprinting(s, classifier).signals.find((x) => x.id === 'audio-stack')).toBeUndefined();
  });
});
