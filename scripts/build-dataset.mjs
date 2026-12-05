#!/usr/bin/env node
/**
 * Compiles the vendored Disconnect tracker list + QuietWeb's curated service catalogue +
 * synthetic lab classifications into:
 *   - src/generated/trackers.json   compact lookup table bundled with the extension
 *   - public/rules/<category>.json  Declarative Net Request static rulesets
 *
 * Uses the same compiler as the in-extension updater (src/core/datasetCompiler.ts),
 * executed through Node's built-in TypeScript type stripping (Node >= 22.18 / 23.6).
 *
 *   node scripts/build-dataset.mjs            # offline, from data/vendor
 *   node scripts/build-dataset.mjs --fetch    # refresh data/vendor from GitHub first
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileDataset } from '../src/core/datasetCompiler.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const p = (...s) => resolve(root, ...s);
const readJson = (f) => JSON.parse(readFileSync(p(f), 'utf8'));

const SOURCE_URL = 'https://raw.githubusercontent.com/disconnectme/disconnect-tracking-protection/master/services.json';
const COMMITS_URL = 'https://api.github.com/repos/disconnectme/disconnect-tracking-protection/commits?path=services.json&per_page=1';

async function fetchVendor() {
  console.log('Fetching', SOURCE_URL);
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 20_000_000) throw new Error('Refusing suspiciously large dataset');
  const json = JSON.parse(text);
  if (!json.categories?.Advertising) throw new Error('Unexpected dataset shape');
  writeFileSync(p('data/vendor/disconnect-services.json'), text);
  const meta = readJson('data/vendor/disconnect-meta.json');
  try {
    const c = await (await fetch(COMMITS_URL, { headers: { 'User-Agent': 'quietweb-dataset-builder' } })).json();
    meta.commit = c[0].sha;
    meta.commitDate = c[0].commit.committer.date;
  } catch (e) {
    console.warn('Could not read commit metadata, keeping previous:', e.message);
  }
  writeFileSync(p('data/vendor/disconnect-meta.json'), JSON.stringify(meta, null, 2) + '\n');
}

if (process.argv.includes('--fetch')) await fetchVendor();

const result = compileDataset(
  readJson('data/vendor/disconnect-services.json'),
  readJson('data/vendor/disconnect-meta.json'),
  readJson('data/services.json'),
  readJson('data/lab-trackers.json'),
);
mkdirSync(p('src/generated'), { recursive: true });
mkdirSync(p('public/rules'), { recursive: true });
writeFileSync(p('src/generated/trackers.json'), JSON.stringify(result.dataset));
const summary = {};
for (const [cat, rules] of Object.entries(result.rulesets)) {
  writeFileSync(p(`public/rules/${cat}.json`), JSON.stringify(rules));
  summary[cat] = rules.length;
}
writeFileSync(p('src/generated/rulesets.json'), JSON.stringify(summary, null, 2) + '\n');
const m = result.dataset.meta;
console.log(`Dataset ${m.version}: entities=${m.entityCount} domains=${m.domainCount} services=${m.serviceCount} skipped=${result.skipped}`);
console.log('Rulesets', summary);
