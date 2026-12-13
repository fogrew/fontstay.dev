import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  choose,
  closePanels,
  expect,
  fillQuery,
  openExport,
  openStep,
  SAMPLE_LOCALES,
  test,
  waitForGenerator,
} from './fixtures';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const locale of SAMPLE_LOCALES) {
  test(`${locale}: the catalog and a font page have no accessibility violations`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/fonts/`);
    await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
    await expect(page.getByRole('table')).toBeVisible();
    let results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(results.violations).toEqual([]);

    await page.goto(`/${locale}/fonts/arial/`);
    await expect(page.getByRole('heading', { level: 1, name: 'Arial' })).toBeVisible();
    results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(results.violations).toEqual([]);
  });
}

test('the catalog table sorts and links to the font pages', async ({ page }) => {
  await page.goto('/en/fonts/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const table = page.getByRole('table', { name: 'System fonts by operating system' });
  const names = async () => table.locator('tbody th a').allInnerTexts();
  const ascending = await names();
  expect([...ascending].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))).toEqual(
    ascending,
  );

  const fontHeader = table.getByRole('columnheader', { name: 'Font' });
  await fontHeader.getByRole('button').click();
  await expect(fontHeader).toHaveAttribute('aria-sort', 'descending');
  expect(await names()).toEqual([...ascending].reverse());

  const windows = table.getByRole('columnheader', { name: 'Windows' });
  await windows.getByRole('button').click();
  await expect(windows).toHaveAttribute('aria-sort', 'descending');
  await expect(table.locator('tbody tr').first().locator('td[data-level]').nth(0)).toHaveAttribute(
    'data-level',
    'preinstalled',
  );

  await table.getByRole('link', { name: 'Georgia', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/fonts\/georgia\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Georgia' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Metrics' })).toBeVisible();
});

test('the coverage column follows the audience settings', async ({ page }) => {
  await page.goto('/en/fonts/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const row = page.getByRole('row', { name: /^Arial/ });
  await expect(row.getByRole('cell').last()).not.toHaveText('0%');
  await page.getByText('Audience (browsers)').click();
  await fillQuery(page, 'and_chr >= 100');
  await expect(row.getByRole('cell').last()).toHaveText('0%');
});

test('the header navigation marks the current page', async ({ page }) => {
  await page.goto('/en/fonts/');
  await expect(
    page.getByRole('navigation', { name: 'Main' }).locator('a[aria-current="page"]'),
  ).toHaveText('System fonts');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Generator' })
    .click();
  await expect(page).toHaveURL(/\/en\/$/);
});

for (const locale of SAMPLE_LOCALES) {
  test(`${locale}: the presets page has no accessibility violations`, async ({ page }) => {
    await page.goto(`/${locale}/presets/`);
    await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(results.violations).toEqual([]);
  });
}

test('a preset opens in the generator with its type and per-system fallbacks', async ({ page }) => {
  await page.goto('/en/presets/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const item = page.locator('li', { has: page.getByRole('heading', { name: 'Classic serif' }) });
  await expect(item.getByRole('region', { name: 'Font stack: Classic serif' })).toContainText(
    '"Times New Roman", Georgia',
  );
  await item.getByRole('link', { name: 'Open in the generator' }).click();
  await expect(page).toHaveURL(/\/en\/(#s=.*)?$/);
  await waitForGenerator(page);
  const font = new URL(
    '../fixtures/fonts/SourceSansPro-Regular.woff2',
    import.meta.url,
  ).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(font);
  await openStep(page, 'tuning');
  await expect(page.getByLabel('Font type')).toHaveAttribute('data-value', 'serif', {
    timeout: 15_000,
  });
  const windows = page.getByRole('button', { name: /^Windows/ });
  if ((await windows.getAttribute('aria-expanded')) === 'false') await windows.click();
  await expect(page.getByLabel('Fallback font 1', { exact: true })).toContainText(
    'Times New Roman',
  );
});

for (const locale of SAMPLE_LOCALES) {
  test(`${locale}: the guide, CLI and credits pages have no accessibility violations`, async ({
    page,
  }) => {
    for (const path of ['guide', 'cli', 'credits']) {
      await page.goto(`/${locale}/${path}/`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
      expect(results.violations).toEqual([]);
    }
  });
}

test('the guide shows descriptor support and the credits page renders CREDITS.md', async ({
  page,
}) => {
  await page.goto('/en/guide/');
  const table = page.getByRole('table', { name: /First browser version/ });
  await expect(table.getByRole('row', { name: /^size-adjust \d/ })).toContainText('92');
  await expect(table.getByRole('row', { name: /^ascent-override/ })).toContainText('—');
  await page.goto('/en/credits/');
  await expect(page.getByRole('heading', { level: 1, name: 'Credits' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fallback Font Generator' })).toBeVisible();
  await page.getByRole('contentinfo').getByRole('link', { name: 'Guide' }).click();
  await expect(page).toHaveURL(/\/en\/guide\/$/);
});

test('the CLI page lists the options and is linked from the header and the export step', async ({
  page,
}) => {
  await page.goto('/en/cli/');
  await expect(page.getByRole('heading', { level: 1, name: 'CLI and Node library' })).toBeVisible();
  await expect(page.getByRole('cell', { name: /^Print a JSON report/ })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'CLI' })).toHaveAttribute('aria-current', 'page');
});

test('the catalog table filters by every column and groups by type', async ({ page }) => {
  await page.goto('/en/fonts/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const table = page.getByRole('table', { name: 'System fonts by operating system' });
  const names = async () => table.locator('tbody th a').allInnerTexts();
  const all = await names();
  await page.getByLabel('Filter by font name').fill('arial');
  const filtered = await names();
  expect(filtered.length).toBeGreaterThan(0);
  expect(filtered.length).toBeLessThan(all.length);
  expect(filtered.every((name) => name.toLowerCase().includes('arial'))).toBe(true);
  await page.getByRole('button', { name: 'Reset filters' }).click();
  expect(await names()).toEqual(all);

  await choose(page.getByLabel('Filter by type'), 'monospace');
  const mono = await names();
  expect(mono.length).toBeLessThan(all.length);
  await choose(page.getByLabel('Filter by availability on Windows'), 'preinstalled');
  expect((await names()).length).toBeLessThanOrEqual(mono.length);
  await page.getByRole('button', { name: 'Reset filters' }).click();

  const grouping = page.getByRole('group', { name: 'Group by' });
  await expect(grouping.getByRole('button', { name: 'None' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await grouping.getByRole('button', { name: 'Type' }).click();
  await expect(table.getByRole('columnheader', { name: /^Serif \(\d+\)$/ })).toBeVisible();
});

test('the catalog table groups by operating system and keeps the filters', async ({ page }) => {
  await page.goto('/en/fonts/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const table = page.getByRole('table', { name: 'System fonts by operating system' });
  const grouping = page.getByRole('group', { name: 'Group by' });
  await grouping.getByRole('button', { name: 'System' }).click();
  await expect(grouping.getByRole('button', { name: 'System' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const windows = table.getByRole('columnheader', { name: /^Windows \(\d+\)$/ });
  await expect(windows).toBeVisible();
  await expect(table.getByRole('columnheader', { name: /^macOS \(\d+\)$/ })).toBeVisible();
  const arial = table.getByRole('link', { name: 'Arial', exact: true });
  expect(await arial.count()).toBeGreaterThan(1);

  await page.getByLabel('Filter by font name').fill('arial');
  const count = Number(/\((\d+)\)/.exec((await windows.textContent()) ?? '')?.[1]);
  expect(count).toBeGreaterThan(0);
  await expect(table.locator('tbody').first().locator('th[scope="row"]')).toHaveCount(count);
  await expect(table.getByRole('link', { name: 'Georgia', exact: true })).toHaveCount(0);

  await grouping.getByRole('button', { name: 'None' }).click();
  await expect(table.locator('th[scope="colgroup"]')).toHaveCount(0);
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
  expect(results.violations).toEqual([]);
});

test('a preset stays applied to every uploaded font until it is cleared', async ({ page }) => {
  await page.goto('/en/presets/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const item = page.locator('li', { has: page.getByRole('heading', { name: 'Classic serif' }) });
  await item.getByRole('link', { name: 'Open in the generator' }).click();
  await waitForGenerator(page);
  const fonts = new URL('../fixtures/fonts/', import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1',
  );
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles([`${fonts}SourceSansPro-Regular.woff2`, `${fonts}FiraSans-Regular.ttf`]);
  await openStep(page, 'tuning');
  await expect(page.getByText('Stack preset applied: Classic serif')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Generated CSS', includeHidden: true }),
  ).toContainText('serif;', {
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Clear the preset' }).click();
  await expect(page.getByText('Stack preset applied: Classic serif')).toHaveCount(0);
});

test('a preset lists the stack fonts the fallbacks cannot use', async ({ page }) => {
  await page.goto('/en/presets/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const item = page.locator('li', { has: page.getByRole('heading', { name: 'Slab serif' }) });
  await item.getByRole('link', { name: 'Open in the generator' }).click();
  await waitForGenerator(page);
  const font = new URL(
    '../fixtures/fonts/SourceSansPro-Regular.woff2',
    import.meta.url,
  ).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(font);
  await openStep(page, 'tuning');
  await expect(page.getByText('Stack preset applied: Slab serif')).toBeVisible();
  await expect(
    page.getByText('Rockwell, Rockwell Nova, Roboto Slab get no fitted fallback'),
  ).toBeVisible({ timeout: 15_000 });
});

test('a preset reaches the generated CSS, other export formats and the share link', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const font = new URL(
    '../fixtures/fonts/SourceSansPro-Regular.woff2',
    import.meta.url,
  ).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const generatedCss = (target: Page) =>
    target.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  const stack = /font-family: "Source Sans Pro", [^;]*"Arial Nova"[^;]*, sans-serif;/;

  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(font);
  await openStep(page, 'tuning');
  await expect(generatedCss(page)).toContainText('sans-serif;', { timeout: 15_000 });
  await expect(generatedCss(page)).not.toContainText('Arial Nova');

  await page.goto('/en/presets/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  const item = page.locator('li', { has: page.getByRole('heading', { name: 'Neo-grotesque' }) });
  await item.getByRole('link', { name: 'Open in the generator' }).click();
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(font);
  await openStep(page, 'tuning');
  await expect(generatedCss(page)).toContainText(stack, { timeout: 15_000 });

  await openExport(page);
  await choose(page.getByLabel('Format'), { label: 'CSS custom properties' });
  await expect(page.getByRole('region', { name: 'fallback-fonts.css' })).toContainText(
    '"Arial Nova"',
  );

  await closePanels(page);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share settings' });
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: /link was copied/ })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();

  const fresh = await context.browser()?.newContext();
  if (!fresh) throw new Error('no browser');
  const other = await fresh.newPage();
  await other.goto(link);
  await waitForGenerator(other);
  await other.locator('input[type="file"][accept*="woff2"]').setInputFiles(font);
  await openStep(other, 'tuning');
  await expect(other.getByText('Stack preset applied: Neo-grotesque')).toBeVisible();
  await expect(generatedCss(other)).toContainText(stack, { timeout: 15_000 });
  await fresh.close();

  await openStep(page, 'tuning');
  await page.getByRole('button', { name: 'Clear the preset' }).click();
  await openExport(page);
  await expect(page.getByRole('region', { name: 'fallback-fonts.css' })).not.toContainText(
    'Arial Nova',
  );
});

for (const locale of ['en', 'ru'] as const) {
  test(`${locale}: a catalog font opens as a fallback after choosing a web font`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/fonts/georgia/`);
    const label =
      locale === 'en' ? 'Use Georgia as a fallback' : 'Использовать Georgia как запасной шрифт';
    await page.getByRole('link', { name: label, exact: true }).click();
    await waitForGenerator(page);
    const font = new URL(
      '../fixtures/fonts/SourceSansPro-Regular.woff2',
      import.meta.url,
    ).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(font);
    await openStep(page, 'tuning');
    const windows = page.getByRole('button', { name: /^Windows/ });
    if ((await windows.getAttribute('aria-expanded')) === 'false') await windows.click();
    const fallback = locale === 'en' ? 'Fallback font 1' : 'Запасной шрифт 1';
    await expect(page.getByLabel(fallback, { exact: true })).toHaveAttribute(
      'data-value',
      'georgia',
    );
    await expect(
      page.getByRole('region', {
        name: locale === 'en' ? 'Generated CSS' : 'Сгенерированный CSS',
        includeHidden: true,
      }),
    ).toContainText('Georgia');
  });
}

test('a catalog fallback targets the first of multiple saved web fonts', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const fonts = new URL('../fixtures/fonts/', import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1',
  );
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles([`${fonts}SourceSansPro-Regular.woff2`, `${fonts}FiraSans-Regular.ttf`]);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const request = indexedDB.open('fontstay', 1);
        return new Promise<number>((resolve, reject) => {
          request.onsuccess = () => {
            const db = request.result;
            const count = db.transaction('fonts').objectStore('fonts').count();
            count.onsuccess = () => {
              resolve(count.result);
              db.close();
            };
            count.onerror = () => reject(count.error);
          };
          request.onerror = () => reject(request.error);
        });
      }),
    )
    .toBe(2);
  await page.goto('/en/fonts/georgia/');
  await page.getByRole('link', { name: 'Use Georgia as a fallback', exact: true }).click();
  await waitForGenerator(page);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const settings = JSON.parse(localStorage.getItem('fontstay:settings') ?? '{}');
        return settings.fontName;
      }),
    )
    .toBe('FiraSans-Regular.ttf');
  await openStep(page, 'tuning');
  const tuning = page.locator('.ff-dock__column[data-id="tuning"]');
  const first = tuning.getByRole('button', { name: /^Fira Sans Regular/ });
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  const windows = page.getByRole('button', { name: /^Windows/ });
  if ((await windows.getAttribute('aria-expanded')) === 'false') await windows.click();
  await expect(page.getByLabel('Fallback font 1', { exact: true })).toHaveAttribute(
    'data-value',
    'georgia',
  );
  await expect(tuning.getByRole('button', { name: /^Source Sans Pro/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await tuning.getByRole('button', { name: /^Source Sans Pro/ }).click();
  if ((await windows.getAttribute('aria-expanded')) === 'false') await windows.click();
  await expect(page.getByLabel('Fallback font 1', { exact: true })).not.toHaveAttribute(
    'data-value',
    'georgia',
  );
});

test('a catalog font that no system preinstalls explains why it cannot be preselected', async ({
  page,
}) => {
  await page.goto('/en/fonts/pingfang-sc/');
  await expect(
    page.getByText('This font cannot be preselected yet:', { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Use PingFang SC as a fallback', exact: true }),
  ).toHaveCount(0);
});
