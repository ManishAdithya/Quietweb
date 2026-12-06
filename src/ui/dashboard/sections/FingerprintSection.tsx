import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, Fingerprint, ScanSearch, ShieldAlert, Sparkles } from 'lucide-react';
import { API_CATALOG, POTENTIAL_SURFACES, type SurfaceGroup } from '../../../core/fingerprint';
import { Banner, Card, Pill, cx } from '../../components/ui';
import { useAnalysis } from '../useAnalysis';

const LEVELS = [
  { id: 'potential', title: '1 · Potentially accessible', icon: <Eye className="size-4" />, text: 'What any website could read from this browser without asking. Not an observation about this site.', color: '#9b978f' },
  { id: 'observed', title: '2 · Observed API access', icon: <ScanSearch className="size-4" />, text: 'Browser APIs this page actually called, as seen by QuietWeb’s instrumentation.', color: '#4d7cff' },
  { id: 'pattern', title: '3 · Fingerprinting pattern', icon: <Fingerprint className="size-4" />, text: 'Combinations of calls consistent with fingerprinting. Explained, with confidence levels — never a single call.', color: '#c45cff' },
  { id: 'confirmed', title: '4 · Known tracking', icon: <ShieldAlert className="size-4" />, text: 'Activity from organisations the tracker dataset lists as fingerprinting providers.', color: '#ff5a4d' },
] as const;

/** Values computed live in this extension page to illustrate what pages can read. Never stored or sent. */
function useLocalSurfaces() {
  const [rows, setRows] = useState<{ label: string; value: string; group: SurfaceGroup }[]>([]);
  useEffect(() => {
    const out: { label: string; value: string; group: SurfaceGroup }[] = [];
    const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { brands?: { brand: string; version: string }[]; platform?: string; mobile?: boolean } };
    out.push({ label: 'User agent', value: navigator.userAgent, group: 'navigator' });
    if (nav.userAgentData) out.push({ label: 'Client hints', value: `${nav.userAgentData.brands?.map((b) => `${b.brand} ${b.version}`).join(', ')} · ${nav.userAgentData.platform}${nav.userAgentData.mobile ? ' · mobile' : ''}`, group: 'hints' });
    out.push({ label: 'Languages', value: navigator.languages.join(', '), group: 'timezone' });
    out.push({ label: 'Time zone', value: Intl.DateTimeFormat().resolvedOptions().timeZone, group: 'timezone' });
    out.push({ label: 'Screen', value: `${screen.width}×${screen.height} · ${screen.colorDepth}-bit · ${devicePixelRatio}× pixel ratio`, group: 'screen' });
    out.push({ label: 'CPU cores', value: String(navigator.hardwareConcurrency ?? 'hidden'), group: 'hardware' });
    out.push({ label: 'Device memory', value: nav.deviceMemory ? `≈ ${nav.deviceMemory} GB (rounded)` : 'hidden by browser', group: 'hardware' });
    out.push({ label: 'Touch points', value: String(navigator.maxTouchPoints), group: 'hardware' });
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      if (gl && ext) out.push({ label: 'GPU', value: String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)), group: 'webgl' });
    } catch {
      /* ignore */
    }
    void (async () => {
      try {
        const c = document.createElement('canvas');
        c.width = 220;
        c.height = 40;
        const ctx = c.getContext('2d')!;
        ctx.textBaseline = 'top';
        ctx.font = '16px Arial';
        ctx.fillStyle = '#f60';
        ctx.fillRect(100, 1, 62, 20);
        ctx.fillStyle = '#069';
        ctx.fillText('QuietWeb ✓ 𝕏 ◆', 2, 15);
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(c.toDataURL()));
        const hex = [...new Uint8Array(buf)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
        out.push({ label: 'Canvas render hash', value: `${hex}… (computed now, not stored)`, group: 'canvas' });
      } catch {
        /* ignore */
      }
      setRows([...out]);
    })();
  }, []);
  return rows;
}

export default function FingerprintSection() {
  const a = useAnalysis();
  const local = useLocalSurfaces();
  if (!a) return null;
  const { fp, session } = a;
  const byLevel = (lvl: string) => fp.signals.filter((s) => s.level === lvl);

  return (
    <div className="space-y-5">
      {!fp.instrumentationActive && (
        <Banner>
          Instrumentation has not reported from this page. Possible reasons: it is disabled in Settings, the page loaded before QuietWeb was installed or granted access (reload it), or this is a saved/demo session. Network-based findings are still shown.
        </Banner>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {LEVELS.map((l) => {
          const n = l.id === 'potential' ? POTENTIAL_SURFACES.length : l.id === 'observed' ? fp.observedApis.length : byLevel(l.id).length;
          return (
            <div key={l.id} className="glass rounded-2xl p-4" style={{ boxShadow: `inset 0 2px 0 ${l.color}` }}>
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: l.color }}>
                {l.icon} {l.title}
              </div>
              <div className="mt-2 text-3xl font-semibold tracking-[-.03em] tabular-nums">{n}</div>
              <p className="mt-1 text-xs leading-relaxed text-mist-400">{l.text}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card title="Signals & reasoning" subtitle="Why QuietWeb classified what it saw — confidence reflects how specific the combination is.">
          {fp.signals.length === 0 ? (
            <p className="flex items-center gap-2 py-6 text-sm text-ok">
              <CheckCircle2 className="size-4" /> No fingerprinting signals observed on this page.
            </p>
          ) : (
            <ul className="space-y-3">
              {fp.signals.map((s) => (
                <li key={s.id} className="rounded-2xl border border-white/6 bg-white/[0.02] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.title}</span>
                    <Pill tone={s.level === 'confirmed' ? 'danger' : s.level === 'pattern' ? 'violet' : 'cyan'}>{s.level}</Pill>
                    <Pill tone={s.confidence === 'high' ? 'danger' : s.confidence === 'medium' ? 'warn' : 'neutral'}>{s.confidence} confidence</Pill>
                    {s.weight > 0 && <span className="ml-auto font-mono text-xs text-[#ff8a80]">score −{s.weight}</span>}
                  </div>
                  <ul className="mt-2 space-y-1 text-xs leading-relaxed text-mist-300">
                    {s.reasoning.map((r, i) => (
                      <li key={i}>· {r}</li>
                    ))}
                  </ul>
                  {s.scripts.length > 0 && <div className="mt-2 text-[11px] text-mist-400">Attributed scripts: {s.scripts.join(', ')}</div>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="What the web sees" subtitle="Live values any page can read from this browser. Computed here, never stored or transmitted.">
          <ul className="space-y-1.5">
            {local.map((r) => (
              <li key={r.label} className="grid grid-cols-[120px_1fr] gap-2 text-xs">
                <span className="text-mist-400">{r.label}</span>
                <span className="break-all font-mono text-[11px] text-cyan-100">{r.value}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-start gap-1.5 text-[11px] text-mist-400">
            <Sparkles className="mt-0.5 size-3 shrink-0 text-cyan-300" /> Individually common, these values combine into a profile that can single out a browser — that is fingerprinting.
          </p>
        </Card>
      </div>

      <Card title="Observed API access" subtitle={`${fp.observedApis.length} fingerprinting-relevant APIs called · ${fp.breadth} distinct identifying attributes`}>
        {fp.observedApis.length === 0 ? (
          <p className="py-6 text-center text-sm text-mist-400">No instrumented API calls observed.</p>
        ) : (
          <div className="overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-mist-400">
                <tr className="border-b border-white/8">
                  <th className="py-2 pr-3">API</th>
                  <th className="py-2 pr-3">Surface</th>
                  <th className="py-2 pr-3">Calls</th>
                  <th className="py-2 pr-3">Where</th>
                  <th className="py-2">Calling scripts (sampled)</th>
                </tr>
              </thead>
              <tbody>
                {fp.observedApis.map((o) => (
                  <tr key={o.key} className="border-b border-white/[0.04]">
                    <td className={cx('py-1.5 pr-3', o.info.sensitive && 'text-warn')}>{o.info.label}</td>
                    <td className="py-1.5 pr-3 text-mist-400">{o.info.group}</td>
                    <td className="py-1.5 pr-3 font-mono">{o.count.toLocaleString()}</td>
                    <td className="py-1.5 pr-3 text-mist-400">{session.fingerprint.apis[o.key]?.inTop ? 'page' : ''}{session.fingerprint.apis[o.key]?.inTop && o.inSubframe ? ' + ' : ''}{o.inSubframe ? 'iframe' : ''}</td>
                    <td className="py-1.5 text-mist-300">{o.scripts.join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Instrumentation limitations">
        <ul className="grid gap-2 text-xs leading-relaxed text-mist-300 md:grid-cols-2">
          <li>· <b>Timing:</b> instrumentation is injected at document start; scripts inlined before injection, or pages already open when QuietWeb was installed, are not observed until reload.</li>
          <li>· <b>Workers:</b> Web Workers, Service Workers and Worklets (incl. AudioWorklet) run outside the page and are not instrumented.</li>
          <li>· <b>Frames:</b> cross-origin iframes are instrumented only where QuietWeb has host access; sandboxed/opaque frames may not report.</li>
          <li>· <b>Bypasses:</b> a determined script can obtain pristine APIs (e.g. from a fresh iframe before injection) or detect wrapping; absence of signals is not proof of absence.</li>
          <li>· <b>Restricted pages:</b> browser-internal pages and extension stores cannot be instrumented.</li>
          <li>· <b>Self-reported:</b> a page can forge instrumentation events about itself; they are validated and bounded but can only affect that page’s own analysis.</li>
          <li>· <b>Attribution:</b> calling scripts are sampled from stack traces (first calls per API) and only the hostname is kept.</li>
          <li>· <b>Privacy:</b> QuietWeb counts calls; it never captures canvas pixels, audio output, GPU strings or device labels from pages. {Object.keys(API_CATALOG).length} APIs are monitored.</li>
        </ul>
      </Card>
    </div>
  );
}
