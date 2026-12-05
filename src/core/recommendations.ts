import type { FingerprintAnalysis } from './fingerprint';
import type { ScoreResult, Settings, TabSession } from './types';

export interface Recommendation {
  id: string;
  title: string;
  detail: string;
  impact: 'high' | 'medium' | 'low';
  action?: 'enable_protection' | 'enable_category' | 'open_cookies' | 'open_permissions' | 'open_fingerprinting';
  category?: string;
}

/** Practical, evidence-linked recommendations. Each one references something actually observed. */
export function recommend(session: TabSession, score: ScoreResult, fp: FingerprintAnalysis, settings: Settings): Recommendation[] {
  const out: Recommendation[] = [];
  const doms = Object.values(session.domains);
  const unblockedTrackers = doms.filter((d) => d.tracker && d.requests > d.blocked);

  if (!settings.protection.enabled && unblockedTrackers.length) {
    out.push({
      id: 'enable-protection',
      title: 'Turn on tracker protection',
      detail: `${unblockedTrackers.length} known tracker domain(s) received requests on this page. Protection blocks known trackers in the categories you choose.`,
      impact: 'high',
      action: 'enable_protection',
    });
  } else {
    const cats = new Set(unblockedTrackers.map((d) => d.category));
    for (const c of cats) {
      if (c in settings.protection.categories && !settings.protection.categories[c as keyof Settings['protection']['categories']]) {
        out.push({
          id: `enable-${c}`,
          title: `Consider blocking ${c} trackers`,
          detail: `${unblockedTrackers.filter((d) => d.category === c).length} ${c} domain(s) were contacted while this category is not blocked. Social blocking can break embedded posts and social sign-in.`,
          impact: c === 'social' ? 'low' : 'medium',
          action: 'enable_category',
          category: c,
        });
      }
    }
  }

  if (fp.patternsCount > 0) {
    out.push({
      id: 'fingerprinting',
      title: 'Fingerprinting patterns detected',
      detail:
        'Cookie controls do not stop fingerprinting. Blocking the scripts involved helps; browsers with built-in fingerprinting protection (e.g. strict modes that randomise canvas/audio output) reduce the uniqueness of what scripts can read.',
      impact: 'high',
      action: 'open_fingerprinting',
    });
  }

  if (session.cookies && session.cookies.tracking > 0) {
    out.push({
      id: 'cookies',
      title: 'Review tracking cookies',
      detail: `${session.cookies.tracking} cookie(s) match known tracking identifiers. You can remove them selectively, or block third-party cookies in your browser settings (chrome://settings/cookies).`,
      impact: 'medium',
      action: 'open_cookies',
    });
  }

  const sensitive = ['media.getUserMedia', 'geo.getCurrentPosition', 'geo.watchPosition', 'clipboard.readText', 'notifications.requestPermission'].filter(
    (k) => (session.fingerprint.apis[k]?.count ?? 0) > 0,
  );
  if (sensitive.length) {
    out.push({
      id: 'permissions',
      title: 'Check site permissions',
      detail: 'This page requested access to sensitive capabilities. Only grant camera, microphone, location or clipboard access when the feature needs it, and revoke it afterwards from the site information menu.',
      impact: 'medium',
      action: 'open_permissions',
    });
  }

  if (session.scheme === 'http' && !session.host.endsWith('localhost')) {
    out.push({
      id: 'https',
      title: 'Prefer the HTTPS version of this site',
      detail: 'This page was loaded without encryption; anyone on the network path can read and modify it. Enable "Always use secure connections" in Chrome settings.',
      impact: 'high',
    });
  }

  if (score.status === 'ok' && (score.score ?? 0) >= 85 && out.length === 0) {
    out.push({
      id: 'good',
      title: 'Low observed exposure',
      detail: 'QuietWeb saw little tracking activity here. Keep in mind server-side tracking and data shared after you sign in are invisible to the browser.',
      impact: 'low',
    });
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.impact] - rank[b.impact]);
}
