import { describe, expect, it } from 'vitest';
import { addPage, buildReport, emptyTally, parseReport, topCompanies, weekStart } from '../../src/core/weekly';
import { CommandSchema, parseSettings } from '../../src/core/messages';
import { DEFAULT_SETTINGS } from '../../src/core/rules';

const ID = '3f1c2a7e-8b4d-4c9a-9e2f-1a2b3c4d5e6f';
const NOW = Date.UTC(2026, 11, 9, 12); // Wednesday 9 Dec 2026

describe('weekly counts', () => {
  it('finds the Monday (UTC) of the week', () => {
    expect(weekStart(NOW)).toBe('2026-12-07');
    expect(weekStart(Date.UTC(2026, 11, 7, 0))).toBe('2026-12-07');
    expect(weekStart(Date.UTC(2026, 11, 13, 23, 59))).toBe('2026-12-07');
    expect(weekStart(Date.UTC(2026, 11, 14))).toBe('2026-12-14');
  });

  it('counts pages, distinct sites, blocked and companies once per page', () => {
    let t = emptyTally('2026-12-07');
    t = addPage(t, 'news.com', 4, ['Google', 'Google', 'Meta']);
    t = addPage(t, 'news.com', 2, ['Google']);
    t = addPage(t, 'shop.com', -1, ['Bad<script>']);
    expect(t.pages).toBe(3);
    expect(t.siteHashes).toHaveLength(2);
    expect(t.blocked).toBe(6);
    expect(t.companies).toEqual({ Google: 2, Meta: 1 });
    expect(JSON.stringify(t)).not.toContain('news.com');
  });

  it('builds a report without site names and with at most five companies', () => {
    const t = { ...emptyTally('2026-12-07'), pages: 9, blocked: 30, siteHashes: ['a', 'b'], companies: { A: 1, B: 6, C: 3, D: 3, E: 2, F: 5 } };
    const r = buildReport(ID, t, '1.2.0');
    expect(r).toMatchObject({ id: ID, week: '2026-12-07', blocked: 30, sites: 2, pages: 9, version: '1.2.0' });
    expect(r.top.map((c) => c.name)).toEqual(['B', 'F', 'C', 'D', 'E']);
    expect(topCompanies({ X: 1 }, 5)).toEqual([{ name: 'X', count: 1 }]);
    expect(parseReport(JSON.parse(JSON.stringify(r)), NOW)).toEqual(r);
  });

  it('rejects anything malformed', () => {
    const ok = { id: ID, week: '2026-12-07', blocked: 1, sites: 1, pages: 1, top: [], version: '1.0.0' };
    expect(parseReport(ok, NOW)).not.toBeNull();
    for (const bad of [
      null,
      'x',
      { ...ok, id: 'not-a-uuid' },
      { ...ok, week: '2026-12-08' }, // not a Monday
      { ...ok, week: '2025-01-06' }, // too old
      { ...ok, week: '2027-01-04' }, // future
      { ...ok, blocked: -1 },
      { ...ok, blocked: 1.5 },
      { ...ok, pages: 1e9 },
      { ...ok, sites: 50, pages: 1 },
      { ...ok, version: '<b>' },
      { ...ok, top: new Array(6).fill({ name: 'A', count: 1 }) },
      { ...ok, top: [{ name: '<img src=x>', count: 1 }] },
      { ...ok, top: [{ name: 'A', count: 'many' }] },
    ])
      expect(parseReport(bad, NOW)).toBeNull();
  });
});

describe('weekly counts setting', () => {
  it('is on by default and old saved settings still load cleanly', () => {
    expect(DEFAULT_SETTINGS.sharing.weeklyCounts).toBe(true);
    const { sharing: _omit, ...old } = DEFAULT_SETTINGS;
    const { settings, recovered } = parseSettings(old);
    expect(recovered).toBe(false);
    expect(settings.sharing.weeklyCounts).toBe(true);
  });

  it('a settings patch about something else does not switch sharing back on', () => {
    const cmd = CommandSchema.parse({ t: 'updateSettings', patch: { onboardingDone: true } });
    expect(cmd.t === 'updateSettings' && 'sharing' in cmd.patch).toBe(false);
    const off = CommandSchema.parse({ t: 'updateSettings', patch: { sharing: { weeklyCounts: false } } });
    expect(off.t === 'updateSettings' && off.patch.sharing).toEqual({ weeklyCounts: false });
  });
});
