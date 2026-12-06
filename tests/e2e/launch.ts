import { chromium, type BrowserContext } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Starts a browser with the unpacked extension loaded, in a throwaway profile.
 *
 * Default: Playwright's bundled Chromium with --load-extension.
 * Installed Google Chrome (QW_E2E_BROWSER=chrome, and the default on Windows when Chrome is
 * installed): branded Chrome ignores --load-extension, so the extension is loaded through the
 * DevTools protocol (Extensions.loadUnpacked, enabled by --enable-unsafe-extension-debugging).
 * Some Windows builds cannot start Playwright's unsigned Chromium at all ("side-by-side
 * configuration is incorrect"), which is why Chrome is preferred there.
 */
export interface Launched {
  context: BrowserContext;
  extensionId: string;
  close(): Promise<void>;
}

const CHROME_PATHS = [
  process.env.QW_CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
].filter((p): p is string => !!p);

function installedChrome(): string | null {
  return CHROME_PATHS.find((p) => existsSync(p)) ?? null;
}

export function useInstalledChrome(): boolean {
  const pick = process.env.QW_E2E_BROWSER;
  if (pick === 'chromium') return false;
  if (pick === 'chrome') return true;
  return process.platform === 'win32' && installedChrome() !== null;
}

function freePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => (a && typeof a === 'object' ? ok(a.port) : fail(new Error('no port'))));
    });
  });
}

export async function launchWithExtension(extPath: string, headless: boolean): Promise<Launched> {
  if (!useInstalledChrome()) {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless,
      args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`],
    });
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker');
    return { context, extensionId: new URL(sw.url()).host, close: () => context.close() };
  }

  const exe = installedChrome();
  if (!exe) throw new Error('Google Chrome not found. Set QW_CHROME_PATH or QW_E2E_BROWSER=chromium.');
  const profile = mkdtempSync(join(tmpdir(), 'qw-e2e-'));
  const port = await freePort();
  const proc = spawn(
    exe,
    [
      ...(headless ? ['--headless=new'] : []),
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${port}`,
      '--enable-unsafe-extension-debugging',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let browser = null;
  for (let i = 0; i < 80 && !browser; i++) {
    await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
  }
  if (!browser) {
    proc.kill();
    throw new Error('Chrome did not start for end-to-end tests.');
  }
  const cdp = await browser.newBrowserCDPSession();
  const { id } = (await cdp.send('Extensions.loadUnpacked' as never, { path: extPath } as never)) as { id: string };
  const context = browser.contexts()[0]!;
  // wait for the extension's own service worker (Chrome may run others, e.g. built-in ones)
  const mine = () => context.serviceWorkers().find((w) => new URL(w.url()).host === id);
  for (let i = 0; i < 40 && !mine(); i++) await new Promise((r) => setTimeout(r, 250));
  return {
    context,
    extensionId: id,
    close: async () => {
      await browser.close().catch(() => undefined);
      proc.kill();
      await new Promise((r) => setTimeout(r, 300));
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
