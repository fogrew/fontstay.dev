import { type ChildProcess, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import pkg from '../../package.json' with { type: 'json' };
import { expect, openSupport, test } from './fixtures';

const currentVersion = pkg.version;
const changelogUrl = `/en/changelog/?since=${currentVersion}`;
const font = new URL(
  '../fixtures/fonts/SourceSansPro-Regular.woff2',
  import.meta.url,
).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const dist = fileURLToPath(new URL('../../dist', import.meta.url));
const serveScript = fileURLToPath(new URL('./serve.mjs', import.meta.url));

test.use({ serviceWorkers: 'allow' });

async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

const cached = (page: Page) =>
  page.evaluate(async () => {
    const locales: string[] = [];
    const paths: string[] = [];
    for (const key of await caches.keys()) {
      for (const request of await (await caches.open(key)).keys()) {
        const { pathname } = new URL(request.url);
        if (pathname.startsWith('/__locale/')) locales.push(pathname.slice('/__locale/'.length));
        else paths.push(pathname);
      }
    }
    return { locales: locales.sort(), paths };
  });

const cachedLocales = async (page: Page) => (await cached(page)).locales;

test('the app works offline after the first visit, including the font parser', async ({
  page,
  context,
}) => {
  await page.goto('/en/');
  await controlled(page);
  const { locales, paths } = await cached(page);
  expect(locales).toEqual(['en']);
  expect(paths.filter((path) => /^\/(ru|he)\/|^\/_astro\/(ru|he)\./.test(path))).toEqual([]);
  expect(paths).not.toContain('/sitemap.xml');
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(font);
  await expect(page.getByRole('button', { name: /^Remove: SourceSansPro-Regular/ })).toBeVisible();
  await openSupport(page);
  await expect(page.getByRole('region', { name: 'Browser support' })).toBeVisible();

  await page.goto('/en/fonts/arial/');
  await expect(page.getByRole('heading', { level: 1, name: 'Arial' })).toBeVisible();
  await page.goto('/he/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1, name: 'fontstay.dev' })).toBeVisible();
  await page.goto('/en/guide/');
  await expect(page.getByRole('heading', { level: 1, name: 'Guide' })).toBeVisible();
  await page.goto('/en/some-unknown-page/');
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await context.setOffline(false);
});

test('another locale is cached when visited and then works offline', async ({ page, context }) => {
  await page.goto('/en/');
  await controlled(page);
  await page.goto('/he/');
  await expect.poll(() => cachedLocales(page), { timeout: 20_000 }).toEqual(['en', 'he']);
  await context.setOffline(true);
  await page.goto('/he/fonts/arial/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1, name: 'Arial' })).toBeVisible();
  await page.goto('/he/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  await expect(page.locator('input[type="file"][accept*="woff2"]')).toBeAttached();
  await context.setOffline(false);
});

test('offline pages that are not cached fall back to the visited locale', async ({
  page,
  context,
}) => {
  await page.goto('/ru/');
  await controlled(page);
  expect(await cachedLocales(page)).toEqual(['ru']);
  await context.setOffline(true);
  await page.goto('/en/guide/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await context.setOffline(false);
});

test('the manifest is linked and describes an installable app', async ({ page, request }) => {
  await page.goto('/en/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', scope: '/' });
  const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
  expect(sizes).toContain('192x192');
  expect(sizes).toContain('512x512');
  expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(
    true,
  );
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  const worker = await request.get('/sw.js');
  expect(worker.headers()['cache-control']).toContain('no-cache');
});

test.describe('update flow', () => {
  let server: ChildProcess | undefined;
  let directory = '';
  const port = 4977;

  test.beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'fontstay-update-'));
    cpSync(dist, directory, { recursive: true });
    server = spawn(process.execPath, [serveScript, String(port)], {
      env: { ...process.env, DIST_DIR: directory },
      stdio: 'ignore',
    });
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        const response = await fetch(`http://localhost:${port}/version.json`);
        if (response.ok) return;
      } catch {
        // not listening yet
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('update server did not start');
  });

  test.afterAll(() => {
    server?.kill();
    rmSync(directory, { recursive: true, force: true });
  });

  test('a new version is offered, applied on request and explained in the changelog', async ({
    page,
  }) => {
    const base = `http://localhost:${port}`;
    await page.goto(`${base}/en/`);
    await controlled(page);
    await page.goto(`${base}/ru/`);
    await expect.poll(() => cachedLocales(page), { timeout: 20_000 }).toEqual(['en', 'ru']);

    // A newer deploy: the running worker must not add its files to the old cache.
    const deployed = '{"version":"9.9.9","build":"patched"}\n';
    writeFileSync(join(directory, 'version.json'), deployed);
    await page.goto(`${base}/he/`);
    await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
    await page.waitForTimeout(2000);
    const { locales, paths } = await cached(page);
    expect(locales).toEqual(['en', 'ru']);
    expect(paths.filter((path) => /^\/he\/|^\/_astro\/he\./.test(path))).toEqual([]);
    await page.goto(`${base}/en/`);

    const chunks = join(directory, '_astro');
    for (const name of readdirSync(chunks)) {
      const path = join(chunks, name);
      if (!name.endsWith('.js')) continue;
      const text = readFileSync(path, 'utf8');
      if (text.includes('fontstay:version'))
        writeFileSync(path, text.replaceAll(`\`${currentVersion}\``, '`9.9.9`'));
    }
    const worker = readFileSync(join(directory, 'sw.js'), 'utf8');
    writeFileSync(
      join(directory, 'sw.js'),
      worker.replace(/const BUILD = '[^']*'/, "const BUILD = 'patched'"),
    );

    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
    const toast = page.getByRole('status').filter({ hasText: 'Version 9.9.9 is available.' });
    await expect(toast).toBeVisible({ timeout: 20_000 });
    await expect(toast.getByRole('link', { name: 'Changelog' })).toHaveAttribute(
      'href',
      changelogUrl,
    );

    // Opened while the update waits: the waiting worker has to cache it.
    await page.goto(`${base}/es/`);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const cache = await caches.open('fontstay-patched');
            return Boolean(await cache.match('/__locale/es'));
          }),
        { timeout: 20_000 },
      )
      .toBe(true);
    await page.goto(`${base}/en/`);

    await toast.getByRole('button', { name: 'Update' }).click();
    const updated = page
      .getByRole('status')
      .filter({ hasText: `updated from ${currentVersion} to 9.9.9` });
    await expect(updated).toBeVisible({ timeout: 20_000 });
    await expect(updated.getByRole('link', { name: 'What is new' })).toHaveAttribute(
      'href',
      changelogUrl,
    );
    await updated.getByRole('button', { name: 'Dismiss' }).click();
    await expect(updated).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['fontstay-patched']);
    expect(await cachedLocales(page)).toEqual(['en', 'es', 'ru']);
  });
});

test('the changelog page can show only the changes since a version', async ({ page }) => {
  await page.goto(changelogUrl);
  await expect(page.getByRole('heading', { level: 1, name: 'Changelog' })).toBeVisible();
  const notice = page.getByText(`Showing the changes since version ${currentVersion}.`);
  await expect(notice).toBeVisible();
  await page.getByRole('button', { name: 'Show all versions' }).click();
  await expect(notice).toHaveCount(0);
});

test('shared scripts and styles have content-hashed names the worker precaches', async ({
  page,
}) => {
  await page.goto('/en/');
  const refs = await page.evaluate(() =>
    [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')].map(
      (node) => node.getAttribute('src') ?? node.getAttribute('href'),
    ),
  );
  for (const name of ['appearance-init', 'layout-restore', 'dock-restore']) {
    expect(refs.some((ref) => new RegExp(`^/${name}\\.[0-9a-f]{10}\\.js$`).test(ref ?? ''))).toBe(
      true,
    );
  }
  const worker = readFileSync(join(dist, 'sw.js'), 'utf8');
  expect(worker).not.toMatch(/"\/(appearance-init|layout-restore|dock-restore)\.js"/);
  expect(worker).not.toContain('"/specimens/fonts.css"');
});
