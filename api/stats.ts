import { neon } from '@neondatabase/serverless';
import { timingSafeEqual } from 'node:crypto';

/** Private stats page for the owner: open /api/stats?key=YOUR_STATS_KEY */
export async function GET(request: Request): Promise<Response> {
  const key = new URL(request.url).searchParams.get('key') ?? '';
  const want = process.env.STATS_KEY ?? '';
  const a = Buffer.from(key);
  const b = Buffer.from(want);
  if (!want || a.length !== b.length || !timingSafeEqual(a, b)) return new Response('Not found', { status: 404 });
  const url = process.env.DATABASE_URL;
  if (!url) return new Response('Not configured', { status: 503 });
  const sql = neon(url);

  const [all] = (await sql`
    SELECT count(DISTINCT install_id)::int AS installs, coalesce(sum(blocked), 0)::bigint AS blocked,
           coalesce(sum(sites), 0)::bigint AS sites, coalesce(sum(pages), 0)::bigint AS pages
    FROM weekly_reports`) as { installs: number; blocked: string; sites: string; pages: string }[];
  const weeks = (await sql`
    SELECT week::text AS week, count(*)::int AS installs, sum(blocked)::bigint AS blocked, sum(sites)::bigint AS sites
    FROM weekly_reports GROUP BY week ORDER BY week DESC LIMIT 12`) as { week: string; installs: number; blocked: string; sites: string }[];
  const top = (await sql`
    SELECT c->>'name' AS name, sum((c->>'count')::int)::int AS count
    FROM weekly_reports, jsonb_array_elements(top_companies) AS c
    WHERE week >= (current_date - 28)
    GROUP BY 1 ORDER BY 2 DESC LIMIT 10`) as { name: string; count: number }[];

  const n = (v: string | number) => Number(v).toLocaleString('en-IN');
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const latest = weeks[0];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>QuietWeb stats</title>
<style>
body{margin:0;background:#000;color:#f5f3ee;font:16px/1.5 system-ui,sans-serif;padding:32px 20px}
main{max-width:860px;margin:0 auto}h1{font:600 28px system-ui;margin:0 0 4px}p.s{color:#9b978f;margin:0 0 28px}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:28px}
.c{background:#0b0b0b;border:1px solid #ffffff1f;border-radius:16px;padding:16px}.c b{display:block;font-size:32px;letter-spacing:-.02em;color:#c8f169}
.c span{color:#b9b6ae;font-size:14px}h2{font:600 18px system-ui;margin:28px 0 10px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}td,th{padding:8px 10px;border-bottom:1px solid #ffffff1f;text-align:left}th{color:#9b978f;font-weight:500;font-size:13px}
</style></head><body><main>
<h1>QuietWeb stats</h1><p class="s">Weekly reports from installed copies that have reporting switched on. Weeks start on Monday (UTC).</p>
<div class="g">
<div class="c"><b>${n(all?.installs ?? 0)}</b><span>computers ever reported</span></div>
<div class="c"><b>${n(latest?.installs ?? 0)}</b><span>reported in the latest week${latest ? ` (${latest.week})` : ''}</span></div>
<div class="c"><b>${n(all?.blocked ?? 0)}</b><span>trackers blocked in total</span></div>
<div class="c"><b>${n(all?.sites ?? 0)}</b><span>websites protected (summed per week)</span></div>
</div>
<h2>By week</h2><table><tr><th>Week of</th><th>Computers</th><th>Trackers blocked</th><th>Websites</th></tr>
${weeks.map((w) => `<tr><td>${esc(w.week)}</td><td>${n(w.installs)}</td><td>${n(w.blocked)}</td><td>${n(w.sites)}</td></tr>`).join('') || '<tr><td colspan="4">No reports yet.</td></tr>'}
</table>
<h2>Most common tracking companies (last 4 weeks)</h2><table><tr><th>Company</th><th>Pages it appeared on</th></tr>
${top.map((t) => `<tr><td>${esc(t.name)}</td><td>${n(t.count)}</td></tr>`).join('') || '<tr><td colspan="2">No reports yet.</td></tr>'}
</table></main></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}
