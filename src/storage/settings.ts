import { parseSettings } from '../core/messages';
import { DEFAULT_SETTINGS } from '../core/rules';
import type { Settings } from '../core/types';

/** Settings live in chrome.storage.local (small, synchronously cached, observable from all contexts). */
const KEY = 'settings';

export async function loadSettings(): Promise<{ settings: Settings; recovered: boolean }> {
  try {
    const raw = (await chrome.storage.local.get(KEY))[KEY];
    if (raw === undefined) return { settings: structuredClone(DEFAULT_SETTINGS), recovered: false };
    const r = parseSettings(raw);
    if (r.recovered) await chrome.storage.local.set({ [KEY]: r.settings });
    return r;
  } catch {
    return { settings: structuredClone(DEFAULT_SETTINGS), recovered: true };
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  await chrome.storage.local.set({ [KEY]: s });
}

export function onSettingsChanged(cb: (s: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && changes[KEY]) cb(parseSettings(changes[KEY].newValue).settings);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
