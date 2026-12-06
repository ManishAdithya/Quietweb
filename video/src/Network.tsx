import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, MONO, SANS, clamp, rnd } from './theme';

export type Co = { name: string; what: string; tracker: boolean; color: string };

export const COMPANIES: Co[] = [
  { name: 'Google Ads', what: 'builds an ad profile', tracker: true, color: C.red },
  { name: 'Meta', what: 'knows you were here', tracker: true, color: C.signal },
  { name: 'Criteo', what: 'follows you to other sites', tracker: true, color: C.red },
  { name: 'Cloudflare', what: 'delivers the page', tracker: false, color: C.grey1 },
  { name: 'Google Analytics', what: 'records what you do', tracker: true, color: C.amber },
  { name: 'Hotjar', what: 'replays your clicks', tracker: true, color: C.amber },
  { name: 'Stripe', what: 'handles payments', tracker: false, color: C.grey1 },
  { name: 'Taboola', what: 'sells your attention', tracker: true, color: C.red },
];

const CX = 960;
const CY = 560;

function pos(i: number, n: number) {
  const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + 0.2;
  return { x: CX - 20 + Math.cos(a) * 560, y: CY + Math.sin(a) * 330, a };
}

/**
 * The page in the middle and the companies it talks to.
 * mode "leak": lines shoot out and data flows to every company.
 * mode "block": trackers get cut one by one; helpers keep working.
 */
export function Network({ mode, host = 'news-site.com', drawFrom = 0, cutFrom = 20, cutStagger = 14 }: { mode: 'leak' | 'block'; host?: string; drawFrom?: number; cutFrom?: number; cutStagger?: number }) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const n = COMPANIES.length;
  let trackerIdx = -1;
  const hub = spring({ frame: f - drawFrom, fps, config: { damping: 14 } });
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <radialGradient id="hubGlow">
          <stop offset="0" stopColor={C.signal} stopOpacity="0.55" />
          <stop offset="1" stopColor={C.signal} stopOpacity="0" />
        </radialGradient>
        <filter id="soft">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      {COMPANIES.map((c, i) => {
        if (c.tracker) trackerIdx++;
        const { x, y } = pos(i, n);
        const t0 = mode === 'leak' ? drawFrom + 8 + i * 6 : -100;
        const draw = mode === 'leak' ? interpolate(f, [t0, t0 + 16], [0, 1], clamp) : 1;
        const cutAt = cutFrom + trackerIdx * cutStagger;
        const cut = mode === 'block' && c.tracker ? spring({ frame: f - cutAt, fps, config: { damping: 11, stiffness: 160 } }) : 0;
        const ex = CX + (x - CX) * draw;
        const ey = CY + (y - CY) * draw;
        const lineColor = cut > 0.05 ? C.red : c.tracker ? c.color : C.grey2;
        const mx = (CX + x) / 2;
        const my = (CY + y) / 2;
        const nodeIn = spring({ frame: f - t0 - 10, fps, config: { damping: 12 } });
        const dim = mode === 'block' && c.tracker ? interpolate(cut, [0, 1], [1, 0.35]) : 1;
        // packets travelling outwards; after a cut they stop at the cut point
        const packets = Array.from({ length: 4 }, (_, k) => {
          const speed = 0.018 + rnd(`${i}-${k}`) * 0.01;
          let p = ((f - t0 - 16) * speed + k / 4) % 1;
          if (f - t0 - 16 < 0) return null;
          if (cut > 0.05 && p > 0.47) return null;
          p = Math.max(0, p);
          return <circle key={k} cx={CX + (x - CX) * p} cy={CY + (y - CY) * p} r={4.5} fill={c.tracker ? c.color : C.grey1} opacity={0.95 * (1 - p * 0.4)} />;
        });
        const labelLeft = x < CX - 40;
        return (
          <g key={c.name}>
            <line x1={CX} y1={CY} x2={ex} y2={ey} stroke={lineColor} strokeOpacity={cut > 0.05 ? 0.35 : 0.55} strokeWidth={2.5} strokeDasharray={cut > 0.05 ? '10 10' : undefined} />
            {packets}
            {draw > 0.98 && (
              <g opacity={nodeIn * dim} transform={`translate(${x} ${y}) scale(${0.6 + nodeIn * 0.4})`}>
                <circle r={30} fill={c.tracker ? c.color : C.grey2} opacity={0.18} filter="url(#soft)" />
                <circle r={17} fill={C.ink} stroke={c.tracker ? c.color : C.grey2} strokeWidth={3} />
                <circle r={6} fill={c.tracker ? c.color : C.grey2} />
                <text x={labelLeft ? -34 : 34} y={-4} textAnchor={labelLeft ? 'end' : 'start'} fill={C.white} style={{ font: `600 30px ${SANS}`, letterSpacing: '-0.01em' }}>
                  {c.name}
                </text>
                <text x={labelLeft ? -34 : 34} y={26} textAnchor={labelLeft ? 'end' : 'start'} fill={C.grey2} style={{ font: `400 21px ${MONO}` }}>
                  {c.what}
                </text>
              </g>
            )}
            {mode === 'block' && !c.tracker && (
              <g transform={`translate(${mx} ${my})`} opacity={interpolate(f, [cutFrom + 70, cutFrom + 85], [0, 1], clamp)}>
                <rect x={-58} y={-17} width={116} height={34} rx={17} fill={C.ink2} stroke={C.calm} strokeOpacity={0.5} />
                <text textAnchor="middle" y={7} fill={C.calm} style={{ font: `600 18px ${MONO}`, letterSpacing: '0.12em' }}>
                  ALLOWED
                </text>
              </g>
            )}
            {cut > 0.01 && (
              <g transform={`translate(${mx} ${my}) scale(${cut}) rotate(${(1 - cut) * -90})`}>
                <circle r={26} fill={C.red} />
                <circle r={40} fill="none" stroke={C.red} strokeOpacity={interpolate(f, [cutAt, cutAt + 18], [0.8, 0], clamp)} strokeWidth={3} transform={`scale(${interpolate(f, [cutAt, cutAt + 18], [0.6, 1.8], clamp)})`} />
                <path d="M-9 -9 L9 9 M9 -9 L-9 9" stroke={C.black} strokeWidth={5} strokeLinecap="round" />
              </g>
            )}
          </g>
        );
      })}
      <circle cx={CX} cy={CY} r={150 * hub} fill="url(#hubGlow)" />
      <g transform={`translate(${CX} ${CY}) scale(${hub})`}>
        <rect x={-150} y={-44} width={300} height={88} rx={22} fill={C.ink2} stroke={C.signal} strokeWidth={2.5} />
        <circle cx={-112} cy={0} r={9} fill={C.signal} />
        <text x={-92} y={11} fill={C.white} style={{ font: `600 31px ${SANS}`, letterSpacing: '-0.01em' }}>
          {host}
        </text>
      </g>
    </svg>
  );
}
