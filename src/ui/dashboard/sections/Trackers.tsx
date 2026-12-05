import { useMemo, useState } from 'react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Ban, ExternalLink, Undo2 } from 'lucide-react';
import { CATEGORY_INFO, CATEGORY_ORDER } from '../../../core/categories';
import type { Category, DomainStat, TrackerStat } from '../../../core/types';
import { send, useAsync } from '../../lib/api';
import { Card, CategoryBadge, Pill, SearchInput, Select } from '../../components/ui';
import { useDash } from '../context';
import { safeUrl } from '../../../core/domain';

export default function Trackers() {
  const { session, settings, toast, app } = useDash();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'all' | Category>('all');
  const [showAll, setShowAll] = useState(false);
  const stats = useAsync(() => send<TrackerStat[]>({ t: 'getTrackerStats' }), []);

  const groups = useMemo(() => {
    if (!session) return [];
    const m = new Map<string, { entity: string; category: Category; domains: DomainStat[]; requests: number; blocked: number; synthetic: boolean }>();
    const needle = q.trim().toLowerCase();
    for (const d of Object.values(session.domains)) {
      if (!d.thirdParty || d.sameEntity) continue;
      if (!showAll && !d.tracker) continue;
      if (cat !== 'all' && d.category !== cat) continue;
      if (needle && !d.host.includes(needle) && !(d.entity ?? '').toLowerCase().includes(needle)) continue;
      const k = d.entity ?? d.site;
      const g = m.get(k) ?? { entity: k, category: d.category, domains: [], requests: 0, blocked: 0, synthetic: !!d.synthetic };
      g.domains.push(d);
      g.requests += d.requests;
      g.blocked += d.blocked;
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => Number(CATEGORY_INFO[b.category].tracker) - Number(CATEGORY_INFO[a.category].tracker) || b.requests - a.requests);
  }, [session, q, cat, showAll]);

  const freq = useMemo(() => {
    const m = new Map<string, { name: string; pages: number; category: Category }>();
    for (const s of stats.data ?? []) {
      const k = s.entity ?? s.domain;
      const e = m.get(k) ?? { name: k, pages: 0, category: s.category };
      e.pages = Math.max(e.pages, s.pages);
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.pages - a.pages).slice(0, 12);
  }, [stats.data]);

  if (!session) return null;
  const setMode = async (domain: string, mode: 'block' | 'unblock' | 'default') => {
    try {
      await send({ t: 'setTrackerDomain', domain, mode });
      toast(mode === 'block' ? `Blocking ${domain}. Reload the page to apply.` : mode === 'unblock' ? `${domain} allowed. Reload the page to apply.` : `${domain} reset.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };
  const meta = app?.dataset.meta;

  return (
    <div className="space-y-5">
      <Card
        title="Third-party services on this page"
        subtitle="Grouped by organisation. Unknown services are shown as unclassified, not as harmful."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={q} onChange={setQ} placeholder="Search" className="w-52" />
            <Select label="Category" value={cat} onChange={setCat} options={[{ value: 'all', label: 'All categories' }, ...CATEGORY_ORDER.filter((c) => c !== 'first_party').map((c) => ({ value: c, label: CATEGORY_INFO[c].label }))]} />
            <label className="flex items-center gap-1.5 text-xs text-mist-300">
              <input type="checkbox" className="accent-cyan-400" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Include non-trackers
            </label>
          </div>
        }
      >
        {groups.length === 0 ? (
          <p className="py-10 text-center text-sm text-mist-400">{showAll ? 'No third-party services match.' : 'No known trackers observed on this page. Tick “Include non-trackers” to see all third parties.'}</p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {groups.map((g) => (
              <div key={g.entity} className="rounded-2xl border border-white/6 bg-white/[0.02] p-3.5">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{g.entity}</span>
                      <CategoryBadge category={g.category} />
                      {g.synthetic && <Pill tone="warn">synthetic</Pill>}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-mist-400">{CATEGORY_INFO[g.category].description}</p>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <div>{g.requests} req</div>
                    {g.blocked > 0 && <div className="text-ok">{g.blocked} blocked</div>}
                  </div>
                </div>
                <ul className="mt-2.5 space-y-1">
                  {g.domains.map((d) => {
                    const blocked = settings?.blockedTrackerDomains.includes(d.host);
                    const unblocked = settings?.unblockedTrackerDomains.includes(d.host);
                    return (
                      <li key={d.host} className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-white/[0.03]">
                        <span className="min-w-0 flex-1 truncate text-mist-200">{d.host}</span>
                        <span className="text-mist-400">{d.requests}×</span>
                        {blocked && <Pill tone="danger">blocked by you</Pill>}
                        {unblocked && <Pill tone="ok">allowed by you</Pill>}
                        {!blocked && (
                          <button title="Always block this domain" className="rounded p-1 text-mist-400 hover:bg-danger/15 hover:text-[#ff8da1]" onClick={() => void setMode(d.host, 'block')}>
                            <Ban className="size-3.5" />
                          </button>
                        )}
                        {d.tracker && !unblocked && !blocked && (
                          <button title="Allow this tracker (exception)" className="rounded px-1.5 py-0.5 text-[10px] text-mist-400 hover:bg-white/5 hover:text-mist-100" onClick={() => void setMode(d.host, 'unblock')}>
                            allow
                          </button>
                        )}
                        {(blocked || unblocked) && (
                          <button title="Reset to default" className="rounded p-1 text-mist-400 hover:bg-white/5" onClick={() => void setMode(d.host, 'default')}>
                            <Undo2 className="size-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card title="Tracker frequency across your browsing" subtitle="How many page loads each organisation appeared on. Stored as counts only — never which sites.">
          {freq.length === 0 ? (
            <p className="py-10 text-center text-sm text-mist-400">{settings?.retention.keepTrackerStats === false ? 'Tracker frequency statistics are turned off in Settings.' : 'No completed page sessions yet. Statistics are recorded when you navigate away or close a tab.'}</p>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={freq} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <XAxis type="number" tick={{ fill: '#8a9bbd', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={140} tick={{ fill: '#cdd6e8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} contentStyle={{ background: '#0e1626', border: '1px solid rgba(148,163,184,.2)', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="pages" name="Page loads" radius={[0, 6, 6, 0]}>
                    {freq.map((f) => (
                      <Cell key={f.name} fill={CATEGORY_INFO[f.category].color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card title="Classification dataset">
          {meta && (
            <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-xs">
              <dt className="text-mist-400">Source</dt>
              <dd>
                {meta.source}{' '}
                {safeUrl(meta.sourceUrl) && (
                  <a className="inline-flex items-center gap-0.5 text-cyan-300 hover:underline" href={meta.sourceUrl} target="_blank" rel="noreferrer noopener">
                    repo <ExternalLink className="size-3" />
                  </a>
                )}
              </dd>
              <dt className="text-mist-400">Version</dt>
              <dd className="break-all font-mono">{meta.version}</dd>
              <dt className="text-mist-400">Active</dt>
              <dd>{app?.dataset.status.active === 'updated' ? 'Updated copy (downloaded)' : 'Bundled (offline)'}</dd>
              <dt className="text-mist-400">Coverage</dt>
              <dd>
                {meta.domainCount.toLocaleString()} tracker domains · {meta.entityCount.toLocaleString()} organisations · {meta.serviceCount} curated services
              </dd>
              <dt className="text-mist-400">License</dt>
              <dd>{meta.license}</dd>
              <dt className="text-mist-400">Attribution</dt>
              <dd className="text-mist-300">{meta.attribution}</dd>
            </dl>
          )}
          <p className="mt-3 text-xs text-mist-400">Matching uses the longest matching domain suffix, so a specific service entry (e.g. a sign-in subdomain) wins over a broader organisation entry.</p>
        </Card>
      </div>
    </div>
  );
}
