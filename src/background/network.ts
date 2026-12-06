import { getClassifier } from '../core/classifier';
import { checkRestricted, safeUrl } from '../core/domain';
import { makeMatcher } from '../core/rules';
import { recordCompleted, recordError, recordMainFrameRedirect, recordRedirect, recordRequestStart, recordSpaNavigation } from '../core/session';
import { store } from './store';

/**
 * Network monitoring. Listeners are registered synchronously at worker start-up (MV3
 * requirement) and buffer into the store until persisted state is hydrated.
 * No request bodies, headers or query strings are ever read.
 */

const matcher = makeMatcher(() => store.settings);
const FILTER: chrome.webRequest.RequestFilter = { urls: ['<all_urls>'] };
const seenStage = new Map<string, number>(); // dedupe duplicate events: requestId+stage -> ts
const SEEN_MAX = 4000;

function dedupe(key: string): boolean {
  if (seenStage.has(key)) {
    store.stats.duplicateEvents++;
    return true;
  }
  seenStage.set(key, Date.now());
  if (seenStage.size > SEEN_MAX) {
    const it = seenStage.keys();
    for (let i = 0; i < SEEN_MAX / 4; i++) seenStage.delete(it.next().value as string);
  }
  return false;
}

type Lifecycle = {
  documentLifecycle?: string;
  frameType?: string;
  documentUrl?: string;
};

function ensureSession(tabId: number, d: { frameId: number; initiator?: string; timeStamp: number } & Lifecycle) {
  let s = store.sessions.get(tabId);
  if (!s) {
    // Observation started mid-page (extension installed/updated, or state lost): start a
    // session from the best available page URL and mark it as a late start.
    const pageUrl = d.frameId === 0 ? d.documentUrl : d.initiator;
    if (!pageUrl || !safeUrl(pageUrl)) return null;
    s = store.startSession(tabId, pageUrl, d.timeStamp, 'restore');
  }
  return s;
}

const onBeforeRequest = (d: chrome.webRequest.OnBeforeRequestDetails): undefined => {
  store.run(() => {
    const det = d as typeof d & Lifecycle;
    if (d.tabId < 0) {
      store.stats.unattributedRequests++;
      return;
    }
    if (det.documentLifecycle === 'prerender') {
      store.stats.prerenderIgnored++;
      return;
    }
    if (dedupe(`${d.requestId}:b:${d.url.length}:${d.url.slice(0, 64)}`)) return;
    if (d.type === 'main_frame') {
      const prev = store.sessions.get(d.tabId);
      // A redirect re-issues the same requestId: keep the session and record the hop.
      if (prev && prev.requests.length === 0 && store.lastMainFrame.get(d.tabId) === Number(d.requestId)) {
        recordMainFrameRedirect(prev, prev.url, d.url, getClassifier(), d.timeStamp);
        store.touch(d.tabId);
        return;
      }
      store.lastMainFrame.set(d.tabId, Number(d.requestId));
      store.startSession(d.tabId, d.url, d.timeStamp, 'load');
      return;
    }
    const s = ensureSession(d.tabId, det);
    if (!s || s.status !== 'monitoring') return;
    recordRequestStart(
      s,
      {
        requestId: d.requestId,
        url: d.url,
        type: d.type,
        method: d.method,
        frameId: d.frameId,
        initiator: d.initiator,
        timeStamp: d.timeStamp,
      },
      getClassifier(),
      matcher,
      store.settings.monitoring.maxRequestsPerTab,
    );
    store.touch(d.tabId);
  });
};

const onBeforeRedirect = (d: chrome.webRequest.OnBeforeRedirectDetails) => {
  store.run(() => {
    if (d.tabId < 0 || d.type === 'main_frame') return;
    const s = store.sessions.get(d.tabId);
    if (!s) return;
    recordRedirect(s, d.requestId, d.redirectUrl, d.timeStamp);
    store.touch(d.tabId);
  });
};

const onCompleted = (d: chrome.webRequest.OnCompletedDetails) => {
  store.run(() => {
    if (d.tabId < 0 || d.type === 'main_frame') return;
    if (dedupe(`${d.requestId}:c`)) return;
    const s = store.sessions.get(d.tabId);
    if (!s) return;
    recordCompleted(s, d.requestId, d.statusCode, d.fromCache, d.timeStamp);
    store.touch(d.tabId);
  });
};

const onErrorOccurred = (d: chrome.webRequest.OnErrorOccurredDetails) => {
  store.run(() => {
    if (d.tabId < 0 || d.type === 'main_frame') return;
    if (dedupe(`${d.requestId}:e`)) return;
    const s = store.sessions.get(d.tabId);
    if (!s) return;
    recordError(s, d.requestId, d.error, d.timeStamp);
    store.touch(d.tabId);
  });
};

/**
 * (Re-)attach the webRequest listeners. Chrome refuses to attach them while the extension has
 * no host access, and does not retry when access is granted later, so this must run again
 * whenever host permissions are added. Removing first keeps events from being counted twice.
 */
export function attachWebRequestListeners(): void {
  const w = chrome.webRequest;
  w.onBeforeRequest.removeListener(onBeforeRequest);
  w.onBeforeRequest.addListener(onBeforeRequest, FILTER);
  w.onBeforeRedirect.removeListener(onBeforeRedirect);
  w.onBeforeRedirect.addListener(onBeforeRedirect, FILTER);
  w.onCompleted.removeListener(onCompleted);
  w.onCompleted.addListener(onCompleted, FILTER);
  w.onErrorOccurred.removeListener(onErrorOccurred);
  w.onErrorOccurred.addListener(onErrorOccurred, FILTER);
}

export function registerNetworkListeners(): void {
  attachWebRequestListeners();

  // ---- navigation (SPA, bfcache restores, restricted pages) ----
  chrome.webNavigation.onCommitted.addListener((d) =>
    store.run(() => {
      if (d.frameId !== 0 || d.tabId < 0) return;
      const det = d as typeof d & { documentLifecycle?: string };
      if (det.documentLifecycle === 'prerender') return;
      const s = store.sessions.get(d.tabId);
      const r = checkRestricted(d.url);
      if (r.restricted) {
        if (!s || s.url !== d.url) store.startSession(d.tabId, d.url, d.timeStamp, 'load');
        return;
      }
      const sameDoc = s && safeUrl(s.url)?.origin === safeUrl(d.url)?.origin;
      const qualifiers = d.transitionQualifiers ?? [];
      const recentRequest = s && s.startedAt > d.timeStamp - 30_000 && s.navigations.length <= 2;
      // Back/forward cache restore: no network request is made, so start a fresh session here.
      if (!s || (!sameDoc && !recentRequest) || (qualifiers.includes('forward_back') && !recentRequest)) {
        store.startSession(d.tabId, d.url, d.timeStamp, 'restore');
      }
    }),
  );

  const spa = (d: chrome.webNavigation.WebNavigationTransitionCallbackDetails) =>
    store.run(() => {
      if (d.frameId !== 0) return;
      const s = store.sessions.get(d.tabId);
      if (!s || s.status !== 'monitoring') return;
      recordSpaNavigation(s, d.url, d.timeStamp);
      store.touch(d.tabId);
    });
  chrome.webNavigation.onHistoryStateUpdated.addListener(spa);
  chrome.webNavigation.onReferenceFragmentUpdated.addListener(spa);

  // ---- tab lifecycle ----
  chrome.tabs.onRemoved.addListener((tabId) => store.run(() => void store.removeTab(tabId)));
  chrome.tabs.onReplaced.addListener((added, removed) =>
    store.run(() => {
      const s = store.sessions.get(removed);
      if (!s) return;
      store.sessions.delete(removed);
      s.tabId = added;
      store.sessions.set(added, s);
      store.touch(added);
      void store.removeTab(removed);
    }),
  );
}
