import { KeyRound, Lock, RefreshCw, Radar } from 'lucide-react';
import type { TabSession } from '../../core/types';
import { requestHostAccess, send } from '../lib/api';
import { Button, EmptyState } from './ui';

/** Explains why there is no analysis for a tab, with a direct way to fix it where possible. */
export function StatusPanel({ status, reason, tabId, compact }: { status: TabSession['status']; reason?: string; tabId: number | null; compact?: boolean }) {
  if (status === 'restricted')
    return (
      <EmptyState icon={<Lock className="size-6" />} title="This page can’t be analysed">
        {reason ?? 'Browsers do not allow extensions to observe this kind of page.'}
      </EmptyState>
    );
  if (status === 'no_permission')
    return (
      <EmptyState
        icon={<KeyRound className="size-6" />}
        title="QuietWeb needs site access"
        action={
          <Button
            variant="primary"
            onClick={async () => {
              if ((await requestHostAccess()) && tabId !== null) await send({ t: 'reloadTab', tabId }).catch(() => undefined);
            }}
          >
            Grant access & reload
          </Button>
        }
      >
        {compact
          ? 'Allow QuietWeb to observe network activity on websites. Your browsing stays on this device.'
          : 'QuietWeb observes requests, cookies and browser API usage locally to explain what websites can see. Access can be revoked at any time from Chrome’s extension menu. Your browsing is never sent anywhere.'}
      </EmptyState>
    );
  return (
    <EmptyState
      icon={<Radar className="size-6" />}
      title="Waiting for page activity"
      action={
        tabId !== null && (
          <Button variant="primary" onClick={() => void send({ t: 'reloadTab', tabId })}>
            <RefreshCw className="size-3.5" /> Reload to analyse
          </Button>
        )
      }
    >
      This page loaded before QuietWeb started observing it. Reload to capture its full activity from the beginning.
    </EmptyState>
  );
}
