import { useEffect, useState } from 'react';
import { BarChart3, Cookie, Fingerprint, Globe2, LayoutDashboard, PanelRight, Settings2, ShieldCheck, ShieldOff, Radar } from 'lucide-react';
import { CATEGORY_INFO } from '../../core/categories';
import { EXPOSURE_LABEL } from '../../core/score';
import { isGloballyPaused } from '../../core/rules';
import { activeTabId, openDashboard, send, useAppState, useLiveTab } from '../lib/api';
import { Banner, Button, CategoryBadge, LiveDot, Logo, Pill, ScoreRing, Spinner, Toggle, cx, scoreColor } from '../components/ui';
import { StatusPanel } from '../components/StatusPanel';
import { timeAgo } from '../lib/format';

export function Popup() {
  const [tabId, setTabId] = useState<number | null>(null);
  const [tabErr, setTabErr] = useState(false);
  const { state } = useAppState();
  const { summary, session, connected } = useLiveTab(tabId, 'summary');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    activeTabId()
      .then((id) => (id === null ? setTabErr(true) : setTabId(id)))
      .catch(() => setTabErr(true));
  }, []);

  // Cookie analysis on open (and every 10 s) so cookie counts feed the score.
  useEffect(() => {
    if (tabId === null || summary?.status !== 'monitoring') return;
    const run = () => void send({ t: 'getCookies', tabId }).catch(() => undefined);
    run();
    const t = setInterval(run, 10_000);
    return () => clearInterval(t);
  }, [tabId, summary?.status]);

  const settings = state?.settings;
  const site = summary?.site ?? '';
  const globalOn = !!settings && settings.protection.enabled && !isGloballyPaused(settings);
  const siteAllowlisted = !!settings && settings.allowlist.includes(site);
  const sitePaused = !!settings && (settings.pause.sites[site] ?? 0) > Date.now();
  const protectedHere = globalOn && !siteAllowlisted && !sitePaused;
  const score = summary?.score;

  const toggleSite = async (on: boolean) => {
    if (!site) return;
    setBusy(true);
    try {
      await send({ t: 'setSiteProtection', site, enabled: on });
      if (tabId !== null) await send({ t: 'reloadTab', tabId });
    } finally {
      setBusy(false);
    }
  };

  const openSidePanel = async () => {
    try {
      const win = await chrome.windows.getCurrent();
      if (tabId !== null) await chrome.sidePanel.open({ tabId, windowId: win.id });
      window.close();
    } catch {
      openDashboard('live', tabId);
    }
  };

  return (
    <div className="relative w-[380px] overflow-hidden bg-ink-950">
      <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full bg-cyan-500/15 blur-3xl" />
      <header className="relative flex items-center justify-between px-4 pb-2 pt-3.5">
        <Logo size={26} />
        <div className="flex items-center gap-1">
          <span className="mr-1 flex items-center gap-1.5 text-[11px] text-mist-400" title={connected ? 'Live' : 'Reconnecting…'}>
            <LiveDot on={connected} /> {connected ? 'Live' : '…'}
          </span>
          <button className="rounded-lg p-1.5 text-mist-400 hover:bg-white/5 hover:text-mist-100" aria-label="Settings" onClick={() => openDashboard('settings')}>
            <Settings2 className="size-4" />
          </button>
        </div>
      </header>

      {tabErr && <div className="p-6 text-center text-sm text-mist-400">No active tab found.</div>}
      {!tabErr && !summary && (
        <div className="flex h-72 items-center justify-center">
          <Spinner />
        </div>
      )}

      {summary && summary.status !== 'monitoring' && (
        <div className="px-3 pb-3">
          <StatusPanel status={summary.status} reason={session?.restrictedReason ?? summary.restrictedReason} tabId={tabId} compact />
          <Footer tabId={tabId} onSide={openSidePanel} />
        </div>
      )}

      {summary && summary.status === 'monitoring' && settings && (
        <div className="relative space-y-3 px-3 pb-3">
          <div className="glass flex items-center gap-3 rounded-2xl px-3 py-2.5">
            <Globe2 className="size-4 shrink-0 text-cyan-300" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium" title={summary.host}>
                {summary.host}
              </div>
              <div className="text-[11px] text-mist-400">
                Observed {timeAgo(summary.startedAt)} · {summary.counters.total.toLocaleString()} requests
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Toggle checked={protectedHere} disabled={!globalOn || busy} onChange={(v) => void toggleSite(v)} label="Protection on this site" />
              <span className="text-[10px] text-mist-400">{!globalOn ? 'Protection off' : sitePaused ? 'Paused' : siteAllowlisted ? 'Allowed site' : 'Protected'}</span>
            </div>
          </div>

          {summary.synthetic && <Banner>Synthetic demonstration data</Banner>}

          <div className="glass flex items-center gap-4 rounded-2xl p-3.5">
            <ScoreRing score={score?.status === 'ok' ? score.score : null} size={112} stroke={9} />
            <div className="min-w-0 flex-1">
              {score?.status === 'ok' && score.exposure ? (
                <>
                  <div className="font-display text-lg font-semibold" style={{ color: scoreColor(score.score) }}>
                    {EXPOSURE_LABEL[score.exposure]}
                  </div>
                  <ul className="mt-1.5 space-y-1">
                    {score.deductions.slice(0, 3).map((d) => (
                      <li key={d.factor} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-mist-300">{d.label}</span>
                        <span className="font-mono text-[#ff8da1]">−{d.points}</span>
                      </li>
                    ))}
                    {!score.deductions.length && <li className="text-xs text-mist-400">No deductions so far.</li>}
                  </ul>
                  <div className="mt-1.5 text-[10px] text-mist-400">Coverage {score.coverage.level} · estimate from observed activity</div>
                </>
              ) : (
                <div className="text-sm text-mist-400">{score?.insufficientReason ?? 'Collecting observations…'}</div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <MiniStat icon={<Radar className="size-3.5" />} label="Trackers" value={summary.trackerDomains} tone={summary.trackerDomains ? '#ff4d6d' : undefined} />
            <MiniStat icon={<Globe2 className="size-3.5" />} label="3rd-party" value={summary.thirdPartySites} />
            <MiniStat icon={<Cookie className="size-3.5" />} label="Cookies" value={summary.cookies?.total ?? '—'} />
            <MiniStat icon={<Fingerprint className="size-3.5" />} label="FP signals" value={summary.fp?.patterns ?? 0} tone={summary.fp?.patterns ? '#c45cff' : undefined} />
          </div>

          <div className="glass rounded-2xl p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-mist-400">Recent tracker activity</span>
              {summary.counters.blocked > 0 && <Pill tone="ok">{summary.counters.blocked} blocked</Pill>}
            </div>
            {summary.recentTrackers.length === 0 ? (
              <p className="py-2 text-center text-xs text-mist-400">No known trackers observed on this page.</p>
            ) : (
              <ul className="space-y-1.5">
                {summary.recentTrackers.map((t) => (
                  <li key={t.host} className="flex items-center gap-2 text-xs animate-fade-in">
                    <span className="size-1.5 shrink-0 rounded-full" style={{ background: CATEGORY_INFO[t.category].color }} />
                    <span className="min-w-0 flex-1 truncate" title={t.host}>
                      <span className="text-mist-100">{t.entity ?? t.host}</span> <span className="text-mist-400">{t.entity ? t.host : ''}</span>
                    </span>
                    <CategoryBadge category={t.category} />
                    <span className={cx('w-12 text-right font-mono', t.blocked >= t.requests ? 'text-ok' : 'text-mist-300')}>
                      {t.blocked >= t.requests ? 'blocked' : `${t.requests}×`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-white/8 bg-ink-850 px-3 py-2">
            <div className="flex items-center gap-2 text-sm">
              {globalOn ? <ShieldCheck className="size-4 text-ok" /> : <ShieldOff className="size-4 text-mist-400" />}
              <span>Tracker protection</span>
            </div>
            <Toggle
              checked={settings.protection.enabled}
              onChange={(v) => void send({ t: 'updateSettings', patch: { protection: { ...settings.protection, enabled: v } } })}
              label="Global tracker protection"
            />
          </div>
          <Footer tabId={tabId} onSide={openSidePanel} />
        </div>
      )}
    </div>
  );
}

function MiniStat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="glass rounded-xl px-2 py-2 text-center">
      <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-mist-400">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 font-display text-lg font-semibold tabular-nums" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
    </div>
  );
}

function Footer({ tabId, onSide }: { tabId: number | null; onSide: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 pt-1">
      <Button variant="primary" onClick={() => openDashboard('overview', tabId)}>
        <LayoutDashboard className="size-4" /> Full dashboard
      </Button>
      <Button onClick={onSide}>
        <PanelRight className="size-4" /> Live side panel
      </Button>
      <Button variant="ghost" size="sm" className="col-span-2" onClick={() => openDashboard('network', tabId)}>
        <BarChart3 className="size-3.5" /> Open tracking network
      </Button>
    </div>
  );
}
