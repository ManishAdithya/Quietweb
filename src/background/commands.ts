import rulesetSizes from '../generated/rulesets.json';
import { getClassifier } from '../core/classifier';
import { parseUserDomain, registrableDomain } from '../core/domain';
import { CommandSchema, ContentMessageSchema, SettingsPatchSchema, SettingsSchema, type Command, type ContentMessage } from '../core/messages';
import { isGloballyPaused, SETTINGS_LIMITS } from '../core/rules';
import { computeScore } from '../core/score';
import { applyFingerprintBatch, applyPermissions } from '../core/session';
import type { CookieInfo, Settings, Snapshot } from '../core/types';
import { uid } from '../core/util';
import { applyRetention, clearAll, deleteSnapshotById, getSnapshot, listSnapshotMeta, listTrackerStats, putSnapshot, storageEstimate, isQuotaError } from '../storage/db';
import { saveSettings } from '../storage/settings';
import { applyRules, ruleStatus } from './blocking';
import { collectCookies, removeCookies } from './cookies';
import { checkForUpdate, datasetStatus, resetDataset } from './dataset';
import { scriptStatus, syncContentScripts, hasHostAccess } from './scripts';
import { attachWebRequestListeners } from './network';
import { store } from './store';
import { weeklySummary } from './weekly';
import { broadcast, sessionOrPlaceholder } from './ui';

const EXT_ORIGIN = () => new URL(chrome.runtime.getURL('')).origin;

function isExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  const origin = sender.origin ?? (sender.url ? new URL(sender.url).origin : '');
  return origin === EXT_ORIGIN();
}

/** Single writer for settings: validate, persist, then apply side effects. */
let settingsChain: Promise<unknown> = Promise.resolve();
export function mutateSettings(fn: (s: Settings) => Settings): Promise<Settings> {
  const run = settingsChain.then(async () => {
    const next = fn(structuredClone(store.settings));
    const parsed = SettingsSchema.parse(next) as Settings;
    const prevMonitoring = store.settings.monitoring.instrumentFingerprinting;
    store.settings = parsed;
    await saveSettings(parsed);
    await applyRules(parsed);
    if (prevMonitoring !== parsed.monitoring.instrumentFingerprinting) await syncContentScripts(parsed);
    refreshAllBadges();
    return parsed;
  });
  settingsChain = run.catch(() => undefined);
  return run;
}

// ---------------- badge ----------------
const badgeTimers = new Map<number, ReturnType<typeof setTimeout>>();
export function updateBadge(tabId: number): void {
  if (badgeTimers.has(tabId)) return;
  badgeTimers.set(
    tabId,
    setTimeout(() => {
      badgeTimers.delete(tabId);
      const s = store.sessions.get(tabId);
      const show = store.settings.monitoring.showBadge && s && s.status === 'monitoring';
      const n = show ? Object.values(s.domains).filter((d) => d.tracker).length : 0;
      const protectedSite = s && store.settings.protection.enabled && !isGloballyPaused(store.settings) && !store.settings.allowlist.includes(s.site) && !((store.settings.pause.sites[s.site] ?? 0) > Date.now());
      chrome.action.setBadgeText({ tabId, text: n ? String(Math.min(n, 999)) : '' }).catch(() => undefined);
      chrome.action.setBadgeBackgroundColor({ tabId, color: protectedSite ? '#0e7490' : '#64748b' }).catch(() => undefined);
      chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' })?.catch(() => undefined);
    }, 400),
  );
}
export function refreshAllBadges(): void {
  for (const id of store.sessions.keys()) updateBadge(id);
}

// ---------------- content scripts ----------------
const rate = new Map<number, { windowStart: number; n: number }>();
function allowRate(tabId: number): boolean {
  const now = Date.now();
  const r = rate.get(tabId);
  if (!r || now - r.windowStart > 1000) {
    rate.set(tabId, { windowStart: now, n: 1 });
    if (rate.size > 500) rate.clear();
    return true;
  }
  r.n++;
  return r.n <= 40;
}

function handleContent(msg: ContentMessage, sender: chrome.runtime.MessageSender): void {
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number') return;
  const s = store.sessions.get(tabId);
  if (!s || s.status !== 'monitoring') return;
  if (!allowRate(tabId)) {
    s.instrumentation.droppedEvents++;
    return;
  }
  const isTop = sender.frameId === 0;
  switch (msg.t) {
    case 'cs:hello':
      s.instrumentation.frames++;
      break;
    case 'cs:fp':
      applyFingerprintBatch(s, msg.batch, isTop, Date.now());
      if (msg.dropped) s.instrumentation.droppedEvents += msg.dropped;
      break;
    case 'cs:perm':
      if (!isTop) return; // permission state is reported for the top-level document only
      applyPermissions(s, { states: msg.states, available: msg.available, policy: msg.policy, secureContext: msg.secureContext, updatedAt: Date.now() });
      break;
  }
  store.touch(tabId);
}

// ---------------- snapshots ----------------
async function buildSnapshot(tabId: number, label?: string): Promise<Snapshot> {
  const s = store.sessions.get(tabId);
  if (!s || s.status !== 'monitoring') throw new Error('There is no analysed page in this tab to save.');
  let cookieList: CookieInfo[] = [];
  try {
    cookieList = (await collectCookies(s)).list;
  } catch {
    /* cookies optional */
  }
  const copy = structuredClone(s);
  if (copy.requests.length > 600) {
    copy.droppedRequests += copy.requests.length - 600;
    copy.requests = copy.requests.slice(-600);
  }
  const score = computeScore({ session: copy, classifier: getClassifier() });
  const st = store.settings;
  return {
    id: uid('snap_'),
    savedAt: Date.now(),
    label: label?.trim() || `${s.host} · ${new Date().toLocaleString()}`,
    site: s.site,
    host: s.host,
    url: s.url,
    durationMs: Math.max(0, s.updatedAt - s.startedAt),
    protection: { enabled: st.protection.enabled && !isGloballyPaused(st), categories: st.protection.categories, sitePaused: st.allowlist.includes(s.site) || (st.pause.sites[s.site] ?? 0) > Date.now() },
    session: copy,
    cookieList,
    score,
    datasetVersion: getClassifier().meta.version,
    synthetic: false,
  };
}

async function saveSnapshotSafe(snap: Snapshot): Promise<void> {
  try {
    await putSnapshot(snap);
  } catch (e) {
    if (isQuotaError(e)) throw new Error('Browser storage is full. Delete older saved analyses or shorten retention in Settings.', { cause: e });
    throw e;
  }
}

// ---------------- before/after comparison run ----------------
let compareBusy = false;
async function waitForNewSession(tabId: number, prevSessionId: string | undefined, timeoutMs = 20_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const s = store.sessions.get(tabId);
    if (s && s.sessionId !== prevSessionId && s.status === 'monitoring') return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('The page did not reload in time.');
}

async function compareRun(tabId: number, seconds: number): Promise<{ unprotected: string; protected: string }> {
  if (compareBusy) throw new Error('A comparison is already running.');
  const s0 = store.sessions.get(tabId);
  if (!s0 || s0.status !== 'monitoring') throw new Error('Open and load a website in this tab first.');
  if (!store.settings.protection.enabled || isGloballyPaused(store.settings)) throw new Error('Turn tracker protection on first — the comparison temporarily pauses it for one run.');
  if (store.settings.allowlist.includes(s0.site)) throw new Error('This site is allowlisted. Remove it from the allowlist to compare.');
  compareBusy = true;
  const site = s0.site;
  const progress = (phase: string, pct: number) => broadcast({ t: 'compare', tabId, phase, pct });
  try {
    progress('Pausing protection for this site and reloading…', 5);
    await mutateSettings((st) => ({ ...st, pause: { ...st.pause, sites: { ...st.pause.sites, [site]: Date.now() + (seconds * 2 + 90) * 1000 } } }));
    let prev = store.sessions.get(tabId)?.sessionId;
    await chrome.tabs.reload(tabId, { bypassCache: true });
    await waitForNewSession(tabId, prev);
    for (let i = 0; i < seconds; i++) {
      progress(`Observing without protection… ${seconds - i}s`, 10 + (i / seconds) * 35);
      await new Promise((r) => setTimeout(r, 1000));
    }
    const a = await buildSnapshot(tabId, `${site} — without protection`);
    a.protection.sitePaused = true;
    a.protection.enabled = false;
    await saveSnapshotSafe(a);

    progress('Re-enabling protection and reloading…', 50);
    await mutateSettings((st) => {
      const sites = { ...st.pause.sites };
      delete sites[site];
      return { ...st, pause: { ...st.pause, sites } };
    });
    prev = store.sessions.get(tabId)?.sessionId;
    await chrome.tabs.reload(tabId, { bypassCache: true });
    await waitForNewSession(tabId, prev);
    for (let i = 0; i < seconds; i++) {
      progress(`Observing with protection… ${seconds - i}s`, 55 + (i / seconds) * 40);
      await new Promise((r) => setTimeout(r, 1000));
    }
    const b = await buildSnapshot(tabId, `${site} — with protection`);
    await saveSnapshotSafe(b);
    progress('Done', 100);
    return { unprotected: a.id, protected: b.id };
  } catch (e) {
    // Never leave protection paused by accident.
    await mutateSettings((st) => {
      const sites = { ...st.pause.sites };
      delete sites[site];
      return { ...st, pause: { ...st.pause, sites } };
    }).catch(() => undefined);
    progress(`Failed: ${e instanceof Error ? e.message : String(e)}`, 0);
    throw e;
  } finally {
    compareBusy = false;
  }
}

// ---------------- commands ----------------
async function handleCommand(cmd: Command): Promise<unknown> {
  switch (cmd.t) {
    case 'getState':
      return {
        settings: store.settings,
        settingsRecovered: store.settingsRecovered,
        dataset: { meta: getClassifier().meta, status: datasetStatus },
        rules: ruleStatus,
        scripts: scriptStatus,
        hostAccess: await hasHostAccess(),
        fileAccess: await chrome.extension.isAllowedFileSchemeAccess().catch(() => false),
        rulesetSizes,
        version: chrome.runtime.getManifest().version,
      };
    case 'getSession':
      return sessionOrPlaceholder(cmd.tabId);
    case 'listTabs': {
      const tabs = await chrome.tabs.query({});
      return tabs
        .filter((t) => typeof t.id === 'number')
        .map((t) => {
          const s = store.sessions.get(t.id!);
          let host = '';
          try {
            host = t.url ? new URL(t.url).hostname : '';
          } catch {
            /* ignore */
          }
          return {
            tabId: t.id!,
            windowId: t.windowId,
            active: t.active,
            host: s?.host || host,
            status: s?.status ?? 'idle',
            requests: s?.counters.total ?? 0,
            trackers: s ? Object.values(s.domains).filter((d) => d.tracker).length : 0,
            incognito: t.incognito,
          };
        });
    }
    case 'getCookies': {
      const s = store.sessions.get(cmd.tabId);
      if (!s) return { list: [], errors: ['No analysed page in this tab.'] };
      const r = await collectCookies(s);
      store.touch(cmd.tabId);
      return r;
    }
    case 'removeCookies': {
      const r = await removeCookies(cmd.cookies);
      const s = store.sessions.get(cmd.tabId);
      if (s) {
        await collectCookies(s).catch(() => undefined);
        store.touch(cmd.tabId);
      }
      return r;
    }
    case 'updateSettings': {
      const patch = SettingsPatchSchema.parse(cmd.patch);
      return mutateSettings((s) => ({
        ...s,
        ...patch,
        protection: patch.protection ? { ...s.protection, ...patch.protection, categories: { ...s.protection.categories, ...(patch.protection.categories ?? {}) } } : s.protection,
        monitoring: patch.monitoring ? { ...s.monitoring, ...patch.monitoring } : s.monitoring,
        retention: patch.retention ? { ...s.retention, ...patch.retention } : s.retention,
        dataset: patch.dataset ? { ...s.dataset, ...patch.dataset } : s.dataset,
        sharing: patch.sharing ? { ...s.sharing, ...patch.sharing } : s.sharing,
      }));
    }
    case 'setSiteProtection': {
      const site = registrableDomain(cmd.site);
      return mutateSettings((s) => {
        const allow = new Set(s.allowlist);
        if (cmd.enabled) allow.delete(site);
        else {
          if (allow.size >= SETTINGS_LIMITS.allowlist) throw new Error('Allowlist is full.');
          allow.add(site);
        }
        const sites = { ...s.pause.sites };
        if (cmd.enabled) delete sites[site];
        return { ...s, allowlist: [...allow].sort(), pause: { ...s.pause, sites } };
      });
    }
    case 'pause': {
      const until = Date.now() + cmd.minutes * 60_000;
      return mutateSettings((s) =>
        cmd.site ? { ...s, pause: { ...s.pause, sites: { ...s.pause.sites, [registrableDomain(cmd.site)]: until } } } : { ...s, pause: { ...s.pause, globalUntil: until } },
      );
    }
    case 'resume':
      return mutateSettings((s) => {
        if (!cmd.site) return { ...s, pause: { ...s.pause, globalUntil: null } };
        const sites = { ...s.pause.sites };
        delete sites[registrableDomain(cmd.site)];
        return { ...s, pause: { ...s.pause, sites } };
      });
    case 'addCustomRule': {
      const domain = parseUserDomain(cmd.domain);
      if (!domain) throw new Error('Enter a valid domain such as tracker.example.com');
      let scopeSite: string | undefined;
      if (cmd.scopeSite) {
        const sc = parseUserDomain(cmd.scopeSite);
        if (!sc) throw new Error('The “only on site” value is not a valid domain.');
        scopeSite = registrableDomain(sc);
      }
      return mutateSettings((s) => {
        if (s.customRules.length >= SETTINGS_LIMITS.customRules) throw new Error('Custom rule limit reached.');
        if (s.customRules.some((r) => r.domain === domain && r.action === cmd.action && r.scopeSite === scopeSite)) throw new Error('An identical rule already exists.');
        return { ...s, customRules: [...s.customRules, { id: uid('r_'), domain, action: cmd.action, scopeSite, enabled: true, createdAt: Date.now() }] };
      });
    }
    case 'removeCustomRule':
      return mutateSettings((s) => ({ ...s, customRules: s.customRules.filter((r) => r.id !== cmd.id) }));
    case 'toggleCustomRule':
      return mutateSettings((s) => ({ ...s, customRules: s.customRules.map((r) => (r.id === cmd.id ? { ...r, enabled: cmd.enabled } : r)) }));
    case 'setTrackerDomain':
      return mutateSettings((s) => {
        const block = new Set(s.blockedTrackerDomains);
        const unblock = new Set(s.unblockedTrackerDomains);
        block.delete(cmd.domain);
        unblock.delete(cmd.domain);
        if (cmd.mode === 'block') block.add(cmd.domain);
        if (cmd.mode === 'unblock') unblock.add(cmd.domain);
        return { ...s, blockedTrackerDomains: [...block].sort(), unblockedTrackerDomains: [...unblock].sort() };
      });
    case 'saveSnapshot': {
      const snap = await buildSnapshot(cmd.tabId, cmd.label);
      await saveSnapshotSafe(snap);
      return { id: snap.id };
    }
    case 'listSnapshots':
      return listSnapshotMeta();
    case 'getSnapshot':
      return (await getSnapshot(cmd.id)) ?? null;
    case 'deleteSnapshot':
      await deleteSnapshotById(cmd.id);
      return true;
    case 'renameSnapshot': {
      const s = await getSnapshot(cmd.id);
      if (!s) throw new Error('Saved analysis not found.');
      await putSnapshot({ ...s, label: cmd.label.trim() || s.label });
      return true;
    }
    case 'getWeeklySummary':
      return weeklySummary();
    case 'getTrackerStats':
      return listTrackerStats();
    case 'clearAllData': {
      await clearAll();
      const ids = [...store.sessions.keys()];
      store.sessions.clear();
      for (const id of ids) store.touch(id);
      return true;
    }
    case 'reloadTab':
      await chrome.tabs.reload(cmd.tabId, { bypassCache: !!cmd.bypassCache });
      return true;
    case 'getDiagnostics': {
      let records = 0;
      for (const s of store.sessions.values()) records += s.requests.length;
      return {
        uptimeMs: Date.now() - store.startedAt,
        sessions: store.sessions.size,
        retainedRequestRecords: records,
        stats: store.stats,
        rules: ruleStatus,
        scripts: scriptStatus,
        dataset: datasetStatus,
        storage: await storageEstimate(),
      };
    }
    case 'compareRun':
      return compareRun(cmd.tabId, cmd.seconds);
    case 'checkDatasetUpdate':
      if (!store.settings.dataset.allowRemoteUpdates) throw new Error('Enable dataset updates in Settings first.');
      return checkForUpdate();
    case 'resetDataset':
      return resetDataset();
    case 'permissionsChanged':
      attachWebRequestListeners();
      await syncContentScripts(store.settings);
      return true;
  }
}

export function registerMessageHandler(): void {
  chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (isExtensionPage(sender)) {
      const parsed = CommandSchema.safeParse(msg);
      if (!parsed.success) {
        store.stats.rejectedMessages++;
        sendResponse({ ok: false, error: 'Invalid command' });
        return false;
      }
      store
        .whenReady()
        .then(() => handleCommand(parsed.data))
        .then((data) => sendResponse({ ok: true, data }))
        .catch((e) => sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) }));
      return true;
    }
    // Content scripts: untrusted page-derived data. Never privileged.
    if (sender.tab) {
      const parsed = ContentMessageSchema.safeParse(msg);
      if (!parsed.success) {
        store.stats.rejectedMessages++;
        return false;
      }
      store.run(() => handleContent(parsed.data, sender));
    }
    return false;
  });
}

export async function runRetention(): Promise<void> {
  try {
    await applyRetention(store.settings.retention.snapshotsDays, store.settings.retention.trackerStatsDays);
  } catch (e) {
    store.stats.storageErrors++;
    store.stats.lastStorageError = String(e);
  }
}
