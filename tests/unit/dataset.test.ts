import { describe, expect, it } from 'vitest';
import { compileDataset } from '../../src/core/datasetCompiler';
import { Classifier, validateDataset } from '../../src/core/classifier';

const meta = { source: 'test', url: 'https://example.com', commit: 'abcdef123', commitDate: '2026-01-01T00:00:00Z', license: 'CC', licenseUrl: 'https://example.com/l', attribution: 'test' };
const services = { version: '1', services: [{ name: 'Pay Co', category: 'payment', domains: ['pay.example'] }] } as never;
const lab = { entities: [], services: [] } as never;

describe('dataset compiler', () => {
  const raw = {
    categories: {
      Advertising: [{ 'Ad Corp': { 'https://adcorp.example': ['adcorp.example', 'ads.adcorp.example', 'BAD DOMAIN!'] } }],
      Analytics: [{ 'Metric Inc': { 'https://metric.example': ['metric.example'] } }],
      FingerprintingInvasive: [{ 'Ad Corp': { 'https://adcorp.example': ['fp.adcorp.example'] } }],
      Email: [{ 'Mail Spy': { 'https://mail.example': ['mail.example'] } }],
    },
  };

  it('compiles entities, skips invalid domains and email lists', () => {
    const r = compileDataset(raw, meta, services, lab);
    expect(r.skipped).toBe(1);
    expect(() => validateDataset(r.dataset)).toThrow(/too few/);
    const ds = r.dataset as never;
    const c = new Classifier(ds);
    expect(c.classify('x.ads.adcorp.example')).toMatchObject({ entity: 'Ad Corp', tracker: true });
    expect(c.classify('fp.adcorp.example').category).toBe('fingerprinting');
    expect(c.classify('metric.example').category).toBe('analytics');
    expect(c.classify('mail.example').category).toBe('unknown');
    expect(c.classify('pay.example').category).toBe('payment');
  });

  it('generates valid DNR rules that exclude the same organisation', () => {
    const r = compileDataset(raw, meta, services, lab);
    const rules = r.rulesets.advertising as { id: number; action: { type: string }; condition: { requestDomains: string[]; excludedInitiatorDomains?: string[] } }[];
    expect(rules.length).toBe(1);
    expect(rules[0].action.type).toBe('block');
    expect(rules[0].condition.requestDomains).toContain('adcorp.example');
    expect(rules[0].condition.excludedInitiatorDomains).toContain('adcorp.example');
    const ids = Object.values(r.rulesets).flat().map((x) => (x as { id: number }).id);
    expect(ids.every((id) => Number.isInteger(id) && id > 0)).toBe(true);
  });

  it('rejects malformed input', () => {
    expect(() => compileDataset({} as never, meta, services, lab)).toThrow();
  });
});
