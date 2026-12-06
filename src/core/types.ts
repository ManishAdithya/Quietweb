/**
 * Shared domain model for QuietWeb. Pure types only — no browser APIs.
 * Everything here must be JSON-serialisable (persisted to IndexedDB and sent over extension messaging).
 */

export type Category =
  | 'advertising'
  | 'analytics'
  | 'social'
  | 'fingerprinting'
  | 'cryptomining'
  | 'cdn'
  | 'payment'
  | 'auth'
  | 'api'
  | 'content'
  | 'first_party'
  | 'unknown';

export type TrackerCategory = 'advertising' | 'analytics' | 'social' | 'fingerprinting' | 'cryptomining';
export const TRACKER_CATEGORIES: readonly TrackerCategory[] = [
  'advertising',
  'analytics',
  'social',
  'fingerprinting',
  'cryptomining',
];
export const BLOCK_CATEGORIES = TRACKER_CATEGORIES;

export type ClassificationSource = 'disconnect' | 'services' | 'lab' | 'none';

export interface Classification {
  category: Category;
  tracker: boolean;
  entity?: string;
  entityUrl?: string;
  /** The dataset key that matched (e.g. "doubleclick.net" for "ad.doubleclick.net"). */
  matchedDomain?: string;
  source: ClassificationSource;
  /** Secondary categories the dataset also lists this domain under. */
  tags: Category[];
  /** True for synthetic QuietWeb Lab classifications (*.localhost only). */
  synthetic: boolean;
}

export type ResourceType =
  | 'main_frame'
  | 'sub_frame'
  | 'stylesheet'
  | 'script'
  | 'image'
  | 'font'
  | 'object'
  | 'xmlhttprequest'
  | 'ping'
  | 'csp_report'
  | 'media'
  | 'websocket'
  | 'webtransport'
  | 'webbundle'
  | 'other';

export type RequestState =
  | 'pending'
  | 'ok'
  | 'error'
  /** Failed with ERR_BLOCKED_BY_CLIENT and a QuietWeb rule matches: blocked by QuietWeb. */
  | 'blocked'
  /** Failed with ERR_BLOCKED_BY_CLIENT but no QuietWeb rule matches: another extension/browser feature. */
  | 'blocked_other'
  | 'redirected';

export type RuleMatchKind = 'category' | 'custom' | 'tracker_domain';
export interface RuleMatch {
  kind: RuleMatchKind;
  label: string;
}

export interface RequestRecord {
  id: string;
  ts: number;
  host: string;
  site: string;
  scheme: string;
  /** Path only, truncated, never the query string or fragment. */
  path: string;
  type: ResourceType;
  method: string;
  thirdParty: boolean;
  /** Third-party by registrable domain but owned by the same organisation as the page. */
  sameEntity: boolean;
  category: Category;
  tracker: boolean;
  entity?: string;
  initiatorHost?: string;
  initiatorSite?: string;
  frameId: number;
  state: RequestState;
  statusCode?: number;
  fromCache?: boolean;
  error?: string;
  redirectedTo?: string;
  durationMs?: number;
  /** A QuietWeb blocking rule matches this request (computed locally). */
  ruleMatch?: RuleMatch | null;
}

export interface DomainStat {
  host: string;
  site: string;
  category: Category;
  tracker: boolean;
  entity?: string;
  synthetic?: boolean;
  thirdParty: boolean;
  sameEntity: boolean;
  requests: number;
  blocked: number;
  blockedOther: number;
  matchedNotBlocked: number;
  errors: number;
  insecure: number;
  types: Partial<Record<ResourceType, number>>;
  /** initiator site -> count (bounded). Only relationships actually observed in request initiators. */
  initiators: Record<string, number>;
  firstSeen: number;
  lastSeen: number;
  inSubframe: boolean;
}

export interface Navigation {
  ts: number;
  url: string;
  kind: 'load' | 'reload' | 'spa' | 'redirect' | 'restore';
}

export interface Counters {
  total: number;
  firstParty: number;
  thirdParty: number;
  trackerRequests: number;
  blocked: number;
  blockedOther: number;
  insecure: number;
  errors: number;
  cached: number;
  byCategory: Partial<Record<Category, number>>;
}

export interface ApiObservation {
  count: number;
  firstAt: number;
  lastAt: number;
  /** Hostnames of scripts on the call stack (first few calls only). */
  scripts: string[];
  inTop: boolean;
  inSubframe: boolean;
}

export interface FingerprintExtras {
  canvasTextDraws: number;
  canvasReadbacks: number;
  canvasTextReadbacks: number;
  fontsDistinct: number;
  measureText: number;
  fontChecks: number;
  webglDebugInfo: number;
  webglParams: number;
  offlineAudio: number;
  oscillators: number;
  compressors: number;
  rtcPeers: number;
  rtcDataChannels: number;
  rtcOffers: number;
  mediaStreams: number;
  mediaStreamKinds: string[];
  geoDelivered: number;
}

export interface FingerprintState {
  apis: Record<string, ApiObservation>;
  extras: FingerprintExtras;
}

export type PermissionName =
  | 'camera'
  | 'microphone'
  | 'geolocation'
  | 'notifications'
  | 'clipboard-read'
  | 'clipboard-write'
  | 'persistent-storage'
  | 'midi'
  | 'screen-wake-lock'
  | 'local-fonts'
  | 'storage-access'
  | 'window-management';

export type PermissionStateValue = 'granted' | 'denied' | 'prompt' | 'unsupported' | 'unknown';

export interface PermissionSnapshot {
  states: Partial<Record<PermissionName, PermissionStateValue>>;
  /** Whether the API surface exists in the page context. */
  available: Partial<Record<PermissionName, boolean>>;
  /** Whether the page's Permissions Policy allows the feature (null = cannot be determined). */
  policy: Partial<Record<PermissionName, boolean | null>>;
  secureContext: boolean | null;
  updatedAt: number;
}

export interface CookieSummary {
  total: number;
  firstParty: number;
  thirdParty: number;
  session: number;
  persistent: number;
  tracking: number;
  insecure: number;
  httpOnly: number;
  sameSiteNone: number;
  partitioned: number;
  longLived: number;
  fetchedAt: number;
}

export type SessionStatus = 'monitoring' | 'restricted' | 'no_permission' | 'idle';

export interface TabSession {
  v: 1;
  tabId: number;
  sessionId: string;
  url: string;
  host: string;
  site: string;
  scheme: string;
  entity?: string;
  startedAt: number;
  updatedAt: number;
  status: SessionStatus;
  restrictedReason?: string;
  navigations: Navigation[];
  requests: RequestRecord[];
  droppedRequests: number;
  counters: Counters;
  domains: Record<string, DomainStat>;
  fingerprint: FingerprintState;
  permissions: PermissionSnapshot | null;
  frames: { total: number; crossOrigin: number; hosts: string[] };
  instrumentation: { active: boolean; frames: number; lastEventAt?: number; droppedEvents: number };
  cookies: CookieSummary | null;
  redirectChain: string[];
  synthetic?: boolean;
}

export interface CookieInfo {
  key: string;
  name: string;
  domain: string;
  path: string;
  hostOnly: boolean;
  secure: boolean;
  httpOnly: boolean;
  sameSite: 'no_restriction' | 'lax' | 'strict' | 'unspecified';
  session: boolean;
  expirationDate?: number;
  lifetimeDays?: number;
  partitioned: boolean;
  partitionTopLevelSite?: string;
  storeId: string;
  site: string;
  thirdParty: boolean;
  tracking: { known: boolean; reason?: string; entity?: string };
  hint: 'auth' | 'consent' | 'preference' | 'security' | null;
}

export interface CustomRule {
  id: string;
  domain: string;
  action: 'block' | 'allow';
  scopeSite?: string;
  enabled: boolean;
  createdAt: number;
}

export interface Settings {
  v: 1;
  onboardingDone: boolean;
  protection: {
    enabled: boolean;
    categories: Record<TrackerCategory, boolean>;
  };
  allowlist: string[];
  customRules: CustomRule[];
  blockedTrackerDomains: string[];
  unblockedTrackerDomains: string[];
  pause: { globalUntil: number | null; sites: Record<string, number> };
  monitoring: {
    instrumentFingerprinting: boolean;
    maxRequestsPerTab: number;
    showBadge: boolean;
  };
  retention: {
    snapshotsDays: number;
    trackerStatsDays: number;
    keepTrackerStats: boolean;
  };
  dataset: { allowRemoteUpdates: boolean };
  /** Anonymous weekly counts sent to the QuietWeb website (see core/weekly.ts). On by default. */
  sharing: { weeklyCounts: boolean };
}

export interface ScoreDeduction {
  factor: FactorId;
  label: string;
  points: number;
  max: number;
  reasons: string[];
}

export type FactorId =
  | 'known_trackers'
  | 'third_party_exposure'
  | 'fingerprinting'
  | 'tracking_cookies'
  | 'cookie_security'
  | 'sensitive_apis'
  | 'insecure_transport';

export type ExposureLevel = 'low' | 'moderate' | 'elevated' | 'high';

export interface ScoreResult {
  status: 'ok' | 'insufficient';
  score: number | null;
  exposure: ExposureLevel | null;
  deductions: ScoreDeduction[];
  coverage: { level: 'low' | 'medium' | 'high'; percent: number; notes: string[] };
  insufficientReason?: string;
  methodologyVersion: string;
}

export interface Snapshot {
  id: string;
  savedAt: number;
  label: string;
  site: string;
  host: string;
  url: string;
  durationMs: number;
  protection: { enabled: boolean; categories: Record<TrackerCategory, boolean>; sitePaused: boolean };
  session: TabSession;
  cookieList: CookieInfo[];
  score: ScoreResult;
  datasetVersion: string;
  synthetic: boolean;
}

export interface TrackerStat {
  domain: string;
  entity?: string;
  category: Category;
  pages: number;
  requests: number;
  lastSeen: number;
}

export interface DatasetMeta {
  schema: number;
  version: string;
  source: string;
  sourceUrl: string;
  sourceCommit: string;
  sourceDate: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  entityCount: number;
  domainCount: number;
  serviceCount: number;
}
