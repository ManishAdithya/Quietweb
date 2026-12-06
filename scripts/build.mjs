#!/usr/bin/env node
/**
 * Builds the extension into dist/:
 *   1. dataset + icons (if missing)
 *   2. Vite: popup.html, sidepanel.html, dashboard.html (React + Tailwind)
 *   3. esbuild: background.js (ESM service worker), content/bridge.js + content/instrument.js (IIFE)
 *   4. manifest.json (version from package.json)
 * Flags: --watch, --e2e (adds required host permissions so automated tests need no prompt)
 */
import { build as viteBuild } from 'vite';
import * as esbuild from 'esbuild';
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const p = (...s) => resolve(root, ...s);
const args = new Set(process.argv.slice(2));
const watch = args.has('--watch');
const e2e = args.has('--e2e');
const outDir = p(e2e ? 'dist-e2e' : 'dist');
const pkg = JSON.parse(readFileSync(p('package.json'), 'utf8'));

if (!existsSync(p('src/generated/trackers.json'))) execFileSync(process.execPath, [p('scripts/build-dataset.mjs')], { stdio: 'inherit' });
if (!existsSync(p('public/icons/icon-128.png'))) execFileSync(process.execPath, [p('scripts/gen-icons.mjs')], { stdio: 'inherit' });

if (!watch) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const CATEGORIES = ['advertising', 'analytics', 'social', 'fingerprinting', 'cryptomining'];
const DEFAULT_ON = { advertising: true, analytics: true, social: false, fingerprinting: true, cryptomining: true };

function manifest() {
  const m = {
    manifest_version: 3,
    name: 'QuietWeb — Privacy Intelligence',
    short_name: 'QuietWeb',
    version: pkg.version,
    description: 'See what the web sees. Local-first tracker, fingerprinting and cookie intelligence with explainable privacy scores and tracker blocking.',
    minimum_chrome_version: '121',
    icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
    action: { default_popup: 'popup.html', default_title: 'QuietWeb', default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' } },
    background: { service_worker: 'background.js', type: 'module' },
    side_panel: { default_path: 'sidepanel.html' },
    options_page: 'dashboard.html',
    permissions: ['storage', 'webRequest', 'webNavigation', 'declarativeNetRequest', 'cookies', 'scripting', 'alarms', 'sidePanel'],
    optional_host_permissions: ['<all_urls>'],
    // Split mode: if the user allows QuietWeb in Incognito, that instance runs in the off-the-record
    // profile, so its IndexedDB observations are memory-only and discarded with the session.
    incognito: 'split',
    declarative_net_request: {
      rule_resources: CATEGORIES.map((c) => ({ id: `quietweb_${c}`, enabled: DEFAULT_ON[c], path: `rules/${c}.json` })),
    },
    content_security_policy: {
      extension_pages:
        "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://raw.githubusercontent.com https://quietweb.vercel.app",
    },
  };
  if (e2e) {
    m.host_permissions = ['<all_urls>'];
    delete m.optional_host_permissions;
    m.name += ' (E2E)';
  }
  return m;
}

const esbuildCommon = {
  bundle: true,
  target: 'chrome121',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
};
const esbuildTargets = [
  { ...esbuildCommon, entryPoints: [p('src/background/index.ts')], outfile: resolve(outDir, 'background.js'), format: 'esm' },
  { ...esbuildCommon, entryPoints: [p('src/content/bridge.ts')], outfile: resolve(outDir, 'content/bridge.js'), format: 'iife' },
  { ...esbuildCommon, entryPoints: [p('src/content/instrument.ts')], outfile: resolve(outDir, 'content/instrument.js'), format: 'iife' },
];

const viteConfig = {
  configFile: p('vite.config.ts'),
  build: { outDir, emptyOutDir: false, watch: watch ? {} : null },
  logLevel: 'warn',
};

writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(manifest(), null, 2));

if (watch) {
  for (const t of esbuildTargets) await (await esbuild.context(t)).watch();
  await viteBuild(viteConfig);
  console.log(`Watching… load ${outDir} as an unpacked extension.`);
} else {
  await viteBuild(viteConfig);
  await Promise.all(esbuildTargets.map((t) => esbuild.build(t)));
  writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(manifest(), null, 2));
  console.log(`Built QuietWeb ${pkg.version} -> ${outDir}`);
}
