import { describe, expect, it } from 'vitest';
import { buildRulePlan, enabledRulesets, makeMatcher, PRIORITY } from '../../src/core/rules';
import { T0, classifier, settings } from './helpers';
import rulesetCounts from '../../src/generated/rulesets.json';

const input = (host: string, topSite = 'example.com') => ({
  host,
  site: host.split('.').slice(-2).join('.'),
  topSite,
  type: 'script' as const,
  classification: classifier.classify(host),
});

describe('rule plan', () => {
  it('enables category rulesets except social by default', () => {
    expect(enabledRulesets(settings(), T0)).toEqual(['quietweb_advertising', 'quietweb_analytics', 'quietweb_fingerprinting', 'quietweb_cryptomining']);
  });
  it('disables everything while globally paused or turned off', () => {
    const st = settings();
    st.pause.globalUntil = T0 + 60_000;
    expect(buildRulePlan(st, T0)).toMatchObject({ dynamic: [], session: [], rulesets: [] });
    expect(buildRulePlan(st, T0 + 120_000).rulesets.length).toBe(4);
    const off = settings();
    off.protection.enabled = false;
    expect(buildRulePlan(off, T0).rulesets).toEqual([]);
  });
  it('builds allowlist, unblock, tracker and custom rules with correct priorities', () => {
    const st = settings({
      allowlist: ['shop.example'],
      unblockedTrackerDomains: ['cdn.tracker.net'],
      blockedTrackerDomains: ['evil.example', 'cdn.tracker.net'],
      customRules: [
        { id: 'a', domain: 'ads.foo.com', action: 'block', enabled: true, createdAt: T0 },
        { id: 'b', domain: 'ads.foo.com', action: 'allow', enabled: true, createdAt: T0 },
        { id: 'c', domain: 'off.foo.com', action: 'block', enabled: false, createdAt: T0 },
      ],
    });
    st.pause.sites['paused.example'] = T0 + 1000;
    const plan = buildRulePlan(st, T0);
    const prio = plan.dynamic.map((r) => r.priority ?? 0).sort((a, b) => b - a);
    expect(prio).toEqual([PRIORITY.allowlist, PRIORITY.unblock, PRIORITY.customAllow, PRIORITY.customBlock, PRIORITY.trackerBlock]);
    expect(plan.session[0]).toMatchObject({ priority: PRIORITY.pause, condition: { requestDomains: ['paused.example'] } });
    expect(plan.conflicts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(plan.dynamic.map((r) => r.id)).size).toBe(plan.dynamic.length);
    const tb = plan.dynamic.find((r) => r.priority === PRIORITY.trackerBlock)!;
    expect(tb.condition.requestDomains).toEqual(['evil.example']);
  });
  it('static rulesets were generated', () => {
    expect((rulesetCounts as Record<string, number>).advertising).toBeGreaterThan(100);
  });
});

describe('local matcher mirrors rule semantics', () => {
  it('matches enabled tracker categories only', () => {
    const m = makeMatcher(() => settings(), () => T0);
    expect(m(input('ad.doubleclick.net'))?.kind).toBe('category');
    expect(m(input('connect.facebook.net'))).toBeNull(); // social off by default
    expect(m(input('js.stripe.com'))).toBeNull();
    expect(m({ ...input('ad.doubleclick.net'), type: 'main_frame' as never })).toBeNull();
  });
  it('respects allowlist, site pause, unblock and custom rules', () => {
    const st = settings({ allowlist: ['example.com'] });
    expect(makeMatcher(() => st, () => T0)(input('ad.doubleclick.net'))).toBeNull();
    const p = settings();
    p.pause.sites['example.com'] = T0 + 5;
    expect(makeMatcher(() => p, () => T0)(input('ad.doubleclick.net'))).toBeNull();
    expect(makeMatcher(() => p, () => T0 + 10)(input('ad.doubleclick.net'))).not.toBeNull();
    const u = settings({ unblockedTrackerDomains: ['doubleclick.net'] });
    expect(makeMatcher(() => u, () => T0)(input('ad.doubleclick.net'))).toBeNull();
    const c = settings({ customRules: [{ id: 'x', domain: 'widgets.example.org', action: 'block', scopeSite: 'example.com', enabled: true, createdAt: T0 }] });
    expect(makeMatcher(() => c, () => T0)(input('a.widgets.example.org'))?.kind).toBe('custom');
    expect(makeMatcher(() => c, () => T0)(input('a.widgets.example.org', 'other.com'))).toBeNull();
  });
});
