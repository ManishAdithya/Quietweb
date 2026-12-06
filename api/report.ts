import { neon } from '@neondatabase/serverless';
import { parseReport } from '../src/core/weekly.js';

/**
 * Receives one weekly report from an installed copy of QuietWeb.
 * Stores only the counts in the report. The IP address and other request details are not saved.
 */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' };
const reply = (body: string | null, status: number) => new Response(body, { status, headers: CORS });

export function OPTIONS(): Response {
  return reply(null, 204);
}

export async function POST(request: Request): Promise<Response> {
  const text = await request.text();
  if (text.length > 4096) return reply('Too large', 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return reply('Bad JSON', 400);
  }
  const r = parseReport(raw);
  if (!r) return reply('Invalid report', 400);
  const url = process.env.DATABASE_URL;
  if (!url) return reply('Not configured', 503);
  const sql = neon(url);
  await sql`
    INSERT INTO weekly_reports (install_id, week, blocked, sites, pages, top_companies, version)
    VALUES (${r.id}, ${r.week}, ${r.blocked}, ${r.sites}, ${r.pages}, ${JSON.stringify(r.top)}::jsonb, ${r.version})
    ON CONFLICT (install_id, week) DO UPDATE SET
      blocked = EXCLUDED.blocked, sites = EXCLUDED.sites, pages = EXCLUDED.pages,
      top_companies = EXCLUDED.top_companies, version = EXCLUDED.version, received_at = now()`;
  return reply(null, 204);
}
