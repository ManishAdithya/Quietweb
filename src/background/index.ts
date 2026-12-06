import { loadSettings } from '../storage/settings';
import { applyRules, withExpiredPausesRemoved } from './blocking';
import { mutateSettings, refreshAllBadges, registerMessageHandler, runRetention, updateBadge } from './commands';
import { loadDatasetOverride } from './dataset';
import { attachWebRequestListeners, registerNetworkListeners } from './network';
import { syncContentScripts } from './scripts';
import { store } from './store';
import { sendWeeklyReport } from './weekly';
import { broadcast, registerUiPorts } from './ui';

/**
 * QuietWeb background service worker (Manifest V3).
 * All listeners are attached synchronously during the first turn of the event loop so the
 * browser can wake the worker for them; state is hydrated asynchronously afterwards and
 * events arriving in the meantime are buffered by the store.
 */

registerNetworkListeners();
registerUiPorts();
registerMessageHandler();
store.subscribe(updateBadge);

chrome.alarms.onAlarm.addListener((alarm) => {
  void store.whenReady().then(async () => {
    if (alarm.name === 'flush') await store.flush();
    if (alarm.name === 'retention') await runRetention();
    if (alarm.name === 'weekly-report') await sendWeeklyReport(store.settings.sharing.weeklyCounts);
    if (alarm.name === 'pause-expiry') {
      const next = withExpiredPausesRemoved(store.settings);
      if (next) await mutateSettings(() => next);
    }
  });
});

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    void chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#/welcome') });
  }
  void store.whenReady().then(() => syncContentScripts(store.settings));
});

chrome.permissions.onAdded.addListener(() => {
  // webRequest listeners attached before access was granted never fire until re-attached
  attachWebRequestListeners();
  void store.whenReady().then(() => syncContentScripts(store.settings));
  broadcast({ t: 'permissions' });
});
chrome.permissions.onRemoved.addListener(() => broadcast({ t: 'permissions' }));

// Flush pending writes when the worker is about to be suspended.
self.addEventListener('beforeunload' as never, () => void store.flush());

async function init(): Promise<void> {
  const { settings, recovered } = await loadSettings();
  store.settings = settings;
  store.settingsRecovered = recovered;
  await loadDatasetOverride();
  await store.hydrate();
  const cleaned = withExpiredPausesRemoved(store.settings);
  if (cleaned) await mutateSettings(() => cleaned);
  else await applyRules(store.settings);
  await syncContentScripts(store.settings);
  await chrome.alarms.create('flush', { periodInMinutes: 1 });
  await chrome.alarms.create('retention', { periodInMinutes: 60, delayInMinutes: 1 });
  // daily; created once so frequent worker restarts don't keep pushing it back
  if (!(await chrome.alarms.get('weekly-report'))) await chrome.alarms.create('weekly-report', { periodInMinutes: 24 * 60, delayInMinutes: 5 });
  await chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false }).catch(() => undefined);
  refreshAllBadges();
}

init().catch((e) => console.error('[quietweb] init failed', e));
