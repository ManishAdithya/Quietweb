import { getClassifier } from '../core/classifier';
import { checkRestricted } from '../core/domain';
import { createSession } from '../core/session';
import type { Settings, TabSession, TrackerStat } from '../core/types';
import { bumpTrackerStats, deleteSession, isQuotaError, loadSessions, pruneSessions, putSessions } from '../storage/db';
import { DEFAULT_SETTINGS } from '../core/rules';
import { recordWeeklyPage } from './weekly';

/**
 * Central mutable state of the service worker. Everything important is persisted
 * (sessions -> IndexedDB, settings -> chrome.storage.local) so that MV3 worker
 * suspension/restart loses at most ~1.5 s of observations.
 */

type Listener = (tabId: number) => void;

const MAX_BUFFERED_EVENTS = 5000;
const FLUSH_DELAY = 1500;

class Store {
  sessions = new Map<number, TabSession>();
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  settingsRecovered = false;
  startedAt = Date.now();
  stats = {
    unattributedRequests: 0,
    prerenderIgnored: 0,
    droppedBeforeReady: 0,
    corruptedSessions: 0,
    storageErrors: 0,
    lastStorageError: '' as string,
    rejectedMessages: 0,
    duplicateEvents: 0,
  };
  lastMainFrame = new Map<number, number>();
  private ready = false;
  private queue: (() => void)[] = [];
  private dirty = new Set<number>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<Listener>();
  private readyResolvers: (() => void)[] = [];

  get isReady(): boolean {
    return this.ready;
  }

  whenReady(): Promise<void> {
    return this.ready ? Promise.resolve() : new Promise((r) => this.readyResolvers.push(r));
  }

  /** Run now if hydrated, otherwise buffer (bounded) until hydration completes. */
  run(fn: () => void): void {
    if (this.ready) {
      try {
        fn();
      } catch (e) {
        console.error('[quietweb] event handler failed', e);
      }
    } else if (this.queue.length < MAX_BUFFERED_EVENTS) this.queue.push(fn);
    else this.stats.droppedBeforeReady++;
  }

  async hydrate(): Promise<void> {
    try {
      const { sessions, corrupted } = await loadSessions();
      this.stats.corruptedSessions += corrupted;
      const tabs = await chrome.tabs.query({});
      const open = new Set(tabs.map((t) => t.id).filter((id): id is number => typeof id === 'number'));
      for (const s of sessions) if (open.has(s.tabId) && !this.sessions.has(s.tabId)) this.sessions.set(s.tabId, s);
      await pruneSessions(open);
    } catch (e) {
      console.warn('[quietweb] could not restore sessions', e);
      this.stats.storageErrors++;
      this.stats.lastStorageError = String(e);
    }
    this.ready = true;
    const q = this.queue;
    this.queue = [];
    for (const fn of q) this.run(fn);
    for (const r of this.readyResolvers) r();
    this.readyResolvers = [];
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  touch(tabId: number): void {
    this.dirty.add(tabId);
    for (const l of this.listeners) l(tabId);
    if (!this.flushTimer) this.flushTimer = setTimeout(() => void this.flush(), FLUSH_DELAY);
  }

  /** Start a fresh observation session for a tab (navigation / reload). */
  startSession(tabId: number, url: string, now: number, kind: 'load' | 'reload' | 'restore' = 'load'): TabSession {
    const prev = this.sessions.get(tabId);
    if (prev) {
      this.recordTrackerStats(prev);
      recordWeeklyPage(prev);
    }
    const r = checkRestricted(url);
    const s = createSession(tabId, url, getClassifier(), now, r.restricted ? 'restricted' : 'monitoring');
    if (r.restricted) s.restrictedReason = r.reason;
    if (kind !== 'load') s.navigations[0]!.kind = kind;
    this.sessions.set(tabId, s);
    this.touch(tabId);
    return s;
  }

  async removeTab(tabId: number): Promise<void> {
    const s = this.sessions.get(tabId);
    if (s) {
      this.recordTrackerStats(s);
      recordWeeklyPage(s);
    }
    this.sessions.delete(tabId);
    this.dirty.delete(tabId);
    this.lastMainFrame.delete(tabId);
    for (const l of this.listeners) l(tabId);
    await deleteSession(tabId).catch(() => undefined);
  }

  private pendingStats: TrackerStat[] = [];
  /** Aggregated tracker frequency — counts only, never which sites they were seen on. */
  private recordTrackerStats(s: TabSession): void {
    if (!this.settings.retention.keepTrackerStats || s.synthetic || s.status !== 'monitoring') return;
    for (const d of Object.values(s.domains)) {
      if (!d.tracker) continue;
      this.pendingStats.push({ domain: d.host, entity: d.entity, category: d.category, pages: 1, requests: d.requests, lastSeen: d.lastSeen });
    }
    if (this.pendingStats.length > 2000) this.pendingStats.splice(0, this.pendingStats.length - 2000);
  }

  async flush(): Promise<void> {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    const ids = [...this.dirty];
    this.dirty.clear();
    const list = ids.map((id) => this.sessions.get(id)).filter((s): s is TabSession => !!s && !s.synthetic);
    try {
      await putSessions(list);
    } catch (e) {
      this.stats.storageErrors++;
      this.stats.lastStorageError = String(e);
      if (isQuotaError(e)) {
        // Storage pressure: halve retained request records (counters stay exact) and retry once.
        for (const s of list) {
          const drop = Math.floor(s.requests.length / 2);
          s.requests.splice(0, drop);
          s.droppedRequests += drop;
        }
        await putSessions(list).catch(() => undefined);
      }
    }
    if (this.pendingStats.length) {
      const batch = this.pendingStats;
      this.pendingStats = [];
      await bumpTrackerStats(batch).catch((e) => {
        this.stats.storageErrors++;
        this.stats.lastStorageError = String(e);
      });
    }
  }
}

export const store = new Store();
