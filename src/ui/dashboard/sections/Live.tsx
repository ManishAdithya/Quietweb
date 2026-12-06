import { useState } from 'react';
import { ArrowRightLeft, History } from 'lucide-react';
import type { RequestRecord } from '../../../core/types';
import { RequestDetail, RequestTable } from '../../components/RequestTable';
import { Card, Stat } from '../../components/ui';
import { clock } from '../../lib/format';
import { useDash } from '../context';

export default function Live() {
  const { session } = useDash();
  const [picked, setPicked] = useState<RequestRecord | null>(null);
  if (!session) return null;
  const k = session.counters;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Total" value={k.total.toLocaleString()} />
        <Stat label="First-party" value={k.firstParty.toLocaleString()} />
        <Stat label="Third-party" value={k.thirdParty.toLocaleString()} tone="#4d7cff" />
        <Stat label="Tracker req." value={k.trackerRequests.toLocaleString()} tone={k.trackerRequests ? '#ff5a4d' : undefined} />
        <Stat label="Blocked" value={k.blocked.toLocaleString()} tone={k.blocked ? '#c8f169' : undefined} hint="Confirmed blocked by QuietWeb" />
        <Stat label="Blocked (other)" value={k.blockedOther.toLocaleString()} hint="ERR_BLOCKED_BY_CLIENT without a matching QuietWeb rule — another extension or browser feature" />
        <Stat label="From cache" value={k.cached.toLocaleString()} />
        <Stat label="Insecure" value={k.insecure.toLocaleString()} tone={k.insecure ? '#f2b544' : undefined} hint="http:// or ws:// requests from an HTTPS page" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="Request timeline" subtitle="Searchable, filterable, newest first. Click a row for details.">
          <RequestTable session={session} height={620} onPick={setPicked} />
        </Card>
        <div className="space-y-5">
          <Card title="Request details">{picked ? <RequestDetail r={picked} /> : <p className="text-sm text-mist-400">Select a request in the timeline.</p>}</Card>
          <Card title="Navigation history" subtitle="Loads, redirects and in-page (SPA) navigations">
            <ul className="space-y-2 text-xs">
              {session.navigations
                .slice()
                .reverse()
                .slice(0, 30)
                .map((n, i) => (
                  <li key={i} className="flex gap-2">
                    {n.kind === 'spa' ? <ArrowRightLeft className="mt-0.5 size-3.5 shrink-0 text-violet-300" /> : <History className="mt-0.5 size-3.5 shrink-0 text-cyan-300" />}
                    <div className="min-w-0">
                      <div className="truncate text-mist-200" title={n.url}>
                        {n.url}
                      </div>
                      <div className="text-mist-400">
                        {n.kind === 'restore' ? 'observation started mid-page' : n.kind} · {clock(n.ts)}
                      </div>
                    </div>
                  </li>
                ))}
            </ul>
            {session.redirectChain.length > 0 && <p className="mt-3 text-xs text-mist-400">Redirect chain: {session.redirectChain.join(' → ')} → {session.host}</p>}
            <p className="mt-3 text-xs text-mist-400">
              Frames: {session.frames.total} ({session.frames.crossOrigin} cross-site){session.frames.hosts.length ? ` — ${session.frames.hosts.slice(0, 5).join(', ')}` : ''}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
