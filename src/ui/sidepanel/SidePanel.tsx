import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Activity, Fingerprint, LayoutDashboard, Network, Radar } from 'lucide-react';
import { getClassifier } from '../../core/classifier';
import { analyzeFingerprinting } from '../../core/fingerprint';
import { computeScore, EXPOSURE_LABEL } from '../../core/score';
import type { RequestRecord } from '../../core/types';
import { openDashboard, useLiveTab } from '../lib/api';
import { RequestDetail, RequestTable } from '../components/RequestTable';
import { StatusPanel } from '../components/StatusPanel';
import { Banner, CategoryBadge, LiveDot, Logo, Modal, ScoreRing, Segmented, Spinner, cx, scoreColor } from '../components/ui';
import { CATEGORY_INFO } from '../../core/categories';

const NetworkGraph = lazy(() => import('../components/NetworkGraph').then((m) => ({ default: m.NetworkGraph })));

/** Live monitoring side panel: follows the active tab of its window. */
export function SidePanel() {
  const [tabId, setTabId] = useState<number | null>(null);
  const [view, setView] = useState<'feed' | 'trackers' | 'graph'>('feed');
  const [picked, setPicked] = useState<RequestRecord | null>(null);
  const { session, connected } = useLiveTab(tabId, 'full');
  const [, tick] = useState(0);

  useEffect(() => {
    let winId: number | undefined;
    const sync = async () => {
      const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
      winId = t?.windowId;
      setTabId(t?.id ?? null);
    };
    void sync();
    const onAct = (info: chrome.tabs.OnActivatedInfo) => {
      if (winId === undefined || info.windowId === winId) setTabId(info.tabId);
    };
    chrome.tabs.onActivated.addListener(onAct);
    const t = setInterval(() => tick((n) => n + 1), 2000);
    return () => {
      chrome.tabs.onActivated.removeListener(onAct);
      clearInterval(t);
    };
  }, []);

  const classifier = getClassifier();
  const score = useMemo(() => (session ? computeScore({ session, classifier }) : null), [session, classifier]);
  const fp = useMemo(() => (session ? analyzeFingerprinting(session, classifier) : null), [session, classifier]);
  const trackers = useMemo(
    () => (session ? Object.values(session.domains).filter((d) => d.tracker).sort((a, b) => b.lastSeen - a.lastSeen) : []),
    [session],
  );

  return (
    <div className="flex min-h-screen flex-col bg-ink-950">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/6 bg-ink-950/90 px-3 py-2.5 backdrop-blur">
        <Logo size={22} />
        <div className="flex items-center gap-2 text-[11px] text-mist-400">
          <LiveDot on={connected} /> Live monitor
          <button aria-label="Open dashboard" className="rounded-lg p-1.5 hover:bg-white/5 hover:text-mist-100" onClick={() => openDashboard('overview', tabId)}>
            <LayoutDashboard className="size-4" />
          </button>
        </div>
      </header>

      {!session && (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      )}
      {session && session.status !== 'monitoring' && <StatusPanel status={session.status} reason={session.restrictedReason} tabId={tabId} />}
      {session && session.status === 'monitoring' && score && fp && (
        <div className="flex flex-1 flex-col gap-3 p-3">
          {session.synthetic && <Banner>Synthetic demonstration data</Banner>}
          <div className="glass flex items-center gap-3 rounded-2xl p-3">
            <ScoreRing score={score.status === 'ok' ? score.score : null} size={84} stroke={7} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium" title={session.host}>
                {session.host}
              </div>
              <div className="text-sm font-semibold" style={{ color: scoreColor(score.score) }}>
                {score.exposure ? EXPOSURE_LABEL[score.exposure] : score.insufficientReason}
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1 text-center">
                {[
                  ['Req', session.counters.total, undefined],
                  ['3rd', session.counters.thirdParty, undefined],
                  ['Trk', trackers.length, trackers.length ? '#ff4d6d' : undefined],
                  ['Blk', session.counters.blocked, session.counters.blocked ? '#34d399' : undefined],
                ].map(([l, v, c]) => (
                  <div key={l as string} className="rounded-lg bg-white/[0.04] py-1">
                    <div className="font-mono text-sm font-semibold tabular-nums" style={{ color: c as string | undefined }}>
                      {(v as number).toLocaleString()}
                    </div>
                    <div className="text-[9px] uppercase tracking-wider text-mist-400">{l as string}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          {fp.patternsCount > 0 && (
            <Banner tone="violet" icon={<Fingerprint className="size-4" />}>
              {fp.patternsCount} fingerprinting pattern{fp.patternsCount > 1 ? 's' : ''}: {fp.signals.filter((s) => s.level === 'pattern').map((s) => s.title).join(' · ')}
            </Banner>
          )}
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'feed', label: <span className="flex items-center gap-1"><Activity className="size-3.5" />Feed</span> },
              { value: 'trackers', label: <span className="flex items-center gap-1"><Radar className="size-3.5" />Trackers</span> },
              { value: 'graph', label: <span className="flex items-center gap-1"><Network className="size-3.5" />Graph</span> },
            ]}
          />
          {view === 'feed' && <RequestTable session={session} compact height={Math.max(320, window.innerHeight - 330)} onPick={setPicked} />}
          {view === 'trackers' && (
            <ul className="space-y-1.5">
              {trackers.length === 0 && <li className="py-8 text-center text-sm text-mist-400">No known trackers observed on this page.</li>}
              {trackers.map((t) => (
                <li key={t.host} className="glass animate-fade-in rounded-xl px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: CATEGORY_INFO[t.category].color }} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{t.entity ?? t.host}</span>
                    <CategoryBadge category={t.category} />
                  </div>
                  <div className="mt-0.5 flex justify-between pl-4 text-[11px] text-mist-400">
                    <span className="truncate">{t.host}</span>
                    <span className={cx(t.blocked ? 'text-ok' : '')}>
                      {t.requests} req{t.blocked ? ` · ${t.blocked} blocked` : ''}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {view === 'graph' && (
            <Suspense fallback={<Spinner />}>
              <NetworkGraph session={session} compact height={Math.max(320, window.innerHeight - 330)} />
            </Suspense>
          )}
        </div>
      )}
      <Modal open={!!picked} onClose={() => setPicked(null)} title="Request details">
        {picked && <RequestDetail r={picked} />}
      </Modal>
    </div>
  );
}
