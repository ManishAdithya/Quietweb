import { Camera, Bell, Clipboard, ClipboardPaste, HardDrive, MapPin, Mic, Monitor, Music, Type, Sun, Cookie } from 'lucide-react';
import type { PermissionName, PermissionStateValue } from '../../../core/types';
import { Banner, Card, Pill } from '../../components/ui';
import { useDash } from '../context';

const CAPS: { name: PermissionName; label: string; icon: React.ReactNode; apis: string[]; usage?: (x: { mediaStreamKinds: string[]; geoDelivered: number }) => string | null }[] = [
  { name: 'camera', label: 'Camera', icon: <Camera className="size-4" />, apis: ['media.getUserMedia'], usage: (x) => (x.mediaStreamKinds.includes('video') ? 'Video stream obtained' : null) },
  { name: 'microphone', label: 'Microphone', icon: <Mic className="size-4" />, apis: ['media.getUserMedia'], usage: (x) => (x.mediaStreamKinds.includes('audio') ? 'Audio stream obtained' : null) },
  { name: 'geolocation', label: 'Location', icon: <MapPin className="size-4" />, apis: ['geo.getCurrentPosition', 'geo.watchPosition'], usage: (x) => (x.geoDelivered ? `Position delivered ${x.geoDelivered}×` : null) },
  { name: 'notifications', label: 'Notifications', icon: <Bell className="size-4" />, apis: ['notifications.requestPermission'] },
  { name: 'clipboard-read', label: 'Clipboard read', icon: <ClipboardPaste className="size-4" />, apis: ['clipboard.readText', 'clipboard.read'] },
  { name: 'clipboard-write', label: 'Clipboard write', icon: <Clipboard className="size-4" />, apis: ['clipboard.writeText'] },
  { name: 'persistent-storage', label: 'Persistent storage', icon: <HardDrive className="size-4" />, apis: ['navigator.storage.estimate'] },
  { name: 'midi', label: 'MIDI devices', icon: <Music className="size-4" />, apis: [] },
  { name: 'screen-wake-lock', label: 'Screen wake lock', icon: <Sun className="size-4" />, apis: [] },
  { name: 'local-fonts', label: 'Local fonts', icon: <Type className="size-4" />, apis: ['fonts.check'] },
  { name: 'storage-access', label: 'Storage access (3P cookies)', icon: <Cookie className="size-4" />, apis: [] },
  { name: 'window-management', label: 'Window management', icon: <Monitor className="size-4" />, apis: [] },
];

const STATE_TONE: Record<PermissionStateValue, 'ok' | 'danger' | 'neutral' | 'warn' | 'cyan'> = {
  granted: 'warn',
  denied: 'ok',
  prompt: 'neutral',
  unsupported: 'neutral',
  unknown: 'neutral',
};
const STATE_LABEL: Record<PermissionStateValue, string> = {
  granted: 'Granted',
  denied: 'Blocked',
  prompt: 'Not decided (will ask)',
  unsupported: 'Unavailable',
  unknown: 'Unknown',
};

export default function Permissions() {
  const { session } = useDash();
  if (!session) return null;
  const p = session.permissions;
  const x = session.fingerprint.extras;
  return (
    <div className="space-y-5">
      <Banner tone="cyan">
        Four different things are shown separately: whether the API <b>exists</b> here, whether the page’s Permissions Policy <b>allows</b> it, the browser’s <b>permission state</b> for this site, and calls QuietWeb actually <b>observed</b> — plus confirmed device use where the browser makes it observable.
      </Banner>
      {!p && <Banner>Permission states have not been reported for this page (instrumentation inactive, saved session from before reporting, or restricted context). States are shown as Unknown rather than guessed.</Banner>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {CAPS.map((c) => {
          const state = (p?.states[c.name] ?? 'unknown') as PermissionStateValue;
          const avail = p?.available[c.name];
          const policy = p?.policy[c.name];
          const calls = c.apis.reduce((s, k) => s + (session.fingerprint.apis[k]?.count ?? 0), 0);
          const usage = c.usage?.(x) ?? null;
          return (
            <div key={c.name} className="glass rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-medium">
                  <span className="rounded-lg bg-white/5 p-1.5 text-cyan-300">{c.icon}</span>
                  {c.label}
                </div>
                <Pill tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Pill>
              </div>
              <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1 text-xs">
                <dt className="text-mist-400">API available in page</dt>
                <dd>{avail === undefined ? 'Unknown' : avail ? 'Yes' : 'No'}</dd>
                <dt className="text-mist-400">Permissions Policy</dt>
                <dd>{policy === undefined || policy === null ? 'Not determinable' : policy ? 'Allowed' : 'Disallowed'}</dd>
                <dt className="text-mist-400">Observed API calls</dt>
                <dd className={calls ? 'text-warn' : ''}>{c.apis.length === 0 ? 'Not instrumented' : calls ? `${calls}×` : 'None'}</dd>
                <dt className="text-mist-400">Confirmed device use</dt>
                <dd className={usage ? 'text-[#ff8da1]' : ''}>{c.usage ? (usage ?? 'None observed') : 'Not observable'}</dd>
              </dl>
            </div>
          );
        })}
      </div>
      <Card title="How to read this">
        <ul className="space-y-1.5 text-xs leading-relaxed text-mist-300">
          <li>· <b>Granted</b> means you previously allowed it for this site — the site may use it without asking again. Revoke it from the lock/tune icon in the address bar.</li>
          <li>· A permission request (an observed call) is not misuse; many features legitimately need it. It matters when it appears without a clear reason.</li>
          <li>· “Confirmed device use” is only shown when observable: a media stream actually returned, or a position actually delivered to the page.</li>
          <li>· Secure context: {p?.secureContext === null || p?.secureContext === undefined ? 'unknown' : p.secureContext ? 'yes (HTTPS or localhost)' : 'no — most powerful features are unavailable on insecure pages'}.</li>
          {p && <li>· Last reported {new Date(p.updatedAt).toLocaleTimeString()}. States update live when they change.</li>}
        </ul>
      </Card>
    </div>
  );
}
