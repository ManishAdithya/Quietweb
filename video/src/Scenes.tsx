import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Network } from './Network';
import { C, Kicker, MONO, Mark, SANS, SERIF, Stage, Words, clamp, ease, useExit } from './theme';

const H1: React.CSSProperties = { fontFamily: SERIF, fontWeight: 400, color: C.white, letterSpacing: '-0.02em', lineHeight: 1.02 };
const italic = (color = C.calm) => ({ fontStyle: 'italic', color }) as React.CSSProperties;

/* ───────────────────────── 1. Hook ───────────────────────── */

const DOMAINS = [
  'securepubads.g.doubleclick.net',
  'connect.facebook.net',
  'static.criteo.net',
  'www.google-analytics.com',
  'script.hotjar.com',
  'cdn.taboola.com',
  'pagead2.googlesyndication.com',
  'ib.adnxs.com',
  'cdn.segment.com',
  'cdnjs.cloudflare.com',
  'js.stripe.com',
  'bat.bing.com',
  'px.ads.linkedin.com',
  'analytics.tiktok.com',
];

export function Hook() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const count = Math.round(interpolate(f, [52, 120], [0, 148], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 2.2) }));
  const numIn = spring({ frame: f - 46, fps, config: { damping: 16 } });
  const exit = useExit(150);
  return (
    <Stage glowY={55}>
      {/* streaming domains on both sides */}
      {DOMAINS.map((d, i) => {
        const side = i % 2 === 0 ? -1 : 1;
        const t = f - 50 - i * 4;
        if (t < 0) return null;
        const lane = Math.floor(i / 2);
        const y = 1080 - ((t * 6 + lane * 186) % 1300);
        const x = 960 + side * (560 + (lane % 3) * 110);
        return (
          <div
            key={d}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              transform: 'translateX(-50%)',
              fontFamily: MONO,
              fontSize: 22,
              color: i % 3 === 0 ? C.red : C.grey2,
              opacity: interpolate(t, [0, 10], [0, 0.75], clamp) * interpolate(y, [80, 260, 860, 1040], [0, 1, 1, 0], clamp) * (1 - ease(f, 145, 160)),
              whiteSpace: 'nowrap',
            }}
          >
            → {d}
          </div>
        );
      })}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', ...exit }}>
        <Words text="You open one news article." start={4} style={{ ...H1, fontSize: 84, justifyContent: 'center', opacity: interpolate(f, [40, 52], [1, 0.45], clamp) }} />
        <div style={{ marginTop: 34, height: 230, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: numIn, transform: `scale(${0.85 + numIn * 0.15})` }}>
          <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 190, letterSpacing: '-0.06em', color: C.white, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{count}</div>
          <div style={{ fontFamily: MONO, fontSize: 24, letterSpacing: '0.2em', color: C.grey2, marginTop: 10 }}>REQUESTS IN FOUR SECONDS</div>
        </div>
        <Words text="Half of them aren't for you." start={118} style={{ ...H1, fontSize: 72, marginTop: 30, justifyContent: 'center' }} wordStyle={(_, i) => (i >= 3 ? italic(C.red) : undefined)} />
      </AbsoluteFill>
    </Stage>
  );
}

/* ───────────────────────── 2. The web of trackers ───────────────────────── */

export function Leak() {
  const f = useCurrentFrame();
  const exit = useExit(222, 16);
  const zoom = interpolate(f, [0, 240], [1.08, 1], clamp);
  return (
    <Stage glow={C.red} glowY={52}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, ...exit }}>
        <Network mode="leak" drawFrom={6} />
      </AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 62, ...exit }}>
        <Words text="Every page invites companies along." start={4} style={{ ...H1, fontSize: 66, justifyContent: 'center' }} />
        <Words text="Most are there to follow you." start={96} style={{ ...H1, ...italic(C.red), fontSize: 66, justifyContent: 'center', marginTop: 4, position: 'absolute', top: 960 }} />
      </AbsoluteFill>
    </Stage>
  );
}

/* ───────────────────────── 3. Brand reveal ───────────────────────── */

export function Brand() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const flash = interpolate(f, [0, 3, 18], [0.9, 0.6, 0], clamp);
  const draw = ease(f, 6, 34);
  const bar = spring({ frame: f - 28, fps, config: { damping: 12, stiffness: 140 } });
  const word = 'QuietWeb'.split('');
  const ring = interpolate(f, [0, 40], [0, 1], clamp);
  const exit = useExit(120, 15);
  return (
    <Stage glowY={50}>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', ...exit }}>
        <div style={{ position: 'absolute', width: 900 * ring, height: 900 * ring, borderRadius: '50%', border: `2px solid ${C.signal}`, opacity: (1 - ring) * 0.7 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 34, transform: `scale(${interpolate(f, [0, 130], [1.06, 1], clamp)})` }}>
          <Mark size={170} draw={draw} bar={bar} />
          <div style={{ display: 'flex', fontFamily: SANS, fontWeight: 650, fontSize: 150, letterSpacing: '-0.045em', color: C.white }}>
            {word.map((ch, i) => {
              const s = spring({ frame: f - 22 - i * 2.5, fps, config: { damping: 15, stiffness: 140 } });
              return (
                <span key={i} style={{ display: 'inline-block', opacity: s, transform: `translateY(${(1 - s) * 50}px)`, filter: `blur(${(1 - s) * 10}px)` }}>
                  {ch}
                </span>
              );
            })}
          </div>
        </div>
        <Words text="See what the web sees." start={58} stagger={5} style={{ ...H1, ...italic(), fontSize: 64, marginTop: 34, justifyContent: 'center' }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.white, opacity: flash }} />
    </Stage>
  );
}

/* ───────────────────────── 4. Blocking ───────────────────────── */

export function Block() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useExit(196);
  const stopped = Math.min(6, Math.max(0, Math.floor((f - 30) / 14) + 1));
  const badge = spring({ frame: f - 30, fps, config: { damping: 14 } });
  return (
    <Stage glow={C.calm} glowY={55}>
      <AbsoluteFill style={exit}>
        <Network mode="block" cutFrom={30} cutStagger={14} />
      </AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 62, ...exit }}>
        <Words text="QuietWeb stops them" start={2} style={{ ...H1, fontSize: 66, justifyContent: 'center' }} />
        <Words text="before they even load." start={14} style={{ ...H1, ...italic(), fontSize: 66, justifyContent: 'center' }} />
      </AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 960,
          transform: `translate(-50%, -50%) scale(${badge})`,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          padding: '16px 30px',
          borderRadius: 999,
          background: 'rgba(200,241,105,.08)',
          border: `1.5px solid ${C.calm}66`,
          fontFamily: SANS,
          fontSize: 32,
          fontWeight: 600,
          color: C.white,
          ...exit,
        }}
      >
        <span style={{ fontFamily: MONO, fontSize: 40, color: C.calm, fontWeight: 700, minWidth: 30, textAlign: 'center' }}>{stopped}</span>
        companies stopped · the site still works
      </div>
    </Stage>
  );
}

/* ───────────────────────── 5. The popup ───────────────────────── */

const POP_W = 470; // shown width of the 380px-wide popup
const PS = POP_W / 380;

function Cursor({ x, y, press }: { x: number; y: number; press: number }) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, transform: `scale(${1 - press * 0.15})`, transformOrigin: '0 0', filter: 'drop-shadow(0 6px 14px rgba(0,0,0,.6))' }}>
      <svg width="44" height="44" viewBox="0 0 24 24">
        <path d="M4 2 L4 19 L8.5 14.8 L11.4 21.4 L14.3 20.1 L11.5 13.6 L17.6 13.6 Z" fill={C.white} stroke={C.black} strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function Ripple({ x, y, at }: { x: number; y: number; at: number }) {
  const f = useCurrentFrame();
  const t = interpolate(f, [at, at + 20], [0, 1], clamp);
  if (f < at || t >= 1) return null;
  return <div style={{ position: 'absolute', left: x - 40, top: y - 40, width: 80, height: 80, borderRadius: '50%', border: `3px solid ${C.calm}`, transform: `scale(${0.3 + t * 1.4})`, opacity: 1 - t }} />;
}

export function Popup() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 18, stiffness: 70 } });
  const exit = useExit(316);
  // popup placement (screen coords of its top-left)
  const px = 1130;
  const py = 120;
  const at = (x: number, y: number) => ({ x: px + x * PS, y: py + y * PS });
  const toggle = at(318, 271);
  const block = at(312, 412);
  // cursor path: rest → toggle (click @ 96) → block button (click @ 216)
  const rest = { x: 1700, y: 1000 };
  const m1 = ease(f, 60, 92);
  const m2 = ease(f, 180, 212);
  let cx = rest.x + (toggle.x - rest.x) * m1;
  let cy = rest.y + (toggle.y - rest.y) * m1;
  cx += (block.x - toggle.x) * m2;
  cy += (block.y - toggle.y) * m2;
  const press = interpolate(f, [94, 97, 102], [0, 1, 0], clamp) + interpolate(f, [214, 217, 222], [0, 1, 0], clamp);
  const swap = interpolate(f, [98, 108], [0, 1], clamp);
  const flash = interpolate(f, [98, 101, 116], [0, 0.5, 0], clamp);
  const tiltY = interpolate(enter, [0, 1], [-38, -12]) + Math.sin(f / 40) * 1.5;
  const tiltX = interpolate(enter, [0, 1], [14, 5]) + Math.cos(f / 50) * 1;
  const hi = interpolate(f, [128, 140, 176, 184], [0, 1, 1, 0], clamp);
  const blockedFlash = interpolate(f, [217, 222, 250], [0, 1, 0.0], clamp);
  const meta = interpolate(f, [222, 238], [1, 0], clamp);
  const cursorIn = interpolate(f, [52, 62, 290, 300], [0, 1, 1, 0], clamp);

  const line = (n: number) => (f < 100 ? 0 : f < 200 ? 1 : 2) === n;
  const lines = [
    { a: 'Click the icon.', b: "See who's watching.", start: 10, color: C.white },
    { a: 'Flip one switch.', b: 'Trackers gone.', start: 104, color: C.calm },
    { a: 'Something slipped through?', b: 'Block it in one click.', start: 196, color: C.calm },
  ];
  return (
    <Stage glowX={68} glowY={50}>
      <AbsoluteFill style={exit}>
        <div style={{ position: 'absolute', left: 150, top: 330, width: 860 }}>
          <Kicker style={{ opacity: enter }}>The popup · plain words</Kicker>
          {lines.map((l, i) =>
            line(i) ? (
              <div key={i} style={{ marginTop: 26 }}>
                <Words text={l.a} start={l.start} style={{ ...H1, fontSize: 92 }} />
                <Words text={l.b} start={l.start + 8} style={{ ...H1, ...italic(l.color === C.white ? C.calm : l.color), fontSize: 92 }} />
              </div>
            ) : null,
          )}
        </div>
        <div style={{ position: 'absolute', left: px, top: py, perspective: 1600 }}>
          <div
            style={{
              width: POP_W,
              height: 768 * PS,
              transform: `translateX(${(1 - enter) * 500}px) rotateY(${tiltY}deg) rotateX(${tiltX}deg)`,
              transformStyle: 'preserve-3d',
              borderRadius: 26,
              overflow: 'hidden',
              boxShadow: `0 60px 140px rgba(0,0,0,.8), 0 0 0 1.5px rgba(245,243,238,.12), 0 0 120px ${swap > 0.5 ? C.calm : C.red}22`,
              position: 'relative',
            }}
          >
            <Img src={staticFile('shots/popup-off.png')} style={{ position: 'absolute', inset: 0, width: '100%' }} />
            <Img src={staticFile('shots/popup-protected.png')} style={{ position: 'absolute', inset: 0, width: '100%', opacity: swap }} />
            {/* highlight the score row */}
            <div style={{ position: 'absolute', left: 26 * PS, top: 163 * PS, width: 326 * PS, height: 72 * PS, borderRadius: 14, boxShadow: `0 0 0 3px ${C.calm}, 0 0 40px ${C.calm}88`, opacity: hi }} />
            {/* Meta row fades once blocked */}
            <div style={{ position: 'absolute', left: 25 * PS, top: 391 * PS, width: 326 * PS, height: 79 * PS, borderRadius: 12, background: `rgba(255,90,77,${0.25 * blockedFlash})` }} />
            <div style={{ position: 'absolute', left: 25 * PS, top: 391 * PS, width: 326 * PS, height: 79 * PS, borderRadius: 12, background: C.ink, opacity: 1 - meta, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontFamily: SANS, fontWeight: 600, fontSize: 20, color: C.calm }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={C.calm} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              Meta blocked
            </div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: px + POP_W + 28, top: py + 172 * PS, opacity: hi, transform: `translateX(${(1 - hi) * -20}px)` }}>
          <div style={{ fontFamily: MONO, fontSize: 20, color: C.calm, letterSpacing: '0.08em', background: C.ink2, border: `1px solid ${C.calm}55`, padding: '10px 16px', borderRadius: 12, whiteSpace: 'nowrap' }}>← YOUR SCORE</div>
        </div>
        <Ripple x={toggle.x} y={toggle.y} at={96} />
        <Ripple x={block.x} y={block.y} at={216} />
        <div style={{ opacity: cursorIn }}>
          <Cursor x={cx} y={cy} press={press} />
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.calm, opacity: flash * 0.25, mixBlendMode: 'screen' }} />
    </Stage>
  );
}

/* ───────────────────────── 6. Score ───────────────────────── */

function lerpColor(v: number) {
  if (v < 50) return C.red;
  if (v < 75) return C.amber;
  return C.calm;
}

export function Score() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const grow = spring({ frame: f - 8, fps, config: { damping: 26, stiffness: 40, mass: 1.2 } });
  const v = Math.round(92 * grow);
  const color = lerpColor(v);
  const R = 200;
  const len = 2 * Math.PI * R;
  const exit = useExit(150);
  const deds = [
    { label: 'A tracking company got through', pts: 5 },
    { label: 'Tracking cookies', pts: 3 },
  ];
  return (
    <Stage glow={color} glowX={32} glowY={50}>
      <AbsoluteFill style={exit}>
        <div style={{ position: 'absolute', left: 190, top: 290, width: 500, height: 500 }}>
          <svg width={500} height={500} style={{ transform: 'rotate(-90deg)' }}>
            <circle cx={250} cy={250} r={R} fill="none" stroke="rgba(245,243,238,.08)" strokeWidth={28} />
            <circle cx={250} cy={250} r={R} fill="none" stroke={color} strokeWidth={28} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - v / 100)} style={{ filter: `drop-shadow(0 0 24px ${color}aa)` }} />
            {Array.from({ length: 60 }, (_, i) => (
              <line key={i} x1={250 + Math.cos((i / 60) * Math.PI * 2) * 238} y1={250 + Math.sin((i / 60) * Math.PI * 2) * 238} x2={250 + Math.cos((i / 60) * Math.PI * 2) * 248} y2={250 + Math.sin((i / 60) * Math.PI * 2) * 248} stroke={i / 60 < v / 100 ? color : 'rgba(245,243,238,.15)'} strokeWidth={3} />
            ))}
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 170, letterSpacing: '-0.06em', color: C.white, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{v}</div>
            <div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: '0.25em', color: C.grey2, marginTop: 6 }}>PRIVACY SCORE</div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 820, top: 270, width: 960 }}>
          <Kicker>Every page, scored</Kicker>
          <Words text="One score." start={6} style={{ ...H1, fontSize: 120, marginTop: 20 }} />
          <Words text="No jargon." start={14} style={{ ...H1, ...italic(), fontSize: 120 }} />
          <div style={{ marginTop: 36, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {deds.map((d, i) => {
              const s = spring({ frame: f - 60 - i * 10, fps, config: { damping: 16 } });
              return (
                <div key={d.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: 720, padding: '20px 26px', borderRadius: 16, background: C.ink2, border: '1px solid rgba(245,243,238,.08)', opacity: s, transform: `translateX(${(1 - s) * 80}px)` }}>
                  <span style={{ fontFamily: SANS, fontSize: 30, color: C.white }}>{d.label}</span>
                  <span style={{ fontFamily: MONO, fontSize: 30, color: C.red }}>−{d.pts}</span>
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 22, fontFamily: SANS, fontSize: 26, color: C.grey2, opacity: ease(f, 90, 105) }}>Every point taken off comes with a reason.</div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
}

/* ───────────────────────── 7. Dashboard ───────────────────────── */

const DASH = [
  { img: 'shots/dash-overview.png', k: 'Overview', t: 'Your score,', i: 'explained.' },
  { img: 'shots/dash-network.png', k: 'Tracking network', t: 'Who talks', i: 'to whom.' },
  { img: 'shots/dash-trackers.png', k: 'Trackers', t: 'Every company,', i: 'by name.' },
];

export function Dashboard() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 20, stiffness: 60 } });
  const per = 108;
  const exit = useExit(345);
  const W = 1500;
  const Hh = (W * 900) / 1440;
  return (
    <Stage glowY={70}>
      <AbsoluteFill style={exit}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 54, textAlign: 'center' }}>
          <Kicker style={{ opacity: enter }}>The dashboard</Kicker>
        </div>
        <div style={{ position: 'absolute', left: (1920 - W) / 2, top: 150, perspective: 2200 }}>
          <div
            style={{
              width: W,
              height: Hh + 44,
              transform: `translateY(${(1 - enter) * 300}px) rotateX(${interpolate(enter, [0, 1], [32, 10]) + interpolate(f, [0, 360], [0, -6], clamp)}deg) scale(${interpolate(f, [0, 360], [0.98, 1.04], clamp)})`,
              transformOrigin: '50% 0%',
              borderRadius: 22,
              overflow: 'hidden',
              background: C.ink,
              boxShadow: '0 80px 160px rgba(0,0,0,.85), 0 0 0 1.5px rgba(245,243,238,.12), 0 0 160px rgba(77,124,255,.18)',
            }}
          >
            <div style={{ height: 44, display: 'flex', alignItems: 'center', gap: 9, padding: '0 18px', background: C.ink2, borderBottom: '1px solid rgba(245,243,238,.08)' }}>
              {[C.red, C.amber, C.calm].map((c) => (
                <span key={c} style={{ width: 13, height: 13, borderRadius: '50%', background: c, opacity: 0.8 }} />
              ))}
              <div style={{ marginLeft: 20, flex: 1, maxWidth: 520, height: 26, borderRadius: 8, background: 'rgba(245,243,238,.06)', display: 'flex', alignItems: 'center', padding: '0 12px', fontFamily: MONO, fontSize: 15, color: C.grey2 }}>
                QuietWeb · {DASH[Math.min(2, Math.max(0, Math.floor((f - 10) / per)))]!.k}
              </div>
            </div>
            <div style={{ position: 'relative', width: W, height: Hh, overflow: 'hidden' }}>
              {DASH.map((d, i) => {
                const t0 = 10 + i * per;
                const inT = i === 0 ? 1 : ease(f, t0 - 6, t0 + 14);
                const outT = i === DASH.length - 1 ? 0 : ease(f, t0 + per - 6, t0 + per + 14);
                const kb = interpolate(f, [t0 - 10, t0 + per + 20], [1, 1.07], clamp);
                return (
                  <div key={d.img} style={{ position: 'absolute', inset: 0, clipPath: `inset(0 0 0 ${(1 - inT) * 100}%)`, opacity: 1 - outT * 0.0 }}>
                    <Img src={staticFile(d.img)} style={{ width: W, height: Hh, transform: `scale(${kb}) translateX(${-outT * 60}px)`, transformOrigin: i === 1 ? '55% 55%' : '35% 30%', filter: `brightness(${1 - outT * 0.5})` }} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        {/* caption card */}
        {DASH.map((d, i) => {
          const t0 = 10 + i * per;
          const vis = interpolate(f, [t0 + 4, t0 + 16, t0 + per - 8, t0 + per + 2], [0, 1, 1, 0], clamp) * (i === 2 ? (f > t0 + per - 8 ? 1 : 1) : 1);
          const show = i === 2 ? interpolate(f, [t0 + 4, t0 + 16], [0, 1], clamp) : vis;
          return (
            <div key={d.k} style={{ position: 'absolute', left: 120, bottom: 70, opacity: show, transform: `translateY(${(1 - show) * 30}px)`, padding: '26px 34px 30px', borderRadius: 24, background: 'rgba(11,11,11,.82)', backdropFilter: 'blur(14px)', border: '1px solid rgba(245,243,238,.1)', boxShadow: '0 30px 80px rgba(0,0,0,.6)' }}>
              <div style={{ ...H1, fontSize: 76 }}>
                {d.t} <span style={italic()}>{d.i}</span>
              </div>
            </div>
          );
        })}
        <div style={{ position: 'absolute', right: 120, bottom: 40, fontFamily: MONO, fontSize: 16, color: C.grey2, opacity: 0.7, letterSpacing: '0.1em' }}>ILLUSTRATIVE DATA</div>
      </AbsoluteFill>
    </Stage>
  );
}

/* ───────────────────────── 8. Promises ───────────────────────── */

export function Promises() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useExit(150);
  const items = [
    { t: 'Your browsing stays on your computer.', s: 'Only anonymous weekly counts, and you can switch them off.' },
    { t: 'No accounts. No telemetry.', s: 'QuietWeb never reads what you type.' },
    { t: 'Sites keep working.', s: 'Only trackers are stopped. The page loads as normal.' },
  ];
  return (
    <Stage glow={C.calm} glowY={50}>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', ...exit }}>
        <Words text="Private by design." start={2} style={{ ...H1, fontSize: 104, justifyContent: 'center' }} wordStyle={(_, i) => (i === 2 ? italic() : undefined)} />
        <div style={{ marginTop: 64, display: 'flex', gap: 30 }}>
          {items.map((it, i) => {
            const s = spring({ frame: f - 26 - i * 9, fps, config: { damping: 16, stiffness: 90 } });
            return (
              <div key={it.t} style={{ width: 500, padding: '34px 34px 36px', borderRadius: 26, background: C.ink, border: '1px solid rgba(245,243,238,.1)', opacity: s, transform: `translateY(${(1 - s) * 70}px) rotateX(${(1 - s) * 30}deg)` }}>
                <div style={{ width: 58, height: 58, borderRadius: 16, background: 'rgba(200,241,105,.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={C.calm} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    {i === 0 && <path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z" />}
                    {i === 1 && <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM3 3l18 18" />}
                    {i === 2 && <path d="M20 6 9 17l-5-5" />}
                  </svg>
                </div>
                <div style={{ marginTop: 24, fontFamily: SANS, fontSize: 32, fontWeight: 600, color: C.white, letterSpacing: '-0.015em', lineHeight: 1.2 }}>{it.t}</div>
                <div style={{ marginTop: 10, fontFamily: SANS, fontSize: 24, color: C.grey2, lineHeight: 1.35 }}>{it.s}</div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Stage>
  );
}

/* ───────────────────────── 9. Outro ───────────────────────── */

export function Outro() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const draw = ease(f, 4, 30);
  const bar = spring({ frame: f - 24, fps, config: { damping: 12 } });
  const name = spring({ frame: f - 16, fps, config: { damping: 18 } });
  const pill = spring({ frame: f - 62, fps, config: { damping: 14 } });
  const fadeOut = interpolate(f, [190, 210], [0, 1], clamp);
  return (
    <Stage glowY={48}>
      {Array.from({ length: 3 }, (_, i) => {
        const t = ((f + i * 40) % 120) / 120;
        return <div key={i} style={{ position: 'absolute', left: 960 - 500 * t, top: 430 - 500 * t, width: 1000 * t, height: 1000 * t, borderRadius: '50%', border: `1.5px solid ${C.signal}`, opacity: (1 - t) * 0.35 * ease(f, 0, 20) }} />;
      })}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          <Mark size={130} draw={draw} bar={bar} />
          <div style={{ fontFamily: SANS, fontWeight: 650, fontSize: 124, letterSpacing: '-0.045em', color: C.white, opacity: name, transform: `translateX(${(1 - name) * -30}px)`, filter: `blur(${(1 - name) * 8}px)` }}>QuietWeb</div>
        </div>
        <Words text="Browse quietly." start={36} stagger={6} style={{ ...H1, ...italic(), fontSize: 72, marginTop: 26, justifyContent: 'center' }} />
        <div style={{ marginTop: 56, display: 'flex', alignItems: 'center', gap: 18, opacity: pill, transform: `scale(${0.8 + pill * 0.2})` }}>
          <div style={{ padding: '22px 38px', borderRadius: 999, background: C.white, color: C.black, fontFamily: SANS, fontWeight: 650, fontSize: 32, letterSpacing: '-0.01em' }}>Free for Chrome</div>
          <div style={{ padding: '22px 34px', borderRadius: 999, border: '1.5px solid rgba(245,243,238,.25)', color: C.white, fontFamily: MONO, fontSize: 30 }}>quietweb.vercel.app</div>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.black, opacity: fadeOut }} />
    </Stage>
  );
}
