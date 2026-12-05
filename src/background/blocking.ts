import { buildRulePlan, rulesetId } from '../core/rules';
import { TRACKER_CATEGORIES, type Settings } from '../core/types';
import rulesetSizes from '../generated/rulesets.json';

/**
 * Applies the rule plan to Chrome's Declarative Net Request engine. Calls are serialised
 * so rapid toggling never interleaves partial updates.
 */

export interface RuleStatus {
  ok: boolean;
  error?: string;
  appliedAt: number;
  enabledRulesets: string[];
  dynamicRules: number;
  sessionRules: number;
  staticRules: number;
  dynamicLimit: number;
  conflicts: string[];
  truncated: number;
}

export let ruleStatus: RuleStatus = {
  ok: true,
  appliedAt: 0,
  enabledRulesets: [],
  dynamicRules: 0,
  sessionRules: 0,
  staticRules: 0,
  dynamicLimit: 5000,
  conflicts: [],
  truncated: 0,
};

let chain: Promise<void> = Promise.resolve();
const ALL_RULESETS = TRACKER_CATEGORIES.map(rulesetId);

export function applyRules(settings: Settings): Promise<void> {
  chain = chain.then(() => doApply(settings)).catch((e) => {
    ruleStatus = { ...ruleStatus, ok: false, error: String(e?.message ?? e), appliedAt: Date.now() };
  });
  return chain;
}

async function doApply(settings: Settings): Promise<void> {
  const dnr = chrome.declarativeNetRequest;
  const plan = buildRulePlan(settings);
  const limit =
    (dnr as unknown as { MAX_NUMBER_OF_DYNAMIC_RULES?: number }).MAX_NUMBER_OF_DYNAMIC_RULES ??
    (dnr as unknown as { MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES?: number }).MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES ??
    5000;
  let truncated = 0;
  let dynamic = plan.dynamic;
  if (dynamic.length > limit) {
    truncated = dynamic.length - limit;
    dynamic = dynamic.slice(0, limit);
  }

  const enabled = await dnr.getEnabledRulesets();
  const want = new Set(plan.rulesets);
  const enableRulesetIds = ALL_RULESETS.filter((id) => want.has(id) && !enabled.includes(id));
  const disableRulesetIds = ALL_RULESETS.filter((id) => !want.has(id) && enabled.includes(id));
  if (enableRulesetIds.length || disableRulesetIds.length) {
    await dnr.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });
  }

  const existing = await dnr.getDynamicRules();
  await dnr.updateDynamicRules({ removeRuleIds: existing.map((r) => r.id), addRules: dynamic });
  const existingSession = await dnr.getSessionRules();
  await dnr.updateSessionRules({ removeRuleIds: existingSession.map((r) => r.id), addRules: plan.session });

  const sizes = rulesetSizes as Record<string, number>;
  ruleStatus = {
    ok: truncated === 0,
    error: truncated ? `${truncated} custom rule(s) exceed Chrome's dynamic rule limit (${limit}) and were not applied.` : undefined,
    appliedAt: Date.now(),
    enabledRulesets: plan.rulesets,
    dynamicRules: dynamic.length,
    sessionRules: plan.session.length,
    staticRules: plan.rulesets.reduce((s, id) => s + (sizes[id.replace('quietweb_', '')] ?? 0), 0),
    dynamicLimit: limit,
    conflicts: plan.conflicts,
    truncated,
  };
  scheduleExpiry(settings);
}

/** Alarm for the earliest temporary pause expiry (alarms survive worker suspension). */
function scheduleExpiry(settings: Settings): void {
  const now = Date.now();
  const times = [settings.pause.globalUntil ?? 0, ...Object.values(settings.pause.sites)].filter((t) => t > now);
  if (!times.length) {
    void chrome.alarms.clear('pause-expiry');
    return;
  }
  void chrome.alarms.create('pause-expiry', { when: Math.min(...times) + 250 });
}

/** Drop expired pauses; returns a new settings object if anything changed. */
export function withExpiredPausesRemoved(s: Settings, now = Date.now()): Settings | null {
  let changed = false;
  const sites: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.pause.sites)) {
    if (v > now) sites[k] = v;
    else changed = true;
  }
  let globalUntil = s.pause.globalUntil;
  if (globalUntil !== null && globalUntil <= now) {
    globalUntil = null;
    changed = true;
  }
  return changed ? { ...s, pause: { globalUntil, sites } } : null;
}
