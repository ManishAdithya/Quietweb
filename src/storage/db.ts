import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Snapshot, TabSession, TrackerStat } from '../core/types';
import { reviveSession } from '../core/session';

/**
 * IndexedDB layer. Used for data that must survive service-worker suspension and
 * browser restarts but is too large for chrome.storage: live tab sessions, saved
 * analyses (snapshots) and aggregated tracker frequency (no site names).
 */

interface QuietWebDB extends DBSchema {
  sessions: { key: number; value: TabSession };
  snapshots: { key: string; value: Snapshot; indexes: { savedAt: number } };
  trackerStats: { key: string; value: TrackerStat; indexes: { lastSeen: number } };
  kv: { key: string; value: unknown };
}

const DB_NAME = 'quietweb';
const DB_VERSION = 1;
let dbPromise: Promise<IDBPDatabase<QuietWebDB>> | null = null;

export function db(): Promise<IDBPDatabase<QuietWebDB>> {
  if (!dbPromise) {
    dbPromise = openDB<QuietWebDB>(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions');
        if (!d.objectStoreNames.contains('snapshots')) d.createObjectStore('snapshots', { keyPath: 'id' }).createIndex('savedAt', 'savedAt');
        if (!d.objectStoreNames.contains('trackerStats')) d.createObjectStore('trackerStats', { keyPath: 'domain' }).createIndex('lastSeen', 'lastSeen');
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      },
      blocking() {
        // Another context upgraded the schema (extension update): close so it can proceed.
        void dbPromise?.then((x) => x.close());
        dbPromise = null;
      },
    }).catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}

export function isQuotaError(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
}

// ---- sessions ----
export async function putSessions(list: TabSession[]): Promise<void> {
  if (!list.length) return;
  const d = await db();
  const tx = d.transaction('sessions', 'readwrite');
  await Promise.all([...list.map((s) => tx.store.put(s, s.tabId)), tx.done]);
}

export async function deleteSession(tabId: number): Promise<void> {
  await (await db()).delete('sessions', tabId);
}

/** Loads persisted sessions; corrupted records are dropped instead of crashing the worker. */
export async function loadSessions(): Promise<{ sessions: TabSession[]; corrupted: number }> {
  const d = await db();
  const keys = await d.getAllKeys('sessions');
  const sessions: TabSession[] = [];
  let corrupted = 0;
  for (const k of keys) {
    try {
      const s = reviveSession(await d.get('sessions', k));
      if (s) sessions.push(s);
      else {
        corrupted++;
        await d.delete('sessions', k);
      }
    } catch {
      corrupted++;
      await d.delete('sessions', k).catch(() => undefined);
    }
  }
  return { sessions, corrupted };
}

export async function pruneSessions(openTabIds: Set<number>): Promise<number> {
  const d = await db();
  const keys = await d.getAllKeys('sessions');
  let n = 0;
  for (const k of keys)
    if (!openTabIds.has(k)) {
      await d.delete('sessions', k);
      n++;
    }
  return n;
}

// ---- snapshots ----
export async function putSnapshot(s: Snapshot): Promise<void> {
  await (await db()).put('snapshots', s);
}
export async function getSnapshot(id: string): Promise<Snapshot | undefined> {
  return (await db()).get('snapshots', id);
}
export async function deleteSnapshotById(id: string): Promise<void> {
  await (await db()).delete('snapshots', id);
}
export interface SnapshotMeta {
  id: string;
  savedAt: number;
  label: string;
  site: string;
  host: string;
  score: number | null;
  durationMs: number;
  protectionEnabled: boolean;
  synthetic: boolean;
}
export async function listSnapshotMeta(): Promise<SnapshotMeta[]> {
  const all = await (await db()).getAllFromIndex('snapshots', 'savedAt');
  return all
    .reverse()
    .map((s) => ({
      id: s.id,
      savedAt: s.savedAt,
      label: s.label,
      site: s.site,
      host: s.host,
      score: s.score.score,
      durationMs: s.durationMs,
      protectionEnabled: s.protection.enabled && !s.protection.sitePaused,
      synthetic: s.synthetic,
    }));
}

// ---- tracker stats ----
export async function bumpTrackerStats(entries: TrackerStat[]): Promise<void> {
  if (!entries.length) return;
  const d = await db();
  const tx = d.transaction('trackerStats', 'readwrite');
  for (const e of entries) {
    const prev = await tx.store.get(e.domain);
    await tx.store.put(
      prev
        ? { ...prev, pages: prev.pages + e.pages, requests: prev.requests + e.requests, lastSeen: Math.max(prev.lastSeen, e.lastSeen), entity: e.entity ?? prev.entity }
        : e,
    );
  }
  await tx.done;
}
export async function listTrackerStats(): Promise<TrackerStat[]> {
  return (await db()).getAll('trackerStats');
}

// ---- retention ----
export async function applyRetention(snapshotDays: number, statsDays: number, now = Date.now()): Promise<{ snapshots: number; stats: number }> {
  const d = await db();
  let snapshots = 0;
  let stats = 0;
  {
    const tx = d.transaction('snapshots', 'readwrite');
    let cur = await tx.store.index('savedAt').openCursor(IDBKeyRange.upperBound(now - snapshotDays * 86_400_000));
    while (cur) {
      await cur.delete();
      snapshots++;
      cur = await cur.continue();
    }
    await tx.done;
  }
  {
    const tx = d.transaction('trackerStats', 'readwrite');
    let cur = await tx.store.index('lastSeen').openCursor(IDBKeyRange.upperBound(now - statsDays * 86_400_000));
    while (cur) {
      await cur.delete();
      stats++;
      cur = await cur.continue();
    }
    await tx.done;
  }
  return { snapshots, stats };
}

export async function clearStore(name: 'sessions' | 'snapshots' | 'trackerStats' | 'kv'): Promise<void> {
  await (await db()).clear(name);
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await db()).get('kv', key) as Promise<T | undefined>;
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  await (await db()).put('kv', value, key);
}
export async function kvDelete(key: string): Promise<void> {
  await (await db()).delete('kv', key);
}

export async function clearAll(): Promise<void> {
  for (const s of ['sessions', 'snapshots', 'trackerStats', 'kv'] as const) await clearStore(s);
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage.estimate();
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
  } catch {
    return null;
  }
}
