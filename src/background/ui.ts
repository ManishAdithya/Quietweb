import { getClassifier } from '../core/classifier';
import { checkRestricted } from '../core/domain';
import { PortMessageSchema, UI_PORT } from '../core/messages';
import { createSession, summarize } from '../core/session';
import { analyzeFingerprinting } from '../core/fingerprint';
import { computeScore } from '../core/score';
import type { TabSession } from '../core/types';
import { hasHostAccess } from './scripts';
import { store } from './store';

/**
 * Live updates to extension pages over long-lived ports. Updates are throttled per
 * port (popup: summaries, dashboard/side panel: full sessions) so a page making
 * hundreds of requests per second cannot flood the UI.
 */

interface Sub {
  port: chrome.runtime.Port;
  tabId: number | null;
  mode: 'summary' | 'full';
  timer: ReturnType<typeof setTimeout> | null;
  last: number;
}

const subs = new Set<Sub>();
const INTERVAL = { summary: 300, full: 500 };
let tabsTimer: ReturnType<typeof setTimeout> | null = null;

/** Session for a tab, or a non-persisted placeholder explaining why there is none. */
export async function sessionOrPlaceholder(tabId: number): Promise<TabSession> {
  const s = store.sessions.get(tabId);
  if (s) return s;
  let url = '';
  try {
    url = (await chrome.tabs.get(tabId)).url ?? '';
  } catch {
    /* tab gone */
  }
  const r = checkRestricted(url, await chrome.extension.isAllowedFileSchemeAccess().catch(() => false));
  const ph = createSession(tabId, url || 'about:blank', getClassifier(), Date.now(), 'idle');
  ph.requests = [];
  if (r.restricted) {
    ph.status = 'restricted';
    ph.restrictedReason = r.reason;
  } else if (!(await hasHostAccess(url))) {
    ph.status = 'no_permission';
  } else {
    ph.status = 'idle';
  }
  return ph;
}

async function send(sub: Sub): Promise<void> {
  sub.timer = null;
  sub.last = Date.now();
  if (sub.tabId === null) return;
  const s = await sessionOrPlaceholder(sub.tabId);
  try {
    if (sub.mode === 'summary') {
      const classifier = getClassifier();
      const fa = analyzeFingerprinting(s, classifier);
      sub.port.postMessage({
        t: 'summary',
        tabId: sub.tabId,
        summary: {
          ...summarize(s),
          score: computeScore({ session: s, classifier }),
          fp: { patterns: fa.patternsCount, confirmed: fa.confirmedCount, observed: fa.observedApis.length },
        },
        session: s.status === 'monitoring' ? undefined : s,
      });
    }
    else sub.port.postMessage({ t: 'session', tabId: sub.tabId, session: s });
  } catch {
    subs.delete(sub);
  }
}

function schedule(sub: Sub): void {
  if (sub.timer) return;
  const wait = Math.max(0, INTERVAL[sub.mode] - (Date.now() - sub.last));
  sub.timer = setTimeout(() => void send(sub), wait);
}

export function broadcast(payload: unknown): void {
  for (const sub of subs) {
    try {
      sub.port.postMessage(payload);
    } catch {
      subs.delete(sub);
    }
  }
}

export function registerUiPorts(): void {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== UI_PORT) return;
    // Only QuietWeb's own pages may subscribe.
    const origin = port.sender?.origin ?? (port.sender?.url ? new URL(port.sender.url).origin : '');
    if (port.sender?.id !== chrome.runtime.id || origin !== new URL(chrome.runtime.getURL('')).origin) {
      store.stats.rejectedMessages++;
      port.disconnect();
      return;
    }
    const sub: Sub = { port, tabId: null, mode: 'summary', timer: null, last: 0 };
    subs.add(sub);
    port.onMessage.addListener((msg) => {
      const parsed = PortMessageSchema.safeParse(msg);
      if (!parsed.success) {
        store.stats.rejectedMessages++;
        return;
      }
      sub.tabId = parsed.data.tabId;
      sub.mode = parsed.data.mode;
      void store.whenReady().then(() => send(sub));
    });
    port.onDisconnect.addListener(() => {
      if (sub.timer) clearTimeout(sub.timer);
      subs.delete(sub);
    });
  });

  store.subscribe((tabId) => {
    for (const sub of subs) if (sub.tabId === tabId) schedule(sub);
    if (!tabsTimer)
      tabsTimer = setTimeout(() => {
        tabsTimer = null;
        broadcast({ t: 'tabs' });
      }, 1500);
  });
}
