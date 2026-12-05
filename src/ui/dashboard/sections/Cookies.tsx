import { useMemo, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { RefreshCw, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { COOKIE_ATTRIBUTE_HELP, removalWarning, summarizeCookies } from '../../../core/cookies';
import type { CookieInfo } from '../../../core/types';
import { send } from '../../lib/api';
import { Banner, Button, Card, InfoTip, Modal, Pill, SearchInput, Select, Stat, cx } from '../../components/ui';
import { useDash } from '../context';

type Filter = 'all' | 'tracking' | 'third' | 'first' | 'persistent' | 'session' | 'partitioned' | 'insecure';

export default function Cookies() {
  const { session, cookies, cookieErrors, reloadCookies, cookiesLoading, live, source, toast } = useDash();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [detail, setDetail] = useState<CookieInfo | null>(null);
  const parent = useRef<HTMLDivElement>(null);
  const https = session?.scheme === 'https';

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return cookies.filter((c) => {
      if (n && !c.name.toLowerCase().includes(n) && !c.domain.includes(n)) return false;
      switch (filter) {
        case 'tracking': return c.tracking.known;
        case 'third': return c.thirdParty;
        case 'first': return !c.thirdParty;
        case 'persistent': return !c.session;
        case 'session': return c.session;
        case 'partitioned': return c.partitioned;
        case 'insecure': return !c.secure;
        default: return true;
      }
    });
  }, [cookies, q, filter]);
  const sum = useMemo(() => summarizeCookies(cookies, !!https), [cookies, https]);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => parent.current, estimateSize: () => 40, overscan: 10 });

  if (!session) return null;
  const chosen = cookies.filter((c) => selected.has(c.key));
  const warnings = chosen.map(removalWarning).filter((w): w is string => !!w);

  const remove = async () => {
    if (source?.kind !== 'tab') return;
    setRemoving(true);
    try {
      const r = await send<{ removed: number; failed: string[] }>({
        t: 'removeCookies',
        tabId: source.tabId,
        cookies: chosen.map((c) => ({ name: c.name, domain: c.domain, path: c.path, storeId: c.storeId, secure: c.secure, partitionTopLevelSite: c.partitionTopLevelSite })),
      });
      toast(r.failed.length ? `Removed ${r.removed}; ${r.failed.length} could not be removed.` : `Removed ${r.removed} cookie(s).`, r.failed.length ? 'error' : 'ok');
      setSelected(new Set());
      setConfirm(false);
      await reloadCookies();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Total" value={sum.total} />
        <Stat label="First-party" value={sum.firstParty} />
        <Stat label="Third-party" value={sum.thirdParty} tone={sum.thirdParty ? '#22d3ee' : undefined} hint={COOKIE_ATTRIBUTE_HELP.thirdParty} />
        <Stat label="Known tracking" value={sum.tracking} tone={sum.tracking ? '#ff4d6d' : undefined} />
        <Stat label="Persistent" value={sum.persistent} hint={COOKIE_ATTRIBUTE_HELP.persistent} />
        <Stat label="Session" value={sum.session} hint={COOKIE_ATTRIBUTE_HELP.session} />
        <Stat label="Partitioned" value={sum.partitioned} tone={sum.partitioned ? '#34d399' : undefined} hint={COOKIE_ATTRIBUTE_HELP.partitioned} />
        <Stat label="> 13 months" value={sum.longLived} hint={COOKIE_ATTRIBUTE_HELP.longLived} />
      </div>
      {cookieErrors.length > 0 && <Banner>Some cookie stores could not be read: {cookieErrors.slice(0, 3).join('; ')}</Banner>}
      <Card
        title="Cookie inventory"
        subtitle="Cookies sent to this page, cookies held by the third-party sites it contacted (which may have been set elsewhere), and cookies partitioned under this site. Values are never read."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={q} onChange={setQ} placeholder="Name or domain" className="w-48" />
            <Select
              label="Filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All cookies' },
                { value: 'tracking', label: 'Known tracking' },
                { value: 'third', label: 'Third-party' },
                { value: 'first', label: 'First-party' },
                { value: 'persistent', label: 'Persistent' },
                { value: 'session', label: 'Session' },
                { value: 'partitioned', label: 'Partitioned (CHIPS)' },
                { value: 'insecure', label: 'Missing Secure' },
              ]}
            />
            {live && (
              <Button size="sm" onClick={() => void reloadCookies()} loading={cookiesLoading}>
                <RefreshCw className="size-3.5" /> Refresh
              </Button>
            )}
            {live && (
              <Button size="sm" variant="danger" disabled={!selected.size} onClick={() => setConfirm(true)}>
                <Trash2 className="size-3.5" /> Remove {selected.size || ''}
              </Button>
            )}
          </div>
        }
      >
        {cookies.length === 0 ? (
          <p className="py-10 text-center text-sm text-mist-400">{cookiesLoading ? 'Reading cookies…' : 'No cookies found for this page and its third parties.'}</p>
        ) : (
          <div ref={parent} className="h-[520px] overflow-auto rounded-xl border border-white/8">
            <div className="sticky top-0 z-10 grid grid-cols-[28px_minmax(0,1.2fr)_minmax(0,1fr)_100px_150px_minmax(0,1fr)] gap-2 border-b border-white/8 bg-ink-850/95 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-mist-400 backdrop-blur">
              <input
                type="checkbox"
                aria-label="Select all visible"
                className="accent-cyan-400"
                disabled={!live}
                checked={rows.length > 0 && rows.every((r) => selected.has(r.key))}
                onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.key)) : new Set())}
              />
              <span>Name</span>
              <span>Domain</span>
              <span>Lifetime</span>
              <span>Flags</span>
              <span>Classification</span>
            </div>
            <div style={{ height: v.getTotalSize(), position: 'relative' }}>
              {v.getVirtualItems().map((vi) => {
                const c = rows[vi.index]!;
                return (
                  <div
                    key={c.key}
                    className="absolute left-0 grid w-full grid-cols-[28px_minmax(0,1.2fr)_minmax(0,1fr)_100px_150px_minmax(0,1fr)] items-center gap-2 border-b border-white/[0.04] px-3 text-xs hover:bg-white/[0.03]"
                    style={{ top: vi.start, height: vi.size }}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.name}`}
                      className="accent-cyan-400"
                      disabled={!live}
                      checked={selected.has(c.key)}
                      onChange={(e) =>
                        setSelected((s) => {
                          const n = new Set(s);
                          if (e.target.checked) n.add(c.key);
                          else n.delete(c.key);
                          return n;
                        })
                      }
                    />
                    <button className="truncate text-left font-mono text-mist-100 hover:text-cyan-300" onClick={() => setDetail(c)} title={c.name}>
                      {c.name}
                    </button>
                    <span className="truncate text-mist-300" title={c.domain}>
                      {c.domain}
                      {c.thirdParty && <span className="ml-1 text-cyan-300">3rd</span>}
                    </span>
                    <span className="text-mist-300">{c.session ? 'Session' : c.lifetimeDays !== undefined ? `${c.lifetimeDays} days` : 'Persistent'}</span>
                    <span className="flex flex-wrap gap-1">
                      <Flag on={c.secure} label="S" title={`Secure — ${COOKIE_ATTRIBUTE_HELP.secure}`} />
                      <Flag on={c.httpOnly} label="H" title={`HttpOnly — ${COOKIE_ATTRIBUTE_HELP.httpOnly}`} />
                      <span
                        className={cx('rounded px-1 font-mono text-[10px]', c.sameSite === 'no_restriction' ? 'bg-warn/15 text-warn' : 'bg-white/5 text-mist-300')}
                        title={c.sameSite === 'strict' ? COOKIE_ATTRIBUTE_HELP.sameSiteStrict : c.sameSite === 'no_restriction' ? COOKIE_ATTRIBUTE_HELP.sameSiteNone : COOKIE_ATTRIBUTE_HELP.sameSiteLax}
                      >
                        {c.sameSite === 'no_restriction' ? 'None' : c.sameSite === 'unspecified' ? 'Lax*' : c.sameSite[0]!.toUpperCase() + c.sameSite.slice(1)}
                      </span>
                      {c.partitioned && <span className="rounded bg-ok/15 px-1 font-mono text-[10px] text-ok" title={COOKIE_ATTRIBUTE_HELP.partitioned}>CHIPS</span>}
                    </span>
                    <span className="flex min-w-0 items-center gap-1">
                      {c.tracking.known ? <Pill tone="danger" title={c.tracking.reason}>{c.tracking.entity ?? 'tracking'}</Pill> : <span className="text-mist-400">—</span>}
                      {c.hint && <Pill tone="neutral">{c.hint}</Pill>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {!live && <p className="mt-2 text-xs text-mist-400">This is a saved or demo analysis — cookies cannot be removed from here.</p>}
      </Card>

      <Card title="What the attributes mean">
        <dl className="grid gap-3 text-xs md:grid-cols-2 xl:grid-cols-3">
          {(
            [
              ['Session vs persistent', `${COOKIE_ATTRIBUTE_HELP.session} ${COOKIE_ATTRIBUTE_HELP.persistent}`],
              ['Secure', COOKIE_ATTRIBUTE_HELP.secure],
              ['HttpOnly', COOKIE_ATTRIBUTE_HELP.httpOnly],
              ['SameSite=Strict / Lax', `${COOKIE_ATTRIBUTE_HELP.sameSiteStrict} ${COOKIE_ATTRIBUTE_HELP.sameSiteLax} “Lax*” means unspecified, which Chrome treats as Lax.`],
              ['SameSite=None', COOKIE_ATTRIBUTE_HELP.sameSiteNone],
              ['Partitioned (CHIPS)', COOKIE_ATTRIBUTE_HELP.partitioned],
            ] as const
          ).map(([k, t]) => (
            <div key={k} className="rounded-xl border border-white/6 bg-white/[0.02] p-3">
              <dt className="font-medium text-mist-100">{k}</dt>
              <dd className="mt-1 leading-relaxed text-mist-400">{t}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Remove ${chosen.length} cookie${chosen.length === 1 ? '' : 's'}?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={removing} onClick={() => void remove()}>
              Remove permanently
            </Button>
          </>
        }
      >
        <p>This deletes the selected cookies from your browser. It cannot be undone, and websites may set them again on your next visit.</p>
        {warnings.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {warnings.slice(0, 6).map((w, i) => (
              <Banner key={i}>{w}</Banner>
            ))}
            {warnings.length > 6 && <p className="text-xs text-mist-400">…and {warnings.length - 6} more warnings.</p>}
          </div>
        )}
        <ul className="mt-3 max-h-40 overflow-auto font-mono text-xs text-mist-300">
          {chosen.map((c) => (
            <li key={c.key}>
              {c.name} <span className="text-mist-400">@ {c.domain}</span>
            </li>
          ))}
        </ul>
      </Modal>

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Cookie details">
        {detail && (
          <dl className="grid grid-cols-[130px_1fr] gap-y-1.5 text-xs">
            {(
              [
                ['Name', detail.name],
                ['Domain', `${detail.domain}${detail.hostOnly ? ' (host-only)' : ' (incl. subdomains)'}`],
                ['Path', detail.path],
                ['Party', detail.thirdParty ? 'Third-party to this page' : 'First-party'],
                ['Expires', detail.session ? 'End of browser session' : detail.expirationDate ? new Date(detail.expirationDate * 1000).toLocaleString() : '—'],
                ['Secure', detail.secure ? 'Yes' : 'No'],
                ['HttpOnly', detail.httpOnly ? 'Yes' : 'No'],
                ['SameSite', detail.sameSite],
                ['Partitioned', detail.partitioned ? `Yes — under ${detail.partitionTopLevelSite}` : 'No'],
                ['Tracking', detail.tracking.known ? detail.tracking.reason : 'No tracking evidence'],
                ['Value', 'Never read by QuietWeb'],
              ] as const
            ).map(([k, val]) => (
              <div key={k} className="contents">
                <dt className="text-mist-400">{k}</dt>
                <dd className="break-all">{val}</dd>
              </div>
            ))}
            {removalWarning(detail) && (
              <div className="col-span-2 mt-2">
                <Banner>{removalWarning(detail)}</Banner>
              </div>
            )}
            <div className="col-span-2 mt-1 flex items-center gap-1 text-mist-400">
              <InfoTip text="Cookies listed under third-party domains are held in your browser for those domains; QuietWeb cannot always tell which page originally set them." />
              Relationship caveat
            </div>
          </dl>
        )}
      </Modal>
    </div>
  );
}

function Flag({ on, label, title }: { on: boolean; label: string; title: string }) {
  return (
    <span title={title} className={cx('rounded px-1 font-mono text-[10px]', on ? 'bg-ok/15 text-ok' : 'bg-white/5 text-mist-400 line-through')}>
      {label}
    </span>
  );
}
