import { useCallback, useEffect, useRef, useState } from 'react';
import type { Command } from '../../core/messages';
import { UI_PORT } from '../../core/messages';
import type { SessionSummary } from '../../core/session';
import type { DatasetMeta, Settings, TabSession } from '../../core/types';
import { parseSettings } from '../../core/messages';

/** Typed request/response to the background worker. Throws with the worker's error message. */
export async function send<T = unknown>(cmd: Command): Promise<T> {
  const res = (await chrome.runtime.sendMessage(cmd)) as { ok: boolean; data?: T; error?: string } | undefined;
  if (!res) throw new Error('QuietWeb’s background service is not responding. Try again in a moment.');
  if (!res.ok) throw new Error(res.error ?? 'Request failed');
  return res.data as T;
}

export interface AppState {
  settings: Settings;
  settingsRecovered: boolean;
  dataset: { meta: DatasetMeta; status: { active: string; version: string; lastCheck?: number; lastError?: string } };
  rules: {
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
  };
  scripts: { bridge: boolean; instrument: boolean; error?: string };
  hostAccess: boolean;
  fileAccess: boolean;
  rulesetSizes: Record<string, number>;
  version: string;
}

/** Global state + live settings updates (chrome.storage change events). */
export function useAppState() {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setState(await send<AppState>({ t: 'getState' }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void refresh();
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes.settings) {
        const next = parseSettings(changes.settings.newValue).settings;
        setState((s) => (s ? { ...s, settings: next } : s));
        // rule status changes asynchronously after settings
        setTimeout(() => void refresh(), 400);
      }
    };
    chrome.storage.onChanged.addListener(onChange);
    const onPerm = () => void refresh();
    chrome.permissions.onAdded.addListener(onPerm);
    chrome.permissions.onRemoved.addListener(onPerm);
    return () => {
      chrome.storage.onChanged.removeListener(onChange);
      chrome.permissions.onAdded.removeListener(onPerm);
      chrome.permissions.onRemoved.removeListener(onPerm);
    };
  }, [refresh]);
  return { state, error, refresh };
}

type PortEvent =
  | { t: 'summary'; tabId: number; summary: SessionSummary; session?: TabSession }
  | { t: 'session'; tabId: number; session: TabSession }
  | { t: 'tabs' }
  | { t: 'permissions' }
  | { t: 'compare'; tabId: number; phase: string; pct: number };

/**
 * Live subscription to a tab. Reconnects automatically if the service worker is
 * suspended/restarted (the port disconnects; we re-open it).
 */
export function useLiveTab(tabId: number | null, mode: 'summary' | 'full') {
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [session, setSession] = useState<TabSession | null>(null);
  const [connected, setConnected] = useState(false);
  const [tabsVersion, setTabsVersion] = useState(0);
  const [compare, setCompare] = useState<{ phase: string; pct: number } | null>(null);
  const portRef = useRef<chrome.runtime.Port | null>(null);

  useEffect(() => {
    setSummary(null);
    setSession(null);
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const connect = () => {
      if (disposed) return;
      try {
        const port = chrome.runtime.connect({ name: UI_PORT });
        portRef.current = port;
        setConnected(true);
        port.onMessage.addListener((m: PortEvent) => {
          if (m.t === 'summary' && m.tabId === tabId) {
            setSummary(m.summary);
            setSession(m.session ?? null);
          } else if (m.t === 'session' && m.tabId === tabId) setSession(m.session);
          else if (m.t === 'tabs' || m.t === 'permissions') setTabsVersion((v) => v + 1);
          else if (m.t === 'compare') setCompare({ phase: m.phase, pct: m.pct });
        });
        port.onDisconnect.addListener(() => {
          void chrome.runtime.lastError;
          setConnected(false);
          portRef.current = null;
          if (!disposed) retry = setTimeout(connect, 600);
        });
        port.postMessage({ t: 'subscribe', tabId, mode });
      } catch {
        retry = setTimeout(connect, 1500);
      }
    };
    connect();
    return () => {
      disposed = true;
      if (retry) clearTimeout(retry);
      portRef.current?.disconnect();
    };
  }, [tabId, mode]);

  return { summary, session, connected, tabsVersion, compare };
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const run = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fn());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void run();
  }, [run]);
  return { data, error, loading, reload: run, setData };
}

export async function activeTabId(): Promise<number | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

export function openDashboard(route = 'overview', tabId?: number | null): void {
  const url = chrome.runtime.getURL(`dashboard.html#/${route}${tabId != null ? `?tab=${tabId}` : ''}`);
  void chrome.tabs.create({ url });
}

export async function requestHostAccess(): Promise<boolean> {
  try {
    const ok = await chrome.permissions.request({ origins: ['<all_urls>'] });
    if (ok) await send({ t: 'permissionsChanged' }).catch(() => undefined);
    return ok;
  } catch {
    return false;
  }
}

export function downloadFile(name: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
