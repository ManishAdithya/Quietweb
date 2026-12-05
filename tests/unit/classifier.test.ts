import { describe, expect, it } from 'vitest';
import { Classifier, bundledDataset, validateDataset } from '../../src/core/classifier';
import { classifier } from './helpers';

describe('Classifier', () => {
  it('classifies known trackers by longest suffix', () => {
    const c = classifier.classify('stats.g.doubleclick.net');
    expect(c).toMatchObject({ category: 'advertising', tracker: true, entity: 'Google', matchedDomain: 'doubleclick.net', source: 'disconnect' });
  });
  it('prefers a more specific service entry over a broader organisation', () => {
    expect(classifier.classify('accounts.google.com')).toMatchObject({ category: 'auth', tracker: false });
    expect(classifier.classify('www.google.com')).toMatchObject({ category: 'content', tracker: false });
  });
  it('keeps unknown hosts unknown', () => {
    expect(classifier.classify('unheard-of-widget-host.example')).toMatchObject({ category: 'unknown', tracker: false, source: 'none' });
  });
  it('rejects malformed input safely', () => {
    expect(classifier.classify('bad host!').category).toBe('unknown');
    expect(classifier.classify('').category).toBe('unknown');
  });
  it('never matches a bare TLD', () => {
    expect(classifier.classify('net').source).toBe('none');
  });
  it('labels synthetic lab entities', () => {
    expect(classifier.classify('s1.adnet-sim.localhost')).toMatchObject({ category: 'advertising', tracker: true, synthetic: true, source: 'lab' });
    expect(classifier.classify('cdn-sim.localhost')).toMatchObject({ category: 'cdn', tracker: false, synthetic: true });
  });
  it('caches results consistently', () => {
    const a = classifier.classify('google-analytics.com');
    expect(classifier.classify('GOOGLE-ANALYTICS.com')).toEqual(a);
  });
});

describe('validateDataset', () => {
  it('accepts the bundled dataset', () => {
    expect(() => validateDataset(bundledDataset)).not.toThrow();
    expect(bundledDataset.meta.domainCount).toBeGreaterThan(1000);
  });
  it('rejects malformed datasets', () => {
    expect(() => validateDataset(null)).toThrow();
    expect(() => validateDataset({ meta: {}, domains: 'x' })).toThrow();
  });
  it('a replaced dataset clears the cache', () => {
    const c = new Classifier(bundledDataset);
    expect(c.classify('doubleclick.net').tracker).toBe(true);
    c.replaceDataset({ ...bundledDataset, domains: {} });
    expect(c.classify('doubleclick.net').tracker).toBe(false);
  });
});
