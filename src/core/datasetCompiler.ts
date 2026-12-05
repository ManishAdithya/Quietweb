/**
 * Dataset compiler shared by the build script (scripts/build-dataset.mjs, run with Node's
 * built-in type stripping) and the in-extension updater. Pure and deterministic.
 * Uses only erasable TypeScript syntax so Node can execute it directly.
 */

export interface DisconnectServices {
  categories: Record<string, Record<string, Record<string, unknown>>[]>;
}
export interface ServiceCatalogue {
  version: string;
  services: { name: string; category: string; domains: string[] }[];
}
export interface LabCatalogue {
  entities: { name: string; url: string; category: string; domains: string[] }[];
  services: { name: string; category: string; domains: string[] }[];
}
export interface SourceMeta {
  source: string;
  url: string;
  commit: string;
  commitDate: string;
  license: string;
  licenseUrl: string;
  attribution: string;
}

export const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Disconnect category -> QuietWeb category, in priority order for the primary category. */
export const CATEGORY_PRIORITY: [string, string][] = [
  ['Cryptomining', 'cryptomining'],
  ['FingerprintingInvasive', 'fingerprinting'],
  ['Advertising', 'advertising'],
  ['Analytics', 'analytics'],
  ['Social', 'social'],
  ['FingerprintingGeneral', 'fingerprinting'],
  ['Content', 'content'],
  ['Anti-fraud', 'api'],
  ['ConsentManagers', 'api'],
];

/** Disconnect categories feeding each blocking ruleset. FingerprintingGeneral is a tag only (it lists first-party properties). */
export const BLOCKABLE: Record<string, string[]> = {
  advertising: ['Advertising'],
  analytics: ['Analytics'],
  social: ['Social'],
  fingerprinting: ['FingerprintingInvasive'],
  cryptomining: ['Cryptomining'],
};

export const SUBRESOURCE_TYPES = [
  'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest',
  'ping', 'csp_report', 'media', 'websocket', 'webtransport', 'webbundle', 'other',
];

interface EntityAcc {
  url: string;
  domains: Set<string>;
  cats: Map<string, Set<string>>;
  synthetic?: boolean;
}

export interface CompileResult {
  dataset: {
    meta: Record<string, unknown> & { version: string; domainCount: number; entityCount: number; serviceCount: number };
    entities: [string, string, number][];
    domains: Record<string, [number, string] | [number, string, string[]]>;
    services: [string, string, number][];
    serviceDomains: Record<string, number>;
  };
  rulesets: Record<string, unknown[]>;
  skipped: number;
}

export function compileDataset(raw: DisconnectServices, meta: SourceMeta, services: ServiceCatalogue, lab: LabCatalogue): CompileResult {
  if (!raw || typeof raw !== 'object' || !raw.categories || typeof raw.categories !== 'object') throw new Error('Unexpected dataset shape');
  const entities = new Map<string, EntityAcc>();
  let skipped = 0;
  for (const [dcat, list] of Object.entries(raw.categories)) {
    if (dcat === 'Email' || dcat === 'EmailAggressive') continue;
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      for (const [name, sites] of Object.entries(item)) {
        if (typeof name !== 'string' || name.length > 200 || !sites || typeof sites !== 'object') continue;
        for (const [url, domains] of Object.entries(sites)) {
          if (!Array.isArray(domains)) continue;
          let e = entities.get(name);
          if (!e) {
            e = { url: String(url).slice(0, 300), domains: new Set(), cats: new Map() };
            entities.set(name, e);
          }
          for (const d0 of domains) {
            const d = String(d0).trim().toLowerCase();
            if (!DOMAIN_RE.test(d)) {
              skipped++;
              continue;
            }
            e.domains.add(d);
            let set = e.cats.get(dcat);
            if (!set) {
              set = new Set();
              e.cats.set(dcat, set);
            }
            set.add(d);
          }
        }
      }
    }
  }
  for (const le of lab.entities) {
    const catName = BLOCKABLE[le.category]?.[0];
    if (!catName) throw new Error(`Bad lab category ${le.category}`);
    entities.set(le.name, { url: le.url, domains: new Set(le.domains), cats: new Map([[catName, new Set(le.domains)]]), synthetic: true });
  }

  const entityNames = [...entities.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const entityIndex = new Map(entityNames.map((n, i) => [n, i]));
  const rank = (c: string) => CATEGORY_PRIORITY.findIndex(([, pc]) => pc === c);

  const domainTable: CompileResult['dataset']['domains'] = {};
  for (const name of entityNames) {
    const e = entities.get(name)!;
    for (const d of [...e.domains].sort()) {
      const tags = new Set<string>();
      let primary: string | null = null;
      for (const [dcat, pcat] of CATEGORY_PRIORITY) {
        if (e.cats.get(dcat)?.has(d)) {
          tags.add(pcat);
          if (!primary) primary = pcat;
        }
      }
      if (!primary) continue;
      tags.delete(primary);
      const prev = domainTable[d];
      if (prev && rank(prev[1]) <= rank(primary)) continue;
      domainTable[d] = tags.size ? [entityIndex.get(name)!, primary, [...tags].sort()] : [entityIndex.get(name)!, primary];
    }
  }

  const serviceList = [...services.services, ...lab.services];
  const serviceTable: Record<string, number> = {};
  serviceList.forEach((s, i) => {
    for (const d of s.domains) {
      if (!DOMAIN_RE.test(d)) throw new Error(`Invalid service domain ${d}`);
      serviceTable[d] = i;
    }
  });
  const essentialDomains = Object.keys(serviceTable);

  const rulesets: Record<string, unknown[]> = {};
  for (const [pcat, dcats] of Object.entries(BLOCKABLE)) {
    const rules: unknown[] = [];
    let id = 1;
    for (const name of entityNames) {
      const e = entities.get(name)!;
      const req = new Set<string>();
      for (const dc of dcats) for (const d of e.cats.get(dc) ?? []) req.add(d);
      const blockList = [...req].filter((d) => domainTable[d]?.[1] === pcat).sort();
      if (!blockList.length) continue;
      const excludedReq = essentialDomains.filter((ed) => blockList.some((b) => ed === b || ed.endsWith('.' + b))).sort();
      const condition: Record<string, unknown> = {
        requestDomains: blockList,
        excludedInitiatorDomains: [...e.domains].sort(),
        domainType: 'thirdParty',
        resourceTypes: SUBRESOURCE_TYPES,
      };
      if (excludedReq.length) condition.excludedRequestDomains = excludedReq;
      rules.push({ id: id++, priority: 1, action: { type: 'block' }, condition });
    }
    rulesets[pcat] = rules;
  }

  return {
    dataset: {
      meta: {
        schema: 1,
        version: `disconnect-${meta.commitDate.slice(0, 10)}-${meta.commit.slice(0, 7)}+services-${services.version}`,
        source: meta.source,
        sourceUrl: meta.url,
        sourceCommit: meta.commit,
        sourceDate: meta.commitDate,
        license: meta.license,
        licenseUrl: meta.licenseUrl,
        attribution: meta.attribution,
        entityCount: entityNames.length,
        domainCount: Object.keys(domainTable).length,
        serviceCount: serviceList.length,
      },
      entities: entityNames.map((n) => [n, entities.get(n)!.url, entities.get(n)!.synthetic ? 1 : 0]),
      domains: domainTable,
      services: serviceList.map((s) => [s.name, s.category, s.name.includes('(synthetic)') ? 1 : 0]),
      serviceDomains: serviceTable,
    },
    rulesets,
    skipped,
  };
}
