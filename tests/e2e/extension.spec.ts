import { test as base, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';

const EXT = resolve(import.meta.dirname, '../../dist-e2e');
const LAB = 'http://news.localhost:7300';

type Fixtures = { context: BrowserContext; extensionId: string; ext: Page };

const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    if (!existsSync(resolve(EXT, 'manifest.json'))) throw new Error('Run `npm run build:e2e` first.');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: !process.env.HEADED,
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker');
    await use(new URL(sw.url()).host);
  },
  ext: async ({ context, extensionId }, use) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/overview`);
    await use(page);
  },
});

/** Sends a validated command to the background from an extension page. */
async function cmd<T>(ext: Page, c: Record<string, unknown>): Promise<T> {
  const res = await ext.evaluate((m) => chrome.runtime.sendMessage(m), c);
  const r = res as { ok: boolean; data?: T; error?: string };
  if (!r.ok) throw new Error(r.error);
  return r.data as T;
}

async function tabIdFor(ext: Page, host: string): Promise<number> {
  const tabs = await cmd<{ tabId: number; host: string }[]>(ext, { t: 'listTabs' });
  const t = tabs.find((x) => x.host === host);
  if (!t) throw new Error(`No tab for ${host}`);
  return t.tabId;
}

type Sess = {
  status: string;
  counters: { total: number; blocked: number; trackerRequests: number };
  domains: Record<string, { tracker: boolean; blocked: number; category: string; synthetic?: boolean }>;
  fingerprint: { extras: { canvasTextReadbacks: number; webglDebugInfo: number } };
  instrumentation: { active: boolean };
};

test('blocks synthetic trackers but keeps essential services', async ({ context, ext }) => {
  const page = await context.newPage();
  await page.goto(`${LAB}/blocking`);
  await expect(page.locator('#log')).toContainText('adnet-sim (advertising): blocked', { timeout: 10_000 });
  await expect(page.locator('#log')).toContainText('cdn-sim (CDN): loaded');
  await expect(page.locator('#log')).toContainText('pay-sim (payment): loaded');
  await expect(page.locator('#log')).toContainText('social-sim (social): loaded'); // social is off by default

  const tabId = await tabIdFor(ext, 'news.localhost');
  await expect
    .poll(async () => (await cmd<Sess>(ext, { t: 'getSession', tabId })).domains['adnet-sim.localhost']?.blocked ?? 0, { timeout: 10_000 })
    .toBeGreaterThan(0);
  const s = await cmd<Sess>(ext, { t: 'getSession', tabId });
  expect(s.domains['adnet-sim.localhost']).toMatchObject({ tracker: true, category: 'advertising', synthetic: true });
  expect(s.domains['cdn-sim.localhost']).toMatchObject({ tracker: false, blocked: 0 });
});

test('detects fingerprinting in the page', async ({ context, ext }) => {
  const page = await context.newPage();
  await page.goto(`${LAB}/fingerprint`);
  await page.getByRole('button', { name: 'Canvas text read-back' }).click();
  await page.getByRole('button', { name: 'WebGL GPU identification' }).click();
  const tabId = await tabIdFor(ext, 'news.localhost');
  await expect
    .poll(async () => (await cmd<Sess>(ext, { t: 'getSession', tabId })).fingerprint.extras.canvasTextReadbacks, { timeout: 10_000 })
    .toBeGreaterThan(0);
  const s = await cmd<Sess>(ext, { t: 'getSession', tabId });
  expect(s.instrumentation.active).toBe(true);
});

test('pausing protection for a site lets trackers load, resuming restores it', async ({ context, ext }) => {
  await cmd(ext, { t: 'pause', site: 'news.localhost', minutes: 5 });
  const page = await context.newPage();
  await page.goto(`${LAB}/blocking`);
  await expect(page.locator('#log')).toContainText('adnet-sim (advertising): loaded', { timeout: 10_000 });
  await cmd(ext, { t: 'resume', site: 'news.localhost' });
  await page.reload();
  await expect(page.locator('#log')).toContainText('adnet-sim (advertising): blocked', { timeout: 10_000 });
});

test('rejects malformed commands', async ({ ext }) => {
  const res = (await ext.evaluate(() => chrome.runtime.sendMessage({ t: 'deleteEverything' }))) as { ok: boolean };
  expect(res.ok).toBe(false);
});

test('dashboard and popup render without errors', async ({ context, extensionId }) => {
  const errors: string[] = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/overview?demo=1`);
  await expect(page.locator('body')).toContainText(/QuietWeb/i);
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(page.locator('body')).toContainText(/QuietWeb/i);
  expect(errors).toEqual([]);
});

test('popup simple view explains the page in plain words', async ({ context, ext, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`${LAB}/tracked`);
  await page.waitForTimeout(2500);
  const tabId = await tabIdFor(ext, 'news.localhost');
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 760 });
  await popup.goto(`chrome-extension://${extensionId}/popup.html?tab=${tabId}`);
  await expect(popup.locator('body')).toContainText('Who this page talked to', { timeout: 10_000 });
  await expect(popup.locator('body')).toContainText('Stopped by QuietWeb');
  await expect(popup.locator('body')).toContainText('Wanted to follow you around the web to show you ads.');
  if (process.env.SHOT) await popup.screenshot({ path: process.env.SHOT, fullPage: true });
  await popup.getByRole('button', { name: 'Show details' }).click();
  await expect(popup.locator('body')).toContainText('Back to simple view');
});
