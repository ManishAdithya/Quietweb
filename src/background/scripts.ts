import type { Settings } from '../core/types';

/**
 * Content scripts are registered dynamically so that host access can stay optional:
 * Chrome only injects them where the user has granted QuietWeb site access.
 */

const BRIDGE_ID = 'quietweb-bridge';
const INSTRUMENT_ID = 'quietweb-instrument';

export interface ScriptStatus {
  bridge: boolean;
  instrument: boolean;
  error?: string;
}
export let scriptStatus: ScriptStatus = { bridge: false, instrument: false };

let chain: Promise<void> = Promise.resolve();

export function syncContentScripts(settings: Settings): Promise<void> {
  chain = chain.then(() => doSync(settings)).catch((e) => {
    scriptStatus = { ...scriptStatus, error: String(e?.message ?? e) };
  });
  return chain;
}

async function doSync(settings: Settings): Promise<void> {
  const registered = await chrome.scripting.getRegisteredContentScripts();
  const ids = new Set(registered.map((r) => r.id));
  const wantInstrument = settings.monitoring.instrumentFingerprinting;
  const toAdd: chrome.scripting.RegisteredContentScript[] = [];
  if (!ids.has(BRIDGE_ID))
    toAdd.push({
      id: BRIDGE_ID,
      js: ['content/bridge.js'],
      matches: ['<all_urls>'],
      runAt: 'document_start',
      allFrames: true,
      matchOriginAsFallback: true,
      persistAcrossSessions: true,
      world: 'ISOLATED',
    } as chrome.scripting.RegisteredContentScript);
  if (wantInstrument && !ids.has(INSTRUMENT_ID))
    toAdd.push({
      id: INSTRUMENT_ID,
      js: ['content/instrument.js'],
      matches: ['<all_urls>'],
      runAt: 'document_start',
      allFrames: true,
      matchOriginAsFallback: true,
      persistAcrossSessions: true,
      world: 'MAIN',
    } as chrome.scripting.RegisteredContentScript);
  if (!wantInstrument && ids.has(INSTRUMENT_ID)) await chrome.scripting.unregisterContentScripts({ ids: [INSTRUMENT_ID] });
  if (toAdd.length) await chrome.scripting.registerContentScripts(toAdd);
  scriptStatus = { bridge: true, instrument: wantInstrument };
}

export async function hasHostAccess(url?: string): Promise<boolean> {
  try {
    if (url) {
      const u = new URL(url);
      return await chrome.permissions.contains({ origins: [`${u.protocol}//${u.host}/*`] });
    }
    return await chrome.permissions.contains({ origins: ['<all_urls>'] });
  } catch {
    return false;
  }
}
