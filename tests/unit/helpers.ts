import { getClassifier } from '../../src/core/classifier';
import { DEFAULT_SETTINGS, makeMatcher } from '../../src/core/rules';
import { createSession, recordCompleted, recordError, recordRequestStart } from '../../src/core/session';
import type { Settings, TabSession } from '../../src/core/types';

export const classifier = getClassifier();
export const T0 = 1_700_000_000_000;

export function settings(patch: Partial<Settings> = {}): Settings {
  return { ...structuredClone(DEFAULT_SETTINGS), ...patch };
}

let rid = 0;
/** Records a request start and (optionally) its outcome. Returns the request id. */
export function req(
  s: TabSession,
  url: string,
  opts: { type?: string; initiator?: string; outcome?: 'ok' | 'blocked' | 'error' | 'none'; ts?: number; frameId?: number; st?: Settings } = {},
): string {
  const id = String(++rid);
  const matcher = makeMatcher(() => opts.st ?? settings(), () => T0);
  recordRequestStart(
    s,
    { requestId: id, url, type: opts.type ?? 'script', method: 'GET', frameId: opts.frameId ?? 0, initiator: opts.initiator ?? s.url, timeStamp: opts.ts ?? T0 + 100 },
    classifier,
    matcher,
    1500,
  );
  const o = opts.outcome ?? 'ok';
  if (o === 'ok') recordCompleted(s, id, 200, false, (opts.ts ?? T0 + 100) + 20);
  else if (o === 'blocked') recordError(s, id, 'net::ERR_BLOCKED_BY_CLIENT', (opts.ts ?? T0 + 100) + 5);
  else if (o === 'error') recordError(s, id, 'net::ERR_CONNECTION_REFUSED', (opts.ts ?? T0 + 100) + 5);
  return id;
}

export function session(url = 'https://news.example.com/article/1'): TabSession {
  return createSession(1, url, classifier, T0);
}
