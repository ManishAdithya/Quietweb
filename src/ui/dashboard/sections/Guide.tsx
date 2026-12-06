import type { ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Cookie,
  FileText,
  Fingerprint,
  Gauge,
  GitCompareArrows,
  Globe2,
  KeyRound,
  MousePointerClick,
  Network,
  Pin,
  Puzzle,
  Radar,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { Button, Logo, cx } from '../../components/ui';
import { useDash } from '../context';

/** Plain-language "how to use it" guide. The first-run tour ends here, and it stays in the menu. */
export default function Guide() {
  const { navigate, setSource } = useDash();
  const tryDemo = () => {
    setSource({ kind: 'demo', protectedMode: true });
    navigate('overview');
  };
  return (
    <div className="mx-auto max-w-5xl space-y-14 pb-16 pt-2">
      {/* ---------- intro ---------- */}
      <header>
        <div className="font-mono text-sm tracking-[.12em] text-calm">START HERE</div>
        <h2 className="mt-3 font-display text-[clamp(44px,5.4vw,72px)] leading-[.95] tracking-[-.03em]">
          How to use <em className="text-calm">QuietWeb.</em>
        </h2>
        <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-mist-300">
          QuietWeb works on its own in the background. You don't need to set anything up. This page shows you how to check what it's doing, in about five minutes. You can come back here any time from <b className="text-mist-100">How to use</b> in the menu.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5 text-sm">
          <Fact icon={<ShieldCheck className="size-4" />}>Protects you automatically</Fact>
          <Fact icon={<Globe2 className="size-4" />}>Your browsing stays on your computer</Fact>
          <Fact icon={<CheckCircle2 className="size-4" />}>Websites keep working</Fact>
        </div>
      </header>

      {/* ---------- first five minutes ---------- */}
      <section aria-labelledby="g-first">
        <SectionTitle id="g-first" kicker="Part 1" title="Your first five minutes" sub="Do these once, in order. After that, QuietWeb just runs." />
        <ol className="space-y-4">
          <Step n={1} title="Pin QuietWeb to your toolbar" art={<PinArt />}>
            Click the <Puzzle className="inline size-4 align-[-3px]" /> puzzle piece at the top right of Chrome, then click the <Pin className="inline size-4 align-[-3px]" /> pin next to <b>QuietWeb</b>. Its icon now stays next to the address bar, where you can always reach it.
          </Step>
          <Step n={2} title="Open a website you use every day" art={<BrowseArt />}>
            A news or shopping site is a good first try, because they usually have the most trackers. Just browse as normal. QuietWeb blocks trackers by itself; you don't have to click anything.
          </Step>
          <Step n={3} title="Glance at the number on the icon" art={<BadgeArt />}>
            The small number on the QuietWeb icon is <b>how many tracking companies that page tried to use</b>. No number means none were found. It's a quick way to see which sites are the nosiest.
          </Step>
          <Step n={4} title="Click the icon and read the coloured box" art={<VerdictArt />}>
            The box at the top tells you, in one sentence, how protected you are on this page.
            <ul className="mt-3 space-y-1.5">
              <Legend color="#c8f169" label="Green">
                You're protected. Every tracker on the page was stopped.
              </Legend>
              <Legend color="#f2b544" label="Yellow">
                Mostly protected. One or more companies can still see you, and you can block them (step 6).
              </Legend>
              <Legend color="#ff5a4d" label="Red">
                Protection is off for this site. Use the switch in the same box to turn it on.
              </Legend>
            </ul>
          </Step>
          <Step n={5} title="Check the privacy score" art={<ScoreArt />}>
            Every page gets a score <b>out of 100. Higher is better</b>: it means the page can learn less about you. Points come off for trackers, tracking cookies and fingerprinting, and the full dashboard shows the reason for each one.
          </Step>
          <Step n={6} title='See who the page talked to, and block anything left' art={<GroupsArt />}>
            Under <b>Who this page talked to</b>, companies are sorted into three groups:
            <ul className="mt-3 space-y-1.5">
              <Legend color="#f2b544" label="Can still see you">
                Trackers that loaded. Click <b>Block</b> next to one and the page reloads without it.
              </Legend>
              <Legend color="#c8f169" label="Stopped by QuietWeb">
                Trackers QuietWeb blocked. Nothing to do.
              </Legend>
              <Legend color="#9b978f" label="Allowed">
                Helpers the site needs, like images, fonts and payments. These are never blocked.
              </Legend>
            </ul>
            <p className="mt-3 text-mist-400">Social buttons (like Facebook's) are allowed at first so share and log-in buttons keep working. Block them with one click if you don't use them.</p>
          </Step>
        </ol>
      </section>

      {/* ---------- if a site breaks ---------- */}
      <section aria-labelledby="g-fix" className="rounded-3xl border border-white/10 bg-ink-900 p-6 md:p-8">
        <SectionTitle id="g-fix" kicker="Part 2" title="If a website stops working" sub="It's rare, but some sites misbehave when their trackers are missing. Here's the fix:" />
        <div className="grid gap-3 md:grid-cols-3">
          <Fix n={1} icon={<MousePointerClick className="size-5" />} title="Click the QuietWeb icon">
            While you're on the website that isn't working.
          </Fix>
          <Fix n={2} icon={<ShieldOff className="size-5" />} title='Switch off "Protect me on this site"'>
            This only affects that one website. Everywhere else stays protected.
          </Fix>
          <Fix n={3} icon={<RefreshCw className="size-5" />} title="Reload the page">
            The site should work now. Flip the switch back on whenever you like.
          </Fix>
        </div>
      </section>

      {/* ---------- dashboard map ---------- */}
      <section aria-labelledby="g-more">
        <SectionTitle id="g-more" kicker="Part 3" title="Want to dig deeper?" sub='Click "Dashboard" in the QuietWeb window to open this page. Each item in the menu answers one question:' />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MAP.map((m) => (
            <button key={m.id} onClick={() => navigate(m.id)} className="group rounded-2xl border border-white/8 bg-ink-900 p-4 text-left transition hover:border-calm/40 hover:bg-ink-850">
              <div className="flex items-center gap-2.5 text-mist-100">
                <span className="text-calm">{m.icon}</span>
                <span className="font-semibold">{m.label}</span>
                <ArrowRight className="ml-auto size-4 text-mist-400 transition group-hover:translate-x-0.5 group-hover:text-calm" />
              </div>
              <p className="mt-1.5 text-sm leading-snug text-mist-300">{m.q}</p>
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-mist-400">
          The menu at the top right of the dashboard chooses <b className="text-mist-200">which tab</b> you're looking at. Pick any open website there, or sample data to explore safely.
        </p>
      </section>

      {/* ---------- good to know ---------- */}
      <section aria-labelledby="g-know">
        <SectionTitle id="g-know" kicker="Part 4" title="Good to know" />
        <dl className="grid gap-3 md:grid-cols-2">
          <Qa q="Does QuietWeb send my browsing anywhere?">No. The websites you visit stay on this computer. QuietWeb only sends anonymous weekly counts: how many trackers it blocked, on how many websites, and the most common tracking companies. You can switch this off in Settings, under Weekly counts.</Qa>
          <Qa q="Do I need to keep this page open?">No. QuietWeb protects you in every tab, all the time, even when the dashboard is closed.</Qa>
          <Qa q="Why is the list empty on a page I already had open?">Pages that were open before you installed QuietWeb, or before you let it see websites, aren't being watched yet. Reload the page.</Qa>
          <Qa q="Is the score exact?">It's an honest estimate from what your browser can see. No extension can see what companies do on their own servers.</Qa>
        </dl>
      </section>

      {/* ---------- call to action ---------- */}
      <section className="flex flex-col items-start gap-4 rounded-3xl border border-calm/25 bg-[rgba(200,241,105,.05)] p-6 md:flex-row md:items-center md:p-8">
        <Logo size={40} withText={false} />
        <div className="flex-1">
          <div className="text-xl font-semibold tracking-[-.01em]">That's it. You're ready.</div>
          <p className="mt-1 text-mist-300">Open any website and click the QuietWeb icon. Not ready to try it on a real site? Explore with sample data first.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={tryDemo}>
            Explore sample data
          </Button>
          <Button onClick={() => navigate('overview')}>Open the dashboard</Button>
        </div>
      </section>
    </div>
  );
}

const MAP: { id: string; label: string; q: string; icon: ReactNode }[] = [
  { id: 'overview', label: 'Overview', q: 'How private is this page, and why did it get its score?', icon: <Gauge className="size-4" /> },
  { id: 'live', label: 'Live activity', q: 'What is the page loading right now, one request at a time?', icon: <Activity className="size-4" /> },
  { id: 'network', label: 'Tracking network', q: 'Which companies is the page connected to? Shown as a map.', icon: <Network className="size-4" /> },
  { id: 'trackers', label: 'Trackers', q: 'Every tracking company by name, what it does, and what was blocked.', icon: <Radar className="size-4" /> },
  { id: 'fingerprinting', label: 'Fingerprinting', q: 'Is the page trying to recognise your computer without cookies?', icon: <Fingerprint className="size-4" /> },
  { id: 'cookies', label: 'Cookies', q: 'Which cookies were saved, and which ones track you?', icon: <Cookie className="size-4" /> },
  { id: 'permissions', label: 'Permissions', q: 'Did the page ask for your camera, location or notifications?', icon: <KeyRound className="size-4" /> },
  { id: 'compare', label: 'Comparison', q: 'How does this page compare with and without protection?', icon: <GitCompareArrows className="size-4" /> },
  { id: 'reports', label: 'Reports', q: 'Download a page’s results as a report you can keep, print or share.', icon: <FileText className="size-4" /> },
  { id: 'protection', label: 'Protection', q: 'Turn protection on or off, pause it, or choose what gets blocked.', icon: <ShieldCheck className="size-4" /> },
  { id: 'settings', label: 'Settings', q: 'Storage, the tracker list and other preferences.', icon: <Settings2 className="size-4" /> },
];

// ---------------- building blocks ----------------

function SectionTitle({ id, kicker, title, sub }: { id: string; kicker: string; title: string; sub?: string }) {
  return (
    <div className="mb-5">
      <div className="font-mono text-xs tracking-[.16em] text-mist-400 uppercase">{kicker}</div>
      <h3 id={id} className="mt-1.5 font-display text-[clamp(32px,3.4vw,44px)] leading-none tracking-[-.02em]">
        {title}
      </h3>
      {sub && <p className="mt-2.5 max-w-2xl text-[15px] text-mist-300">{sub}</p>}
    </div>
  );
}

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-ink-900 px-3.5 py-1.5 text-mist-200">
      <span className="text-calm">{icon}</span>
      {children}
    </span>
  );
}

function Step({ n, title, art, children }: { n: number; title: string; art: ReactNode; children: ReactNode }) {
  return (
    <li className="grid gap-5 rounded-3xl border border-white/8 bg-ink-900 p-5 md:grid-cols-[56px_minmax(0,1fr)_300px] md:p-6" data-testid="guide-step">
      <div className="flex size-11 items-center justify-center rounded-full bg-calm font-mono text-lg font-bold text-black">{n}</div>
      <div className="min-w-0">
        <h4 className="text-xl font-semibold tracking-[-.015em] text-mist-100">{title}</h4>
        <div className="mt-2 text-[15px] leading-relaxed text-mist-300 [&_b]:font-semibold [&_b]:text-mist-100">{children}</div>
      </div>
      <div className="flex items-center justify-center">{art}</div>
    </li>
  );
}

function Legend({ color, label, children }: { color: string; label: string; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-[7px] size-2.5 shrink-0 rounded-full" style={{ background: color }} />
      <span>
        <b style={{ color }}>{label}:</b> {children}
      </span>
    </li>
  );
}

function Fix({ n, icon, title, children }: { n: number; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-ink-850 p-5">
      <div className="flex items-center gap-3">
        <span className="font-mono text-sm text-mist-400">0{n}</span>
        <span className="text-calm">{icon}</span>
      </div>
      <div className="mt-3 font-semibold text-mist-100">{title}</div>
      <p className="mt-1 text-sm leading-snug text-mist-300">{children}</p>
    </div>
  );
}

function Qa({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-ink-900 p-5">
      <dt className="font-semibold text-mist-100">{q}</dt>
      <dd className="mt-1.5 text-sm leading-relaxed text-mist-300">{children}</dd>
    </div>
  );
}

// ---------------- little pictures ----------------

const Frame = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('w-full max-w-[300px] rounded-2xl border border-white/10 bg-ink-850 p-4', className)}>{children}</div>;

function Toolbar({ badge, highlight }: { badge?: string; highlight?: 'pin' | 'icon' }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-ink-700 px-3 py-2.5">
      <div className="h-2 flex-1 rounded-full bg-white/10" />
      <div className={cx('relative flex size-7 items-center justify-center rounded-md bg-black', highlight === 'icon' && 'ring-2 ring-calm')}>
        <Logo size={18} withText={false} />
        {badge && <span className="absolute -right-2 -top-2 rounded-full bg-signal px-1.5 font-mono text-[11px] font-bold leading-[18px] text-white">{badge}</span>}
      </div>
      <Puzzle className={cx('size-5', highlight === 'pin' ? 'text-calm' : 'text-mist-300')} />
    </div>
  );
}

function PinArt() {
  return (
    <Frame>
      <Toolbar highlight="pin" />
      <div className="mt-2 ml-auto w-[85%] rounded-xl border border-white/10 bg-ink-800 p-2 text-sm">
        <div className="flex items-center gap-2 rounded-lg bg-white/[.05] px-2 py-1.5">
          <Logo size={16} withText={false} />
          <span className="flex-1 text-mist-100">QuietWeb</span>
          <Pin className="size-4 text-calm" />
        </div>
      </div>
    </Frame>
  );
}

function BrowseArt() {
  return (
    <Frame>
      <div className="rounded-lg bg-ink-700 px-3 py-1.5 font-mono text-xs text-mist-300">news-site.com</div>
      <div className="mt-3 space-y-2">
        <div className="h-3 w-4/5 rounded bg-white/15" />
        <div className="h-2 w-full rounded bg-white/8" />
        <div className="h-2 w-11/12 rounded bg-white/8" />
        <div className="h-16 rounded-lg bg-white/[.05]" />
      </div>
    </Frame>
  );
}

function BadgeArt() {
  return (
    <Frame>
      <Toolbar badge="6" highlight="icon" />
      <p className="mt-3 text-center text-sm text-mist-300">
        <b className="text-mist-100">6</b> tracking companies on this page
      </p>
    </Frame>
  );
}

function VerdictArt() {
  const rows = [
    { c: '#c8f169', i: <ShieldCheck className="size-4" />, t: "You're protected." },
    { c: '#f2b544', i: <ShieldAlert className="size-4" />, t: 'Mostly protected.' },
    { c: '#ff5a4d', i: <ShieldOff className="size-4" />, t: 'Protection is off on this site.' },
  ];
  return (
    <Frame className="space-y-2">
      {rows.map((r) => (
        <div key={r.t} className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold" style={{ color: r.c, background: `${r.c}14`, boxShadow: `inset 0 0 0 1px ${r.c}40` }}>
          {r.i}
          {r.t}
        </div>
      ))}
    </Frame>
  );
}

function ScoreArt() {
  const bands = [
    { from: 0, to: 39, c: '#ff5a4d', l: 'High' },
    { from: 40, to: 64, c: '#ff8a3d', l: 'Elevated' },
    { from: 65, to: 84, c: '#f2b544', l: 'Moderate' },
    { from: 85, to: 100, c: '#c8f169', l: 'Low' },
  ];
  return (
    <Frame>
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-mist-300">Privacy score</span>
        <span className="text-3xl font-semibold tracking-[-.03em] text-calm">
          92<span className="text-base text-mist-400">/100</span>
        </span>
      </div>
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full">
        {bands.map((b) => (
          <div key={b.l} style={{ background: b.c, flex: b.to - b.from + 1 }} />
        ))}
      </div>
      <div className="mt-2 flex text-[11px] text-mist-400">
        {bands.map((b) => (
          <div key={b.l} style={{ flex: b.to - b.from + 1 }}>
            {b.l}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-mist-400">How much the page can learn about you</p>
    </Frame>
  );
}

function GroupsArt() {
  return (
    <Frame className="space-y-2.5 text-sm">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-warn">
        <AlertTriangle className="size-3.5" /> Can still see you
      </div>
      <div className="flex items-center justify-between rounded-lg bg-white/[.04] px-3 py-2">
        <span className="font-medium text-mist-100">Meta</span>
        <span className="rounded-lg border border-[#ff5a4d]/50 px-2 py-0.5 text-xs text-[#ff8a80]">Block</span>
      </div>
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-calm">
        <Ban className="size-3.5" /> Stopped by QuietWeb
      </div>
      <div className="rounded-lg bg-white/[.04] px-3 py-2 font-medium text-mist-100">Google Ads</div>
    </Frame>
  );
}
