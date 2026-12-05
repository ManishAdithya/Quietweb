import { createContext, useContext } from 'react';
import type { CookieInfo, Settings, Snapshot, TabSession } from '../../core/types';
import type { AppState } from '../lib/api';

export type Source = { kind: 'tab'; tabId: number } | { kind: 'snapshot'; id: string } | { kind: 'demo'; protectedMode: boolean };

export interface DashCtx {
  source: Source | null;
  setSource: (s: Source) => void;
  session: TabSession | null;
  snapshot: Snapshot | null;
  cookies: CookieInfo[];
  cookieErrors: string[];
  reloadCookies: () => Promise<void>;
  cookiesLoading: boolean;
  live: boolean;
  app: AppState | null;
  settings: Settings | null;
  refreshApp: () => Promise<void>;
  navigate: (section: string) => void;
  compare: { phase: string; pct: number } | null;
  tabsVersion: number;
  toast: (msg: string, tone?: 'ok' | 'error') => void;
}

export const DashContext = createContext<DashCtx | null>(null);

export function useDash(): DashCtx {
  const c = useContext(DashContext);
  if (!c) throw new Error('DashContext missing');
  return c;
}
