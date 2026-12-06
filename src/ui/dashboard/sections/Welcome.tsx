import { useState } from 'react';
import { Check, Eye, Fingerprint, Lock, Network, ShieldCheck } from 'lucide-react';
import { requestHostAccess, send } from '../../lib/api';
import { Button, Card, Logo } from '../../components/ui';
import { useDash } from '../context';

export default function Welcome() {
  const { app, refreshApp, navigate, setSource } = useDash();
  const [granted, setGranted] = useState<boolean | null>(null);
  const has = app?.hostAccess || granted;
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-6">
      <div className="relative overflow-hidden rounded-3xl border border-white/8 bg-ink-900 p-8">
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -top-32 left-1/3 size-96 rounded-full bg-signal/10 blur-3xl" />
        <div className="relative">
          <Logo size={44} />
          <h2 className="mt-6 font-display text-[clamp(48px,6vw,84px)] leading-[.92] tracking-[-.03em]">
            See what the web <span className="text-gradient">sees</span>.
          </h2>
          <p className="mt-3 max-w-2xl text-mist-300">
            QuietWeb shows which companies receive your requests, which browser APIs pages use to fingerprint you, what cookies follow you, and lets you block trackers — all analysed locally on this device.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {has ? (
              <Button variant="primary" onClick={() => navigate('overview')}>
                <Check className="size-4" /> Access granted — open a website, then the dashboard
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={async () => {
                  const ok = await requestHostAccess();
                  setGranted(ok);
                  await refreshApp();
                  if (ok) await send({ t: 'updateSettings', patch: { onboardingDone: true } }).catch(() => undefined);
                }}
              >
                <Eye className="size-4" /> Allow QuietWeb to observe websites
              </Button>
            )}
            <Button
              onClick={() => {
                setSource({ kind: 'demo', protectedMode: false });
                navigate('overview');
              }}
            >
              Explore with demo data
            </Button>
          </div>
          {granted === false && <p className="mt-3 text-sm text-warn">Access was not granted. You can grant it later from Settings or the popup.</p>}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          [<Network key="n" className="size-5" />, 'Real-time network intelligence', 'Every third-party connection, classified with the open Disconnect dataset and shown as a live tracking graph.'],
          [<Fingerprint key="f" className="size-5" />, 'Fingerprinting detection', 'Observes canvas, WebGL, audio, font and device-attribute access and explains which patterns look like fingerprinting.'],
          [<ShieldCheck key="s" className="size-5" />, 'Explainable score & blocking', 'A transparent 0–100 score with every deduction justified, plus category-based blocking with one-click recovery.'],
          [<Lock key="l" className="size-5" />, 'Private by design', 'No servers, no telemetry, no cookie values, no request bodies. Configurable retention and one-click deletion.'],
        ].map(([icon, title, text]) => (
          <Card key={title as string}>
            <div className="flex gap-3">
              <div className="rounded-xl bg-cyan-400/10 p-2.5 text-cyan-300">{icon}</div>
              <div>
                <div className="font-medium">{title}</div>
                <p className="mt-1 text-sm text-mist-400">{text}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>
      <p className="text-center text-xs text-mist-400">QuietWeb estimates exposure from what a browser can observe. It does not make you anonymous and cannot see server-side data sharing.</p>
    </div>
  );
}
