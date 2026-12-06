import type { Classification, ResourceType, RuleMatch, Settings, TrackerCategory } from './types';
import { TRACKER_CATEGORIES } from './types';
import { registrableDomain } from './domain';

/**
 * Declarative Net Request rule generation (pure). Rule precedence uses priorities:
 *   200  session: temporary per-site pause            (allowAllRequests)
 *   100  dynamic: site allowlist / per-site protection off (allowAllRequests)
 *    50  dynamic: user un-blocked tracker domains     (allow)
 *    45  dynamic: custom allow rules                  (allow)
 *    40  dynamic: custom block rules                  (block)
 *    30  dynamic: individually blocked tracker domains (block)
 *     1  static : category rulesets                   (block)
 * Allow beats block at equal priority in DNR, and higher priority always wins.
 */

export const PRIORITY = { pause: 200, allowlist: 100, unblock: 50, customAllow: 45, customBlock: 40, trackerBlock: 30, category: 1 } as const;
export const RULE_IDS = { allowlist: 1, unblock: 2, trackerBlock: 3, customBase: 1000 } as const;
export const SESSION_RULE_BASE = 5000;

export const SUBRESOURCE_TYPES: chrome.declarativeNetRequest.ResourceType[] = [
  'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'webtransport', 'webbundle', 'other',
] as chrome.declarativeNetRequest.ResourceType[];
const FRAME_TYPES = ['main_frame', 'sub_frame'] as chrome.declarativeNetRequest.ResourceType[];

export const DEFAULT_SETTINGS: Settings = {
  v: 1,
  onboardingDone: false,
  protection: {
    enabled: true,
    categories: { advertising: true, analytics: true, social: false, fingerprinting: true, cryptomining: true },
  },
  allowlist: [],
  customRules: [],
  blockedTrackerDomains: [],
  unblockedTrackerDomains: [],
  pause: { globalUntil: null, sites: {} },
  monitoring: { instrumentFingerprinting: true, maxRequestsPerTab: 1500, showBadge: true },
  retention: { snapshotsDays: 30, trackerStatsDays: 30, keepTrackerStats: true },
  dataset: { allowRemoteUpdates: false },
  sharing: { weeklyCounts: true },
};

export function rulesetId(cat: TrackerCategory): string {
  return `quietweb_${cat}`;
}

export function isGloballyPaused(s: Settings, now = Date.now()): boolean {
  return s.pause.globalUntil !== null && s.pause.globalUntil > now;
}

export function activePausedSites(s: Settings, now = Date.now()): string[] {
  return Object.entries(s.pause.sites)
    .filter(([, until]) => until > now)
    .map(([site]) => site)
    .sort();
}

/** Static rulesets that should be enabled. */
export function enabledRulesets(s: Settings, now = Date.now()): string[] {
  if (!s.protection.enabled || isGloballyPaused(s, now)) return [];
  return TRACKER_CATEGORIES.filter((c) => s.protection.categories[c]).map(rulesetId);
}

export interface RulePlan {
  dynamic: chrome.declarativeNetRequest.Rule[];
  session: chrome.declarativeNetRequest.Rule[];
  rulesets: string[];
  conflicts: string[];
}

export function buildRulePlan(s: Settings, now = Date.now()): RulePlan {
  const dynamic: chrome.declarativeNetRequest.Rule[] = [];
  const session: chrome.declarativeNetRequest.Rule[] = [];
  const conflicts: string[] = [];
  const active = s.protection.enabled && !isGloballyPaused(s, now);

  if (active) {
    const allow = [...new Set(s.allowlist)].sort();
    if (allow.length)
      dynamic.push({
        id: RULE_IDS.allowlist,
        priority: PRIORITY.allowlist,
        action: { type: 'allowAllRequests' as chrome.declarativeNetRequest.RuleActionType },
        condition: { requestDomains: allow, resourceTypes: FRAME_TYPES },
      });
    const unblock = [...new Set(s.unblockedTrackerDomains)].sort();
    if (unblock.length)
      dynamic.push({
        id: RULE_IDS.unblock,
        priority: PRIORITY.unblock,
        action: { type: 'allow' as chrome.declarativeNetRequest.RuleActionType },
        condition: { requestDomains: unblock, resourceTypes: SUBRESOURCE_TYPES },
      });
    const blockDomains = [...new Set(s.blockedTrackerDomains)].filter((d) => !unblock.includes(d)).sort();
    for (const d of s.blockedTrackerDomains) if (unblock.includes(d)) conflicts.push(`${d} is both blocked and un-blocked; un-blocking wins.`);
    if (blockDomains.length)
      dynamic.push({
        id: RULE_IDS.trackerBlock,
        priority: PRIORITY.trackerBlock,
        action: { type: 'block' as chrome.declarativeNetRequest.RuleActionType },
        condition: { requestDomains: blockDomains, domainType: 'thirdParty' as chrome.declarativeNetRequest.DomainType, resourceTypes: SUBRESOURCE_TYPES },
      });

    s.customRules
      .filter((r) => r.enabled)
      .forEach((r, i) => {
        const condition: chrome.declarativeNetRequest.RuleCondition = { requestDomains: [r.domain], resourceTypes: SUBRESOURCE_TYPES };
        if (r.scopeSite) condition.initiatorDomains = [r.scopeSite];
        dynamic.push({
          id: RULE_IDS.customBase + i,
          priority: r.action === 'allow' ? PRIORITY.customAllow : PRIORITY.customBlock,
          action: { type: (r.action === 'allow' ? 'allow' : 'block') as chrome.declarativeNetRequest.RuleActionType },
          condition,
        });
        if (r.action === 'block') {
          if (allow.includes(registrableDomain(r.domain)))
            conflicts.push(`Custom block for ${r.domain} has no effect on ${r.domain} itself while it is allowlisted as a site.`);
          if (unblock.some((u) => r.domain === u || r.domain.endsWith('.' + u)))
            conflicts.push(`Custom block for ${r.domain} is overridden by un-blocked tracker ${r.domain}.`);
          if (s.customRules.some((o) => o.enabled && o.action === 'allow' && o.domain === r.domain))
            conflicts.push(`${r.domain} has both a custom block and a custom allow rule; allow wins.`);
        }
      });

    const paused = activePausedSites(s, now);
    if (paused.length)
      session.push({
        id: SESSION_RULE_BASE,
        priority: PRIORITY.pause,
        action: { type: 'allowAllRequests' as chrome.declarativeNetRequest.RuleActionType },
        condition: { requestDomains: paused, resourceTypes: FRAME_TYPES },
      });
  }
  return { dynamic, session, rulesets: enabledRulesets(s, now), conflicts };
}

function domainMatches(host: string, list: Iterable<string>): string | null {
  for (const d of list) if (host === d || host.endsWith('.' + d)) return d;
  return null;
}

/**
 * Local mirror of the rule semantics, used to label requests as "matches a QuietWeb rule".
 * It is an approximation (DNR is authoritative); a request only counts as BLOCKED when the
 * browser also reports ERR_BLOCKED_BY_CLIENT.
 */
export function makeMatcher(getSettings: () => Settings, now: () => number = Date.now) {
  return (input: { host: string; site: string; topSite: string; initiatorSite?: string; type: ResourceType; classification: Classification }): RuleMatch | null => {
    const s = getSettings();
    if (input.type === 'main_frame') return null;
    if (!s.protection.enabled || isGloballyPaused(s, now())) return null;
    if (s.allowlist.includes(input.topSite)) return null;
    if ((s.pause.sites[input.topSite] ?? 0) > now()) return null;
    if (domainMatches(input.host, s.unblockedTrackerDomains)) return null;
    const customAllow = s.customRules.find((r) => r.enabled && r.action === 'allow' && (input.host === r.domain || input.host.endsWith('.' + r.domain)));
    if (customAllow) return null;
    const custom = s.customRules.find(
      (r) => r.enabled && r.action === 'block' && (input.host === r.domain || input.host.endsWith('.' + r.domain)) && (!r.scopeSite || r.scopeSite === input.topSite || r.scopeSite === input.initiatorSite),
    );
    if (custom) return { kind: 'custom', label: `Custom rule: ${custom.domain}` };
    const td = domainMatches(input.host, s.blockedTrackerDomains);
    if (td) return { kind: 'tracker_domain', label: `Blocked tracker domain: ${td}` };
    const c = input.classification;
    if (c.tracker && s.protection.categories[c.category as TrackerCategory]) {
      return { kind: 'category', label: `${c.category} protection (${c.entity ?? c.matchedDomain})` };
    }
    return null;
  };
}

export const SETTINGS_LIMITS = {
  allowlist: 500,
  customRules: 1000,
  blockedTrackerDomains: 2000,
  unblockedTrackerDomains: 2000,
} as const;
