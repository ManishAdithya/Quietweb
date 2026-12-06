import { describe, expect, it } from 'vitest';
import { companyStatus, groupCompanies, plainVerdict } from '../../src/core/plain';
import { summarize } from '../../src/core/session';
import { req, session } from './helpers';

describe('plain-language view', () => {
  it('groups outside domains into companies and leaves the site itself out', () => {
    const s = session();
    req(s, 'https://news.example.com/app.js');
    req(s, 'https://securepubads.g.doubleclick.net/tag.js');
    req(s, 'https://www.google-analytics.com/collect', { type: 'ping' });
    req(s, 'https://js.stripe.com/v3/');
    const companies = groupCompanies(Object.values(s.domains));
    expect(companies.some((c) => c.hosts.includes('news.example.com'))).toBe(false);
    expect(companies.find((c) => c.hosts.includes('js.stripe.com'))).toMatchObject({ tracker: false, category: 'payment' });
    expect(companies.filter((c) => c.tracker).length).toBeGreaterThanOrEqual(1);
    // trackers that got through are listed first, helpers last
    expect(companyStatus(companies[0]!)).toBe('through');
    expect(companyStatus(companies.at(-1)!)).toBe('helper');
    expect(summarize(s).companies).toEqual(companies);
  });

  it('only calls a tracker stopped when every request was blocked', () => {
    expect(companyStatus({ tracker: true, requests: 3, blocked: 3 })).toBe('stopped');
    expect(companyStatus({ tracker: true, requests: 3, blocked: 2 })).toBe('through');
    expect(companyStatus({ tracker: false, requests: 3, blocked: 0 })).toBe('helper');
  });

  it('gives one plain sentence for each situation', () => {
    const stopped = { tracker: true, requests: 2, blocked: 2 };
    const through = { tracker: true, requests: 1, blocked: 0 };
    const helper = { tracker: false, requests: 4, blocked: 0 };
    expect(plainVerdict([helper], true).tone).toBe('calm');
    expect(plainVerdict([stopped, stopped, helper], true)).toMatchObject({ tone: 'good', body: 'QuietWeb stopped 2 companies from following you on this page.' });
    expect(plainVerdict([stopped, through], true)).toMatchObject({ tone: 'warn', title: 'Mostly protected.' });
    expect(plainVerdict([through, through], false)).toMatchObject({ tone: 'bad', title: 'Protection is off on this site.' });
    expect(plainVerdict([through], false).body).toContain('1 tracking company is on this page');
  });
});
