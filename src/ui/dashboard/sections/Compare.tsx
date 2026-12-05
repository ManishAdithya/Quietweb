import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FlaskConical, Pencil, Play, Trash2 } from 'lucide-react';
import { getClassifier } from '../../../core/classifier';
import { makeDemoSession } from '../../../core/demo';
import { analyzeFingerprinting } from '../../../core/fingerprint';
import { computeScore } from '../../../core/score';
import type { Snapshot } from '../../../core/types';
import { formatDuration } from '../../../core/util';
import type { SnapshotMeta } from '../../../storage/db';
import { send } from '../../lib/api';
import { Banner, Button, Card, Meter, Modal, Pill, Select, cx, scoreColor } from '../../components/ui';
import { useDash } from '../context';

const PALETTE = ['#22d3ee', '#a78bfa', '#ff4d6d', '#ffb020', '#34d399', '#f472b6'];

interface Row {
  id: string;
  label: string;
  score: number | null;
  trackers: number;
  trackerOrgs: number;
  thirdParty: number;
  cookies: number;
  trackingCookies: number;
  fpPatterns: number;
  requests: number;
  blocked: number;
  blockRate: number;
  durationMs: number;
  protection: boolean;
  synthetic: boolean;
  deductions: Record<string, number>;
}

function rowFrom(s: Snapshot): Row {
  const doms = Object.values(s.session.domains);
  const trackers = doms.filter((d) => d.tracker);
  const trackerReq = trackers.reduce((a, d) => a + d.requests, 0);
  const blocked = trackers.reduce((a, d) => a + d.blocked, 0);
  const fp = analyzeFingerprinting(s.session, getClassifier());
  return {
    id: s.id,
    label: s.label,
    score: s.score.score,
    trackers: trackers.length,
    trackerOrgs: new Set(trackers.map((d) => d.entity ?? d.site)).size,
    thirdParty: new Set(doms.filter((d) => d.thirdParty && !d.sameEntity).map((d) => d.site)).size,
    cookies: s.session.cookies?.total ?? s.cookieList.length,
    trackingCookies: s.session.cookies?.tracking ?? 0,
    fpPatterns: fp.patternsCount,
    requests: s.session.counters.total,
    blocked,
    blockRate: trackerReq ? Math.round((blocked / trackerReq) * 100) : 0,
    durationMs: s.durationMs,
    protection: s.protection.enabled && !s.protection.sitePaused,
    synthetic: s.synthetic,
    deductions: Object.fromEntries(s.score.deductions.map((d) => [d.label, d.points])),
  };
}

function demoSnapshots(): Snapshot[] {
  const c = getClassifier();
  return [false, true].map((p) => {
    const { session, cookies } = makeDemoSession(c, p);
    return {
      id: `demo_${p ? 'on' : 'off'}`,
      savedAt: Date.now(),
      label: `Demo news site — ${p ? 'with' : 'without'} protection (synthetic)`,
      site: session.site,
      host: session.host,
      url: session.url,
      durationMs: session.updatedAt - session.startedAt,
      protection: { enabled: p, categories: { advertising: true, analytics: true, social: false, fingerprinting: true, cryptomining: true }, sitePaused: false },
      session,
      cookieList: cookies,
      score: computeScore({ session, classifier: c }),
      datasetVersion: c.meta.version,
      synthetic: true,
    };
  });
}

export default function Compare() {
  const { source, compare, toast, setSource, navigate } = useDash();
  const [metas, setMetas] = useState<SnapshotMeta[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [snaps, setSnaps] = useState<Record<string, Snapshot>>({});
  const [running, setRunning] = useState(false);
  const [secs, setSecs] = useState('10');
  const [rename, setRename] = useState<SnapshotMeta | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [demo, setDemo] = useState(false);

  const load = async () => setMetas(await send<SnapshotMeta[]>({ t: 'listSnapshots' }).catch(() => []));
  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    void (async () => {
      const next: Record<string, Snapshot> = {};
      for (const id of picked) {
        if (snaps[id]) next[id] = snaps[id]!;
        else {
          const s = await send<Snapshot | null>({ t: 'getSnapshot', id }).catch(() => null);
          if (s) next[id] = s;
        }
      }
      setSnaps(next);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const rows = useMemo(() => (demo ? demoSnapshots().map(rowFrom) : picked.map((id) => snaps[id]).filter((s): s is Snapshot => !!s).map(rowFrom)), [picked, snaps, demo]);

  const durations = rows.map((r) => r.durationMs);
  const uneven = rows.length > 1 && Math.max(...durations) > 2.5 * Math.max(1, Math.min(...durations));

  const runCompare = async () => {
    if (source?.kind !== 'tab') {
      toast('Choose a live tab (top-right) to run a before/after comparison.', 'error');
      return;
    }
    setRunning(true);
    try {
      const r = await send<{ unprotected: string; protected: string }>({ t: 'compareRun', tabId: source.tabId, seconds: Number(secs) });
      await load();
      setDemo(false);
      setPicked([r.unprotected, r.protected]);
      toast('Before/after comparison complete.');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setRunning(false);
    }
  };

  const toggle = (id: string) => {
    setDemo(false);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 6 ? p : [...p, id]));
  };

  const metric = (k: keyof Row, label: string) => ({ k, label });
  const bars = [metric('score', 'Score'), metric('trackers', 'Tracker domains'), metric('thirdParty', '3rd-party sites'), metric('trackingCookies', 'Tracking cookies'), metric('fpPatterns', 'FP patterns')];
  const barData = bars.map((b) => Object.fromEntries([['metric', b.label], ...rows.map((r) => [r.label, r[b.k] ?? 0])]));
  const factorNames = [...new Set(rows.flatMap((r) => Object.keys(r.deductions)))];
  const radarData = factorNames.map((f) => Object.fromEntries([['factor', f], ...rows.map((r) => [r.label, r.deductions[f] ?? 0])]));

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="Saved analyses" subtitle="Only analyses you explicitly saved are kept. Select up to six to compare.">
          {metas.length === 0 ? (
            <div className="py-6 text-center text-sm text-mist-400">
              No saved analyses yet. Use <b>Save analysis</b> on the Overview, or run a before/after comparison.
              <div className="mt-3">
                <Button size="sm" onClick={() => setDemo(true)}>
                  <FlaskConical className="size-3.5" /> Preview with synthetic demo data
                </Button>
              </div>
            </div>
          ) : (
            <ul className="max-h-80 space-y-1 overflow-auto">
              {metas.map((m) => (
                <li key={m.id} className={cx('flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[0.03]', picked.includes(m.id) && 'bg-cyan-400/5')}>
                  <input type="checkbox" className="accent-cyan-400" checked={picked.includes(m.id)} onChange={() => toggle(m.id)} aria-label={`Compare ${m.label}`} />
                  <span className="font-display w-9 text-right text-lg font-semibold tabular-nums" style={{ color: scoreColor(m.score) }}>
                    {m.score ?? '—'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{m.label}</div>
                    <div className="text-[11px] text-mist-400">
                      {new Date(m.savedAt).toLocaleString()} · observed {formatDuration(m.durationMs)} · {m.protectionEnabled ? 'protection on' : 'protection off'}
                    </div>
                  </div>
                  <button className="rounded p-1 text-mist-400 hover:bg-white/5" title="Open in dashboard" onClick={() => { setSource({ kind: 'snapshot', id: m.id }); navigate('overview'); }}>
                    <Play className="size-3.5" />
                  </button>
                  <button className="rounded p-1 text-mist-400 hover:bg-white/5" title="Rename" onClick={() => { setRename(m); setNewLabel(m.label); }}>
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    className="rounded p-1 text-mist-400 hover:bg-danger/15 hover:text-[#ff8da1]"
                    title="Delete"
                    onClick={async () => {
                      await send({ t: 'deleteSnapshot', id: m.id });
                      setPicked((p) => p.filter((x) => x !== m.id));
                      await load();
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Before / after protection" subtitle="Automated: reloads the current tab without protection, observes, then with protection.">
          <ol className="mb-3 list-decimal space-y-1 pl-4 text-xs text-mist-300">
            <li>Pauses protection for this site only and reloads.</li>
            <li>Observes for the chosen duration and saves an analysis.</li>
            <li>Re-enables protection, reloads, observes and saves again.</li>
          </ol>
          <div className="flex items-center gap-2">
            <Select label="Observation time" value={secs} onChange={setSecs} options={['6', '10', '15', '30'].map((s) => ({ value: s, label: `${s} s per run` }))} />
            <Button variant="primary" onClick={() => void runCompare()} loading={running} disabled={source?.kind !== 'tab'}>
              Run comparison
            </Button>
          </div>
          {compare && (running || compare.pct === 100) && (
            <div className="mt-3 space-y-1.5">
              <Meter value={compare.pct} max={100} color="linear-gradient(90deg,#22d3ee,#a78bfa)" />
              <div className="text-xs text-mist-400">{compare.phase}</div>
            </div>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-mist-400">
            Cookies set during the first run persist into the second, and pages can serve different ads on each load — treat differences as indicative, not exact. Protection is always restored, even if a step fails.
          </p>
        </Card>
      </div>

      {rows.length < 2 ? (
        <Card>
          <p className="py-6 text-center text-sm text-mist-400">Select at least two analyses to compare.</p>
        </Card>
      ) : (
        <>
          {rows.some((r) => r.synthetic) && <Banner>Includes synthetic demonstration data.</Banner>}
          {uneven && <Banner>Observation durations differ substantially ({durations.map(formatDuration).join(' vs ')}). Longer observations usually capture more trackers; compare with care.</Banner>}
          <div className="grid gap-5 xl:grid-cols-2">
            <Card title="Key metrics">
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ left: -16, right: 8 }}>
                    <CartesianGrid stroke="rgba(148,163,184,.08)" vertical={false} />
                    <XAxis dataKey="metric" tick={{ fill: '#cdd6e8', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#8a9bbd', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} contentStyle={{ background: '#0e1626', border: '1px solid rgba(148,163,184,.2)', borderRadius: 12, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {rows.map((r, i) => (
                      <Bar key={r.id} dataKey={r.label} fill={PALETTE[i % PALETTE.length]} radius={[6, 6, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Exposure breakdown" subtitle="Score deductions by factor">
              <div className="h-80">
                {radarData.length < 3 ? (
                  <p className="pt-24 text-center text-sm text-mist-400">Not enough distinct factors for a radar view — see the table below.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="rgba(148,163,184,.15)" />
                      <PolarAngleAxis dataKey="factor" tick={{ fill: '#cdd6e8', fontSize: 10 }} />
                      {rows.map((r, i) => (
                        <Radar key={r.id} name={r.label} dataKey={r.label} stroke={PALETTE[i % PALETTE.length]} fill={PALETTE[i % PALETTE.length]} fillOpacity={0.15} />
                      ))}
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: '#0e1626', border: '1px solid rgba(148,163,184,.2)', borderRadius: 12, fontSize: 12 }} />
                    </RadarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </div>
          <Card title="Comparison table">
            <div className="overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-mist-400">
                  <tr className="border-b border-white/8">
                    <th className="py-2 pr-3">Analysis</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">Tracker domains / orgs</th>
                    <th className="py-2 pr-3">3rd-party sites</th>
                    <th className="py-2 pr-3">Cookies (tracking)</th>
                    <th className="py-2 pr-3">FP patterns</th>
                    <th className="py-2 pr-3">Requests</th>
                    <th className="py-2 pr-3">Tracker requests blocked</th>
                    <th className="py-2">Observed</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.id} className="border-b border-white/[0.04]">
                      <td className="py-2 pr-3">
                        <span className="mr-2 inline-block size-2 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                        {r.label} {r.protection ? <Pill tone="ok">protected</Pill> : <Pill>unprotected</Pill>}
                      </td>
                      <td className="py-2 pr-3 font-mono" style={{ color: scoreColor(r.score) }}>
                        {r.score ?? '—'}
                      </td>
                      <td className="py-2 pr-3 font-mono">
                        {r.trackers} / {r.trackerOrgs}
                      </td>
                      <td className="py-2 pr-3 font-mono">{r.thirdParty}</td>
                      <td className="py-2 pr-3 font-mono">
                        {r.cookies} ({r.trackingCookies})
                      </td>
                      <td className="py-2 pr-3 font-mono">{r.fpPatterns}</td>
                      <td className="py-2 pr-3 font-mono">{r.requests}</td>
                      <td className="py-2 pr-3 font-mono">
                        {r.blocked} ({r.blockRate}%)
                      </td>
                      <td className="py-2 font-mono">{formatDuration(r.durationMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Modal
        open={!!rename}
        onClose={() => setRename(null)}
        title="Rename analysis"
        footer={
          <Button
            variant="primary"
            onClick={async () => {
              if (rename) await send({ t: 'renameSnapshot', id: rename.id, label: newLabel });
              setRename(null);
              await load();
            }}
          >
            Save
          </Button>
        }
      >
        <input value={newLabel} maxLength={80} onChange={(e) => setNewLabel(e.target.value)} className="h-10 w-full rounded-xl border border-white/10 bg-ink-800 px-3 outline-none focus:border-cyan-400/40" />
      </Modal>
    </div>
  );
}
