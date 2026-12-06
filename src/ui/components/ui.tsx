import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Info, Loader2, Search, X } from 'lucide-react';
import { CATEGORY_INFO } from '../../core/categories';
import type { Category, ExposureLevel } from '../../core/types';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

export function Logo({ size = 28, withText = true, className }: { size?: number; withText?: boolean; className?: string }) {
  return (
    <div className={cx('flex items-center gap-2.5', className)}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
        <rect width="64" height="64" rx="14" fill="#000" stroke="rgb(255 255 255 / .12)" />
        <circle cx="29" cy="29" r="15" fill="none" stroke="#f5f3ee" strokeWidth="8" />
        <rect x="36" y="45" width="22" height="9" rx="2" fill="#4d7cff" />
      </svg>
      {withText && (
        <span className="font-display text-[17px] font-semibold tracking-tight">
          Quiet<span className="text-gradient">Web</span>
        </span>
      )}
    </div>
  );
}

export function Card({ children, className, title, action, subtitle }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; subtitle?: ReactNode }) {
  return (
    <section className={cx('glass rounded-2xl p-4', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-start justify-between gap-3">
          <div>
            {title && <h3 className="font-display text-[15px] font-semibold text-mist-100">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-mist-400">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

type BtnVariant = 'primary' | 'ghost' | 'subtle' | 'danger';
export function Button({ variant = 'subtle', size = 'md', loading, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md'; loading?: boolean }) {
  const styles: Record<BtnVariant, string> = {
    primary: 'bg-gradient-to-r from-cyan-400 to-violet-400 text-ink-950 font-semibold hover:brightness-110 shadow-[0_0_24px_-6px_rgba(34,211,238,.6)]',
    ghost: 'text-mist-300 hover:text-mist-100 hover:bg-white/5',
    subtle: 'bg-ink-700/70 text-mist-100 border border-white/8 hover:bg-ink-600',
    danger: 'bg-danger/15 text-[#ff8da1] border border-danger/30 hover:bg-danger/25',
  };
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-xl transition disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-9 px-3.5 text-sm',
        styles[variant],
        className,
      )}
    >
      {loading && <Loader2 className="size-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, disabled, size = 'md' }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; size?: 'sm' | 'md' }) {
  const w = size === 'sm' ? 'w-8 h-[18px]' : 'w-11 h-6';
  const k = size === 'sm' ? 'size-3.5' : 'size-5';
  const tx = size === 'sm' ? 'translate-x-[14px]' : 'translate-x-5';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex shrink-0 items-center rounded-full border transition',
        w,
        checked ? 'border-cyan-300/40 bg-gradient-to-r from-cyan-500/80 to-violet-500/80' : 'border-white/10 bg-ink-600',
        disabled && 'opacity-50',
      )}
    >
      <span className={cx('ml-0.5 rounded-full bg-white shadow transition-transform', k, checked && tx)} />
    </button>
  );
}

export function CategoryBadge({ category, className }: { category: Category; className?: string }) {
  const info = CATEGORY_INFO[category];
  return (
    <span
      title={info.description}
      className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium', className)}
      style={{ background: `${info.color}1f`, color: info.color, boxShadow: `inset 0 0 0 1px ${info.color}33` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: info.color }} />
      {info.short}
    </span>
  );
}

export function Pill({ children, tone = 'neutral', className, title }: { children: ReactNode; tone?: 'neutral' | 'cyan' | 'violet' | 'danger' | 'warn' | 'ok'; className?: string; title?: string }) {
  const tones = {
    neutral: 'bg-white/6 text-mist-300 ring-white/10',
    cyan: 'bg-cyan-400/10 text-cyan-300 ring-cyan-300/20',
    violet: 'bg-violet-400/10 text-violet-300 ring-violet-300/20',
    danger: 'bg-danger/10 text-[#ff8da1] ring-danger/25',
    warn: 'bg-warn/10 text-warn ring-warn/25',
    ok: 'bg-ok/10 text-ok ring-ok/25',
  };
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset', tones[tone], className)}>
      {children}
    </span>
  );
}

export const EXPOSURE_COLOR: Record<ExposureLevel, string> = { low: '#34d399', moderate: '#22d3ee', elevated: '#ffb020', high: '#ff4d6d' };

export function scoreColor(score: number | null): string {
  if (score === null) return '#64748b';
  if (score >= 85) return EXPOSURE_COLOR.low;
  if (score >= 65) return EXPOSURE_COLOR.moderate;
  if (score >= 40) return EXPOSURE_COLOR.elevated;
  return EXPOSURE_COLOR.high;
}

/** Animated radial score gauge. */
export function ScoreRing({ score, size = 132, stroke = 10, label }: { score: number | null; size?: number; stroke?: number; label?: string }) {
  const [shown, setShown] = useState(0);
  const target = score ?? 0;
  const raf = useRef(0);
  useEffect(() => {
    const from = shown;
    const start = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 700);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(from + (target - from) * e));
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = scoreColor(score);
  const id = useId();
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={color} />
            <stop offset="1" stopColor={score === null ? color : '#a78bfa'} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(148 163 184 / .12)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id}s)`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * (score === null ? 0 : shown)) / 100}
          style={{ filter: `drop-shadow(0 0 8px ${color}66)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display font-semibold tabular-nums leading-none" style={{ fontSize: size * 0.3, color: score === null ? '#8a9bbd' : undefined }}>
          {score === null ? '—' : shown}
        </span>
        <span className="mt-1 text-[10px] uppercase tracking-[0.18em] text-mist-400">{label ?? 'score'}</span>
      </div>
    </div>
  );
}

export function Stat({ label, value, hint, tone, icon }: { label: string; value: ReactNode; hint?: string; tone?: string; icon?: ReactNode }) {
  return (
    <div className="glass rounded-xl px-3 py-2.5" title={hint}>
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-mist-400">
        {icon}
        {label}
      </div>
      <div className="mt-1 font-display text-xl font-semibold tabular-nums" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <label className={cx('flex h-9 items-center gap-2 rounded-xl border border-white/8 bg-ink-800/80 px-3 text-sm focus-within:border-cyan-400/40', className)}>
      <Search className="size-4 text-mist-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, 120))}
        placeholder={placeholder ?? 'Search'}
        className="w-full bg-transparent outline-none placeholder:text-mist-400/70"
        spellCheck={false}
      />
      {value && (
        <button aria-label="Clear search" onClick={() => onChange('')} className="text-mist-400 hover:text-mist-100">
          <X className="size-3.5" />
        </button>
      )}
    </label>
  );
}

export function Select<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; className?: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={cx('h-9 rounded-xl border border-white/8 bg-ink-800/80 px-2.5 text-sm text-mist-100 outline-none focus:border-cyan-400/40', className)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-ink-850">
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      {icon && <div className="mb-3 rounded-2xl bg-white/5 p-3 text-cyan-300">{icon}</div>}
      <h4 className="font-display text-base font-semibold">{title}</h4>
      {children && <div className="mt-1.5 max-w-md text-sm text-mist-400">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/**
 * Small "i" with an explanation. The bubble is rendered in a portal with fixed positioning so
 * sticky headers and cards with overflow never cover or clip it; it opens below the icon when
 * there is no room above, and is kept inside the window horizontally.
 */
export function InfoTip({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const W = 256;
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const below = r.top < 140; // not enough room above (sticky header lives there)
    const left = Math.min(Math.max(8, r.left + r.width / 2 - W / 2), window.innerWidth - W - 8);
    setPos({ left, top: below ? r.bottom + 8 : r.top - 8, below });
  };
  const hide = () => setPos(null);
  return (
    <span ref={ref} className="inline-flex align-middle" tabIndex={0} aria-describedby={pos ? id : undefined} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      <Info className={cx('size-3.5', pos ? 'text-cyan-300' : 'text-mist-400')} aria-label={text} />
      {pos &&
        createPortal(
          <span
            id={id}
            role="tooltip"
            style={{ left: pos.left, top: pos.top, width: W, transform: pos.below ? undefined : 'translateY(-100%)' }}
            className="pointer-events-none fixed z-[1000] rounded-lg border border-white/10 bg-ink-800 px-3 py-2 text-xs font-normal normal-case leading-relaxed tracking-normal text-mist-200 shadow-xl"
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

export function Banner({ tone = 'warn', children, icon }: { tone?: 'warn' | 'danger' | 'cyan' | 'violet'; children: ReactNode; icon?: ReactNode }) {
  const tones = {
    warn: 'border-warn/30 bg-warn/8 text-[#ffd27a]',
    danger: 'border-danger/30 bg-danger/8 text-[#ffa3b4]',
    cyan: 'border-cyan-400/25 bg-cyan-400/8 text-cyan-200',
    violet: 'border-violet-400/25 bg-violet-400/8 text-violet-200',
  };
  return (
    <div className={cx('flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm', tones[tone])}>
      <span className="mt-0.5 shrink-0">{icon ?? <AlertTriangle className="size-4" />}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose} role="presentation">
      <div role="dialog" aria-modal aria-label={title} className="glass w-full max-w-lg animate-fade-in rounded-2xl bg-ink-850 p-5" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-mist-400 hover:bg-white/5 hover:text-mist-100">
            <X className="size-4" />
          </button>
        </div>
        <div className="text-sm text-mist-200">{children}</div>
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-xl border border-white/8 bg-ink-800/80 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx('rounded-[10px] px-3 py-1.5 text-xs font-medium transition', value === o.value ? 'bg-ink-600 text-mist-100 shadow' : 'text-mist-400 hover:text-mist-200')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Meter({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/6">
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%`, background: color }} />
    </div>
  );
}

export function LiveDot({ on = true }: { on?: boolean }) {
  return (
    <span className="relative inline-flex size-2">
      {on && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-ok" />}
      <span className={cx('relative size-2 rounded-full', on ? 'bg-ok' : 'bg-mist-400')} />
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-5 animate-spin text-cyan-300', className)} />;
}
