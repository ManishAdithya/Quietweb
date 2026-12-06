import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Ban, CheckCircle2, Eye, Lock, Puzzle, ShieldCheck } from 'lucide-react';
import { requestHostAccess, send } from '../../lib/api';
import { Button, Logo, cx } from '../../components/ui';
import { useDash } from '../context';

/**
 * First-run tour: three plain-language screens on what QuietWeb does, then the one thing it
 * needs from you (permission to see websites). Opens automatically on install.
 */
export default function Welcome() {
  const { app, refreshApp, navigate, setSource } = useDash();
  const [step, setStep] = useState(0);
  const [granted, setGranted] = useState<boolean | null>(null);
  const has = !!(app?.hostAccess || granted);
  const last = STEPS.length; // index of the final "allow" screen
  const go = useCallback((n: number) => setStep(Math.max(0, Math.min(last, n))), [last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowRight') go(step + 1);
      if (e.key === 'ArrowLeft') go(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, go]);

  const finish = () => void send({ t: 'updateSettings', patch: { onboardingDone: true } }).catch(() => undefined);
  const allow = async () => {
    const ok = await requestHostAccess();
    setGranted(ok);
    await refreshApp();
    if (ok) finish();
  };
  const demo = () => {
    finish();
    setSource({ kind: 'demo', protectedMode: false });
    navigate('overview');
  };

  const s = step < last ? STEPS[step]! : null;
  return (
    <div className="mx-auto max-w-5xl py-4">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-ink-900">
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative flex items-center justify-between px-8 pt-7">
          <Logo size={34} />
          {step < last && (
            <button className="text-sm text-mist-400 hover:text-mist-100" onClick={() => go(last)}>
              Skip tour
            </button>
          )}
        </div>

        <div key={step} className="relative grid min-h-[420px] animate-fade-in items-center gap-10 px-8 py-8 md:grid-cols-[1.05fr_1fr]" data-testid="tour-step">
          {s ? (
            <>
              <div>
                <div className="font-mono text-sm tracking-[.08em] text-mist-400">
                  {String(step + 1).padStart(2, '0')} / {String(STEPS.length).padStart(2, '0')}
                </div>
                <h2 className="mt-4 font-display text-[clamp(44px,5.4vw,76px)] leading-[.95] tracking-[-.03em]">
                  {s.title}
                  <br />
                  <em className="text-calm">{s.accent}</em>
                </h2>
                <p className="mt-5 max-w-md text-[17px] leading-relaxed text-mist-300">{s.body}</p>
              </div>
              <div className="flex justify-center">{s.art}</div>
            </>
          ) : (
            <AllowStep has={has} denied={granted === false} onAllow={() => void allow()} onDemo={demo} onDone={() => navigate('guide')} onSkip={() => navigate('overview')} />
          )}
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 px-8 py-5">
          <div className="flex items-center gap-2" role="tablist" aria-label="Tour steps">
            {[...STEPS, null].map((_, i) => (
              <button
                key={i}
                role="tab"
                aria-selected={i === step}
                aria-label={i < last ? `Step ${i + 1}` : 'Last step'}
                onClick={() => go(i)}
                className={cx('h-2 rounded-full transition-all', i === step ? 'w-8 bg-calm' : 'w-2 bg-white/20 hover:bg-white/40')}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <Button onClick={() => go(step - 1)}>
                <ArrowLeft className="size-4" /> Back
              </Button>
            )}
            {step < last && (
              <Button variant="primary" onClick={() => go(step + 1)}>
                {step === last - 1 ? 'Last step' : 'Next'} <ArrowRight className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-mist-400">
        QuietWeb estimates exposure from what a browser can observe. It does not make you anonymous and cannot see what a company does with data on its own servers.
      </p>
    </div>
  );
}

function AllowStep({ has, denied, onAllow, onDemo, onDone, onSkip }: { has: boolean; denied: boolean; onAllow: () => void; onDemo: () => void; onDone: () => void; onSkip: () => void }) {
  if (has)
    return (
      <>
        <div>
          <div className="font-mono text-sm tracking-[.08em] text-calm">YOU'RE ALL SET</div>
          <h2 className="mt-4 font-display text-[clamp(44px,5.4vw,76px)] leading-[.95] tracking-[-.03em]">
            QuietWeb is
            <br />
            <em className="text-calm">watching out.</em>
          </h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-mist-300">QuietWeb is already protecting you. Next, a two-minute guide: what to do first and how to check what it's doing.</p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-mist-400">The websites you visit stay on this computer. QuietWeb sends only anonymous weekly counts (no website names). You can turn that off in Settings → Weekly counts.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button variant="primary" onClick={onDone}>
              Show me how to use it <ArrowRight className="size-4" />
            </Button>
            <Button variant="ghost" onClick={onSkip}>
              Skip to the dashboard
            </Button>
          </div>
        </div>
        <PinTip />
      </>
    );
  return (
    <>
      <div>
        <div className="font-mono text-sm tracking-[.08em] text-mist-400">ONE LAST THING</div>
        <h2 className="mt-4 font-display text-[clamp(44px,5.4vw,76px)] leading-[.95] tracking-[-.03em]">
          Let QuietWeb
          <br />
          <em className="text-calm">see websites.</em>
        </h2>
        <p className="mt-5 max-w-md text-[17px] leading-relaxed text-mist-300">
          To show you who a page talks to, QuietWeb needs Chrome's permission to look at the sites you visit. Chrome will ask you to confirm.
        </p>
        <ul className="mt-5 space-y-2 text-[15px] text-mist-200">
          <PromiseItem>The websites you visit stay on this computer. QuietWeb only sends anonymous weekly counts (no website names), and you can turn that off in Settings → Weekly counts.</PromiseItem>
          <PromiseItem>QuietWeb never reads what you type, your passwords or what's inside your cookies.</PromiseItem>
          <PromiseItem>Blocking trackers works even if you say no.</PromiseItem>
        </ul>
        <div className="mt-7 flex flex-wrap gap-3">
          <Button variant="primary" onClick={onAllow}>
            <Eye className="size-4" /> Allow QuietWeb to see websites
          </Button>
          <Button variant="ghost" onClick={onDemo}>
            Try it with sample data first
          </Button>
        </div>
        {denied && <p className="mt-3 text-sm text-warn">No problem. You can allow it later from the QuietWeb icon or Settings.</p>}
      </div>
      <PinTip />
    </>
  );
}

function PromiseItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <Lock className="mt-1 size-4 shrink-0 text-calm" />
      <span>{children}</span>
    </li>
  );
}

function PinTip() {
  return (
    <div className="mx-auto w-full max-w-sm rounded-2xl border border-white/10 bg-ink-850 p-5">
      <div className="text-sm font-semibold">Tip: keep QuietWeb in your toolbar</div>
      <div className="mt-3 flex items-center gap-3 rounded-xl bg-ink-700 px-3 py-2.5">
        <div className="h-2 flex-1 rounded-full bg-white/10" />
        <Puzzle className="size-5 text-mist-200" />
        <div className="flex size-7 items-center justify-center rounded-md bg-black ring-2 ring-calm">
          <Logo size={18} withText={false} />
        </div>
      </div>
      <p className="mt-3 text-sm text-mist-300">
        Click the <Puzzle className="inline size-4 align-[-3px]" /> puzzle icon at the top right of Chrome, then the pin next to QuietWeb.
      </p>
    </div>
  );
}

// ---------------- the three tour screens ----------------

const STEPS: { title: string; accent: string; body: string; art: ReactNode }[] = [
  {
    title: 'It stops companies',
    accent: 'following you.',
    body: 'Most websites quietly invite advertising and tracking companies along. QuietWeb blocks them before they load, so they never learn where you go. Sites keep working.',
    art: <BlockArt />,
  },
  {
    title: "It shows you who's",
    accent: 'watching.',
    body: 'Click the QuietWeb icon on any website to see every company that page talked to, and what each one wanted, in plain words. Block anything that slipped through with one click.',
    art: <WhoArt />,
  },
  {
    title: 'One score,',
    accent: 'no jargon.',
    body: 'Every page gets a privacy score out of 100. Higher is better. Want to know why? Every point taken off is listed with its reason.',
    art: <ScoreArt />,
  },
];

function Frame({ children }: { children: ReactNode }) {
  return <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-ink-850 p-4 shadow-[0_30px_80px_-40px_rgba(77,124,255,.45)]">{children}</div>;
}

function BlockArt() {
  const rows: [string, string, boolean][] = [
    ['AdNet', 'wanted to show you ads', true],
    ['Metrics', 'wanted to record what you do', true],
    ['FingerPrint', 'tried to recognise your computer', true],
    ['Images', 'delivers the site’s pictures', false],
  ];
  return (
    <Frame>
      <div className="flex items-center gap-2 rounded-lg bg-ink-700 px-3 py-2 font-mono text-sm text-mist-300">news-site.com</div>
      <ul className="mt-3 space-y-2">
        {rows.map(([name, what, blocked], i) => (
          <li key={name} className="flex animate-fade-in items-center gap-3 rounded-xl bg-white/[.03] px-3 py-2.5" style={{ animationDelay: `${150 + i * 180}ms` }}>
            {blocked ? <Ban className="size-5 shrink-0 text-danger" /> : <CheckCircle2 className="size-5 shrink-0 text-mist-400" />}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{name}</div>
              <div className="truncate text-xs text-mist-400">{what}</div>
            </div>
            <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', blocked ? 'bg-danger/15 text-danger' : 'bg-white/8 text-mist-300')}>{blocked ? 'blocked' : 'allowed'}</span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

function WhoArt() {
  return (
    <Frame>
      <div className="rounded-xl p-3.5" style={{ background: 'rgba(242,181,68,.09)', boxShadow: 'inset 0 0 0 1px #f2b54440' }}>
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-1 size-6 shrink-0 text-warn" />
          <div>
            <div className="font-display text-[24px] leading-none text-warn">Mostly protected.</div>
            <p className="mt-1.5 text-sm text-mist-100">QuietWeb stopped 3 companies. 1 can still see you here.</p>
          </div>
        </div>
      </div>
      <div className="mt-3 rounded-xl bg-white/[.03] px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Social button</span>
          <span className="rounded-lg border border-danger/40 bg-danger/15 px-2.5 py-1 text-xs text-danger">Block</span>
        </div>
        <p className="mt-0.5 text-xs text-mist-400">Can tell that network you were here, even if you never click it.</p>
      </div>
      <div className="mt-2 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-calm">
        <ShieldCheck className="size-4" /> Stopped by QuietWeb: 3
      </div>
    </Frame>
  );
}

function ScoreArt() {
  const score = 94;
  return (
    <Frame>
      <div className="flex items-center gap-4">
        <svg viewBox="0 0 120 120" className="size-28 shrink-0 -rotate-90">
          <circle cx="60" cy="60" r="50" fill="none" stroke="#1b1b1b" strokeWidth="10" />
          <circle cx="60" cy="60" r="50" fill="none" stroke="#c8f169" strokeWidth="10" strokeLinecap="round" pathLength={100} strokeDasharray={`${score} 100`} />
          <text x="60" y="60" transform="rotate(90 60 60)" textAnchor="middle" dominantBaseline="central" fill="#f5f3ee" fontFamily="Instrument Serif, serif" fontSize="40">
            {score}
          </text>
        </svg>
        <div>
          <div className="font-display text-[26px] leading-none text-calm">Low exposure</div>
          <p className="mt-1.5 text-sm text-mist-300">Higher is better.</p>
        </div>
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        <li className="flex justify-between rounded-lg bg-white/[.03] px-3 py-2">
          <span>A tracking company got through</span>
          <span className="font-mono text-danger">−4</span>
        </li>
        <li className="flex justify-between rounded-lg bg-white/[.03] px-3 py-2">
          <span>One tracking cookie</span>
          <span className="font-mono text-danger">−2</span>
        </li>
      </ul>
    </Frame>
  );
}
