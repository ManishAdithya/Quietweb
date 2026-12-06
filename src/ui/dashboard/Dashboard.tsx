import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Cookie,
  FileText,
  Fingerprint,
  Gauge,
  GitCompareArrows,
  KeyRound,
  Network,
  Radar,
  Settings2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { getClassifier } from '../../core/classifier';
import { makeDemoSession } from '../../core/demo';
import type { CookieInfo, Snapshot } from '../../core/types';
import { send, useAppState, useLiveTab } from '../lib/api';
import { Banner, cx, LiveDot, Logo, Spinner } from '../components/ui';
import { StatusPanel } from '../components/StatusPanel';
import { DashContext, type DashCtx, type Source } from './context';
import { SourcePicker } from './SourcePicker';

const Overview = lazy(() => import('./sections/Overview'));
const Live = lazy(() => import('./sections/Live'));
const NetworkSection = lazy(() => import('./sections/NetworkSection'));
const Trackers = lazy(() => import('./sections/Trackers'));
const FingerprintSection = lazy(() => import('./sections/FingerprintSection'));
const Cookies = lazy(() => import('./sections/Cookies'));
const Permissions = lazy(() => import('./sections/Permissions'));
const Compare = lazy(() => import('./sections/Compare'));
const Reports = lazy(() => import('./sections/Reports'));
const Protection = lazy(() => import('./sections/Protection'));
const SettingsSection = lazy(() => import('./sections/SettingsSection'));
const Welcome = lazy(() => import('./sections/Welcome'));
const Guide = lazy(() => import('./sections/Guide'));

interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  needsSession: boolean;
}
const NAV: NavItem[] = [
  { id: 'guide', label: 'How to use', icon: <BookOpen className="size-4" />, needsSession: false },
  { id: 'overview', label: 'Overview', icon: <Gauge className="size-4" />, needsSession: true },
  { id: 'live', label: 'Live activity', icon: <Activity className="size-4" />, needsSession: true },
  { id: 'network', label: 'Tracking network', icon: <Network className="size-4" />, needsSession: true },
  { id: 'trackers', label: 'Trackers', icon: <Radar className="size-4" />, needsSession: true },
  { id: 'fingerprinting', label: 'Fingerprinting', icon: <Fingerprint className="size-4" />, needsSession: true },
  { id: 'cookies', label: 'Cookies', icon: <Cookie className="size-4" />, needsSession: true },
  { id: 'permissions', label: 'Permissions', icon: <KeyRound className="size-4" />, needsSession: true },
  { id: 'compare', label: 'Comparison', icon: <GitCompareArrows className="size-4" />, needsSession: false },
  { id: 'reports', label: 'Reports', icon: <FileText className="size-4" />, needsSession: false },
  { id: 'protection', label: 'Protection', icon: <ShieldCheck className="size-4" />, needsSession: false },
  { id: 'settings', label: 'Settings', icon: <Settings2 className="size-4" />, needsSession: false },
];

function parseHash(): { section: string; source: Source | null } {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, query] = h.split('?');
  const params = new URLSearchParams(query ?? '');
  const section = path && /^[a-z]+$/.test(path) ? path : 'overview';
  let source: Source | null = null;
  const tab = Number(params.get('tab'));
  if (params.get('tab') && Number.isInteger(tab) && tab >= 0) source = { kind: 'tab', tabId: tab };
  const snap = params.get('snap');
  if (snap && /^[a-z0-9_]{1,40}$/i.test(snap)) source = { kind: 'snapshot', id: snap };
  if (params.get('demo')) source = { kind: 'demo', protectedMode: params.get('demo') === 'protected' };
  return { section, source };
}

function hashFor(section: string, source: Source | null): string {
  let q = '';
  if (source?.kind === 'tab') q = `?tab=${source.tabId}`;
  if (source?.kind === 'snapshot') q = `?snap=${source.id}`;
  if (source?.kind === 'demo') q = `?demo=${source.protectedMode ? 'protected' : '1'}`;
  return `#/${section}${q}`;
}

export function Dashboard() {
  const initial = useMemo(parseHash, []);
  const [section, setSection] = useState(initial.section);
  const [source, setSourceState] = useState<Source | null>(initial.source);
  const { state: app, refresh: refreshApp, error: appError } = useAppState();
  const live = useLiveTab(source?.kind === 'tab' ? source.tabId : null, 'full');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [cookies, setCookies] = useState<CookieInfo[]>([]);
  const [cookieErrors, setCookieErrors] = useState<string[]>([]);
  const [cookiesLoading, setCookiesLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ msg: string; tone: 'ok' | 'error' } | null>(null);

  const demo = useMemo(() => (source?.kind === 'demo' ? makeDemoSession(getClassifier(), source.protectedMode) : null), [source]);

  // Default source: the active tab of the most recently focused normal window.
  useEffect(() => {
    if (source) return;
    void (async () => {
      const tabs = await send<{ tabId: number; active: boolean; status: string; host: string }[]>({ t: 'listTabs' }).catch(() => []);
      const self = (await chrome.tabs.getCurrent())?.id;
      const pick = tabs.find((t) => t.active && t.tabId !== self && t.status === 'monitoring') ?? tabs.find((t) => t.tabId !== self && t.status === 'monitoring') ?? tabs.find((t) => t.active && t.tabId !== self);
      if (pick) setSourceState({ kind: 'tab', tabId: pick.tabId });
      else setSourceState({ kind: 'demo', protectedMode: false });
    })();
  }, [source]);

  useEffect(() => {
    history.replaceState(null, '', hashFor(section, source));
  }, [section, source]);

  useEffect(() => {
    const onHash = () => {
      const p = parseHash();
      setSection(p.section);
      if (p.source) setSourceState(p.source);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (source?.kind !== 'snapshot') {
      setSnapshot(null);
      return;
    }
    void send<Snapshot | null>({ t: 'getSnapshot', id: source.id })
      .then((s) => setSnapshot(s))
      .catch(() => setSnapshot(null));
  }, [source]);

  const reloadCookies = useCallback(async () => {
    if (source?.kind !== 'tab') return;
    setCookiesLoading(true);
    try {
      const r = await send<{ list: CookieInfo[]; errors: string[] }>({ t: 'getCookies', tabId: source.tabId });
      setCookies(r.list);
      setCookieErrors(r.errors);
    } catch (e) {
      setCookieErrors([e instanceof Error ? e.message : String(e)]);
    } finally {
      setCookiesLoading(false);
    }
  }, [source]);

  const liveStatus = live.session?.status;
  useEffect(() => {
    setCookies([]);
    if (source?.kind === 'tab' && liveStatus === 'monitoring') void reloadCookies();
  }, [source, liveStatus, live.session?.sessionId, reloadCookies]);

  const session = source?.kind === 'tab' ? live.session : source?.kind === 'snapshot' ? (snapshot?.session ?? null) : (demo?.session ?? null);
  const cookieList = source?.kind === 'tab' ? cookies : source?.kind === 'snapshot' ? (snapshot?.cookieList ?? []) : (demo?.cookies ?? []);

  const toast = useCallback((msg: string, tone: 'ok' | 'error' = 'ok') => {
    setToastMsg({ msg, tone });
    setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const ctx: DashCtx = {
    source,
    setSource: (s) => setSourceState(s),
    session,
    snapshot,
    cookies: cookieList,
    cookieErrors,
    reloadCookies,
    cookiesLoading,
    live: source?.kind === 'tab',
    app,
    settings: app?.settings ?? null,
    refreshApp,
    navigate: setSection,
    compare: live.compare,
    tabsVersion: live.tabsVersion,
    toast,
  };

  const item = NAV.find((n) => n.id === section);
  const needsSession = item?.needsSession ?? false;
  const view = (() => {
    switch (section) {
      case 'welcome':
        return <Welcome />;
      case 'guide':
        return <Guide />;
      case 'overview':
        return <Overview />;
      case 'live':
        return <Live />;
      case 'network':
        return <NetworkSection />;
      case 'trackers':
        return <Trackers />;
      case 'fingerprinting':
        return <FingerprintSection />;
      case 'cookies':
        return <Cookies />;
      case 'permissions':
        return <Permissions />;
      case 'compare':
        return <Compare />;
      case 'reports':
        return <Reports />;
      case 'protection':
        return <Protection />;
      case 'settings':
        return <SettingsSection />;
      default:
        return <Overview />;
    }
  })();

  return (
    <DashContext.Provider value={ctx}>
      <div className="flex min-h-screen bg-ink-950 text-mist-100">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/6 bg-ink-900/60 px-3 py-4 md:flex">
          <Logo size={30} className="px-2" />
          <p className="mt-1 px-2 text-[11px] tracking-wide text-mist-400">See what the web sees.</p>
          <nav className="mt-6 flex flex-1 flex-col gap-0.5" aria-label="Dashboard sections">
            {NAV.map((n, i) => (
              <div key={n.id}>
                {(i === 1 || i === 8) && <div className="mx-2 my-2 border-t border-white/6" />}
                <button
                  onClick={() => setSection(n.id)}
                  aria-current={section === n.id ? 'page' : undefined}
                  className={cx(
                    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition',
                    section === n.id ? 'bg-white/[.06] text-mist-100 shadow-[inset_2px_0_0_#c8f169]' : 'text-mist-300 hover:bg-white/[0.04] hover:text-mist-100',
                  )}
                >
                  <span className={section === n.id ? 'text-cyan-300' : 'text-mist-400'}>{n.icon}</span>
                  {n.label}
                </button>
              </div>
            ))}
          </nav>
          <div className="mt-4 rounded-xl border border-white/6 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-mist-400">
            <div className="mb-1 flex items-center gap-1.5 text-mist-200">
              <Sparkles className="size-3.5 text-cyan-300" /> Local-first
            </div>
            All analysis runs on this device. Your browsing never leaves it. Only anonymous weekly counts are sent, and you can turn them off in Settings.
            {app && <div className="mt-1.5 font-mono text-[10px]">v{app.version}</div>}
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-white/6 bg-ink-950/85 px-5 py-3 backdrop-blur-md">
            <div className="md:hidden">
              <Logo size={24} withText={false} />
            </div>
            <select aria-label="Section" value={section} onChange={(e) => setSection(e.target.value)} className="h-9 rounded-xl border border-white/8 bg-ink-800 px-2 text-sm md:hidden">
              {NAV.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
            <h1 className="hidden font-display text-[30px] leading-none tracking-[-.02em] md:block">{section === 'welcome' ? 'Welcome' : (item?.label ?? 'Overview')}</h1>
            <div className="ml-auto flex items-center gap-3">
              {source?.kind === 'tab' && (
                <span className="hidden items-center gap-1.5 text-xs text-mist-400 sm:flex">
                  <LiveDot on={live.connected} /> {live.connected ? 'Live' : 'Reconnecting'}
                </span>
              )}
              <SourcePicker />
            </div>
          </div>

          <div className="mx-auto max-w-[1400px] p-5">
            {appError && <Banner tone="danger">Could not reach the background service: {appError}</Banner>}
            {app?.settingsRecovered && (
              <div className="mb-4">
                <Banner>Some saved settings were unreadable and were reset to safe defaults.</Banner>
              </div>
            )}
            {source?.kind === 'demo' && needsSession && (
              <div className="mb-4">
                <Banner icon={<BarChart3 className="size-4" />}>
                  <b>Synthetic demonstration data.</b> This view shows a generated scenario ({source.protectedMode ? 'with protection' : 'without protection'}), not real browsing. Pick a tab in the top-right to see real observations.
                </Banner>
              </div>
            )}
            {source?.kind === 'snapshot' && snapshot && needsSession && (
              <div className="mb-4">
                <Banner tone="cyan" icon={<FileText className="size-4" />}>
                  Viewing saved analysis <b>{snapshot.label}</b> from {new Date(snapshot.savedAt).toLocaleString()} — a static snapshot, not live data.
                </Banner>
              </div>
            )}
            <Suspense fallback={<div className="flex h-64 items-center justify-center"><Spinner /></div>}>
              {needsSession && !session ? (
                <div className="flex h-64 items-center justify-center">{source?.kind === 'snapshot' && snapshot === null ? <p className="text-mist-400">Saved analysis not found.</p> : <Spinner />}</div>
              ) : needsSession && session && session.status !== 'monitoring' ? (
                <div className="glass rounded-2xl">
                  <StatusPanel status={session.status} reason={session.restrictedReason} tabId={source?.kind === 'tab' ? source.tabId : null} />
                </div>
              ) : (
                <div key={section} className="animate-fade-in">
                  {view}
                </div>
              )}
            </Suspense>
          </div>
        </main>
        {toastMsg && (
          <div
            role="status"
            className={cx(
              'fixed bottom-5 right-5 z-[120] animate-slide-in rounded-xl border px-4 py-2.5 text-sm shadow-2xl',
              toastMsg.tone === 'ok' ? 'border-ok/30 bg-ink-800 text-ok' : 'border-danger/30 bg-ink-800 text-[#ff8a80]',
            )}
          >
            {toastMsg.msg}
          </div>
        )}
      </div>
    </DashContext.Provider>
  );
}
