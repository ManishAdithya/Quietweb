import { useState } from 'react';
import { Ban, Undo2 } from 'lucide-react';
import { CATEGORY_INFO } from '../../../core/categories';
import { NetworkGraph, type GraphSelection } from '../../components/NetworkGraph';
import { Button, Card, CategoryBadge, Pill } from '../../components/ui';
import { send } from '../../lib/api';
import { useDash } from '../context';

export default function NetworkSection() {
  const { session, settings, toast } = useDash();
  const [sel, setSel] = useState<GraphSelection | null>(null);
  if (!session) return null;
  const setMode = async (domain: string, mode: 'block' | 'unblock' | 'default') => {
    try {
      await send({ t: 'setTrackerDomain', domain, mode });
      toast(mode === 'block' ? `${domain} will be blocked (reload the page to apply).` : mode === 'unblock' ? `${domain} is now allowed.` : `${domain} reset to default.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };
  return (
    <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card title="Tracking network" subtitle={`${session.host} at the centre; every edge is an observed request or initiator relationship.`}>
        <NetworkGraph session={session} height={640} onSelect={setSel} />
      </Card>
      <Card title="Inspector">
        {!sel ? (
          <p className="text-sm text-mist-400">Click a node to inspect it. Double-click a site to expand its individual hosts.</p>
        ) : sel.node.kind === 'page' ? (
          <div className="space-y-2 text-sm">
            <div className="font-display text-lg font-semibold">{session.host}</div>
            <p className="text-mist-400">The page you are visiting. {session.counters.firstParty.toLocaleString()} first-party / same-organisation requests.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <div className="font-display text-lg font-semibold break-all">{sel.node.label}</div>
              {sel.node.entity && <div className="text-sm text-mist-300">{sel.node.entity}</div>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <CategoryBadge category={sel.node.category} />
                {sel.node.tracker && <Pill tone="danger">Known tracker</Pill>}
                {sel.node.synthetic && <Pill tone="warn">Synthetic classification</Pill>}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-mist-400">{CATEGORY_INFO[sel.node.category].description}</p>
            <ul className="space-y-2">
              {sel.domains.map((d) => {
                const blocked = settings?.blockedTrackerDomains.includes(d.host);
                const unblocked = settings?.unblockedTrackerDomains.includes(d.host);
                return (
                  <li key={d.host} className="rounded-xl border border-white/6 bg-white/[0.02] p-2.5 text-xs">
                    <div className="break-all font-medium text-mist-100">{d.host}</div>
                    <div className="mt-1 text-mist-400">
                      {d.requests} requests · {d.blocked} blocked{d.matchedNotBlocked ? ` · ${d.matchedNotBlocked} matched rule but loaded` : ''}
                    </div>
                    <div className="text-mist-400">Types: {Object.entries(d.types).map(([k, v]) => `${k} ${v}`).join(', ')}</div>
                    {Object.keys(d.initiators).length > 0 && <div className="text-mist-400">Loaded by: {Object.keys(d.initiators).join(', ')}</div>}
                    <div className="mt-2 flex gap-1.5">
                      {!blocked && (
                        <Button size="sm" variant="danger" onClick={() => void setMode(d.host, 'block')}>
                          <Ban className="size-3" /> Block domain
                        </Button>
                      )}
                      {d.tracker && !unblocked && (
                        <Button size="sm" onClick={() => void setMode(d.host, 'unblock')}>
                          Allow
                        </Button>
                      )}
                      {(blocked || unblocked) && (
                        <Button size="sm" variant="ghost" onClick={() => void setMode(d.host, 'default')}>
                          <Undo2 className="size-3" /> Default
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}
