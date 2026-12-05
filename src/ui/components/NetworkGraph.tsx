import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { forceCollide, forceLink, forceManyBody, forceRadial, forceSimulation, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { CATEGORY_INFO, CATEGORY_ORDER } from '../../core/categories';
import type { Category, DomainStat, TabSession } from '../../core/types';
import { cx, SearchInput } from './ui';

/**
 * Tracking network graph. Canvas rendering + d3-force simulation keeps it smooth with
 * hundreds of nodes. Every node and edge comes from observed requests:
 *   - page → site edges: requests from the page to that site
 *   - site → site edges: only when a request's initiator was that other site
 * Site nodes can be expanded into their individual hostnames.
 */

interface GNode extends SimulationNodeDatum {
  id: string;
  kind: 'page' | 'site' | 'host';
  label: string;
  site: string;
  category: Category;
  tracker: boolean;
  entity?: string;
  requests: number;
  blocked: number;
  hosts: string[];
  r: number;
  synthetic?: boolean;
}
interface GLink extends SimulationLinkDatum<GNode> {
  id: string;
  weight: number;
  blocked: boolean;
  kind: 'page' | 'initiator' | 'host';
}

export interface GraphSelection {
  node: GNode;
  domains: DomainStat[];
}

function buildGraph(session: TabSession, expanded: Set<string>, hidden: Set<Category>, query: string) {
  const nodes = new Map<string, GNode>();
  const links = new Map<string, GLink>();
  const page: GNode = { id: 'page', kind: 'page', label: session.host || 'page', site: session.site, category: 'first_party', tracker: false, requests: 0, blocked: 0, hosts: [], r: 22, fx: 0, fy: 0 };
  nodes.set('page', page);
  const bySite = new Map<string, DomainStat[]>();
  for (const d of Object.values(session.domains)) {
    if (!d.thirdParty || d.sameEntity) {
      page.requests += d.requests;
      continue;
    }
    if (hidden.has(d.category)) continue;
    const list = bySite.get(d.site) ?? [];
    list.push(d);
    bySite.set(d.site, list);
  }
  const q = query.trim().toLowerCase();
  for (const [site, list] of bySite) {
    if (q && !list.some((d) => d.host.includes(q) || (d.entity ?? '').toLowerCase().includes(q))) continue;
    const req = list.reduce((s, d) => s + d.requests, 0);
    const blk = list.reduce((s, d) => s + d.blocked, 0);
    const lead = list.slice().sort((a, b) => Number(b.tracker) - Number(a.tracker) || b.requests - a.requests)[0]!;
    const node: GNode = {
      id: `site:${site}`,
      kind: 'site',
      label: site,
      site,
      category: lead.category,
      tracker: list.some((d) => d.tracker),
      entity: lead.entity,
      requests: req,
      blocked: blk,
      hosts: list.map((d) => d.host),
      r: 6 + Math.min(16, Math.sqrt(req) * 2.2),
      synthetic: list.some((d) => d.synthetic),
    };
    nodes.set(node.id, node);
    links.set(`page>${site}`, { id: `page>${site}`, source: 'page', target: node.id, weight: req, blocked: blk >= req, kind: 'page' });
    if (expanded.has(site) && list.length > 0) {
      for (const d of list) {
        const hid = `host:${d.host}`;
        nodes.set(hid, { id: hid, kind: 'host', label: d.host, site, category: d.category, tracker: d.tracker, entity: d.entity, requests: d.requests, blocked: d.blocked, hosts: [d.host], r: 4 + Math.min(8, Math.sqrt(d.requests)), synthetic: d.synthetic });
        links.set(`${site}>${d.host}`, { id: `${site}>${d.host}`, source: node.id, target: hid, weight: d.requests, blocked: d.blocked >= d.requests, kind: 'host' });
      }
    }
  }
  // Observed initiator chains between third-party sites.
  for (const [site, list] of bySite) {
    if (!nodes.has(`site:${site}`)) continue;
    const init = new Map<string, number>();
    for (const d of list) for (const [s, n] of Object.entries(d.initiators)) init.set(s, (init.get(s) ?? 0) + n);
    for (const [from, n] of init) {
      if (from === session.site || from === site || !nodes.has(`site:${from}`)) continue;
      const id = `${from}~>${site}`;
      links.set(id, { id, source: `site:${from}`, target: `site:${site}`, weight: n, blocked: false, kind: 'initiator' });
    }
  }
  return { nodes: [...nodes.values()], links: [...links.values()], bySite };
}

export function NetworkGraph({ session, height = 560, compact = false, onSelect }: { session: TabSession; height?: number; compact?: boolean; onSelect?: (s: GraphSelection | null) => void }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Simulation<GNode, GLink> | null>(null);
  const nodesRef = useRef<GNode[]>([]);
  const linksRef = useRef<GLink[]>([]);
  const transformRef = useRef<ZoomTransform>(zoomIdentity);
  const zoomRef = useRef<ZoomBehavior<HTMLCanvasElement, unknown> | null>(null);
  const hoverRef = useRef<GNode | null>(null);
  const selectedRef = useRef<string | null>(null);
  const sizeRef = useRef({ w: 800, h: height });
  const drawRef = useRef<() => void>(() => undefined);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<Category>>(new Set());
  const [query, setQuery] = useState('');
  const [full, setFull] = useState(false);
  const [hover, setHover] = useState<{ node: GNode; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const graph = useMemo(() => buildGraph(session, expanded, hidden, query), [session, expanded, hidden, query]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { w, h } = sizeRef.current;
    const dpr = window.devicePixelRatio || 1;
    const t = transformRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2 + t.x, h / 2 + t.y);
    ctx.scale(t.k, t.k);
    const sel = selectedRef.current;
    const hov = hoverRef.current?.id ?? null;
    const focus = sel ?? hov;
    const neighbours = new Set<string>();
    if (focus)
      for (const l of linksRef.current) {
        const s = (l.source as GNode).id;
        const tg = (l.target as GNode).id;
        if (s === focus) neighbours.add(tg);
        if (tg === focus) neighbours.add(s);
      }
    for (const l of linksRef.current) {
      const s = l.source as GNode;
      const tg = l.target as GNode;
      if (s.x === undefined || tg.x === undefined) continue;
      const active = !focus || s.id === focus || tg.id === focus;
      const color = l.blocked ? '#ff4d6d' : l.kind === 'initiator' ? '#a78bfa' : CATEGORY_INFO[tg.category].color;
      ctx.globalAlpha = active ? (l.kind === 'initiator' ? 0.75 : 0.42) : 0.06;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.min(4, 0.6 + Math.log2(1 + l.weight) * 0.45) / Math.sqrt(t.k);
      ctx.setLineDash(l.blocked ? [4, 4] : l.kind === 'initiator' ? [2, 3] : []);
      ctx.beginPath();
      if (l.kind === 'initiator') {
        const mx = (s.x + tg.x!) / 2 + (tg.y! - s.y!) * 0.2;
        const my = (s.y! + tg.y!) / 2 - (tg.x! - s.x) * 0.2;
        ctx.moveTo(s.x, s.y!);
        ctx.quadraticCurveTo(mx, my, tg.x!, tg.y!);
      } else {
        ctx.moveTo(s.x, s.y!);
        ctx.lineTo(tg.x!, tg.y!);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const n of nodesRef.current) {
      if (n.x === undefined || n.y === undefined) continue;
      const active = !focus || n.id === focus || neighbours.has(n.id);
      const color = n.kind === 'page' ? '#e8edf7' : CATEGORY_INFO[n.category].color;
      ctx.globalAlpha = active ? 1 : 0.15;
      if (n.tracker || n.kind === 'page') {
        ctx.shadowColor = n.kind === 'page' ? '#22d3ee' : color;
        ctx.shadowBlur = n.kind === 'page' ? 24 : 12;
      }
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = n.kind === 'page' ? '#0b1222' : `${color}2a`;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = (n.id === sel ? 3 : 1.6) / Math.sqrt(t.k);
      ctx.strokeStyle = n.kind === 'page' ? '#67e8f9' : color;
      ctx.stroke();
      if (n.kind === 'page') {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = '#67e8f9';
        ctx.fill();
      } else if (n.blocked > 0) {
        ctx.beginPath();
        ctx.arc(n.x + n.r * 0.72, n.y - n.r * 0.72, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = n.blocked >= n.requests ? '#ff4d6d' : '#ffb020';
        ctx.fill();
      }
      const showLabel = n.kind === 'page' || n.id === focus || neighbours.has(n.id) || (t.k > 1.25 && n.kind !== 'host') || t.k > 2 || (n.tracker && n.r > 12 && !compact);
      if (showLabel) {
        ctx.font = `${n.kind === 'page' ? 600 : 500} ${Math.max(9, 11 / Math.sqrt(t.k))}px Inter Variable, system-ui`;
        ctx.fillStyle = '#cdd6e8';
        ctx.textAlign = 'center';
        ctx.fillText(n.kind === 'page' ? n.label : n.label, n.x, n.y + n.r + 12 / Math.sqrt(t.k));
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }, [compact]);
  drawRef.current = draw;

  // Simulation (re)build — preserve positions of nodes that persist across updates.
  useEffect(() => {
    const prev = new Map(nodesRef.current.map((n) => [n.id, n]));
    const nodes = graph.nodes.map((n) => {
      const p = prev.get(n.id);
      if (p) return Object.assign(n, { x: p.x, y: p.y, vx: p.vx, vy: p.vy, fx: n.kind === 'page' ? 0 : p.fx, fy: n.kind === 'page' ? 0 : p.fy });
      if (n.kind !== 'page') {
        const parent = n.kind === 'host' ? prev.get(`site:${n.site}`) : null;
        const a = Math.random() * Math.PI * 2;
        n.x = (parent?.x ?? 0) + Math.cos(a) * (parent ? 30 : 160);
        n.y = (parent?.y ?? 0) + Math.sin(a) * (parent ? 30 : 160);
      }
      return n;
    });
    nodesRef.current = nodes;
    linksRef.current = graph.links;
    const many = nodes.length > 250;
    let sim = simRef.current;
    if (!sim) {
      sim = forceSimulation<GNode, GLink>()
        .alphaDecay(many ? 0.05 : 0.028)
        .on('tick', () => drawRef.current());
      simRef.current = sim;
    }
    sim
      .nodes(nodes)
      .force('charge', forceManyBody<GNode>().strength((n) => (n.kind === 'host' ? -30 : -120)).theta(many ? 1.2 : 0.9))
      .force(
        'link',
        forceLink<GNode, GLink>(graph.links)
          .id((n) => n.id)
          .distance((l) => (l.kind === 'host' ? 26 : l.kind === 'initiator' ? 90 : 120 + (l.target as GNode).r * 2))
          .strength((l) => (l.kind === 'initiator' ? 0.05 : 0.5)),
      )
      .force('collide', forceCollide<GNode>().radius((n) => n.r + 6))
      .force('radial', forceRadial<GNode>((n) => (n.kind === 'page' ? 0 : n.tracker ? 150 : 230), 0, 0).strength(0.08));
    sim.alpha(prev.size === 0 ? 1 : 0.35).restart();
  }, [graph]);

  useEffect(() => () => void simRef.current?.stop(), []);

  // Size & zoom
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ro = new ResizeObserver(() => {
      const w = wrap.clientWidth;
      const h = full ? window.innerHeight - 110 : height;
      sizeRef.current = { w, h };
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      drawRef.current();
    });
    ro.observe(wrap);
    const z = zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.2, 6])
      .on('zoom', (ev: { transform: ZoomTransform }) => {
        transformRef.current = ev.transform;
        drawRef.current();
      });
    zoomRef.current = z;
    select(canvas).call(z).on('dblclick.zoom', null);
    return () => {
      ro.disconnect();
      select(canvas).on('.zoom', null);
    };
  }, [height, full]);

  const pick = (ev: React.MouseEvent): GNode | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const t = transformRef.current;
    const x = (ev.clientX - rect.left - sizeRef.current.w / 2 - t.x) / t.k;
    const y = (ev.clientY - rect.top - sizeRef.current.h / 2 - t.y) / t.k;
    let best: GNode | null = null;
    let bestD = Infinity;
    for (const n of nodesRef.current) {
      const d = Math.hypot((n.x ?? 0) - x, (n.y ?? 0) - y);
      if (d < n.r + 4 && d < bestD) {
        best = n;
        bestD = d;
      }
    }
    return best;
  };

  const select_ = (n: GNode | null) => {
    selectedRef.current = n?.id ?? null;
    setSelected(n?.id ?? null);
    if (onSelect) onSelect(n ? { node: n, domains: n.kind === 'page' ? [] : (graph.bySite.get(n.site) ?? []).filter((d) => n.kind === 'site' || d.host === n.label) } : null);
    drawRef.current();
  };

  const reset = () => {
    setExpanded(new Set());
    setHidden(new Set());
    setQuery('');
    select_(null);
    if (canvasRef.current && zoomRef.current) select(canvasRef.current).call(zoomRef.current.transform, zoomIdentity);
    simRef.current?.alpha(1).restart();
  };

  const counts = useMemo(() => {
    const c = new Map<Category, number>();
    for (const d of Object.values(session.domains)) if (d.thirdParty && !d.sameEntity) c.set(d.category, (c.get(d.category) ?? 0) + 1);
    return c;
  }, [session]);

  return (
    <div className={cx(full && 'fixed inset-0 z-[90] bg-ink-950/98 p-4 backdrop-blur')}>
      {!compact && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Search domain or organisation" className="w-64" />
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_ORDER.filter((c) => c !== 'first_party' && counts.get(c)).map((c) => {
              const off = hidden.has(c);
              return (
                <button
                  key={c}
                  onClick={() => setHidden((h) => {
                    const n = new Set(h);
                    if (n.has(c)) n.delete(c);
                    else n.add(c);
                    return n;
                  })}
                  className={cx('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition', off ? 'border-white/8 text-mist-400 opacity-50' : 'border-white/12 bg-white/5 text-mist-100')}
                  aria-pressed={!off}
                >
                  <span className="size-2 rounded-full" style={{ background: CATEGORY_INFO[c].color }} />
                  {CATEGORY_INFO[c].short}
                  <span className="text-mist-400">{counts.get(c)}</span>
                </button>
              );
            })}
          </div>
          <div className="ml-auto flex gap-1.5">
            <button onClick={reset} className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-mist-300 hover:bg-white/5" title="Reset graph">
              <RotateCcw className="size-3.5" /> Reset
            </button>
            <button onClick={() => setFull((f) => !f)} className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-mist-300 hover:bg-white/5">
              {full ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />} {full ? 'Exit' : 'Full screen'}
            </button>
          </div>
        </div>
      )}
      <div ref={wrapRef} className="grid-bg relative overflow-hidden rounded-2xl border border-white/8 bg-ink-900">
        <canvas
          ref={canvasRef}
          className="block cursor-grab active:cursor-grabbing"
          role="img"
          aria-label={`Network graph of ${graph.nodes.length - 1} external sites contacted by ${session.host}`}
          onMouseMove={(ev) => {
            const n = pick(ev);
            if (hoverRef.current?.id !== n?.id) {
              hoverRef.current = n;
              drawRef.current();
            }
            const rect = canvasRef.current!.getBoundingClientRect();
            setHover(n ? { node: n, x: ev.clientX - rect.left, y: ev.clientY - rect.top } : null);
          }}
          onMouseLeave={() => {
            hoverRef.current = null;
            setHover(null);
            drawRef.current();
          }}
          onClick={(ev) => select_(pick(ev))}
          onDoubleClick={(ev) => {
            const n = pick(ev);
            if (n?.kind === 'site')
              setExpanded((e) => {
                const s = new Set(e);
                if (s.has(n.site)) s.delete(n.site);
                else s.add(n.site);
                return s;
              });
          }}
        />
        {hover && (
          <div className="pointer-events-none absolute z-10 max-w-64 rounded-xl border border-white/10 bg-ink-800/95 px-3 py-2 text-xs shadow-xl" style={{ left: Math.min(hover.x + 14, sizeRef.current.w - 260), top: hover.y + 14 }}>
            <div className="font-semibold text-mist-100">{hover.node.label}</div>
            {hover.node.entity && <div className="text-mist-400">{hover.node.entity}</div>}
            <div className="mt-1 flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: CATEGORY_INFO[hover.node.category].color }} />
              {CATEGORY_INFO[hover.node.category].label}
            </div>
            <div className="mt-0.5 text-mist-300">
              {hover.node.requests} requests{hover.node.blocked ? ` · ${hover.node.blocked} blocked` : ''}
              {hover.node.kind === 'site' && hover.node.hosts.length > 1 ? ` · ${hover.node.hosts.length} hosts (double-click to expand)` : ''}
            </div>
            {hover.node.synthetic && <div className="mt-1 text-warn">Synthetic lab classification</div>}
          </div>
        )}
        {graph.nodes.length <= 1 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-mist-400">No external connections observed{query || hidden.size ? ' for this filter' : ' yet'}.</div>
        )}
        {!compact && (
          <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-lg bg-ink-900/80 px-3 py-1.5 text-[11px] text-mist-400">
            <span>— request</span>
            <span className="text-violet-300">┄ observed initiator chain</span>
            <span className="text-[#ff8da1]">╌ blocked</span>
            <span>scroll to zoom · drag to pan · double-click to expand</span>
          </div>
        )}
      </div>
      {selected === null ? null : <span className="sr-only">Selected {selected}</span>}
    </div>
  );
}
