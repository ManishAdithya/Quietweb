import { z } from 'zod';
import { API_KEYS, EXTRA_KEYS } from './fingerprint';
import { normalizeHost } from './domain';
import { DEFAULT_SETTINGS, SETTINGS_LIMITS } from './rules';
import type { Settings } from './types';

/**
 * Every message crossing a trust boundary is validated here.
 *  - Content-script messages carry page-derived (untrusted) data: strict shapes, bounded sizes.
 *  - Privileged commands are only accepted from QuietWeb's own extension pages (checked in background).
 */

const host = z.string().max(253).refine((h) => normalizeHost(h) !== null, 'invalid host');
const site = host;
const tabId = z.number().int().min(0).max(2 ** 31);
const smallInt = z.number().int().min(0).max(10_000_000);

// ---------- content script -> background ----------
const permState = z.enum(['granted', 'denied', 'prompt', 'unsupported', 'unknown']);
const permName = z.enum([
  'camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-write',
  'persistent-storage', 'midi', 'screen-wake-lock', 'local-fonts', 'storage-access', 'window-management',
]);

export const FingerprintBatchSchema = z.object({
  d: z.record(z.string().max(64), smallInt).refine((r) => Object.keys(r).length <= 80 && Object.keys(r).every((k) => API_KEYS.has(k)), 'unknown api key'),
  s: z.record(z.string().max(64), z.array(z.string().max(253)).max(6)).refine((r) => Object.keys(r).length <= 80),
  x: z.record(z.string().max(32), smallInt).refine((r) => Object.keys(r).every((k) => (EXTRA_KEYS as readonly string[]).includes(k)), 'unknown extra'),
  kinds: z.array(z.enum(['audio', 'video'])).max(2).optional(),
});

export const ContentMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('cs:hello'), top: z.boolean() }),
  z.object({ t: z.literal('cs:fp'), batch: FingerprintBatchSchema, dropped: smallInt.optional() }),
  z.object({
    t: z.literal('cs:perm'),
    states: z.partialRecord(permName, permState),
    available: z.partialRecord(permName, z.boolean()),
    policy: z.partialRecord(permName, z.boolean().nullable()),
    secureContext: z.boolean().nullable(),
  }),
]);
export type ContentMessage = z.infer<typeof ContentMessageSchema>;

// ---------- settings ----------
const category = z.enum(['advertising', 'analytics', 'social', 'fingerprinting', 'cryptomining']);
export const CustomRuleSchema = z.object({
  id: z.string().max(40),
  domain: host,
  action: z.enum(['block', 'allow']),
  scopeSite: site.optional(),
  enabled: z.boolean(),
  createdAt: z.number(),
});

export const SettingsSchema = z.object({
  v: z.literal(1),
  onboardingDone: z.boolean(),
  protection: z.object({ enabled: z.boolean(), categories: z.record(category, z.boolean()) }),
  allowlist: z.array(site).max(SETTINGS_LIMITS.allowlist),
  customRules: z.array(CustomRuleSchema).max(SETTINGS_LIMITS.customRules),
  blockedTrackerDomains: z.array(host).max(SETTINGS_LIMITS.blockedTrackerDomains),
  unblockedTrackerDomains: z.array(host).max(SETTINGS_LIMITS.unblockedTrackerDomains),
  pause: z.object({ globalUntil: z.number().nullable(), sites: z.record(z.string().max(253), z.number()) }),
  monitoring: z.object({
    instrumentFingerprinting: z.boolean(),
    maxRequestsPerTab: z.number().int().min(200).max(10_000),
    showBadge: z.boolean(),
  }),
  retention: z.object({
    snapshotsDays: z.number().int().min(1).max(365),
    trackerStatsDays: z.number().int().min(1).max(365),
    keepTrackerStats: z.boolean(),
  }),
  dataset: z.object({ allowRemoteUpdates: z.boolean() }),
  // added later: settings saved before it existed get the default instead of being "recovered"
  sharing: z.object({ weeklyCounts: z.boolean() }).default({ weeklyCounts: true }),
});

/** Parse stored settings, falling back to defaults field-by-field where possible. */
export function parseSettings(raw: unknown): { settings: Settings; recovered: boolean } {
  const direct = SettingsSchema.safeParse(raw);
  if (direct.success) return { settings: direct.data as Settings, recovered: false };
  if (raw && typeof raw === 'object') {
    const merged = { ...DEFAULT_SETTINGS, ...(raw as object) } as Record<string, unknown>;
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      const field = (SettingsSchema.shape as Record<string, z.ZodType>)[key];
      const r = field?.safeParse(merged[key]);
      if (r?.success) out[key] = r.data;
    }
    const again = SettingsSchema.safeParse(out);
    if (again.success) return { settings: again.data as Settings, recovered: true };
  }
  return { settings: structuredClone(DEFAULT_SETTINGS), recovered: raw !== undefined };
}

// ---------- UI -> background commands ----------
const cookieRef = z.object({
  name: z.string().max(400),
  domain: z.string().max(260),
  path: z.string().max(1024),
  storeId: z.string().max(64),
  secure: z.boolean(),
  partitionTopLevelSite: z.string().max(300).optional(),
});

export const CommandSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('getState') }),
  z.object({ t: z.literal('getSession'), tabId }),
  z.object({ t: z.literal('listTabs') }),
  z.object({ t: z.literal('getCookies'), tabId }),
  z.object({ t: z.literal('removeCookies'), tabId, cookies: z.array(cookieRef).min(1).max(500) }),
  z.object({ t: z.literal('updateSettings'), patch: z.record(z.string(), z.unknown()) }),
  z.object({ t: z.literal('setSiteProtection'), site, enabled: z.boolean() }),
  z.object({ t: z.literal('pause'), site: site.optional(), minutes: z.number().int().min(1).max(24 * 60) }),
  z.object({ t: z.literal('resume'), site: site.optional() }),
  z.object({ t: z.literal('addCustomRule'), domain: z.string().max(300), action: z.enum(['block', 'allow']), scopeSite: z.string().max(300).optional() }),
  z.object({ t: z.literal('removeCustomRule'), id: z.string().max(40) }),
  z.object({ t: z.literal('toggleCustomRule'), id: z.string().max(40), enabled: z.boolean() }),
  z.object({ t: z.literal('setTrackerDomain'), domain: host, mode: z.enum(['block', 'unblock', 'default']) }),
  z.object({ t: z.literal('saveSnapshot'), tabId, label: z.string().max(80).optional() }),
  z.object({ t: z.literal('listSnapshots') }),
  z.object({ t: z.literal('getSnapshot'), id: z.string().max(40) }),
  z.object({ t: z.literal('deleteSnapshot'), id: z.string().max(40) }),
  z.object({ t: z.literal('renameSnapshot'), id: z.string().max(40), label: z.string().max(80) }),
  z.object({ t: z.literal('getTrackerStats') }),
  z.object({ t: z.literal('getWeeklySummary') }),
  z.object({ t: z.literal('clearAllData') }),
  z.object({ t: z.literal('reloadTab'), tabId, bypassCache: z.boolean().optional() }),
  z.object({ t: z.literal('getDiagnostics') }),
  z.object({ t: z.literal('compareRun'), tabId, seconds: z.number().int().min(4).max(60) }),
  z.object({ t: z.literal('checkDatasetUpdate') }),
  z.object({ t: z.literal('resetDataset') }),
  z.object({ t: z.literal('permissionsChanged') }),
]);
export type Command = z.infer<typeof CommandSchema>;

export const PortMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('subscribe'), tabId: tabId.nullable(), mode: z.enum(['summary', 'full']) }),
]);
export type PortMessage = z.infer<typeof PortMessageSchema>;

export const UI_PORT = 'quietweb-ui';

/** Narrow patch allowed through updateSettings (lists are managed through dedicated commands). */
export const SettingsPatchSchema = SettingsSchema.pick({ onboardingDone: true, protection: true, monitoring: true, retention: true, dataset: true })
  .partial()
  // no default here, or every patch would switch sharing back on
  .extend({ sharing: z.object({ weeklyCounts: z.boolean() }).optional() });
