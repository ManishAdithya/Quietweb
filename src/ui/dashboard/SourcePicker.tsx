import { useEffect, useRef, useState } from 'react';
import { Archive, ChevronDown, FlaskConical, MonitorSmartphone } from 'lucide-react';
import type { SnapshotMeta } from '../../storage/db';
import { send } from '../lib/api';
import { cx } from '../components/ui';
import { useDash } from './context';

interface TabItem {
  tabId: number;
  host: string;
  status: string;
  requests: number;
  trackers: number;
  active: boolean;
  incognito: boolean;
}

/** Chooses what the dashboard shows: a live tab, a saved analysis, or clearly-labelled demo data. */
export function SourcePicker() {
  const { source, setSource, tabsVersion } = useDash();
  const [open, setOpen] = useState(false);
  const [tabs, setTabs] = useState<TabItem[]>([]);
  const [snaps, setSnaps] = useState<SnapshotMeta[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void (async () => {
      const self = (await chrome.tabs.getCurrent())?.id;
      const list = await send<TabItem[]>({ t: 'listTabs' }).catch(() => []);
      setTabs(list.filter((t) => t.tabId !== self && t.host));
      setSnaps(await send<SnapshotMeta[]>({ t: 'listSnapshots' }).catch(() => []));
    })();
  }, [open, tabsVersion]);

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const label =
    source?.kind === 'tab'
      ? (tabs.find((t) => t.tabId === source.tabId)?.host ?? `Tab ${source.tabId}`)
      : source?.kind === 'snapshot'
        ? (snaps.find((s) => s.id === source.id)?.label ?? 'Saved analysis')
        : source?.kind === 'demo'
          ? `Demo data${source.protectedMode ? ' (protected)' : ''}`
          : 'Choose source';

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex h-9 max-w-72 items-center gap-2 rounded-xl border border-white/10 bg-ink-800 px-3 text-sm hover:border-cyan-400/30" aria-haspopup="listbox" aria-expanded={open}>
        {source?.kind === 'tab' ? <MonitorSmartphone className="size-4 text-cyan-300" /> : source?.kind === 'snapshot' ? <Archive className="size-4 text-violet-300" /> : <FlaskConical className="size-4 text-warn" />}
        <span className="truncate">{label}</span>
        <ChevronDown className="size-4 text-mist-400" />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 max-h-[70vh] w-80 overflow-auto rounded-2xl border border-white/10 bg-ink-850 p-2 shadow-2xl animate-fade-in" role="listbox">
          <div className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-mist-400">Open tabs</div>
          {tabs.length === 0 && <div className="px-2 py-1.5 text-xs text-mist-400">No web pages open.</div>}
          {tabs.map((t) => (
            <button
              key={t.tabId}
              onClick={() => {
                setSource({ kind: 'tab', tabId: t.tabId });
                setOpen(false);
              }}
              className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5', source?.kind === 'tab' && source.tabId === t.tabId && 'bg-cyan-400/10')}
            >
              <span className={cx('size-1.5 rounded-full', t.status === 'monitoring' ? 'bg-ok' : 'bg-mist-400')} />
              <span className="min-w-0 flex-1 truncate">{t.host}</span>
              {t.incognito && <span className="text-[10px] text-violet-300">incognito</span>}
              <span className="font-mono text-[11px] text-mist-400">{t.status === 'monitoring' ? `${t.trackers} trk` : t.status}</span>
            </button>
          ))}
          <div className="mt-2 px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-mist-400">Saved analyses</div>
          {snaps.length === 0 && <div className="px-2 py-1.5 text-xs text-mist-400">None yet — use “Save analysis” on the Overview.</div>}
          {snaps.slice(0, 30).map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setSource({ kind: 'snapshot', id: s.id });
                setOpen(false);
              }}
              className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5', source?.kind === 'snapshot' && source.id === s.id && 'bg-violet-400/10')}
            >
              <Archive className="size-3.5 text-violet-300" />
              <span className="min-w-0 flex-1 truncate">{s.label}</span>
              <span className="font-mono text-[11px] text-mist-400">{s.score ?? '—'}</span>
            </button>
          ))}
          <div className="mt-2 px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-mist-400">Demonstration (synthetic)</div>
          {[false, true].map((p) => (
            <button
              key={String(p)}
              onClick={() => {
                setSource({ kind: 'demo', protectedMode: p });
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5"
            >
              <FlaskConical className="size-3.5 text-warn" /> Demo news site {p ? '— with protection' : '— unprotected'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
