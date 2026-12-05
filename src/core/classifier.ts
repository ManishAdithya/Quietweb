import bundled from '../generated/trackers.json';
import { normalizeHost } from './domain';
import { TRACKER_CATEGORIES, type Category, type Classification, type DatasetMeta } from './types';
import { LruCache } from './util';

/**
 * Compact dataset format produced by scripts/build-dataset.mjs.
 *   entities: [name, url, synthetic(0|1)]
 *   domains:  { domain: [entityIndex, primaryCategory, tags?] }
 *   services: [name, category, synthetic(0|1)]
 *   serviceDomains: { domain: serviceIndex }
 */
export interface CompiledDataset {
  meta: DatasetMeta;
  entities: [string, string, number][];
  domains: Record<string, [number, string] | [number, string, string[]]>;
  services: [string, string, number][];
  serviceDomains: Record<string, number>;
}

const VALID_CATEGORIES = new Set<Category>([
  'advertising',
  'analytics',
  'social',
  'fingerprinting',
  'cryptomining',
  'cdn',
  'payment',
  'auth',
  'api',
  'content',
]);
const TRACKER_SET = new Set<string>(TRACKER_CATEGORIES);

/** Validates a dataset object (e.g. a downloaded update) before it is trusted. Throws on any problem. */
export function validateDataset(input: unknown): CompiledDataset {
  const d = input as CompiledDataset;
  if (!d || typeof d !== 'object') throw new Error('Dataset is not an object');
  if (!d.meta || d.meta.schema !== 1 || typeof d.meta.version !== 'string') throw new Error('Unsupported dataset schema');
  if (!Array.isArray(d.entities) || d.entities.length < 100) throw new Error('Dataset has too few entities');
  if (!d.domains || typeof d.domains !== 'object') throw new Error('Dataset has no domain table');
  const keys = Object.keys(d.domains);
  if (keys.length < 500 || keys.length > 500_000) throw new Error('Implausible domain count');
  for (const k of keys) {
    const v = d.domains[k];
    if (!normalizeHost(k) || !Array.isArray(v) || typeof v[0] !== 'number' || !d.entities[v[0]])
      throw new Error(`Invalid domain entry ${k.slice(0, 60)}`);
    if (!VALID_CATEGORIES.has(v[1] as Category)) throw new Error(`Invalid category for ${k.slice(0, 60)}`);
  }
  for (const e of d.entities) {
    if (!Array.isArray(e) || typeof e[0] !== 'string' || e[0].length > 200) throw new Error('Invalid entity');
  }
  if (!Array.isArray(d.services) || typeof d.serviceDomains !== 'object') throw new Error('Invalid service table');
  return d;
}

export class Classifier {
  private cache = new LruCache<string, Classification>(4000);
  constructor(private dataset: CompiledDataset) {}

  get meta(): DatasetMeta {
    return this.dataset.meta;
  }

  replaceDataset(next: CompiledDataset): void {
    this.dataset = next;
    this.cache.clear();
  }

  /**
   * Longest-suffix match across the tracker table and the service catalogue.
   * A more specific match wins (accounts.google.com -> auth beats google.com -> content).
   * Hosts with no evidence stay "unknown".
   */
  classify(hostInput: string): Classification {
    const host = normalizeHost(hostInput);
    if (!host) return { category: 'unknown', tracker: false, source: 'none', tags: [], synthetic: false };
    const hit = this.cache.get(host);
    if (hit) return hit;

    let result: Classification = { category: 'unknown', tracker: false, source: 'none', tags: [], synthetic: false };
    let candidate = host;
    while (candidate) {
      const svc = this.dataset.serviceDomains[candidate];
      if (svc !== undefined) {
        const s = this.dataset.services[svc];
        if (s) {
          result = {
            category: s[1] as Category,
            tracker: false,
            entity: s[0],
            matchedDomain: candidate,
            source: s[2] ? 'lab' : 'services',
            tags: [],
            synthetic: s[2] === 1,
          };
          break;
        }
      }
      const entry = this.dataset.domains[candidate];
      if (entry) {
        const ent = this.dataset.entities[entry[0]];
        const cat = entry[1] as Category;
        result = {
          category: cat,
          tracker: TRACKER_SET.has(cat),
          entity: ent?.[0],
          entityUrl: ent?.[1],
          matchedDomain: candidate,
          source: ent?.[2] ? 'lab' : 'disconnect',
          tags: ((entry[2] as string[] | undefined) ?? []) as Category[],
          synthetic: ent?.[2] === 1,
        };
        break;
      }
      const dot = candidate.indexOf('.');
      if (dot < 0) break;
      candidate = candidate.slice(dot + 1);
      if (!candidate.includes('.') && candidate !== 'localhost') break; // never match a bare TLD
    }
    this.cache.set(host, result);
    return result;
  }

  /** All dataset domains belonging to an entity (for the trackers view). */
  domainsOfEntity(entity: string): string[] {
    const idx = this.dataset.entities.findIndex((e) => e[0] === entity);
    if (idx < 0) return [];
    return Object.entries(this.dataset.domains)
      .filter(([, v]) => v[0] === idx)
      .map(([k]) => k)
      .slice(0, 200);
  }

  isKnownTrackerDomain(domain: string): boolean {
    return this.classify(domain).tracker;
  }
}

export const bundledDataset = bundled as unknown as CompiledDataset;

let shared: Classifier | null = null;
export function getClassifier(): Classifier {
  if (!shared) shared = new Classifier(bundledDataset);
  return shared;
}
