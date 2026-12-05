import services from '../../data/services.json';
import lab from '../../data/lab-trackers.json';
import { bundledDataset, getClassifier, validateDataset, type CompiledDataset } from '../core/classifier';
import { compileDataset, type DisconnectServices } from '../core/datasetCompiler';
import { kvDelete, kvGet, kvSet } from '../storage/db';

/**
 * Safe, opt-in dataset updates.
 *  - Off by default; the bundled dataset always works offline.
 *  - Download is size-capped, parsed as data only (never executed), compiled with the
 *    same deterministic compiler as the build, validated, and plausibility-checked against
 *    the bundled dataset before an atomic swap.
 *  - Any failure keeps the current dataset. "Reset" returns to the bundled one.
 *  - Static blocking rulesets cannot change at runtime (MV3); updates affect classification.
 */

const SOURCE = 'https://raw.githubusercontent.com/disconnectme/disconnect-tracking-protection/master/services.json';
const MAX_BYTES = 8 * 1024 * 1024;
const KEY = 'dataset-override';

export interface DatasetStatus {
  active: 'bundled' | 'updated';
  version: string;
  lastCheck?: number;
  lastError?: string;
}
export let datasetStatus: DatasetStatus = { active: 'bundled', version: bundledDataset.meta.version };

export async function loadDatasetOverride(): Promise<void> {
  try {
    const stored = await kvGet<CompiledDataset>(KEY);
    if (!stored) return;
    const d = validateDataset(stored);
    getClassifier().replaceDataset(d);
    datasetStatus = { active: 'updated', version: d.meta.version };
  } catch (e) {
    datasetStatus = { active: 'bundled', version: bundledDataset.meta.version, lastError: `Stored dataset rejected: ${String(e)}` };
    await kvDelete(KEY).catch(() => undefined);
  }
}

export async function checkForUpdate(): Promise<DatasetStatus> {
  const now = Date.now();
  try {
    const granted = await chrome.permissions.contains({ origins: ['https://raw.githubusercontent.com/*'] });
    if (!granted) throw new Error('Permission to reach raw.githubusercontent.com was not granted.');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    const res = await fetch(SOURCE, { signal: ctrl.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > MAX_BYTES) throw new Error('Downloaded dataset is unexpectedly large.');
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error('Downloaded dataset is unexpectedly large.');
    const raw = JSON.parse(text) as DisconnectServices;
    const day = new Date(now).toISOString();
    const compiled = compileDataset(
      raw,
      {
        source: bundledDataset.meta.source,
        url: bundledDataset.meta.sourceUrl,
        commit: 'live0000000',
        commitDate: day,
        license: bundledDataset.meta.license,
        licenseUrl: bundledDataset.meta.licenseUrl,
        attribution: bundledDataset.meta.attribution,
      },
      services,
      lab,
    ).dataset as unknown as CompiledDataset;
    const d = validateDataset(compiled);
    const ratio = d.meta.domainCount / bundledDataset.meta.domainCount;
    if (ratio < 0.5 || ratio > 3) throw new Error(`Implausible change in tracker count (${d.meta.domainCount} vs ${bundledDataset.meta.domainCount} bundled); update rejected.`);
    await kvSet(KEY, d);
    getClassifier().replaceDataset(d);
    datasetStatus = { active: 'updated', version: d.meta.version, lastCheck: now };
  } catch (e) {
    datasetStatus = { ...datasetStatus, lastCheck: now, lastError: e instanceof Error ? e.message : String(e) };
  }
  return datasetStatus;
}

export async function resetDataset(): Promise<DatasetStatus> {
  await kvDelete(KEY).catch(() => undefined);
  getClassifier().replaceDataset(bundledDataset);
  datasetStatus = { active: 'bundled', version: bundledDataset.meta.version };
  return datasetStatus;
}
