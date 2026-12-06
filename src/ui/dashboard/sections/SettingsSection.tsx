import { useState } from 'react';
import { BarChart3, Database, DownloadCloud, KeyRound, Lock, RotateCcw, Trash2 } from 'lucide-react';
import { requestHostAccess, send, useAsync } from '../../lib/api';
import { bytes } from '../../lib/format';
import { Banner, Button, Card, Modal, Pill, Select, Toggle } from '../../components/ui';
import { useDash } from '../context';

const PERMISSIONS: [string, string][] = [
  ['Site access (optional)', 'Read network request metadata, cookies and API usage on the sites you visit. Requested only after you agree; can be limited to specific sites in Chrome’s extension menu.'],
  ['webRequest', 'Observe request destinations, types and outcomes. QuietWeb never reads bodies or headers.'],
  ['webNavigation', 'Detect reloads, redirects and single-page navigation so each page is analysed separately.'],
  ['declarativeNetRequest', 'Block trackers using Chrome’s built-in rule engine — QuietWeb never sees or modifies request contents.'],
  ['cookies', 'List cookie metadata (never values) and delete cookies you choose.'],
  ['scripting', 'Register the content scripts that observe fingerprinting-related API calls.'],
  ['storage', 'Keep settings and your saved analyses on this device.'],
  ['alarms', 'Expire temporary pauses and apply data retention while the browser is open.'],
  ['sidePanel', 'Show the live monitoring side panel.'],
];

export default function SettingsSection() {
  const { settings, app, toast, refreshApp } = useDash();
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const week = useAsync(() => send<{ week: string; blocked: number; sites: number; pages: number }>({ t: 'getWeeklySummary' }), []);
  const diag = useAsync(() => send<Record<string, unknown> & { storage: { usage: number; quota: number } | null; stats: Record<string, unknown>; uptimeMs: number; sessions: number; retainedRequestRecords: number }>({ t: 'getDiagnostics' }), []);
  if (!settings || !app) return null;

  const patch = async (p: Record<string, unknown>) => {
    try {
      await send({ t: 'updateSettings', patch: p });
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };
  const m = settings.monitoring;
  const r = settings.retention;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Site access" subtitle="QuietWeb can only observe sites you allow.">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm">
              <KeyRound className="size-4 text-cyan-300" />
              {app.hostAccess ? 'Access to all sites granted' : 'No (or limited) site access'}
            </div>
            {app.hostAccess ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await chrome.permissions.remove({ origins: ['<all_urls>'] }).catch(() => false);
                  await refreshApp();
                }}
              >
                Revoke
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={async () => (await requestHostAccess()) && (await refreshApp())}>
                Grant access
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-mist-400">You can also restrict QuietWeb to specific sites via the puzzle-piece menu → QuietWeb → “This can read and change site data”. Unavailable sites show a clear “needs access” state.</p>
          <div className="mt-3 text-xs text-mist-400">
            File URLs: {app.fileAccess ? 'allowed' : 'not allowed (enable “Allow access to file URLs” in chrome://extensions to analyse local files)'}
          </div>
        </Card>

        <Card title="Monitoring">
          <div className="space-y-3 text-sm">
            <Row label="Fingerprinting instrumentation" hint="Observes calls to canvas, WebGL, audio, navigator and other APIs in page frames. Turning it off keeps network analysis only.">
              <Toggle checked={m.instrumentFingerprinting} onChange={(v) => void patch({ monitoring: { ...m, instrumentFingerprinting: v } })} label="Fingerprinting instrumentation" />
            </Row>
            <Row label="Tracker count on toolbar icon">
              <Toggle checked={m.showBadge} onChange={(v) => void patch({ monitoring: { ...m, showBadge: v } })} label="Badge" />
            </Row>
            <Row label="Request records kept per tab" hint="Counters stay exact; only the detailed timeline is trimmed beyond this.">
              <Select label="Records per tab" value={String(m.maxRequestsPerTab)} onChange={(v) => void patch({ monitoring: { ...m, maxRequestsPerTab: Number(v) } })} options={['500', '1500', '3000', '6000'].map((v) => ({ value: v, label: Number(v).toLocaleString() }))} />
            </Row>
          </div>
        </Card>

        <Card title="Weekly counts" subtitle="Helps the maker of QuietWeb see how many people use it." >
          <div className="space-y-3 text-sm" data-testid="weekly-counts">
            <Row label="Send anonymous weekly counts" hint="Once a day, QuietWeb sends this week's totals to quietweb.vercel.app. You can switch this off at any time.">
              <Toggle checked={settings.sharing.weeklyCounts} onChange={(v) => void patch({ sharing: { weeklyCounts: v } })} label="Send anonymous weekly counts" />
            </Row>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-white/[.03] p-3">
                <div className="mb-1.5 font-semibold text-calm">What is sent</div>
                <ul className="list-disc space-y-1 pl-4 text-mist-300">
                  <li>A random ID for this copy of QuietWeb</li>
                  <li>How many trackers were blocked this week, and on how many websites (a number)</li>
                  <li>The 5 tracking companies seen most often, like Google Ads</li>
                  <li>The QuietWeb version</li>
                </ul>
              </div>
              <div className="rounded-xl bg-white/[.03] p-3">
                <div className="mb-1.5 font-semibold text-mist-100">What is never sent</div>
                <ul className="list-disc space-y-1 pl-4 text-mist-300">
                  <li>Which websites you visit, or any web address</li>
                  <li>Your name, email or anything you type</li>
                  <li>Cookies, passwords or page contents</li>
                </ul>
              </div>
            </div>
            {week.data && (
              <p className="flex items-center gap-2 text-mist-300">
                <BarChart3 className="size-4 text-calm" /> This week on this computer: <b className="text-mist-100">{week.data.blocked.toLocaleString()}</b> trackers blocked on <b className="text-mist-100">{week.data.sites.toLocaleString()}</b> websites.
              </p>
            )}
          </div>
        </Card>

        <Card title="Data retention" subtitle="Live tab data is deleted when the tab closes. Saved analyses and statistics expire automatically.">
          <div className="space-y-3 text-sm">
            <Row label="Keep saved analyses for">
              <Select label="Snapshot retention" value={String(r.snapshotsDays)} onChange={(v) => void patch({ retention: { ...r, snapshotsDays: Number(v) } })} options={['1', '7', '30', '90', '365'].map((v) => ({ value: v, label: `${v} day${v === '1' ? '' : 's'}` }))} />
            </Row>
            <Row label="Tracker frequency statistics" hint="Counts how many page loads each tracker appeared on. Never stores which sites.">
              <Toggle checked={r.keepTrackerStats} onChange={(v) => void patch({ retention: { ...r, keepTrackerStats: v } })} label="Tracker statistics" />
            </Row>
            <Row label="Keep statistics for">
              <Select label="Statistics retention" value={String(r.trackerStatsDays)} onChange={(v) => void patch({ retention: { ...r, trackerStatsDays: Number(v) } })} options={['7', '30', '90', '365'].map((v) => ({ value: v, label: `${v} days` }))} />
            </Row>
            <div className="flex items-center justify-between border-t border-white/6 pt-3">
              <span className="text-mist-300">Delete all observations, saved analyses and statistics</span>
              <Button size="sm" variant="danger" onClick={() => setConfirmClear(true)}>
                <Trash2 className="size-3.5" /> Clear all data
              </Button>
            </div>
          </div>
        </Card>

        <Card title="Tracker dataset updates" subtitle="Off by default. The bundled dataset works fully offline.">
          <div className="space-y-3 text-sm">
            <Row label="Allow downloading dataset updates" hint="Fetches the Disconnect list from GitHub on demand only. Validated before use; failures keep the current dataset.">
              <Toggle
                checked={settings.dataset.allowRemoteUpdates}
                onChange={async (v) => {
                  if (v) {
                    const ok = await chrome.permissions.request({ origins: ['https://raw.githubusercontent.com/*'] }).catch(() => false);
                    if (!ok) return toast('Permission to reach raw.githubusercontent.com was declined.', 'error');
                  }
                  await patch({ dataset: { allowRemoteUpdates: v } });
                }}
                label="Dataset updates"
              />
            </Row>
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={app.dataset.status.active === 'updated' ? 'violet' : 'cyan'}>{app.dataset.status.active === 'updated' ? 'Updated dataset' : 'Bundled dataset'}</Pill>
              <span className="break-all font-mono text-[11px] text-mist-400">{app.dataset.status.version}</span>
            </div>
            {app.dataset.status.lastError && <Banner tone="danger">{app.dataset.status.lastError}</Banner>}
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={!settings.dataset.allowRemoteUpdates}
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const s = await send<{ lastError?: string }>({ t: 'checkDatasetUpdate' });
                    toast(s.lastError ? `Update failed: ${s.lastError}` : 'Dataset updated.', s.lastError ? 'error' : 'ok');
                  } catch (e) {
                    toast(e instanceof Error ? e.message : String(e), 'error');
                  } finally {
                    setBusy(false);
                    await refreshApp();
                  }
                }}
              >
                <DownloadCloud className="size-3.5" /> Check for update
              </Button>
              <Button size="sm" variant="ghost" onClick={async () => { await send({ t: 'resetDataset' }); await refreshApp(); toast('Reverted to the bundled dataset.'); }}>
                <RotateCcw className="size-3.5" /> Use bundled
              </Button>
            </div>
            <p className="text-[11px] text-mist-400">Updates refine classification. Blocking rulesets are compiled into the extension (a Manifest V3 requirement) and update with new QuietWeb versions.</p>
          </div>
        </Card>
      </div>

      <Card title="Permissions & why QuietWeb needs them">
        <ul className="grid gap-2 md:grid-cols-2">
          {PERMISSIONS.map(([k, v]) => (
            <li key={k} className="rounded-xl border border-white/6 bg-white/[0.02] p-3 text-xs">
              <div className="font-mono text-cyan-200">{k}</div>
              <div className="mt-1 leading-relaxed text-mist-400">{v}</div>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="QuietWeb’s own privacy" action={<Lock className="size-4 text-ok" />}>
          <ul className="space-y-1.5 text-xs leading-relaxed text-mist-300">
            <li>· All processing is local. QuietWeb has no servers, accounts, analytics or telemetry.</li>
            <li>· Never collected: cookie values, request bodies, headers, credentials, form inputs, page text, query strings.</li>
            <li>· Fingerprinting instrumentation counts API calls; it never captures what those APIs return.</li>
            <li>· Incognito is off by default. If enabled, QuietWeb runs a separate instance whose stored data lives only for that incognito session.</li>
            <li>· No remotely hosted code; a strict Content Security Policy applies to every QuietWeb page.</li>
            <li>· QuietWeb reduces exposure but does not make you anonymous and cannot stop every tracking technique.</li>
          </ul>
        </Card>
        <Card title="Diagnostics" action={<Database className="size-4 text-mist-400" />}>
          {diag.data ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-mist-400">Worker uptime</dt>
              <dd>{Math.round(diag.data.uptimeMs / 1000)} s (restarts are normal in MV3)</dd>
              <dt className="text-mist-400">Tabs tracked</dt>
              <dd>{diag.data.sessions}</dd>
              <dt className="text-mist-400">Retained request records</dt>
              <dd>{diag.data.retainedRequestRecords.toLocaleString()}</dd>
              <dt className="text-mist-400">Storage used</dt>
              <dd>{diag.data.storage ? `${bytes(diag.data.storage.usage)} of ${bytes(diag.data.storage.quota)}` : 'unknown'}</dd>
              {Object.entries(diag.data.stats).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-mist-400">{k.replace(/([A-Z])/g, ' $1').toLowerCase()}</dt>
                  <dd className="break-all">{String(v) || '—'}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-xs text-mist-400">{diag.error ?? 'Loading…'}</p>
          )}
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => void diag.reload()}>
            Refresh
          </Button>
        </Card>
      </div>

      <Modal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear all QuietWeb data?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await send({ t: 'clearAllData' });
                setConfirmClear(false);
                toast('All observations, saved analyses and statistics were deleted.');
              }}
            >
              Delete everything
            </Button>
          </>
        }
      >
        This permanently deletes live observations for open tabs, every saved analysis and tracker statistics. Your settings, allowlist and rules are kept. This cannot be undone.
      </Modal>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-mist-100">{label}</div>
        {hint && <div className="text-[11px] leading-relaxed text-mist-400">{hint}</div>}
      </div>
      {children}
    </div>
  );
}
