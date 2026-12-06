import { useMemo, useState } from 'react';
import { Area, AreaChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Archive, ArrowRight, Cookie, Fingerprint, Globe2, Lightbulb, Radar, ShieldCheck, TriangleAlert } from 'lucide-react';
import { CATEGORY_INFO, CATEGORY_ORDER } from '../../../core/categories';
import { EXPOSURE_LABEL, FACTORS } from '../../../core/score';
import { formatDuration } from '../../../core/util';
import { send } from '../../lib/api';
import { Button, Card, CategoryBadge, InfoTip, Meter, Pill, ScoreRing, Stat, cx, scoreColor } from '../../components/ui';
import { useDash } from '../context';
import { useAnalysis } from '../useAnalysis';

export default function Overview() {
  const a = useAnalysis();
  const { source, navigate, toast, live } = useDash();
  const [saving, setSaving] = useState(false);
  const session = a?.session;

  const catData = useMemo(() => {
    if (!session) return [];
    return CATEGORY_ORDER.filter((c) => c !== 'first_party')
      .map((c) => ({ name: CATEGORY_INFO[c].label, key: c, value: Object.values(session.domains).filter((d) => d.category === c && d.thirdParty && !d.sameEntity).length, color: CATEGORY_INFO[c].color }))
      .filter((d) => d.value > 0);
  }, [session]);

  const timeline = useMemo(() => {
    if (!session || !session.requests.length) return [];
    const start = session.requests[0]!.ts;
    const end = Math.max(session.requests[session.requests.length - 1]!.ts, start + 1000);
    const buckets = 40;
    const size = Math.max(250, (end - start) / buckets);
    const rows = Array.from({ length: Math.ceil((end - start) / size) + 1 }, (_, i) => ({ t: `${Math.round((i * size) / 1000)}s`, first: 0, third: 0, trackers: 0 }));
    for (const r of session.requests) {
      const row = rows[Math.floor((r.ts - start) / size)];
      if (!row) continue;
      if (r.tracker) row.trackers++;
      else if (r.thirdParty && !r.sameEntity) row.third++;
      else row.first++;
    }
    return rows;
  }, [session]);

  if (!a || !session) return null;
  const { score, fp, recs } = a;
  const trackers = Object.values(session.domains).filter((d) => d.tracker);
  const orgs = new Map<string, { entity: string; category: string; requests: number; blocked: number; hosts: number }>();
  for (const d of trackers) {
    const k = d.entity ?? d.site;
    const o = orgs.get(k) ?? { entity: k, category: d.category, requests: 0, blocked: 0, hosts: 0 };
    o.requests += d.requests;
    o.blocked += d.blocked;
    o.hosts++;
    orgs.set(k, o);
  }
  const topOrgs = [...orgs.values()].sort((x, y) => y.requests - x.requests).slice(0, 8);
  const thirdSites = new Set(Object.values(session.domains).filter((d) => d.thirdParty && !d.sameEntity).map((d) => d.site)).size;
  const duration = Math.max(0, session.updatedAt - session.startedAt);

  const save = async () => {
    if (source?.kind !== 'tab') return;
    setSaving(true);
    try {
      await send({ t: 'saveSnapshot', tabId: source.tabId });
      toast('Analysis saved — find it under Comparison and Reports.');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Card className="relative overflow-hidden">
          <div className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full blur-3xl" style={{ background: `${scoreColor(score.score)}22` }} />
          <div className="relative flex flex-wrap items-center gap-6">
            <ScoreRing score={score.status === 'ok' ? score.score : null} size={168} stroke={12} label="privacy score" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm text-mist-400">
                <Globe2 className="size-4" /> <span className="truncate">{session.host}</span>
                {session.scheme === 'http' && <Pill tone="warn">HTTP</Pill>}
              </div>
              <div className="mt-1 text-2xl font-semibold tracking-[-.02em]" style={{ color: scoreColor(score.score) }}>
                {score.exposure ? EXPOSURE_LABEL[score.exposure] : 'Insufficient data'}
              </div>
              <p className="mt-2 max-w-md text-sm text-mist-300">
                {score.status === 'ok'
                  ? `Estimated from ${session.counters.total.toLocaleString()} requests observed over ${formatDuration(duration)}. Higher is better.`
                  : score.insufficientReason}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Pill tone={score.coverage.level === 'high' ? 'ok' : score.coverage.level === 'medium' ? 'cyan' : 'warn'} title={score.coverage.notes.join('\n')}>
                  Coverage: {score.coverage.level} ({score.coverage.percent}%)
                </Pill>
                <Pill tone="neutral">Methodology v{score.methodologyVersion}</Pill>
                {live && (
                  <Button size="sm" onClick={() => void save()} loading={saving}>
                    <Archive className="size-3.5" /> Save analysis
                  </Button>
                )}
              </div>
            </div>
          </div>
          <p className="relative mt-4 text-[11px] leading-relaxed text-mist-400">
            The score is an estimate based on activity observable in this browser — not a definitive assessment of the website’s privacy practices. Server-side tracking and data shared after sign-in are invisible to extensions.
          </p>
        </Card>

        <Card title="Why this score" subtitle="Points taken off the 100. Each kind of problem has a maximum, so no single one can sink the whole score." action={<InfoTip text="Every problem is counted under one heading only, never twice. The maximums reflect how serious each kind is: tracking companies can take off up to 40, fingerprinting 25, insecure connections 15, and smaller issues 5 to 10. CDN, payment and sign-in services never cost points, and trackers QuietWeb blocked do not count against the site." />}>
          {score.status !== 'ok' ? (
            <p className="text-sm text-mist-400">{score.insufficientReason}</p>
          ) : score.deductions.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-ok">
              <ShieldCheck className="size-4" /> No deductions — no tracking signals observed so far.
            </p>
          ) : (
            <ul className="space-y-3">
              {score.deductions.map((d) => (
                <li key={d.factor}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-1.5">
                      {d.label} <InfoTip text={FACTORS[d.factor].rule} />
                    </span>
                    <span className="font-mono text-[#ff8a80]" title={`${d.points} of at most ${d.max} points taken off for this`}>
                      −{d.points}
                      <span className="text-mist-400"> (max {d.max})</span>
                    </span>
                  </div>
                  <div className="mt-1">
                    <Meter value={d.points} max={d.max} color="linear-gradient(90deg,#ff5a4d,#f2b544)" />
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-xs text-mist-400">
                    {d.reasons.slice(0, 4).map((r, i) => (
                      <li key={i} className="truncate" title={r}>
                        · {r}
                      </li>
                    ))}
                    {d.reasons.length > 4 && <li>· and {d.reasons.length - 4} more</li>}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Requests" value={session.counters.total.toLocaleString()} icon={<Globe2 className="size-3" />} />
        <Stat label="Third-party sites" value={thirdSites} hint="Distinct registrable domains other than the page's (same-organisation domains excluded)" />
        <Stat label="Known trackers" value={trackers.length} tone={trackers.length ? '#ff5a4d' : undefined} icon={<Radar className="size-3" />} hint={`${orgs.size} organisations`} />
        <Stat label="Blocked" value={session.counters.blocked} tone={session.counters.blocked ? '#c8f169' : undefined} hint="Confirmed: ERR_BLOCKED_BY_CLIENT and a matching QuietWeb rule" />
        <Stat label="Cookies" value={session.cookies?.total ?? '—'} icon={<Cookie className="size-3" />} hint={session.cookies ? `${session.cookies.tracking} known tracking` : 'Not analysed yet'} />
        <Stat label="FP patterns" value={fp.patternsCount} tone={fp.patternsCount ? '#c45cff' : undefined} icon={<Fingerprint className="size-3" />} hint={`${fp.observedApis.length} fingerprinting-relevant APIs observed`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Request activity" subtitle="First-party, third-party and tracker requests over the observation window" className="xl:col-span-2">
          <div className="h-56">
            {timeline.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline} margin={{ left: -18, right: 6, top: 6 }}>
                  <defs>
                    {[
                      ['g1', '#f5f3ee'],
                      ['g2', '#4d7cff'],
                      ['g3', '#ff5a4d'],
                    ].map(([id, c]) => (
                      <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor={c} stopOpacity={0.45} />
                        <stop offset="1" stopColor={c} stopOpacity={0} />
                      </linearGradient>
                    ))}
                  </defs>
                  <XAxis dataKey="t" tick={{ fill: '#9b978f', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                  <YAxis tick={{ fill: '#9b978f', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: '#111111', border: '1px solid rgba(255,255,255,.2)', borderRadius: 12, fontSize: 12 }} />
                  <Area type="monotone" dataKey="first" name="First-party" stackId="1" stroke="#d9d6cf" fill="url(#g1)" strokeWidth={1.5} />
                  <Area type="monotone" dataKey="third" name="Third-party" stackId="1" stroke="#4d7cff" fill="url(#g2)" strokeWidth={1.5} />
                  <Area type="monotone" dataKey="trackers" name="Known trackers" stackId="1" stroke="#ff5a4d" fill="url(#g3)" strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <p className="pt-16 text-center text-sm text-mist-400">No requests recorded yet.</p>
            )}
          </div>
        </Card>
        <Card title="External services by category" subtitle="Distinct third-party hosts">
          {catData.length ? (
            <div className="flex items-center gap-3">
              <div className="h-48 w-40 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={catData} dataKey="value" nameKey="name" innerRadius={44} outerRadius={70} paddingAngle={2} stroke="none">
                      {catData.map((d) => (
                        <Cell key={d.key} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: '#111111', border: '1px solid rgba(255,255,255,.2)', borderRadius: 12, fontSize: 12 }} itemStyle={{ color: '#f5f3ee' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="min-w-0 flex-1 space-y-1 text-xs">
                {catData.map((d) => (
                  <li key={d.key} className="flex items-center gap-2" title={CATEGORY_INFO[d.key].description}>
                    <span className="size-2 rounded-full" style={{ background: d.color }} />
                    <span className="flex-1 truncate text-mist-300">{d.name}</span>
                    <span className="font-mono">{d.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-mist-400">No third-party services contacted.</p>
          )}
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Top tracking organisations" action={<Button size="sm" variant="ghost" onClick={() => navigate('trackers')}>All trackers <ArrowRight className="size-3.5" /></Button>}>
          {topOrgs.length === 0 ? (
            <p className="py-6 text-center text-sm text-mist-400">No known trackers observed.</p>
          ) : (
            <ul className="space-y-2.5">
              {topOrgs.map((o) => (
                <li key={o.entity} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm">
                      <span className="truncate">{o.entity}</span>
                      <CategoryBadge category={o.category as never} />
                    </span>
                    <span className="mt-1 block">
                      <Meter value={o.requests} max={topOrgs[0]!.requests} color={CATEGORY_INFO[o.category as never as keyof typeof CATEGORY_INFO].color} />
                    </span>
                  </span>
                  <span className="w-24 text-right font-mono text-xs text-mist-300">
                    {o.requests} req
                    {o.blocked > 0 && <span className="block text-ok">{o.blocked} blocked</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recommendations" subtitle="Based only on what was observed on this page">
          {recs.length === 0 ? (
            <p className="py-6 text-center text-sm text-mist-400">Nothing to recommend yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {recs.map((r) => (
                <li key={r.id} className="flex gap-3 rounded-xl border border-white/6 bg-white/[0.02] p-3">
                  {r.impact === 'high' ? <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" /> : <Lightbulb className="mt-0.5 size-4 shrink-0 text-cyan-300" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      {r.title}
                      <Pill tone={r.impact === 'high' ? 'warn' : r.impact === 'medium' ? 'cyan' : 'neutral'}>{r.impact}</Pill>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-mist-400">{r.detail}</p>
                    {r.action && (
                      <button
                        className={cx('mt-1.5 text-xs text-cyan-300 hover:underline')}
                        onClick={() =>
                          navigate(r.action === 'open_cookies' ? 'cookies' : r.action === 'open_permissions' ? 'permissions' : r.action === 'open_fingerprinting' ? 'fingerprinting' : 'protection')
                        }
                      >
                        Review →
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
