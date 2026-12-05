import { useMemo } from 'react';
import { getClassifier } from '../../core/classifier';
import { summarizeCookies } from '../../core/cookies';
import { analyzeFingerprinting } from '../../core/fingerprint';
import { recommend } from '../../core/recommendations';
import { DEFAULT_SETTINGS } from '../../core/rules';
import { computeScore } from '../../core/score';
import { useDash } from './context';

/** Derived analysis for the dashboard's current source, memoised per session update. */
export function useAnalysis() {
  const { session, cookies, settings, snapshot } = useDash();
  return useMemo(() => {
    if (!session) return null;
    const classifier = getClassifier();
    const s = session.cookies || !cookies.length ? session : { ...session, cookies: summarizeCookies(cookies, session.scheme === 'https') };
    // Snapshots keep the score computed at save time (deterministic, same methodology).
    const score = snapshot && snapshot.session === session ? snapshot.score : computeScore({ session: s, classifier, now: Math.max(Date.now(), s.updatedAt) });
    const fp = analyzeFingerprinting(s, classifier);
    const recs = recommend(s, score, fp, settings ?? DEFAULT_SETTINGS);
    return { session: s, score, fp, recs, classifier };
  }, [session, cookies, settings, snapshot]);
}
