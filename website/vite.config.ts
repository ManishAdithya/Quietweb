import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * `virtual:tracker-sample` — a small, deterministic sample of REAL tracker domains and the
 * dataset's true totals, taken from the compiled dataset at build time. The landing page
 * never ships the full 230 KB table and never hard-codes numbers.
 */
function trackerSample(): Plugin {
  const ID = 'virtual:tracker-sample';
  return {
    name: 'quietweb-tracker-sample',
    resolveId: (id) => (id === ID ? '\0' + ID : null),
    load(id) {
      if (id !== '\0' + ID) return null;
      const file = resolve(import.meta.dirname, '../src/generated/trackers.json');
      this.addWatchFile(file);
      const ds = JSON.parse(readFileSync(file, 'utf8')) as {
        meta: { domainCount: number; entityCount: number; version: string };
        entities: [string, string, number][];
        domains: Record<string, [number, string, ...unknown[]]>;
      };
      const wanted = new Set(['advertising', 'analytics', 'fingerprinting', 'social']);
      const picked: [string, string][] = [];
      const orgs = new Set<string>();
      let i = 0;
      for (const [domain, [ent, cat]] of Object.entries(ds.domains)) {
        const e = ds.entities[ent];
        if (!wanted.has(cat) || !e || e[2] === 1 || domain.length > 26) continue;
        if (i++ % 7 !== 0) continue; // deterministic spread across the alphabet
        picked.push([domain, cat]);
        orgs.add(e[0]);
        if (picked.length >= 420) break;
      }
      const data = {
        domains: picked,
        sampleOrgs: orgs.size,
        domainCount: ds.meta.domainCount,
        entityCount: ds.meta.entityCount,
        version: ds.meta.version,
      };
      return `export default ${JSON.stringify(data)};`;
    },
  };
}

// QuietWeb landing website (static, no cookies, no analytics). The /api folder at the repo root receives weekly counts.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  publicDir: resolve(import.meta.dirname, 'public'),
  plugins: [trackerSample()],
  build: {
    outDir: resolve(import.meta.dirname, '../dist-site'),
    emptyOutDir: true,
    target: 'es2022',
  },
  server: { port: 5180 },
  preview: { port: 5181 },
});
