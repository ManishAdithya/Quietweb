import { beforeEach, describe, expect, it } from 'vitest';
import { CommandSchema, ContentMessageSchema, parseSettings, PortMessageSchema } from '../../src/core/messages';
import { DEFAULT_SETTINGS } from '../../src/core/rules';
import {
  applyRetention,
  bumpTrackerStats,
  clearAll,
  getSnapshot,
  listSnapshotMeta,
  listTrackerStats,
  loadSessions,
  putSessions,
  putSnapshot,
  db,
} from '../../src/storage/db';
import type { Snapshot } from '../../src/core/types';
import { T0, req, session } from './helpers';

describe('message validation', () => {
  it('accepts well-formed content messages', () => {
    expect(ContentMessageSchema.safeParse({ t: 'cs:hello', top: true }).success).toBe(true);
    expect(ContentMessageSchema.safeParse({ t: 'cs:fp', batch: { d: { 'canvas.toDataURL': 1 }, s: {}, x: { canvasTextReadbacks: 1 } } }).success).toBe(true);
  });
  it('rejects unknown types, unknown API keys and oversized values', () => {
    expect(ContentMessageSchema.safeParse({ t: 'cs:evil' }).success).toBe(false);
    expect(ContentMessageSchema.safeParse({ t: 'cs:fp', batch: { d: { 'x.y': 1 }, s: {}, x: {} } }).success).toBe(false);
    expect(ContentMessageSchema.safeParse({ t: 'cs:fp', batch: { d: {}, s: {}, x: { notAnExtra: 1 } } }).success).toBe(false);
    expect(ContentMessageSchema.safeParse({ t: 'cs:perm', states: { camera: 'hacked' }, available: {}, policy: {}, secureContext: true }).success).toBe(false);
  });
  it('validates commands', () => {
    expect(CommandSchema.safeParse({ t: 'getSession', tabId: 3 }).success).toBe(true);
    expect(CommandSchema.safeParse({ t: 'getSession', tabId: -1 }).success).toBe(false);
    expect(CommandSchema.safeParse({ t: 'setTrackerDomain', domain: 'bad domain', mode: 'block' }).success).toBe(false);
    expect(CommandSchema.safeParse({ t: 'pause', minutes: 0 }).success).toBe(false);
    expect(CommandSchema.safeParse({ t: 'deleteEverything' }).success).toBe(false);
    expect(PortMessageSchema.safeParse({ t: 'subscribe', tabId: null, mode: 'summary' }).success).toBe(true);
  });
  it('recovers corrupted settings field-by-field', () => {
    const r = parseSettings({ ...DEFAULT_SETTINGS, allowlist: ['ok.example', 'bad domain'], monitoring: 'garbage' });
    expect(r.recovered).toBe(true);
    expect(r.settings.monitoring).toEqual(DEFAULT_SETTINGS.monitoring);
    expect(r.settings.allowlist).toEqual([]);
    expect(parseSettings(undefined)).toEqual({ settings: DEFAULT_SETTINGS, recovered: false });
    expect(parseSettings('nonsense').settings).toEqual(DEFAULT_SETTINGS);
  });
});

const snap = (id: string, savedAt: number): Snapshot =>
  ({ id, savedAt, label: id, site: 'example.com', host: 'www.example.com', score: { score: 70 }, durationMs: 1000, protection: { enabled: true, sitePaused: false }, synthetic: false }) as unknown as Snapshot;

describe('storage (IndexedDB)', () => {
  beforeEach(async () => {
    await clearAll();
  });
  it('round-trips sessions and drops corrupted records', async () => {
    const s = session();
    req(s, 'https://ad.doubleclick.net/a.js');
    await putSessions([s]);
    await (await db()).put('sessions', { tabId: 99, garbage: true } as never, 99);
    const { sessions, corrupted } = await loadSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].counters.total).toBe(1);
    expect(corrupted).toBe(1);
  });
  it('stores snapshots and applies retention', async () => {
    const day = 86_400_000;
    await putSnapshot(snap('old', T0 - 40 * day));
    await putSnapshot(snap('new', T0 - day));
    await bumpTrackerStats([{ domain: 'doubleclick.net', entity: 'Google', category: 'advertising', pages: 1, requests: 3, lastSeen: T0 - 40 * day } as never]);
    await bumpTrackerStats([{ domain: 'adnxs.com', category: 'advertising', pages: 1, requests: 1, lastSeen: T0 } as never]);
    await bumpTrackerStats([{ domain: 'adnxs.com', category: 'advertising', pages: 1, requests: 2, lastSeen: T0 } as never]);
    expect((await listSnapshotMeta()).map((m) => m.id)).toEqual(['new', 'old']);
    const removed = await applyRetention(30, 30, T0);
    expect(removed).toEqual({ snapshots: 1, stats: 1 });
    expect(await getSnapshot('old')).toBeUndefined();
    const stats = await listTrackerStats();
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ domain: 'adnxs.com', pages: 2, requests: 3 });
  });
});
