import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowRightLeft, Ban, CircleAlert, CircleCheck, Clock, Lock, Unlock } from 'lucide-react';
import { CATEGORY_INFO, CATEGORY_ORDER } from '../../core/categories';
import type { Category, RequestRecord, RequestState, TabSession } from '../../core/types';
import { clock } from '../lib/format';
import { CategoryBadge, cx, SearchInput, Select } from './ui';

const STATE_META: Record<RequestState, { label: string; color: string; icon: React.ReactNode; title: string }> = {
  pending: { label: 'pending', color: '#9b978f', icon: <Clock className="size-3" />, title: 'No completion observed (still loading, or the page navigated away).' },
  ok: { label: 'loaded', color: '#c8f169', icon: <CircleCheck className="size-3" />, title: 'Completed.' },
  error: { label: 'failed', color: '#f2b544', icon: <CircleAlert className="size-3" />, title: 'Network error.' },
  blocked: { label: 'blocked', color: '#ff5a4d', icon: <Ban className="size-3" />, title: 'Confirmed blocked: the browser reported ERR_BLOCKED_BY_CLIENT and a QuietWeb rule matches.' },
  blocked_other: { label: 'blocked*', color: '#f472b6', icon: <Ban className="size-3" />, title: 'Blocked by the browser or another extension (no QuietWeb rule matches).' },
  redirected: { label: 'redirect', color: '#c8f169', icon: <ArrowRightLeft className="size-3" />, title: 'Redirected to another URL.' },
};

type Party = 'all' | 'third' | 'first' | 'trackers';

export function RequestTable({ session, height = 520, compact = false, onPick }: { session: TabSession; height?: number; compact?: boolean; onPick?: (r: RequestRecord) => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'all' | Category>('all');
  const [party, setParty] = useState<Party>(compact ? 'third' : 'all');
  const [state, setState] = useState<'all' | RequestState | 'rulematch'>('all');
  const [follow, setFollow] = useState(true);
  const parentRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out: RequestRecord[] = [];
    for (let i = session.requests.length - 1; i >= 0; i--) {
      const r = session.requests[i]!;
      if (party === 'third' && (!r.thirdParty || r.sameEntity)) continue;
      if (party === 'first' && r.thirdParty && !r.sameEntity) continue;
      if (party === 'trackers' && !r.tracker) continue;
      if (cat !== 'all' && r.category !== cat) continue;
      if (state === 'rulematch' && !r.ruleMatch) continue;
      if (state !== 'all' && state !== 'rulematch' && r.state !== state) continue;
      if (needle && !r.host.includes(needle) && !r.path.toLowerCase().includes(needle) && !(r.entity ?? '').toLowerCase().includes(needle) && !r.type.includes(needle)) continue;
      out.push(r);
    }
    return out;
  }, [session.requests, q, cat, party, state]);

  const v = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => (compact ? 44 : 36), overscan: 12 });

  const navMarks = useMemo(() => session.navigations.filter((n) => n.kind === 'spa' || n.kind === 'redirect'), [session.navigations]);

  return (
    <div>
      <div className={cx('mb-2 flex flex-wrap items-center gap-2', compact && 'gap-1.5')}>
        <SearchInput value={q} onChange={setQ} placeholder="Filter host, path, organisation" className={compact ? 'w-full' : 'w-72'} />
        <Select label="Party" value={party} onChange={setParty} options={[{ value: 'all', label: 'All parties' }, { value: 'third', label: 'Third-party' }, { value: 'first', label: 'First-party' }, { value: 'trackers', label: 'Known trackers' }]} />
        <Select
          label="Category"
          value={cat}
          onChange={setCat}
          options={[{ value: 'all', label: 'All categories' }, ...CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_INFO[c].label }))]}
        />
        {!compact && (
          <Select
            label="State"
            value={state}
            onChange={setState}
            options={[
              { value: 'all', label: 'Any state' },
              { value: 'blocked', label: 'Blocked by QuietWeb' },
              { value: 'rulematch', label: 'Matches a QuietWeb rule' },
              { value: 'blocked_other', label: 'Blocked by other' },
              { value: 'ok', label: 'Loaded' },
              { value: 'error', label: 'Failed' },
              { value: 'redirected', label: 'Redirected' },
              { value: 'pending', label: 'Pending' },
            ]}
          />
        )}
        <label className="ml-auto flex items-center gap-1.5 text-xs text-mist-400">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="accent-cyan-400" /> Newest first, live
        </label>
      </div>
      <div className="mb-1 flex justify-between text-[11px] text-mist-400">
        <span>
          {rows.length.toLocaleString()} shown · {session.counters.total.toLocaleString()} observed
          {session.droppedRequests > 0 && ` · ${session.droppedRequests.toLocaleString()} oldest records trimmed (counts stay exact)`}
        </span>
        {navMarks.length > 0 && <span>{navMarks.length} in-page navigation(s)</span>}
      </div>
      <div ref={parentRef} className="overflow-auto rounded-xl border border-white/8 bg-ink-900/60" style={{ height }} onScroll={(e) => follow && (e.currentTarget.scrollTop > 40 ? setFollow(false) : null)}>
        {!compact && (
          <div className="sticky top-0 z-10 grid grid-cols-[86px_88px_minmax(0,1fr)_92px_110px_80px] gap-2 border-b border-white/8 bg-ink-850/95 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-mist-400 backdrop-blur">
            <span>Time</span>
            <span>Type</span>
            <span>Destination</span>
            <span>Party</span>
            <span>Category</span>
            <span>Status</span>
          </div>
        )}
        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-mist-400">No requests match these filters.</div>
        ) : (
          <div style={{ height: v.getTotalSize(), position: 'relative' }}>
            {v.getVirtualItems().map((vi) => {
              const r = rows[vi.index]!;
              const st = STATE_META[r.state];
              return (
                <button
                  key={vi.key}
                  onClick={() => onPick?.(r)}
                  className={cx(
                    'absolute left-0 w-full border-b border-white/[0.04] px-3 text-left text-xs hover:bg-white/[0.04]',
                    compact ? 'flex flex-col justify-center gap-0.5' : 'grid grid-cols-[86px_88px_minmax(0,1fr)_92px_110px_80px] items-center gap-2',
                  )}
                  style={{ top: vi.start, height: vi.size }}
                >
                  {compact ? (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="size-1.5 shrink-0 rounded-full" style={{ background: CATEGORY_INFO[r.category].color }} />
                        <span className="min-w-0 flex-1 truncate font-medium text-mist-100">{r.host}</span>
                        <span className="flex items-center gap-1" style={{ color: st.color }} title={st.title}>
                          {st.icon}
                          {st.label}
                        </span>
                      </div>
                      <div className="flex gap-2 pl-3.5 text-[10px] text-mist-400">
                        <span className="font-mono">{clock(r.ts)}</span>
                        <span>{r.type}</span>
                        {r.entity && <span className="truncate">{r.entity}</span>}
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="font-mono text-[11px] text-mist-400">{clock(r.ts)}</span>
                      <span className="truncate text-mist-300">{r.type.replace('xmlhttprequest', 'xhr/fetch')}</span>
                      <span className="flex min-w-0 items-center gap-1.5">
                        {r.scheme === 'https' || r.scheme === 'wss' ? <Lock className="size-3 shrink-0 text-mist-400" /> : <Unlock className="size-3 shrink-0 text-warn" />}
                        <span className="truncate">
                          <span className="text-mist-100">{r.host}</span>
                          <span className="text-mist-400">{r.path}</span>
                        </span>
                      </span>
                      <span className="text-mist-300">{r.thirdParty ? (r.sameEntity ? 'same org' : 'third') : 'first'}</span>
                      <span>
                        <CategoryBadge category={r.category} />
                      </span>
                      <span className="flex items-center gap-1" style={{ color: st.color }} title={r.ruleMatch && r.state !== 'blocked' ? `${st.title} Matches: ${r.ruleMatch.label}` : st.title}>
                        {st.icon}
                        {st.label}
                        {r.ruleMatch && r.state !== 'blocked' && <span className="text-warn">•</span>}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function RequestDetail({ r }: { r: RequestRecord }) {
  const st = STATE_META[r.state];
  const rows: [string, React.ReactNode][] = [
    ['Destination', `${r.scheme}://${r.host}${r.path}`],
    ['Registrable domain', r.site],
    ['Organisation', r.entity ?? 'Not in dataset'],
    ['Category', <CategoryBadge key="c" category={r.category} />],
    ['Party', r.thirdParty ? (r.sameEntity ? 'Third-party domain, same organisation as the page' : 'Third-party') : 'First-party'],
    ['Resource type', r.type],
    ['Method', r.method],
    ['Initiator', r.initiatorHost ?? '—'],
    ['Frame', r.frameId === 0 ? 'Top-level document' : `Sub-frame #${r.frameId}`],
    ['Status', <span key="s" style={{ color: st.color }}>{st.label}{r.statusCode ? ` · HTTP ${r.statusCode}` : ''}{r.fromCache ? ' · from cache' : ''}</span>],
    ['QuietWeb rule', r.ruleMatch ? r.ruleMatch.label : 'No rule matches'],
    ['Redirected to', r.redirectedTo ?? '—'],
    ['Error', r.error ?? '—'],
    ['Duration', r.durationMs !== undefined ? `${r.durationMs} ms` : '—'],
    ['Timestamp', new Date(r.ts).toLocaleString()],
  ];
  return (
    <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-mist-400">{k}</dt>
          <dd className="break-all text-mist-100">{v}</dd>
        </div>
      ))}
      <p className="col-span-2 mt-2 text-[11px] text-mist-400">Query strings, request bodies and headers are never collected. Long identifier-like path segments are masked.</p>
    </dl>
  );
}
