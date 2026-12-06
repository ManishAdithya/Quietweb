import { useState } from 'react';
import { LifeBuoy, Pause, Play, Plus, ShieldCheck, ShieldOff, Trash2, Undo2 } from 'lucide-react';
import { CATEGORY_INFO } from '../../../core/categories';
import { activePausedSites, isGloballyPaused } from '../../../core/rules';
import { TRACKER_CATEGORIES } from '../../../core/types';
import { send } from '../../lib/api';
import { Banner, Button, Card, Pill, Select, Toggle } from '../../components/ui';
import { useDash } from '../context';

export default function Protection() {
  const { settings, app, toast, session, source } = useDash();
  const [domain, setDomain] = useState('');
  const [scope, setScope] = useState('');
  const [action, setAction] = useState<'block' | 'allow'>('block');
  const [allowSite, setAllowSite] = useState('');
  const [busy, setBusy] = useState(false);
  if (!settings || !app) return null;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const paused = isGloballyPaused(settings);
  const pausedSites = activePausedSites(settings);
  const rules = app.rules;
  const currentSite = source?.kind === 'tab' && session?.status === 'monitoring' ? session.site : null;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="relative overflow-hidden">
          <div className="pointer-events-none absolute -right-16 -top-16 size-60 rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="relative flex items-center gap-4">
            <div className={settings.protection.enabled && !paused ? 'rounded-2xl bg-ok/10 p-3 text-ok' : 'rounded-2xl bg-white/5 p-3 text-mist-400'}>
              {settings.protection.enabled && !paused ? <ShieldCheck className="size-8" /> : <ShieldOff className="size-8" />}
            </div>
            <div className="flex-1">
              <div className="text-lg font-semibold tracking-[-.01em]">{!settings.protection.enabled ? 'Protection is off' : paused ? 'Protection paused' : 'Protection is on'}</div>
              <p className="text-sm text-mist-400">
                {paused && settings.pause.globalUntil ? `Resumes automatically at ${new Date(settings.pause.globalUntil).toLocaleTimeString()}.` : 'Blocks requests to known trackers in the categories below, using Chrome’s built-in rule engine.'}
              </p>
            </div>
            <Toggle checked={settings.protection.enabled} onChange={(v) => void run(() => send({ t: 'updateSettings', patch: { protection: { ...settings.protection, enabled: v } } }))} label="Global protection" />
          </div>
          <div className="relative mt-4 flex flex-wrap gap-2">
            {paused ? (
              <Button size="sm" onClick={() => void run(() => send({ t: 'resume' }), 'Protection resumed.')}>
                <Play className="size-3.5" /> Resume now
              </Button>
            ) : (
              [15, 60, 240].map((m) => (
                <Button key={m} size="sm" disabled={!settings.protection.enabled || busy} onClick={() => void run(() => send({ t: 'pause', minutes: m }), `Paused for ${m < 60 ? `${m} minutes` : `${m / 60} hour(s)`}.`)}>
                  <Pause className="size-3.5" /> Pause {m < 60 ? `${m} min` : `${m / 60} h`}
                </Button>
              ))
            )}
          </div>
        </Card>
        <Card title="Site broke? Recover in one click" action={<LifeBuoy className="size-4 text-cyan-300" />}>
          <p className="text-sm text-mist-400">If a page stops working after blocking, pause protection for that site temporarily or allowlist it permanently. Changes apply after reloading the page.</p>
          {currentSite ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void run(() => send({ t: 'pause', site: currentSite, minutes: 30 }).then(() => source?.kind === 'tab' && send({ t: 'reloadTab', tabId: source.tabId })), `Paused on ${currentSite} for 30 min and reloaded.`)}>
                <Pause className="size-3.5" /> Pause on {currentSite} (30 min)
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void run(() => send({ t: 'setSiteProtection', site: currentSite, enabled: false }), `${currentSite} allowlisted.`)}>
                Always allow {currentSite}
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-xs text-mist-400">Select a live tab (top-right) to get one-click recovery for it. You can also turn protection off for the site from the popup.</p>
          )}
          {pausedSites.length > 0 && (
            <div className="mt-3 space-y-1">
              {pausedSites.map((s) => (
                <div key={s} className="flex items-center justify-between rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs">
                  <span>
                    {s} <span className="text-mist-400">paused until {new Date(settings.pause.sites[s]!).toLocaleTimeString()}</span>
                  </span>
                  <button className="text-cyan-300 hover:underline" onClick={() => void run(() => send({ t: 'resume', site: s }))}>
                    Resume
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card title="Category blocking" subtitle="Social blocking is off by default because it can break embedded posts, comments and social sign-in.">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {TRACKER_CATEGORIES.map((c) => (
            <div key={c} className="rounded-2xl border border-white/6 bg-white/[0.02] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-medium">
                  <span className="size-2.5 rounded-full" style={{ background: CATEGORY_INFO[c].color }} />
                  {CATEGORY_INFO[c].label}
                </span>
                <Toggle
                  size="sm"
                  checked={settings.protection.categories[c]}
                  disabled={busy}
                  onChange={(v) => void run(() => send({ t: 'updateSettings', patch: { protection: { ...settings.protection, categories: { ...settings.protection.categories, [c]: v } } } }))}
                  label={`Block ${CATEGORY_INFO[c].label}`}
                />
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-mist-400">{CATEGORY_INFO[c].description}</p>
              <div className="mt-2 text-[11px] text-mist-400">{(app.rulesetSizes[c] ?? 0).toLocaleString()} organisation rules</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-mist-400">
          Never blocked: first-party requests, same-organisation domains, and curated CDN / payment / sign-in services (even under a tracker organisation’s domain). Content, consent and anti-fraud services are classified but not blocked.
        </p>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Custom rules" subtitle="Block or allow any domain (and its subdomains), optionally only on one site.">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await send({ t: 'addCustomRule', domain, action, scopeSite: scope || undefined });
                setDomain('');
                setScope('');
              }, 'Rule added. Reload affected pages to apply.');
            }}
          >
            <input value={domain} onChange={(e) => setDomain(e.target.value.slice(0, 260))} placeholder="tracker.example.com" className="h-9 min-w-48 flex-1 rounded-xl border border-white/8 bg-ink-800 px-3 text-sm outline-none focus:border-cyan-400/40" aria-label="Domain" required />
            <input value={scope} onChange={(e) => setScope(e.target.value.slice(0, 260))} placeholder="only on site (optional)" className="h-9 w-44 rounded-xl border border-white/8 bg-ink-800 px-3 text-sm outline-none focus:border-cyan-400/40" aria-label="Only on site" />
            <Select label="Action" value={action} onChange={setAction} options={[{ value: 'block', label: 'Block' }, { value: 'allow', label: 'Allow' }]} />
            <Button type="submit" variant="primary" loading={busy}>
              <Plus className="size-4" /> Add
            </Button>
          </form>
          <ul className="mt-3 space-y-1">
            {settings.customRules.length === 0 && <li className="py-3 text-center text-xs text-mist-400">No custom rules.</li>}
            {settings.customRules.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs">
                <Toggle size="sm" checked={r.enabled} onChange={(v) => void run(() => send({ t: 'toggleCustomRule', id: r.id, enabled: v }))} label={`Enable rule for ${r.domain}`} />
                <Pill tone={r.action === 'block' ? 'danger' : 'ok'}>{r.action}</Pill>
                <span className="min-w-0 flex-1 truncate font-mono">{r.domain}</span>
                {r.scopeSite && <span className="text-mist-400">on {r.scopeSite}</span>}
                <button aria-label="Delete rule" className="rounded p-1 text-mist-400 hover:text-[#ff8a80]" onClick={() => void run(() => send({ t: 'removeCustomRule', id: r.id }))}>
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Allowlist & tracker exceptions">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await send({ t: 'setSiteProtection', site: allowSite.trim().toLowerCase(), enabled: false });
                setAllowSite('');
              }, 'Site allowlisted.');
            }}
          >
            <input value={allowSite} onChange={(e) => setAllowSite(e.target.value.slice(0, 260))} placeholder="example.com" className="h-9 flex-1 rounded-xl border border-white/8 bg-ink-800 px-3 text-sm outline-none focus:border-cyan-400/40" aria-label="Site to allowlist" required />
            <Button type="submit">Allowlist site</Button>
          </form>
          <div className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-mist-400">Allowlisted sites</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {settings.allowlist.length === 0 && <span className="text-xs text-mist-400">None</span>}
            {settings.allowlist.map((s) => (
              <span key={s} className="flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-xs">
                {s}
                <button aria-label={`Remove ${s}`} className="text-mist-400 hover:text-mist-100" onClick={() => void run(() => send({ t: 'setSiteProtection', site: s, enabled: true }))}>
                  ×
                </button>
              </span>
            ))}
          </div>
          {[
            ['Always blocked domains', settings.blockedTrackerDomains, 'danger'] as const,
            ['Allowed tracker domains (exceptions)', settings.unblockedTrackerDomains, 'ok'] as const,
          ].map(([label, list, tone]) => (
            <div key={label}>
              <div className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-mist-400">{label}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {list.length === 0 && <span className="text-xs text-mist-400">None</span>}
                {list.map((d) => (
                  <span key={d} className="flex items-center gap-1">
                    <Pill tone={tone}>{d}</Pill>
                    <button aria-label={`Reset ${d}`} className="text-mist-400 hover:text-mist-100" onClick={() => void run(() => send({ t: 'setTrackerDomain', domain: d, mode: 'default' }))}>
                      <Undo2 className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </Card>
      </div>

      <Card title="Rule engine status">
        {!rules.ok && rules.error && <Banner tone="danger">{rules.error}</Banner>}
        {rules.conflicts.length > 0 && (
          <div className="mb-3">
            <Banner>
              <b>Rule conflicts resolved by precedence:</b>
              <ul className="mt-1 list-disc pl-4 text-xs">
                {rules.conflicts.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </Banner>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
          {(
            [
              ['Enabled rulesets', rules.enabledRulesets.length ? rules.enabledRulesets.map((r) => r.replace('quietweb_', '')).join(', ') : 'none'],
              ['Static rules active', rules.staticRules.toLocaleString()],
              ['Dynamic rules', `${rules.dynamicRules} / ${rules.dynamicLimit.toLocaleString()}`],
              ['Session rules (pauses)', String(rules.sessionRules)],
              ['Last applied', rules.appliedAt ? new Date(rules.appliedAt).toLocaleTimeString() : '—'],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-white/6 bg-white/[0.02] p-3">
              <dt className="text-[11px] uppercase tracking-wider text-mist-400">{k}</dt>
              <dd className="mt-1 break-words font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-mist-400">
          Precedence: temporary pause &gt; site allowlist &gt; tracker exceptions &gt; custom allow &gt; custom block &gt; individually blocked trackers &gt; category rules. A request counts as <b>blocked</b> only when Chrome reports it was blocked and a QuietWeb rule matches; requests that merely match a rule (e.g. exceptions) are labelled separately.
        </p>
      </Card>
    </div>
  );
}
