import { useMemo } from 'react';
import { Download, FileJson, FileText, Printer, ShieldCheck } from 'lucide-react';
import { buildReport, reportToHtml } from '../../../core/report';
import { DEFAULT_SETTINGS } from '../../../core/rules';
import { downloadFile } from '../../lib/api';
import { safeFileName } from '../../lib/format';
import { Banner, Button, Card, Pill, scoreColor } from '../../components/ui';
import { useDash } from '../context';
import { useAnalysis } from '../useAnalysis';

export default function Reports() {
  const a = useAnalysis();
  const { cookies, settings, source, snapshot } = useDash();
  const report = useMemo(() => {
    if (!a || a.session.status !== 'monitoring') return null;
    const st = snapshot ? { ...(settings ?? DEFAULT_SETTINGS), protection: { enabled: snapshot.protection.enabled, categories: snapshot.protection.categories } } : (settings ?? DEFAULT_SETTINGS);
    return buildReport({ session: a.session, cookieList: cookies, score: a.score, settings: st, classifier: a.classifier });
  }, [a, cookies, settings, snapshot]);

  if (!report) {
    return (
      <Card>
        <p className="py-8 text-center text-sm text-mist-400">Choose an analysed tab, a saved analysis or the demo data (top-right) to generate a report.</p>
      </Card>
    );
  }
  const base = `quietweb-${safeFileName(report.website.host)}-${new Date().toISOString().slice(0, 10)}`;
  const html = () => reportToHtml(report);

  const openPrintable = () => {
    const url = URL.createObjectURL(new Blob([html()], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    if (w) w.opener = null;
    else downloadFile(`${base}.html`, html(), 'text/html');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="space-y-5">
      {report.synthetic && <Banner>This report is generated from synthetic demonstration data and is labelled as such.</Banner>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card title="Report preview" subtitle={`${source?.kind === 'snapshot' ? 'Saved analysis' : source?.kind === 'demo' ? 'Demo data' : 'Live tab'} · ${report.website.host}`}>
          <div className="grid gap-4 md:grid-cols-[auto_1fr]">
            <div className="text-center">
              <div className="text-6xl font-semibold tracking-[-.04em] tabular-nums" style={{ color: scoreColor(report.score.score) }}>
                {report.score.score ?? '—'}
              </div>
              <div className="text-xs text-mist-400">/ 100</div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
              {(
                [
                  ['Known trackers', report.trackers.length],
                  ['External sites', report.connections.filter((c) => c.thirdParty).length],
                  ['FP signals', report.fingerprinting.signals.length],
                  ['Cookies', report.cookies.summary?.total ?? '—'],
                  ['Blocked', report.blocking.blockedByQuietWeb],
                  ['Recommendations', report.recommendations.length],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl border border-white/6 bg-white/[0.02] px-3 py-2">
                  <div className="text-lg font-semibold tabular-nums">{v}</div>
                  <div className="text-[11px] text-mist-400">{k}</div>
                </div>
              ))}
            </div>
          </div>
          <h4 className="mt-5 text-sm font-semibold">Sections included</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {['Domain & timing', 'Score & methodology', 'Deductions', 'Known trackers', 'External connections', 'Fingerprinting', 'Cookie analysis', 'Permissions', 'Blocking statistics', 'Recommendations', 'Limitations'].map((s) => (
              <Pill key={s} tone="cyan">
                {s}
              </Pill>
            ))}
          </div>
        </Card>
        <Card title="Export">
          <div className="space-y-2">
            <Button variant="primary" className="w-full" onClick={() => downloadFile(`${base}.html`, html(), 'text/html')}>
              <FileText className="size-4" /> Download HTML report
            </Button>
            <Button className="w-full" onClick={() => downloadFile(`${base}.json`, JSON.stringify(report, null, 2), 'application/json')}>
              <FileJson className="size-4" /> Download JSON
            </Button>
            <Button className="w-full" onClick={openPrintable}>
              <Printer className="size-4" /> Open printable view (Save as PDF)
            </Button>
          </div>
          <div className="mt-4 rounded-xl border border-ok/20 bg-ok/5 p-3 text-xs leading-relaxed text-mist-300">
            <div className="mb-1 flex items-center gap-1.5 font-medium text-ok">
              <ShieldCheck className="size-3.5" /> Privacy-safe by construction
            </div>
            Reports never include cookie values, query strings, request bodies, headers, page titles or other tabs. URLs are reduced to origin + masked path. Files are generated locally; nothing is uploaded.
          </div>
          <p className="mt-3 flex items-center gap-1 text-[11px] text-mist-400">
            <Download className="size-3" /> Downloads use your browser’s normal download flow.
          </p>
        </Card>
      </div>
    </div>
  );
}
