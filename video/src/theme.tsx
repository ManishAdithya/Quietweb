import { useEffect, useState } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export const C = {
  black: '#000',
  ink: '#0b0b0b',
  ink2: '#141414',
  white: '#f5f3ee',
  grey1: '#b9b6ae',
  grey2: '#9b978f',
  signal: '#4d7cff',
  calm: '#c8f169',
  red: '#ff5a4d',
  amber: '#f2b544',
};

export const SERIF = '"Instrument Serif", serif';
export const SANS = '"Inter Variable", Inter, sans-serif';
export const MONO = '"JetBrains Mono Variable", monospace';

const FONTS: [string, string, FontFaceDescriptors][] = [
  ['Instrument Serif', 'fonts/instrument-serif-latin-400-normal.woff2', { style: 'normal' }],
  ['Instrument Serif', 'fonts/instrument-serif-latin-400-italic.woff2', { style: 'italic' }],
  ['Inter Variable', 'fonts/inter-latin-wght-normal.woff2', { weight: '100 900' }],
  ['JetBrains Mono Variable', 'fonts/jetbrains-mono-latin-wght-normal.woff2', { weight: '100 800' }],
];

/** Loads the website's fonts before the first frame renders. */
export function useFonts() {
  const [handle] = useState(() => delayRender('fonts'));
  useEffect(() => {
    Promise.all(
      FONTS.map(async ([family, file, desc]) => {
        const f = new FontFace(family, `url(${staticFile(file)}) format('woff2')`, desc);
        await f.load();
        document.fonts.add(f);
      }),
    )
      .then(() => continueRender(handle))
      .catch((e) => cancelRender(e));
  }, [handle]);
}

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export function ease(frame: number, from: number, to: number) {
  const t = interpolate(frame, [from, to], [0, 1], clamp);
  return 1 - Math.pow(1 - t, 3);
}

/** Black stage with a drifting glow, a faint grid, vignette and film grain. */
export function Stage({ glow = C.signal, glowX = 50, glowY = 45, grid = true, children }: { glow?: string; glowX?: number; glowY?: number; grid?: boolean; children?: React.ReactNode }) {
  const f = useCurrentFrame();
  const gx = glowX + Math.sin(f / 70) * 6;
  const gy = glowY + Math.cos(f / 90) * 5;
  return (
    <AbsoluteFill style={{ background: C.black, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(60% 55% at ${gx}% ${gy}%, ${glow}2e 0%, ${glow}0d 40%, transparent 70%)` }} />
      {grid && (
        <AbsoluteFill
          style={{
            backgroundImage: 'linear-gradient(rgba(245,243,238,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(245,243,238,.045) 1px, transparent 1px)',
            backgroundSize: '96px 96px',
            backgroundPosition: `${(f * 0.25) % 96}px ${(f * 0.15) % 96}px`,
            maskImage: 'radial-gradient(70% 70% at 50% 50%, #000 30%, transparent 80%)',
            WebkitMaskImage: 'radial-gradient(70% 70% at 50% 50%, #000 30%, transparent 80%)',
          }}
        />
      )}
      {children}
      <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,.75) 100%)', pointerEvents: 'none' }} />
      <Grain />
    </AbsoluteFill>
  );
}

function Grain() {
  const f = useCurrentFrame();
  const seed = Math.floor(f / 2) % 50;
  return (
    <AbsoluteFill style={{ opacity: 0.09, mixBlendMode: 'overlay', pointerEvents: 'none' }}>
      <svg width="100%" height="100%">
        <filter id={`g${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#g${seed})`} />
      </svg>
    </AbsoluteFill>
  );
}

/** Words rise out of a blur one after another. */
export function Words({ text, start = 0, stagger = 4, style, wordStyle }: { text: string; start?: number; stagger?: number; style?: React.CSSProperties; wordStyle?: (w: string, i: number) => React.CSSProperties | undefined }) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(' ');
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: '0.24em', ...style }}>
      {words.map((w, i) => {
        const s = spring({ frame: f - start - i * stagger, fps, config: { damping: 18, stiffness: 120, mass: 0.7 } });
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: s,
              transform: `translateY(${(1 - s) * 0.45}em)`,
              filter: `blur(${(1 - s) * 12}px)`,
              ...wordStyle?.(w, i),
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

/** Fade + lift out at the end of a scene. */
export function useExit(at: number, len = 14) {
  const f = useCurrentFrame();
  const t = interpolate(f, [at, at + len], [0, 1], clamp);
  return { opacity: 1 - t, transform: `translateY(${-t * 30}px)`, filter: `blur(${t * 8}px)` } as React.CSSProperties;
}

export function Mark({ size = 64, draw = 1, bar = 1, color = C.white }: { size?: number; draw?: number; bar?: number; color?: string }) {
  const r = 15;
  const len = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ overflow: 'visible' }}>
      <circle cx="29" cy="29" r={r} fill="none" stroke={color} strokeWidth="8" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} transform="rotate(-90 29 29)" strokeLinecap="round" />
      <rect x={36 + (1 - bar) * 30} y="45" width="22" height="9" rx="2" fill={C.signal} opacity={bar} />
    </svg>
  );
}

export const rnd = (seed: string | number) => random(seed);

export function Kicker({ children, color = C.calm, style }: { children: React.ReactNode; color?: string; style?: React.CSSProperties }) {
  return <div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: '0.22em', textTransform: 'uppercase', color, ...style }}>{children}</div>;
}
