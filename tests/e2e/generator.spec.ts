import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { buildCollection, buildFont } from '../../src/modules/font-metrics/lib/forged.test-util';

function storedZipEntries(bytes: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const start = offset + 30;
    const name = bytes.toString('utf8', start, start + nameLength);
    const dataStart = start + nameLength + extraLength;
    entries.set(name, bytes.subarray(dataStart, dataStart + size));
    offset = dataStart + size;
  }
  return entries;
}

import {
  choose,
  closePanels,
  expect,
  fillQuery,
  listed,
  openExport,
  openPopover,
  openSettings,
  openStep,
  openSupport,
  queryField,
  SAMPLE_LOCALES,
  selectSystem,
  test,
  waitForGenerator,
} from './fixtures';

const familyOption = (name: string) => new RegExp(`^${name} \\S+$`);

const fonts = new URL('../fixtures/fonts/', import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  '$1',
);
const sourceSans = `${fonts}SourceSansPro-Regular.woff2`;
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('uploading a font produces per-system fallbacks, editable values and CSS', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);

  const fallback = page.getByLabel('Fallback font 1', { exact: true });
  await expect(fallback).toBeVisible();
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('@font-face');
  await expect(code).toContainText('size-adjust');
  await expect(code).toContainText('"Source Sans Pro Fallback');
  await expect(code).not.toContainText('font-family: font-family');

  await selectSystem(page, 'windows');
  const before = await code.textContent();
  await choose(fallback, { index: 2 });
  await expect(code).not.toHaveText(before ?? '');
  const picked = (await fallback.getAttribute('data-value')) ?? '';

  const size = page.getByRole('spinbutton', { name: /Size adjust/ });
  await size.fill('110');
  await size.press('Enter');
  await expect(code).toContainText('size-adjust: 110%');
  await expect(page.getByRole('checkbox', { name: 'Auto' }).first()).not.toBeChecked();

  await choose(fallback, { index: 0 });
  await expect(code).not.toContainText('size-adjust: 110%');
  await choose(fallback, picked);
  await expect(code).toContainText('size-adjust: 110%');
});

test.describe('web font ratio notice', () => {
  test.use({ serviceWorkers: 'block' });

  test('the web font ratio failing to measure is announced, and absent when it measures', async ({
    page,
  }) => {
    const notice = page.getByRole('status').filter({ hasText: 'could not be measured' });
    await page.goto('/en/');
    await waitForGenerator(page);
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
    await expect(page.getByLabel('Fallback font 1', { exact: true })).toBeVisible();
    await expect(notice).toHaveCount(0);

    await page.route('**/*.wasm', (route) => route.abort());
    await page.goto('/en/');
    await waitForGenerator(page);
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
    await expect(notice).toBeVisible();
  });
});

test('serif and monospace fallbacks are available by font type', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'windows');
  await choose(page.getByLabel('Font type'), 'serif');
  expect(await listed(page.getByLabel('Fallback font 1', { exact: true }))).toContain(
    'Times New Roman',
  );
  await expect(
    page.getByRole('region', { name: 'Generated CSS', includeHidden: true }),
  ).toContainText('serif;');
});

test('the fallback list follows the selected system and reports shadowing with a fix', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const fallback = page.getByLabel('Fallback font 1', { exact: true });

  await selectSystem(page, 'android');
  expect(await listed(fallback)).toContain('Roboto');
  expect(await listed(fallback)).not.toContain('Segoe UI');
  await selectSystem(page, 'windows');
  expect(await listed(fallback)).toContain('Segoe UI');
  expect(await listed(fallback)).not.toContain('Roboto');

  await openStep(page, 'audience');
  await fillQuery(page, 'safari 17, chrome 120');
  await selectSystem(page, 'macos');
  await choose(fallback, 'helvetica');
  await selectSystem(page, 'windows');
  await choose(fallback, 'arial');
  await openStep(page, 'export');
  await expect(page.getByText('The fallback order was changed automatically')).toBeVisible();
  await expect(page.locator('p.ff-error', { hasText: /would be used instead of/ })).toHaveCount(0);
});

test('the fit follows the page language for a font with Cyrillic', async ({ page }) => {
  await page.goto('/ru/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'macos');
  const fallback = page.getByLabel('Запасной шрифт 1', { exact: true });
  await expect(fallback).toBeVisible();
  await expect(fallback).not.toContainText('Только латиница');
});

test('an invalid file is rejected with an announced error', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles({
    name: 'broken.woff2',
    mimeType: 'font/woff2',
    buffer: Buffer.from('not a font at all, just text'),
  });
  await openStep(page, 'inputs');
  await expect(page.getByRole('alert')).toContainText('broken.woff2');
});

for (const locale of ['en', 'ru']) {
  test(`${locale}: generator page has no detectable accessibility violations with a font loaded`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/`);
    await waitForGenerator(page);
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
    await expect(page.getByRole('heading', { level: 2 }).nth(3)).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

for (const { width, height } of [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  test(`${width}x${height}: settings sit beside a readable article`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/en/');
    await waitForGenerator(page);
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
    const article = page.locator('.ff-article:not([data-probe])').first();
    await expect(article).toBeVisible();
    await expect
      .poll(async () => (await page.locator('#ff-dock').boundingBox())?.y ?? 999)
      .toBeLessThan(150);
    await expect
      .poll(async () => (await article.boundingBox())?.width ?? 0)
      .toBeGreaterThan(width * 0.4);
    for (const name of ['1. Inputs', '2. Audience', '3. Fine-tuning', '4. Export']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
  });
}

test('the article opens on the slider and switches between comparison and single views', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const mode = (name: string) => view.getByRole('button', { name, exact: true });
  await expect(mode('Slider')).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByRole('button', { name: 'X-ray', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const names = await view
    .getByRole('group')
    .evaluateAll((groups) =>
      groups.slice(0, 2).map((group) => [...group.querySelectorAll('button')].map((b) => b.title)),
    );
  expect(names).toEqual([
    ['Slider', 'Overlay', 'Side by side'],
    ['Web font', 'Adjusted fallback', 'Plain fallback'],
  ]);
  await view.getByRole('button', { name: 'X-ray', exact: true }).click();
  await mode('Overlay').click();
  await expect(mode('Overlay')).toHaveAttribute('aria-pressed', 'true');
  await expect(view.locator('.ff-article-view__overlay > .ff-article')).toHaveCount(2);
  await expect(view.locator('.ff-article--ghost')).toHaveAttribute('aria-hidden', 'true');

  await mode('Side by side').click();
  await expect(mode('Side by side')).toHaveAttribute('aria-pressed', 'true');
  await expect(view.locator('.ff-article-view__side > figure')).toHaveCount(2);

  await mode('Web font').click();
  await expect(view.locator('.ff-article:not([data-probe])')).toHaveCount(1);
  await expect(view.locator('.ff-article:not([data-probe])')).toHaveCSS(
    'font-family',
    /ff-web-source-sans-pro/,
  );
  await mode('Adjusted fallback').click();
  await expect(view.locator('.ff-article:not([data-probe])')).toHaveCSS('font-family', /Fallback/);
  await mode('Plain fallback').click();
  await expect(view.locator('.ff-article:not([data-probe])')).toHaveCSS(
    'font-family',
    /sans-serif/,
  );

  await openSettings(view, 'Text and layout');
  await view.getByLabel(/Text size/).fill('24');
  await expect(view.locator('.ff-article:not([data-probe])')).toHaveCSS('font-size', '24px');
  await view.getByLabel(/Line height/).fill('2');
  await expect(view.locator('.ff-article:not([data-probe])')).toHaveCSS('line-height', '48px');
});

test('a background image sits behind the preview text and is validated', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  await openSettings(view, 'Background image');
  const input = view.getByLabel('Choose an image');
  const article = view.locator('.ff-article:not([data-probe])').first();
  await expect(article).toHaveCSS('background-image', 'none');
  await expect(view.getByLabel('Horizontal position')).toBeDisabled();

  await input.setInputFiles({
    name: 'note.png',
    mimeType: 'image/png',
    buffer: Buffer.from('hello'),
  });
  await expect(
    view.getByRole('alert').filter({ hasText: 'Use a PNG, JPEG, WebP or GIF' }),
  ).toBeVisible();
  await input.setInputFiles({
    name: 'big.png',
    mimeType: 'image/png',
    buffer: Buffer.concat([TINY_PNG, Buffer.alloc(9 * 1024 * 1024)]),
  });
  await expect(view.getByRole('alert')).toContainText('larger than 8 MB');
  await expect(article).toHaveCSS('background-image', 'none');

  await input.setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: TINY_PNG });
  await expect(view.getByRole('alert')).toHaveCount(0);
  await expect(article).toHaveCSS('background-image', /url\("blob:/);
  await view.getByLabel('Horizontal position').fill('25');
  await expect(article).toHaveCSS('background-position', /25%/);
  await view.getByLabel('Fade').fill('80');
  await expect(view.locator('output[for="ff-bg-fade"]')).toHaveText('80%');
  await view.getByRole('combobox', { name: 'Fit' }).click();
  await page.getByRole('option', { name: 'Contain' }).click();
  await expect(article).toHaveCSS('background-size', /auto, contain/);
  expect((await new AxeBuilder({ page }).include('.ff-article-view').analyze()).violations).toEqual(
    [],
  );

  await view.getByRole('button', { name: 'Remove image' }).click();
  await expect(article).toHaveCSS('background-image', 'none');
});

test('right sidebar headers carry an icon and the overlay layers panel explains itself', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/en/');
  await waitForGenerator(page);
  const aside = page.locator('#ff-article-settings');
  if (!(await aside.isVisible())) await page.locator('.ff-toolbar__settings-toggle').click();
  await openPopover(aside, 'Overlay layers');
  await expect(aside.getByText('Add a font, then switch')).toBeVisible();
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  if (!(await aside.isVisible())) await page.locator('.ff-toolbar__settings-toggle').click();
  const headers = aside.locator('.ff-dock__toggle');
  await expect(aside.getByRole('button', { name: 'Font features and axes' })).toBeVisible();
  await expect(aside.locator('.ff-dock__toggle svg')).toHaveCount(await headers.count());
  await openPopover(aside, 'Overlay layers');
  const layers = aside.getByRole('group', { name: 'Overlay layers' });
  const note = aside.getByText('switch to the “Overlay” view mode');
  await expect(note).toBeVisible();
  await expect(layers).toHaveAccessibleDescription(/switch to the “Overlay” view mode/);
  await page
    .getByRole('region', { name: 'Article' })
    .getByRole('button', { name: 'Overlay', exact: true })
    .click();
  await expect(note).toHaveCount(0);
  await expect(layers).toBeEnabled();
});

test('the inspect tools draw, fade and compare the web font and the fallback', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  await view.getByRole('button', { name: 'Overlay', exact: true }).click();
  await view.getByRole('button', { name: 'X-ray', exact: true }).click();
  const inspect = view.getByRole('button', { name: /^Settings/ });
  const openInspect = async (panel: string) => {
    await openSettings(view, panel);
  };
  const layer = (name: string) => view.getByRole('group', { name, exact: true });
  const ghost = view.locator('.ff-article--ghost');
  await expect(ghost).toHaveAttribute('data-render', 'outline');

  await openInspect('Overlay layers');
  await choose(layer('Adjusted fallback').getByLabel('Drawing'), 'fill');
  await expect(ghost).toHaveAttribute('data-render', 'fill');
  await choose(layer('Adjusted fallback').getByLabel('Drawing'), 'outline');
  await layer('Adjusted fallback').getByLabel('Opacity').fill('40');
  await expect(ghost).toHaveCSS('opacity', '0.4');
  await layer('Adjusted fallback').getByLabel('Width').fill('3');
  await expect(ghost).toHaveCSS('--ff-layer-stroke', '3px');
  await choose(layer('Adjusted fallback').getByLabel('Colour'), 'red');
  await expect(ghost).toHaveCSS('-webkit-text-stroke-color', /^rgb/);

  await openInspect('Guide lines');
  await view.getByRole('button', { name: 'Glyph boxes' }).click();
  await expect(view.getByRole('button', { name: 'Glyph boxes' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(view.locator('.ff-article:not([data-probe]) canvas.ff-article__boxes')).toHaveCount(
    2,
  );

  await inspect.click();
  await expect(inspect).toHaveAttribute('aria-expanded', 'false');
  await view.getByRole('button', { name: 'Side by side', exact: true }).click();
  const side = view.locator('.ff-article-view__side');
  const rows = () =>
    side.evaluate(
      (node) => new Set([...node.children].map((child) => child.getBoundingClientRect().top)).size,
    );
  await expect.poll(rows).toBe(1);
  await view.getByRole('button', { name: 'Top and bottom', exact: true }).click();
  await expect.poll(rows).toBe(2);
  const body = view.locator('.ff-article:not([data-probe])').first();
  const guides = () => body.evaluate((node) => node.style.getPropertyValue('--ff-guides'));
  await expect.poll(guides).toBe('');
  await openInspect('Guide lines');
  await view.getByRole('button', { name: 'Baseline', exact: true }).click();
  await expect.poll(guides).toContain('--ff-guide-baseline');
  expect(await guides()).not.toContain('--ff-guide-cap');
  await view.getByRole('button', { name: 'Cap height', exact: true }).click();
  await expect.poll(guides).toContain('--ff-guide-cap');
});

test('WebMCP tools drive the generator when the browser offers modelContext', async ({ page }) => {
  await page.addInitScript(() => {
    const tools: Record<
      string,
      { execute: (input: object) => Promise<{ content: { text: string }[] }> }
    > = {};
    (window as unknown as { __tools: typeof tools }).__tools = tools;
    (document as unknown as { modelContext: unknown }).modelContext = {
      registerTool: (tool: { name: string; execute: never }) => {
        tools[tool.name] = tool;
      },
    };
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const call = (name: string, input: object = {}) =>
    page.evaluate(
      async ([toolName, toolInput]) => {
        const tools = (
          window as unknown as {
            __tools: Record<
              string,
              { execute: (i: object) => Promise<{ content: { text: string }[] }> }
            >;
          }
        ).__tools;
        return (
          (await tools[toolName as string]?.execute(toolInput as object))?.content[0]?.text ?? ''
        );
      },
      [name, input] as const,
    );
  await expect.poll(() => call('list-fonts')).toContain('Source Sans Pro');
  const fontsList = JSON.parse(await call('list-fonts'));
  expect(fontsList[0].scripts).toContain('latin');
  await expect.poll(() => call('get-css')).toContain('@font-face');
  expect(await call('get-export', { format: 'tailwind' })).toContain('@theme');
  expect(await call('explain-setting', { topic: 'layout-shift' })).toContain('CLS');
  expect(
    await call('set-fallbacks', {
      fontId: fontsList[0].id,
      system: 'windows',
      fonts: 'arial,segoe-ui',
    }),
  ).toContain('were set');
  await expect(page.getByRole('status').filter({ hasText: 'An assistant changed' })).toHaveText(
    /fallbacks of Windows/,
  );
  await expect.poll(() => call('get-css')).toContain('Source Sans Pro Fallback Segoe UI');
  expect(
    await call('set-fallbacks', {
      fontId: fontsList[0].id,
      system: 'windows',
      fonts: 'not-a-font',
    }),
  ).toContain('Unknown');
  await call('set-audience', { query: 'chrome 120' });
  await openStep(page, 'audience');
  await expect(queryField(page)).toHaveAttribute('data-query', 'chrome 120');
  await expect(page.getByRole('status').filter({ hasText: 'An assistant asked' })).toHaveText(
    /chrome 120/,
  );
  await expect
    .poll(async () => JSON.parse(await call('get-audience')).browsers[0]?.entry)
    .toContain('chrome');
});

test('a step panel that scrolls shows an edge shadow only on the side with more content', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openStep(page, 'tuning');
  const shadow = page.locator('#ff-dock .ff-dock__panel:not([hidden]) .ff-shadow');
  await expect(shadow).toHaveAttribute('data-bottom', 'true');
  await expect(shadow).toHaveAttribute('data-top', 'false');
  await shadow.locator('.ff-shadow__scroll').evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(shadow).toHaveAttribute('data-top', 'true');
  await expect(shadow).toHaveAttribute('data-bottom', 'false');
  await expect(shadow.locator('.ff-shadow__edge[data-edge="top"]')).toHaveCSS(
    'pointer-events',
    'none',
  );
});

test('the article and the right sidebar show a shadow on the sides with more content', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto('/en/');
  await waitForGenerator(page);
  const article = page.locator('.ff-shadow--page');
  await expect(article).toHaveAttribute('data-bottom', 'true');
  await expect(article).toHaveAttribute('data-top', 'false');
  const fade = article.locator('> .ff-shadow__edge[data-edge="bottom"]');
  await expect(fade).toBeVisible();
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(fade).toBeHidden();
  await page.emulateMedia({ forcedColors: 'none' });
  await page.setViewportSize({ width: 800, height: 700 });
  await expect(fade).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(article).toHaveAttribute('data-top', 'true');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(article).toHaveAttribute('data-bottom', 'false');
  await page.evaluate(() => window.scrollTo(0, 0));

  await page.setViewportSize({ width: 1280, height: 460 });
  await page.locator('.ff-toolbar__settings-toggle').click();
  const aside = page.locator('#ff-article-settings');
  await aside.getByRole('button', { name: 'Text and layout' }).click();
  const shadow = aside.locator('.ff-dock__panel:not([hidden]) > .ff-shadow');
  await expect(aside.locator('.ff-dock__panel:not([hidden])')).toHaveCount(1);
  await expect
    .poll(async () => {
      const box = await aside.boundingBox();
      return box ? box.y + box.height : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(460);
  await expect(shadow).toHaveAttribute('data-bottom', 'true');
  await shadow.locator('> .ff-shadow__scroll').evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(shadow).toHaveAttribute('data-top', 'true');
  await expect(shadow).toHaveAttribute('data-bottom', 'false');
});

test('a dropdown list that scrolls shows an edge shadow on the side with more options', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 348 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'windows');
  await openStep(page, 'tuning');
  await page.getByLabel('Fallback font 1', { exact: true }).click();
  const shadow = page.locator('.ff-select__list .ff-shadow');
  await expect(shadow).toHaveAttribute('data-bottom', 'true');
  await expect(shadow).toHaveAttribute('data-top', 'false');
  await shadow.locator('.ff-shadow__scroll').evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(shadow).toHaveAttribute('data-top', 'true');
  await expect(shadow).toHaveAttribute('data-bottom', 'false');
});

test('the loupe shows the comparison only under the lens', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const loupe = view.getByRole('application', { name: /^X-ray:/ });
  await expect(loupe).toBeVisible();
  await loupe.evaluate((node) => node.scrollIntoView({ block: 'start' }));
  const radius = () =>
    loupe.evaluate((node) => Number.parseFloat(node.style.getPropertyValue('--ff-lens-r') || '0'));
  expect(await radius()).toBe(0);
  const box = await loupe.boundingBox();
  if (!box) throw new Error('no loupe');
  await page.mouse.move(box.x + 200, box.y + 150);
  await expect.poll(radius).toBe(100);
  await expect(loupe.locator('.ff-article-view__lens')).toHaveCSS('pointer-events', 'none');
  await page.mouse.move(1, 1);
  await expect.poll(radius).toBe(0);
  await loupe.focus();
  await expect.poll(radius).toBe(100);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect.poll(radius).toBe(0);

  await page.mouse.move(box.x + 200, box.y + 150);
  await expect.poll(radius).toBe(100);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Shift');
  await expect.poll(radius).toBe(110);
  await page.mouse.move(1, 1);
  await expect(loupe.locator('.ff-article-view__ring')).toBeHidden();
});

test('the lens ring is painted above the lens and below the compare divider', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const loupe = view.getByRole('application', { name: /^X-ray:/ });
  await loupe.evaluate((node) => node.scrollIntoView({ block: 'start' }));
  await loupe.focus();
  await expect(loupe.locator('.ff-article-view__ring')).toBeVisible();
  const painted = await loupe.evaluate((node) => {
    const part = (name: string) => node.querySelector<HTMLElement>(`.ff-article-view__${name}`);
    const ring = part('ring');
    const lens = part('lens');
    const divider = part('divider');
    if (!ring || !lens || !divider) throw new Error('no lens');
    lens.removeAttribute('inert');
    lens.style.pointerEvents = 'auto';
    ring.style.pointerEvents = 'auto';
    const box = ring.getBoundingClientRect();
    const line = divider.getBoundingClientRect();
    const at = (x: number, y: number) => document.elementFromPoint(x, y)?.className;
    return {
      edge: at(box.left + 1, box.top + box.height / 2),
      divider: divider.contains(
        document.elementFromPoint(line.left + line.width / 2, box.top + box.height / 2),
      ),
      inside: line.left > box.left && line.right < box.right,
    };
  });
  expect(painted).toEqual({
    edge: 'ff-article-view__ring',
    divider: true,
    inside: true,
  });
});

test('comparison views stay unavailable until a web font is added', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const mode = (name: string) => view.getByRole('button', { name, exact: true });
  for (const name of ['Slider', 'Overlay', 'Side by side', 'X-ray', 'Top and bottom']) {
    await expect(mode(name), name).toBeDisabled();
    await expect(mode(name), name).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(view.getByRole('slider', { name: /^Divider/ })).toHaveCount(0);
  await expect(view.getByRole('application')).toHaveCount(0);
  await expect(view.locator('.ff-article:not([data-probe])')).toHaveCount(1);

  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect(view.getByRole('slider', { name: /^Divider/ })).toBeVisible();
  await expect(mode('Slider')).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByRole('application', { name: /^X-ray:/ })).toBeVisible();
});

test('the x-ray lens follows the pointer in every layout and stays under the divider', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  await expect(view.getByRole('button', { name: 'X-ray', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const loupe = view.getByRole('application', { name: /^X-ray:/ });
  const radius = () =>
    loupe.evaluate((node) => Number.parseFloat(node.style.getPropertyValue('--ff-lens-r') || '0'));
  for (const layout of ['Overlay', 'Side by side', 'Slider', 'Web font', 'Plain fallback']) {
    await view.getByRole('button', { name: layout, exact: true }).click();
    await loupe.evaluate((node) => node.scrollIntoView({ block: 'start' }));
    const box = await loupe.boundingBox();
    if (!box) throw new Error(`no stage in ${layout}`);
    await page.mouse.move(1, 1);
    await expect.poll(radius, layout).toBe(0);
    const x = layout === 'Side by side' ? box.x + box.width * 0.75 : box.x + box.width / 2;
    await page.mouse.move(x, box.y + 200);
    await expect.poll(radius, layout).toBe(100);
    const pane = await loupe.locator('.ff-article-view__lens-pane').boundingBox();
    expect(pane?.width, layout).toBeGreaterThan(300);
    if (layout === 'Slider') {
      await expect(loupe.locator('.ff-article-view__lens')).toHaveCSS('z-index', '3');
      await expect(loupe.locator('.ff-article-view__divider')).toHaveCSS('z-index', '4');
    }
    if (layout === 'Side by side') {
      const under = await loupe.locator('[data-pane] > .ff-article').nth(1).boundingBox();
      expect(Math.abs((pane?.y ?? 0) - (under?.y ?? 99))).toBeLessThan(1);
    }
  }
});

test('the dock mirrors step and disclosure glyphs in RTL at both breakpoints', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
  });
  const buttons = page.locator('#ff-dock .ff-dock__heading button');
  const first = buttons.first();
  const last = buttons.last();
  for (const width of [1500, 800]) {
    await page.setViewportSize({ width, height: 900 });
    for (const button of [first, last]) {
      if ((await button.getAttribute('aria-expanded')) === 'true') await button.click();
      for (const open of [false, true]) {
        if (open) await button.click();
        const glyph = await button.evaluate((node) => getComputedStyle(node, '::before').content);
        expect(glyph).toContain(open ? '▾' : '◂');
      }
      await button.click();
    }
  }
});

test('the slider and the x-ray lens are mirrored in a right-to-left page', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
  });
  const view = page.getByRole('region', { name: 'Article' });
  await view.getByRole('button', { name: 'Slider', exact: true }).click();
  const divider = view.getByRole('slider', { name: /^Divider/ });
  const stage = view.locator('.ff-article-view__slider');
  await divider.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await divider.focus();
  await page.keyboard.press('Home');
  const edge = await divider.boundingBox();
  const bounds = await stage.boundingBox();
  expect((edge?.x ?? 0) + (edge?.width ?? 0) / 2).toBeGreaterThan(
    (bounds?.x ?? 0) + (bounds?.width ?? 0) - 20,
  );
  await page.keyboard.press('ArrowLeft');
  await expect(divider).toHaveAttribute('aria-valuenow', '2');

  await view.getByRole('button', { name: 'Side by side', exact: true }).click();
  const loupe = view.getByRole('application', { name: /^X-ray:/ });
  const box = await loupe.boundingBox();
  if (!box) throw new Error('no stage');
  await page.mouse.move(box.x + box.width * 0.25, box.y + 200);
  const pane = await loupe.locator('.ff-article-view__lens-pane').boundingBox();
  const under = await loupe.locator('[data-pane] > .ff-article').nth(1).boundingBox();
  expect(Math.abs((pane?.x ?? 0) - (under?.x ?? 99999))).toBeLessThan(1);
});

test('the preview width is resized by drag and keys to simulate narrower screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const handle = view.getByRole('slider', { name: /^Preview width/ });
  const frame = view.locator('.ff-article-view__frame');
  await frame.evaluate((node) =>
    window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY + 200),
  );
  const full = (await frame.boundingBox())?.width ?? 0;
  expect(full).toBeGreaterThan(1000);
  await expect(frame).not.toHaveAttribute('data-constrained', '');

  const box = await handle.boundingBox();
  if (!box) throw new Error('no handle');
  await page.mouse.move(box.x + box.width / 2, 450);
  await page.mouse.down();
  await page.mouse.move(box.x - 600, 450);
  await page.mouse.up();
  await expect(frame).toHaveAttribute('data-constrained', '');
  const narrowed = (await frame.boundingBox())?.width ?? 0;
  expect(narrowed).toBeGreaterThan(320);
  expect(narrowed).toBeLessThan(full - 400);

  await handle.focus();
  await page.keyboard.press('Home');
  await expect(handle).toHaveAttribute('aria-valuenow', '320');
  await page.keyboard.press('ArrowRight');
  await expect(handle).toHaveAttribute('aria-valuenow', '336');
  await page.keyboard.press('End');
  await expect(frame).not.toHaveAttribute('data-constrained', '');
});

test('choosing a device sets the preview width and measures the layout shift at it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const frame = view.locator('.ff-article-view__frame');
  const handle = view.getByRole('slider', { name: /^Preview width/ });
  const score = /CLS.*\d\.\d{3}/;
  const status = view.getByRole('status').filter({ hasText: score });
  await expect(status).toBeVisible({ timeout: 20_000 });
  await expect(status).not.toContainText('375px');
  await expect
    .poll(() => listed(view.getByLabel('Emulation')), { timeout: 20_000 })
    .toMatch(/iPhone SE \(375 × 667\)\s*🟢 \d\.\d{3}/);

  await choose(view.getByLabel('Emulation'), 'iphone-se');
  await expect(frame).toHaveAttribute('data-constrained', '');
  await expect(handle).toHaveAttribute('aria-valuenow', '375');
  await expect(status).toContainText('375px', { timeout: 20_000 });
  await expect(status).toContainText(score);

  await handle.focus();
  await page.keyboard.press('ArrowRight');
  await expect(view.getByLabel('Emulation')).toContainText('Responsive');
  await expect(status).toContainText('391px', { timeout: 20_000 });

  await choose(view.getByLabel('Emulation'), 'responsive');
  await expect(frame).not.toHaveAttribute('data-constrained', '');
  await expect(status).not.toContainText('391px', { timeout: 20_000 });
});

test('the slider moves the divider by drag and keys, vertically or horizontally', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  await view.getByRole('button', { name: 'Slider', exact: true }).click();
  const divider = view.getByRole('slider', { name: /^Divider/ });
  await divider.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await divider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '52');
  await page.keyboard.press('End');
  await expect(divider).toHaveAttribute('aria-valuenow', '100');
  await page.keyboard.press('PageUp');
  await expect(divider).toHaveAttribute('aria-valuenow', '90');

  const box = await divider.boundingBox();
  if (!box) throw new Error('no divider');
  const wrap = await view.locator('.ff-article-view__slider').boundingBox();
  if (!wrap) throw new Error('no slider');
  await page.mouse.move(box.x + box.width / 4, 400);
  await page.mouse.down();
  await page.mouse.move(wrap.x + wrap.width * 0.25, 400);
  await page.mouse.up();
  const value = Number(await divider.getAttribute('aria-valuenow'));
  expect(value).toBeGreaterThan(20);
  expect(value).toBeLessThan(30);

  await view.getByRole('button', { name: 'Top and bottom' }).click();
  await expect(divider).toHaveAttribute('aria-orientation', 'vertical');
  await divider.focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await expect(divider).toHaveAttribute('aria-valuenow', '2');
});

test('dropdowns and their options show a hover state', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  await openSettings(view, 'Text and layout');
  const trigger = view.getByLabel('Text wrapping');
  const background = (locator: typeof trigger) =>
    locator.evaluate((node) => getComputedStyle(node).backgroundColor);
  await expect(view.locator('.ff-article:not([data-probe])').first()).toBeVisible();
  await page.mouse.move(1, 1);
  const idle = await background(trigger);
  await expect(async () => {
    await trigger.hover();
    expect(await background(trigger)).not.toBe(idle);
  }).toPass();
  await expect(async () => {
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
    const option = page.getByRole('option').nth(2);
    const box = await option.boundingBox();
    if (!box) throw new Error('the list is not open');
    await page.mouse.move(1, 1);
    const optionIdle = await background(option);
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    expect(await background(option)).not.toBe(optionIdle);
  }).toPass();
});

test('the text wrapping control changes the article', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const article = view.locator('.ff-article:not([data-probe])').first();
  await openSettings(view, 'Text and layout');
  await choose(view.getByLabel('Text wrapping'), 'balance');
  await expect(article).toHaveCSS('text-wrap-mode', 'wrap');
  await expect(article).toHaveCSS('text-wrap-style', 'balance');
});

test('the article follows the interface language and loads its text on demand', async ({
  page,
}) => {
  for (const [locale, lang, direction] of [
    ['ar', 'ar', 'rtl'],
    ['th', 'th', 'ltr'],
    ['zh', 'zh-Hans', 'ltr'],
    ['ja', 'ja', 'ltr'],
    ['es', 'es', 'ltr'],
    ['pt', 'pt', 'ltr'],
    ['vi', 'vi', 'ltr'],
  ] as const) {
    await page.goto(`/${locale}/`);
    const article = page.locator('.ff-article-view .ff-article:not([data-probe])').first();
    await expect(article).toHaveAttribute('lang', lang);
    await expect(article).toHaveAttribute('dir', direction);
    await expect(article.locator('.ff-article__title').last()).not.toBeEmpty();
    const sample = article.locator('.ff-article__emoji');
    await expect(sample).toHaveText('😀 🌈 ❤️ 👍🏽 👩🏽‍💻 👨‍👩‍👧‍👦 🇨🇾 🇯🇵 1️⃣ #️⃣');
    await expect(sample).toHaveAttribute('aria-hidden', 'true');
    await expect(sample.locator('span')).toHaveAttribute('dir', 'ltr');
    await expect(sample).toHaveCSS('direction', direction);
    await expect(article.locator(':scope > section:last-child .ff-article__glyphs')).toBeVisible();
    await expect(article.locator(':scope > section:last-child > :last-child')).toHaveClass(
      /ff-article__emoji/,
    );
  }
});

for (const [locale, title] of [
  ['es', 'Por qué salta la página cuando se carga una fuente'],
  ['pt', 'Por que a página pula quando uma fonte é carregada'],
  ['vi', 'Vì sao trang bị xê dịch khi phông chữ tải xong'],
] as const) {
  test(`${locale}: preview displays its translated article`, async ({ page }) => {
    await page.goto(`/${locale}/`);
    const article = page.locator('.ff-article-view .ff-article:not([data-probe])').first();
    await expect(article).toHaveAttribute('lang', locale);
    const articleTitle = article.locator('.ff-article__title').last();
    await expect(articleTitle).toHaveText(title);
    await expect(articleTitle).not.toHaveText('Why the page jumps when a font loads');
  });
}

test('an old link that chose a sample text opens in the interface language', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const payload = await encodeLink(page, { v: 1, view: { article: 'ja', size: 24 } });
  await page.goto(`/en/#s=${payload}`);
  await page.reload();
  await waitForGenerator(page);
  const article = page.locator('.ff-article-view .ff-article:not([data-probe])').first();
  await expect(article).toHaveCSS('font-size', '24px');
  await expect(article).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('alert').filter({ hasText: /link/i })).toHaveCount(0);
});

test('the CSS stays reachable while the article is large', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openStep(page, 'export');
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toBeInViewport();
  const box = await code.boundingBox();
  expect(box?.height).toBeGreaterThan(40);
});

test('a font with few Latin glyphs warns about coverage and previews its own glyphs', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const font = buildFont(
    [
      [0x61, 0x61, 1],
      [0x65, 0x65, 2],
      [0x74, 0x74, 3],
      [0x16a0, 0x16b3, 4],
    ],
    30,
  );
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles({
    name: 'runes.ttf',
    mimeType: 'font/ttf',
    buffer: Buffer.from(font),
  });
  await expect(page.getByRole('status').filter({ hasText: 'Covered share' })).toBeVisible();
  await closePanels(page);
  await expect(page.locator('.ff-article__missing:visible').first()).toBeVisible();
});

test('the audience editor resolves presets and reports invalid queries', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  const list = page.getByRole('list', { name: 'Resolved browsers' });
  await expect(list).toContainText('Chrome');
  await expect(page.getByText('Audience (browsers)')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Result', level: 3 })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Browsers \(\d+\)$/, level: 4 })).toBeVisible();
  await expect(page.getByText(/Browser data up to/)).toBeVisible();

  const query = page.getByLabel('Add a query');
  await fillQuery(page, 'chrome 120');
  await expect(list.getByRole('listitem')).toHaveCount(1);

  await fillQuery(page, 'not a query');
  await expect(page.getByRole('status').filter({ hasText: 'not valid' })).toBeVisible();
  await expect(query).toHaveAttribute('aria-invalid', 'true');

  await page.getByRole('button', { name: 'defaults', exact: true }).click();
  await expect(queryField(page)).toHaveAttribute('data-query', 'not a query, defaults');
  await page.getByRole('button', { name: 'Remove: not a query' }).click();
  await expect(queryField(page)).toHaveAttribute('data-query', 'defaults');
  await expect(list).toBeVisible();
});

test('the audience editor passes axe when open', async ({ page }) => {
  await page.goto('/ru/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  await expect(page.getByRole('list', { name: 'Подходящие браузеры' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('imported usage statistics enable "in my stats" queries and report ignored entries', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  const upload = (content: string) =>
    page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: 'browserslist-stats.json',
      mimeType: 'application/json',
      buffer: Buffer.from(content),
    });

  await upload('not json');
  await expect(page.getByText('not valid JSON')).toBeVisible();

  await upload(JSON.stringify({ chrome: { '120': 0.2 } }));
  await expect(page.getByText(/reaches the 0.5% share/)).toBeVisible();
  await expect(queryField(page)).toHaveAttribute('data-query', 'baseline widely available');

  await upload(
    JSON.stringify({
      chrome: { '120': 60, '119': 3, '1': 1 },
      firefox: { '121': 10 },
      nope: { '1': 1 },
    }),
  );
  await expect(page.getByText(/3 statistics entries loaded/)).toBeVisible();
  await expect(page.getByText(/Ignored unknown browsers: nope/)).toBeVisible();
  await expect(page.getByText(/Ignored 1 unknown versions, for example: chrome 1/)).toBeVisible();
  await expect(queryField(page)).toHaveAttribute('data-query', '> 0.5% in my stats');
  await expect(page.getByText('Covers 73.0% of your traffic')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove: > 0.5% in my stats' })).toBeVisible();

  await page.getByRole('button', { name: 'Remove my statistics' }).click();
  await expect(page.getByRole('button', { name: 'Import browserslist-stats.json' })).toBeFocused();
  await expect(queryField(page)).toHaveAttribute('data-query', 'baseline widely available');
  await expect(page.getByRole('link', { name: 'browserslist-ga', exact: true })).toBeVisible();
});

test('system shares follow the query and the tag controls edit it', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  await fillQuery(page, 'safari 17, ios_saf 17.0-17.1');
  const shares = page.getByRole('list', { name: 'Estimated audience by system' });
  await expect(shares).toContainText('macOS');
  await expect(shares).toContainText('iOS and iPadOS');
  await expect(shares).not.toContainText('Windows');

  await fillQuery(page, 'firefox 120');
  await expect(shares).toContainText('Windows');

  await page.getByRole('button', { name: 'firefox', exact: true }).hover();
  await page.getByRole('button', { name: 'Exclude firefox', exact: true }).click();
  await expect(queryField(page)).toHaveAttribute('data-query', 'firefox 120, not firefox > 0');
  await page.getByRole('button', { name: 'Remove: not firefox > 0' }).click();
  await expect(queryField(page)).toHaveAttribute('data-query', 'firefox 120');
  await page.getByRole('button', { name: '> 1%', exact: true }).click();
  await expect(queryField(page)).toHaveAttribute('data-query', 'firefox 120, > 1%');
});

for (const [name, width] of [
  ['desktop', 1280],
  ['phone', 320],
] as const) {
  test(`the exclude buttons stay inside their tags and never overlap on the ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/en/');
    await waitForGenerator(page);
    await openStep(page, 'audience');
    const boxes = await page.locator('.ff-quick').evaluateAll((items) =>
      items.map((item) => {
        const rect = item.getBoundingClientRect();
        const not = item.querySelector('.ff-quick__not')?.getBoundingClientRect();
        return {
          rect,
          inside: not ? not.left >= rect.left && not.right <= rect.right : true,
          target: not ? not.width >= 24 && not.height >= 24 : true,
        };
      }),
    );
    expect(boxes.length).toBeGreaterThan(10);
    expect(boxes.every((box) => box.inside && box.target)).toBe(true);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart =
          a.rect.right <= b.rect.left + 0.5 ||
          b.rect.right <= a.rect.left + 0.5 ||
          a.rect.bottom <= b.rect.top + 0.5 ||
          b.rect.bottom <= a.rect.top + 0.5;
        expect(apart).toBe(true);
      }
    }
  });
}

test('operating system tags drop a system from the audience', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  const shares = page.getByRole('list', { name: 'Estimated audience by system' });
  await expect(shares).toContainText('Linux');
  await page.getByRole('button', { name: 'Linux', exact: true }).hover();
  await page.getByRole('button', { name: 'Exclude Linux', exact: true }).click();
  await expect(queryField(page)).toHaveAttribute(
    'data-query',
    'baseline widely available, not os linux',
  );
  await expect(shares).not.toContainText('Linux');
  await expect(page.getByRole('heading', { name: /^Operating systems \(\d+\)$/ })).toBeVisible();
});

test('typing, pasting and dropping a .browserslist file turn into tags', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  const query = queryField(page);
  const input = page.getByLabel('Add a query');
  await input.fill('chrome 120');
  await input.press('Enter');
  await expect(query).toHaveAttribute('data-query', 'baseline widely available, chrome 120');

  await input.fill('');
  await input.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text', '# targets\nsafari 17\nlast 2 firefox versions');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
  });
  await expect(query).toHaveAttribute(
    'data-query',
    'baseline widely available, chrome 120, safari 17, last 2 firefox versions',
  );

  await page.evaluate(async () => {
    const file = new File(['> 1%\nnot dead\n'], '.browserslistrc');
    const data = new DataTransfer();
    data.items.add(file);
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: data, bubbles: true }));
    window.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(query).toHaveAttribute('data-query', '> 1%, not dead');
  await expect(page.getByText('Loaded 2 queries from .browserslistrc.')).toBeAttached();
});

test('dropping several browserslist files merges their queries', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['> 1%\nnot dead\n'], '.browserslistrc'));
    data.items.add(new File(['not dead\nsafari 17\n'], '.browserslist'));
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: data, bubbles: true }));
    window.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(queryField(page)).toHaveAttribute('data-query', '> 1%, not dead, safari 17');
  await expect(
    page.getByText('Loaded 3 queries from .browserslistrc, .browserslist.'),
  ).toBeAttached();
});

test('the audience file buttons and drops fill the query and the statistics', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  const query = queryField(page);

  await page
    .locator('input[type="file"]:not([accept])')
    .last()
    .setInputFiles({
      name: '.browserslistrc',
      mimeType: 'text/plain',
      buffer: Buffer.from('> 2%'),
    });
  await expect(query).toHaveAttribute('data-query', '> 2%');
  await expect(page.getByText('Loaded 1 queries from .browserslistrc.')).toBeVisible();

  await page.evaluate(() => {
    const file = new File([JSON.stringify({ chrome: { '120': 60 } })], 'browserslist-stats.json');
    const data = new DataTransfer();
    data.items.add(file);
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: data, bubbles: true }));
    window.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(query).toHaveAttribute('data-query', '> 0.5% in my stats');
  await expect(page.getByText(/1 statistics entries loaded/)).toBeVisible();

  const filters = page.locator('.ff-audience__filters');
  const results = page.locator('.ff-audience__results');
  const filtersBox = await filters.boundingBox();
  const resultsBox = await results.boundingBox();
  expect(filtersBox?.y).toBeLessThan(resultsBox?.y ?? 0);
});

test('a system can have several ordered fallbacks', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'windows');
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await choose(page.getByLabel('Fallback font 1', { exact: true }), 'segoe-ui');
  await expect(page.getByLabel('Fallback font 2', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add fallback' }).click();
  const second = page.getByLabel('Fallback font 2', { exact: true });
  await expect(second).toBeVisible();
  await choose(second, 'arial');
  await expect(code).toContainText('"Source Sans Pro Fallback Segoe UI"');
  await expect(code).toContainText('"Source Sans Pro Fallback Arial"');
  await openSupport(page);
  await expect(
    page.getByRole('region', { name: 'Browser support' }).getByText('Segoe UI, Arial'),
  ).toBeVisible();
  await selectSystem(page, 'windows');
  await expect(
    page.getByLabel('Fallback font 1', { exact: true }).locator('option[value="arial"]'),
  ).toHaveCount(0);

  await choose(page.getByLabel('Adjust values of'), 'arial');
  const size = page.getByRole('spinbutton', { name: /Size adjust/ });
  await size.fill('120');
  await size.press('Enter');
  await expect(code).toContainText('size-adjust: 120%');

  await page.getByRole('button', { name: 'Remove: Fallback font 2' }).click();
  await expect(second).toHaveCount(0);
  await openSupport(page);
  await expect(
    page.getByRole('region', { name: 'Browser support' }).getByText(/^Segoe UI$/),
  ).toBeVisible();
});

test('the support matrix shows the audience by system with ranges, states and shifts', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openSupport(page);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('font-size-adjust');
  await expect(code).toContainText('line-height: 1.4');

  const matrix = page.getByRole('region', { name: 'Browser support' });
  await expect(matrix.getByRole('heading', { level: 3 }).first()).toBeVisible();
  await expect(matrix).toContainText('Safari');
  await expect(matrix).toContainText('Partly adjusted');
  await expect(matrix).toContainText(/\d+–\d+/);
  await expect(matrix.getByText(/CLS \d/).first()).toBeVisible();

  await openStep(page, 'audience');
  await fillQuery(page, 'chrome 120');
  await openSupport(page);
  await expect(matrix.getByRole('heading', { level: 4, name: /^Chrome/ }).first()).toBeVisible();
  await expect(matrix.getByRole('heading', { level: 4, name: /^Safari/ })).toHaveCount(0);
  await expect(code).not.toContainText('font-size-adjust');
});

test('a system can be switched off and then falls back to the generic family', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const matrix = page.getByRole('region', { name: 'Browser support' });
  await openSupport(page);
  await expect(matrix).not.toContainText('Generic fallback');
  await openStep(page, 'tuning');
  await page.getByRole('checkbox', { name: 'Include Android in the stack' }).uncheck();
  await openSupport(page);
  await expect(matrix).toContainText('Generic fallback');
  await expect(matrix.locator('[data-state="none"]').first()).toBeVisible();
  await openStep(page, 'tuning');
  await page.getByRole('checkbox', { name: 'Include Android in the stack' }).check();
  await openSupport(page);
  await expect(matrix).not.toContainText('Generic fallback');
});

test('the support matrix shows the shift with and without the CSS and the result can be verified', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openSupport(page);
  const matrix = page.getByRole('region', { name: 'Browser support' });
  await expect(matrix.locator('[data-rating]').first()).toBeVisible();
  await expect(matrix.getByText(/was \d/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Layout shift', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Verify on this device' }).click();
  await expect(page.getByText(/Measured in the browser/)).toBeVisible({ timeout: 25_000 });
});

test('spacing adds the fonts-loading CSS and script', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('.fonts-loading');
  await page.getByText('Spacing while fonts load').click();
  const compensate = page.getByRole('checkbox', {
    name: 'Compensate spacing while the font loads',
  });
  await compensate.uncheck();
  await expect(code).not.toContainText('fonts-loading');
  await compensate.check();
  const letter = page.getByRole('spinbutton', { name: /Letter spacing/ });
  await letter.fill('0.2');
  await letter.press('Enter');
  await expect(code).toContainText('.fonts-loading');
  await expect(code).toContainText('letter-spacing: 0.002em');
  await openExport(page);
  await choose(page.getByLabel('Format'), { label: 'Font Loading API script' });
  const script = page.getByRole('region', { name: 'font-loading.js' });
  await expect(script).toContainText("classList.add('fonts-loading')");
  await expect(script).toContainText(`'1em "Source Sans Pro"'`);
});

test('script stacks add :lang() rules for scripts the web font cannot draw', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('size-adjust');
  await expect(code).not.toContainText(':lang(');
  const group = page.getByRole('group', { name: 'Stacks for text the font cannot draw' });
  await expect(group.getByRole('checkbox', { name: /Latin|Cyrillic/ })).toHaveCount(0);
  await group.getByRole('checkbox', { name: /Arabic/ }).check();
  await expect(code).toContainText(
    ':lang(ar), :lang(fa), :lang(ur), :lang(ps), :lang(ckb), :lang(sd) {',
  );
  await expect(code).toContainText('"Geeza Pro"');
  await group.getByRole('checkbox', { name: /Arabic/ }).uncheck();
  await expect(code).not.toContainText(':lang(');
});

test('the emoji option adds system emoji fonts to the stack', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('size-adjust');
  await expect(code).not.toContainText('Emoji');
  const group = page.getByRole('group', { name: 'Stacks for text the font cannot draw' });
  await group.getByRole('checkbox', { name: 'Emoji and symbols' }).check();
  await expect(code).toContainText('Emoji"');
  await group.getByRole('checkbox', { name: 'Emoji and symbols' }).uncheck();
  await expect(code).not.toContainText('Emoji');
});

test('values are optimized automatically and pinned values stay', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'windows');
  await choose(page.getByLabel('Fallback font 1', { exact: true }), 'arial');
  await expect(page.getByRole('button', { name: 'Optimize for CLS' })).toHaveCount(0);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  const size = page.getByRole('spinbutton', { name: /Size adjust/ });
  await size.fill('108');
  await size.press('Enter');
  await expect(code).toContainText('size-adjust: 108%');
  await page.waitForTimeout(1500);
  await expect(code).toContainText('size-adjust: 108%');
  await expect(page.getByRole('checkbox', { name: 'Auto' }).nth(1)).toBeChecked();
});

test('opening and closing a step does not move the page content', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  const article = page.locator('.ff-article:not([data-probe])').first();
  await expect(article).toBeVisible();
  const top = async () => Math.round((await article.boundingBox())?.y ?? -1);
  const closed = await top();
  await openStep(page, 'audience');
  expect(await top()).toBe(closed);
  await closePanels(page);
  expect(await top()).toBe(closed);
});

test('the open step and the support section are collapsible and remembered', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const inputs = page.getByRole('button', { name: '1. Inputs' });
  await openStep(page, 'inputs');
  await expect(page.locator('#ff-settings')).toBeVisible();
  await inputs.click();
  await expect(inputs).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#ff-settings')).toBeHidden();
  await page.reload();
  await waitForGenerator(page);
  await expect(page.getByRole('button', { name: '1. Inputs' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await openStep(page, 'inputs');
  await expect(page.locator('#ff-settings')).toBeVisible();
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);

  await closePanels(page);
  const support = page.getByRole('button', { name: 'Browser support', exact: true });
  await expect(support).toHaveAttribute('aria-expanded', 'false');
  await support.click();
  await expect(page.getByRole('region', { name: 'Browser support' })).toBeVisible();
  await support.click();
  await expect(page.getByRole('region', { name: 'Browser support' })).toBeHidden();
});

test('the dock stays pinned to the top while the article scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1453, height: 800 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  await expect(page.locator('.ff-article:not([data-probe])').first()).toBeVisible();
  await page.mouse.wheel(0, 900);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  const dock = await page.locator('#ff-dock').boundingBox();
  expect(dock?.y).toBeLessThanOrEqual(16);
  await expect(page.getByRole('button', { name: '4. Export', exact: true })).toBeInViewport();
});

test('a system with a single known font explains why no fallback can be added', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'android');
  await expect(page.getByRole('button', { name: 'Add fallback' })).toBeDisabled();
  await expect(page.getByText(/no other fonts of this type are known yet/)).toBeVisible();
});

test('the unicode-range toggle limits the fallbacks to the covered characters', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('size-adjust');
  await page.getByRole('checkbox', { name: 'Fit each script separately' }).uncheck();
  await expect(code).not.toContainText('unicode-range');
  await page.getByRole('checkbox', { name: /Limit the fallbacks to the characters/ }).check();
  await expect(code).toContainText('unicode-range: U+');
  await page.getByRole('checkbox', { name: /Limit the fallbacks to the characters/ }).uncheck();
  await expect(code).not.toContainText('unicode-range');
});

test('the coverage section shows a Unicode map and a per-block table', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  await page.getByRole('button', { name: 'Glyph coverage', exact: true }).click();
  await expect(page.getByText(/code points in \d+ Unicode blocks/)).toBeVisible();
  const table = page.getByRole('table', { name: 'Glyph coverage per Unicode block' });
  await expect(table.getByRole('row', { name: /Basic Latin/ })).toBeVisible();
  const map = page.getByRole('group', { name: 'Unicode map of Basic Latin' });
  const status = page.locator('.ff-map__readout');
  await map.locator('[data-cp="65"]').hover();
  await expect(status).toContainText('U+0041 · A');
  await expect(status).toContainText('covered');
  await map.focus();
  await page.keyboard.press('ArrowRight');
  await expect(status).toContainText('U+0042 · B');
  await page.keyboard.press('ArrowUp');
  await expect(status).toContainText('U+0032');
});

test('the coverage section shows the advance, bounds and guides of the pointed glyph', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  await page.getByRole('button', { name: 'Glyph coverage', exact: true }).click();
  const section = page.locator('.ff-map');
  const diagram = section.getByRole('img', { name: /Metrics diagram for/ });
  await expect(diagram).toBeVisible();
  const before = await diagram.boundingBox();
  await section
    .getByRole('group', { name: 'Unicode map of Basic Latin' })
    .locator('[data-cp="65"]')
    .hover();
  await expect(section.getByRole('img', { name: 'Metrics diagram for A' })).toBeVisible();
  await expect(section.getByText('Advance', { exact: true })).toBeVisible();
  await expect(section.getByText('Ascender', { exact: true })).toBeVisible();
  await expect(section.getByText('Descender', { exact: true })).toBeVisible();
  await expect(section.locator('.ff-map__metric-value').first()).not.toHaveText(/^0 \//);
  await section.getByRole('group', { name: 'Unicode map of Basic Latin' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(section.getByRole('img', { name: 'Metrics diagram for B' })).toBeVisible();
  const after = await diagram.boundingBox();
  expect([after?.width, after?.height]).toEqual([before?.width, before?.height]);
  expect((await new AxeBuilder({ page }).include('.ff-map').analyze()).violations).toEqual([]);
});

test('the coverage section inspects unencoded and alternate glyph IDs', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  await page.getByRole('button', { name: 'Glyph coverage', exact: true }).click();
  const section = page.locator('.ff-map');
  await section.getByRole('combobox', { name: 'View' }).click();
  await page.getByRole('option', { name: 'Unencoded glyph IDs' }).click();
  await expect(section.getByText(/\d+ glyphs, \d+ without a character/)).toBeVisible();
  const ids = section.getByRole('group', { name: /^Glyph IDs, page 1 of/ });
  await expect(ids.locator('[data-gid]').first()).toBeVisible();
  await expect(section.getByRole('img', { name: /Metrics diagram for #\d+/ })).toBeVisible();
  await expect(section.getByText('Glyph ID', { exact: true })).toBeVisible();
  await expect(section.getByText('Bounds', { exact: true })).toBeVisible();
  await ids.focus();
  await page.keyboard.press('ArrowRight');
  await expect(section.locator('.ff-map__readout')).toContainText(/^Glyph ID \d+$/);
  await section.getByRole('combobox', { name: 'View' }).click();
  await page.getByRole('option', { name: 'Alternate glyphs' }).click();
  await expect(section.getByText('Feature', { exact: true })).toBeVisible();
  await expect(section.getByText('Replaces glyph', { exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.ff-map').analyze()).violations).toEqual([]);
});

for (const [name, width] of [
  ['desktop', 1500],
  ['phone', 320],
] as const) {
  test(`${name}: the emoji sample ends the article and adds no layout shift`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      const state = window as unknown as { shifts: number };
      state.shifts = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as {
          value: number;
          hadRecentInput: boolean;
        }[]) {
          if (!entry.hadRecentInput) state.shifts += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto('/en/');
    await waitForGenerator(page);
    await closePanels(page);
    const view = page.getByRole('region', { name: 'Article' });
    await expect(view.getByRole('button', { name: 'Specimen' })).toHaveCount(0);
    const shifts = () => page.evaluate(() => (window as unknown as { shifts: number }).shifts);
    await page.waitForTimeout(1000);
    expect(await shifts()).toBeLessThan(0.001);
    const above = () =>
      view.evaluate((root) =>
        ['.ff-toolbar', '.ff-article-view__frame'].map((selector) =>
          Math.round(root.querySelector(selector)?.getBoundingClientRect().top ?? -1),
        ),
      );
    const before = await above();
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
    await expect(
      view.getByRole('status').filter({ hasText: 'Your web font is loaded' }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const page0 = view.locator('.ff-article-view__slider .ff-article:not([data-probe])').first();
    const rows = page0.locator('.ff-article__cascade-row');
    await expect(rows).toHaveCount(8);
    const order = await page0.evaluate((root) => {
      const code = root.querySelector('.ff-article__code')?.getBoundingClientRect().bottom ?? 0;
      const cascade = root.querySelector('.ff-article__cascade')?.getBoundingClientRect().top ?? 0;
      return cascade >= code;
    });
    expect(order).toBe(true);
    await expect(page0.getByRole('heading', { name: 'Size cascade' })).toBeAttached();
    await expect(page0.locator(':scope > section:last-child .ff-article__emoji')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    expect(await above()).toEqual(before);
  });
}

test('the style select switches a system to the bold face and adds the descriptors', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'windows');
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).not.toContainText('font-weight');
  await choose(page.getByLabel('Font style'), 'bold');
  await expect(code).toContainText('font-weight: 700;');
  await expect(code).toContainText('Bold');
  await choose(page.getByLabel('Font style'), 'italic');
  await expect(code).toContainText('font-style: italic;');
  await expect(code).not.toContainText('font-weight');
});

test('a font collection is split into separate fonts', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const collection = buildCollection([buildFont([[0x41, 0x5a, 1]]), buildFont([[0x61, 0x7a, 1]])]);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles({
    name: 'pair.ttc',
    mimeType: 'font/collection',
    buffer: Buffer.from(collection),
  });
  await expect(page.getByRole('button', { name: 'Remove: pair.ttc #1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove: pair.ttc #2' })).toBeVisible();
});

test('no missing-character highlight before a web font is chosen', async ({ page }) => {
  await page.goto('/ja/');
  await waitForGenerator(page);
  const view = page.locator('.ff-article-view');
  await expect(view.getByRole('article')).toBeVisible();
  await expect(view.locator('.ff-article__missing')).toHaveCount(0);
});

test('characters missing from the font are highlighted and explained on focus', async ({
  page,
}) => {
  const ja = JSON.parse(readFileSync('messages/ja.json', 'utf8')) as Record<string, string>;
  await page.goto('/ja/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  const view = page.locator('.ff-article-view');
  const mark = view.locator('.ff-article:not(.ff-article--ghost) .ff-article__missing').first();
  await expect(mark).toBeVisible();
  await expect(mark).toHaveAttribute(
    'aria-description',
    new RegExp(
      (ja.article_unsupported ?? '')
        .split(/\{\w+\}/)
        .at(-1)
        ?.trim() || '.',
    ),
  );
  const overflow = () =>
    page.evaluate(() => ({
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      article: Math.max(
        ...[...document.querySelectorAll('.ff-article:not([data-probe])')].map(
          (node) => node.scrollWidth - node.clientWidth,
        ),
      ),
    }));
  const before = await overflow();
  await mark.focus();
  await expect(mark).toBeFocused();
  expect(await overflow()).toEqual(before);
  await page.locator('.ff-toolbar__settings-toggle').click();
  await openPopover(page.locator('#ff-article-settings'), ja.article_group_fonts ?? '');
  await choose(view.getByLabel(ja.article_missing_font ?? ''), 'serif');
  await expect(mark).toHaveAttribute('aria-description', /(?<!サン)セリフ/);
});

test('the article shows the layout shift measured on this device and ellipsizes without wrapping', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  await expect(view.getByRole('status').filter({ hasText: /CLS.*\d\.\d{3}/ })).toBeVisible({
    timeout: 20_000,
  });
  await openSettings(view, 'Text and layout');
  await choose(view.getByLabel('Text wrapping'), 'nowrap');
  await expect(view.locator('.ff-article__lead').first()).toHaveCSS('text-overflow', 'ellipsis');
  await expect(view.locator('.ff-article__lead').first()).toHaveCSS('overflow', 'hidden');
});

test('a font embedded in pasted CSS can be added and other sources are only linked', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  const encoded = readFileSync(sourceSans).toString('base64');
  const css = `@font-face { font-family: "Embedded"; font-weight: 700; src: url(data:font/woff2;base64,${encoded}) format("woff2"); }
@font-face { font-family: "Remote"; src: url(https://example.com/remote.woff2) format("woff2"); }
@font-face { font-family: "Script"; src: url(javascript:alert(1)); }`;
  await page.getByLabel('Font name, CSS or copied site data').fill(css);
  const list = page.getByRole('list', { name: 'Fonts found in the CSS' });
  await expect(list.getByRole('link', { name: 'Download the file' })).toHaveAttribute(
    'href',
    'https://example.com/remote.woff2',
  );
  await expect(list.getByText('Source not supported')).toBeVisible();
  await list.getByRole('button', { name: 'Add to the fonts' }).click();
  await openStep(page, 'tuning');
  await expect(page.getByRole('button', { name: /^Remove: Embedded/ })).toBeVisible();
});

test('CSS files can be chosen and their font declarations are found automatically', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles({
    name: 'fonts.css',
    mimeType: 'text/css',
    buffer: Buffer.from(
      '@font-face { font-family: "Remote"; src: url(https://example.com/remote.woff2) format("woff2"); }',
    ),
  });
  const list = page.getByRole('list', { name: 'Fonts found in the CSS' });
  await expect(list.getByRole('link', { name: 'Download the file' })).toHaveAttribute(
    'href',
    'https://example.com/remote.woff2',
  );
});

test('pasted CSS with a badly split web font shows informational warnings, Google Fonts layout does not', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  const upload = page.locator('input[type="file"][accept*="woff2"]');
  const split = [
    '@font-face { font-family: "Chunky"; src: url(https://example.com/a.woff2); unicode-range: U+20-2F, U+3A-40; }',
    '@font-face { font-family: "Chunky"; src: url(https://example.com/b.woff2); unicode-range: U+30-39, U+41-7E; }',
  ].join('\n');
  await upload.setInputFiles({
    name: 'split.css',
    mimeType: 'text/css',
    buffer: Buffer.from(split),
  });
  const heading = page.getByRole('heading', {
    name: 'This web font may be split in a way that slows text layout',
  });
  await expect(heading).toBeVisible();
  await expect(
    page.getByText('Chunky 400 normal: basic Latin (U+20-7E) is spread over rules 1, 2.'),
  ).toBeVisible();
  const google = [
    '@font-face { font-family: "Inter"; src: url(https://fonts.gstatic.com/a.woff2); unicode-range: U+0100-02BA, U+02BD-02C5, U+1E00-1E9F; }',
    '@font-face { font-family: "Inter"; src: url(https://fonts.gstatic.com/b.woff2); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+2000-206F; }',
  ].join('\n');
  await upload.setInputFiles({
    name: 'google.css',
    mimeType: 'text/css',
    buffer: Buffer.from(google),
  });
  await expect(page.getByRole('list', { name: 'Fonts found in the CSS' })).toBeVisible();
  await expect(heading).toHaveCount(0);
});

test('pasted CSS and imports say what was left out', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  const upload = page.locator('input[type="file"][accept*="woff2"]');
  const rule = '@font-face{font-family:A;src:url(https://example.com/a.woff2)}';
  await upload.setInputFiles({
    name: 'many.css',
    mimeType: 'text/css',
    buffer: Buffer.from(rule.repeat(4100)),
  });
  await expect(
    page.getByText('Only the first 4096 @font-face rules were read; the rest were left out.'),
  ).toBeVisible();

  const input = page.locator('#ff-input-text');
  const faces = Array.from({ length: 70 }, (_, index) => ({
    family: `F${index}`,
    weight: 400,
    style: 'normal',
  }));
  await input.fill(
    JSON.stringify({ v: 1, origin: 'https://example.com', faces, limits: ['sheets'] }),
  );
  await expect(
    page.getByText('More than 64 font faces were found; the rest were left out.'),
  ).toBeVisible();
  await expect(page.getByText(/Some stylesheets were not read: at most 6 are read/)).toBeVisible();
});

test('a Google Fonts family can be searched and downloaded through the two allowed origins', async ({
  page,
}) => {
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/css' },
      body: '/* latin */\n@font-face { font-family: "Open Sans"; src: url(https://fonts.gstatic.com/s/opensans/latin.woff2) format("woff2"); }',
    }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'font/woff2' },
      body: readFileSync(sourceSans),
    }),
  );
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByLabel('Font name, CSS or copied site data').fill('open sans');
  await page
    .getByRole('list', { name: 'Matching families' })
    .getByRole('button', { name: familyOption('Open Sans') })
    .click();
  await expect(page.getByRole('button', { name: 'latin', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Add to the fonts' }).click();
  await expect(page.getByText('Downloaded Open Sans.')).toBeVisible();
  await openStep(page, 'tuning');
  await expect(page.getByRole('button', { name: /^Remove: Open-Sans-400-latin/ })).toBeVisible();
});

test('the default family list is long, a second click deselects, the source links to the font page', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  const list = page.getByRole('list', { name: 'Matching families' });
  await expect(list.getByRole('listitem').nth(29)).toBeVisible();
  expect(await list.getByRole('listitem').count()).toBeGreaterThanOrEqual(40);
  await expect(page.getByText('they see your IP address')).toHaveCount(0);

  const option = list.getByRole('button', { name: familyOption('Roboto') });
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  const link = list.getByRole('link', { name: 'Open Roboto on Google Fonts' });
  await expect(link).toHaveAttribute('href', 'https://fonts.google.com/specimen/Roboto');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);

  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.ff-source__chosen')).toHaveCount(0);

  await list.getByRole('button', { name: familyOption('Geist Sans') }).click();
  await expect(list.getByRole('link', { name: 'Open Geist Sans on Fontsource' })).toHaveAttribute(
    'href',
    'https://fontsource.org/fonts/geist-sans',
  );
});

test('several styles of a catalog family are added with one click', async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/css' },
      body: '/* latin */\n@font-face { font-family: "Open Sans"; src: url(https://fonts.gstatic.com/s/opensans/latin.woff2) format("woff2"); }',
    }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'font/woff2' },
      body: readFileSync(sourceSans),
    }),
  );
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByLabel('Font name, CSS or copied site data').fill('open sans');
  await page
    .getByRole('list', { name: 'Matching families' })
    .getByRole('button', { name: familyOption('Open Sans') })
    .click();
  await page.getByRole('button', { name: '700', exact: true }).click();
  await page.getByRole('button', { name: '400 Italic', exact: true }).click();
  await page.getByRole('button', { name: 'Add to the fonts (3)' }).click();
  await expect(page.getByText('Downloaded Open Sans.')).toBeVisible();
  await openStep(page, 'tuning');
  for (const name of ['Open-Sans-400-latin', 'Open-Sans-700-latin', 'Open-Sans-400i-latin']) {
    await expect(page.getByRole('button', { name: new RegExp(`^Remove: ${name}`) })).toBeVisible();
  }
});

const mockMontserrat = async (page: Page) => {
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/css' },
      body: [
        '/* cyrillic */\n@font-face { font-family: "Montserrat"; src: url(https://fonts.gstatic.com/s/montserrat/cyrillic.woff2) format("woff2"); }',
        '/* latin */\n@font-face { font-family: "Montserrat"; src: url(https://fonts.gstatic.com/s/montserrat/latin.woff2) format("woff2"); }',
      ].join('\n'),
    }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'font/woff2' },
      body: readFileSync(sourceSans),
    }),
  );
};

const chooseMontserrat = async (page: Page) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByLabel('Font name, CSS or copied site data').fill('montserrat');
  await page
    .getByRole('list', { name: 'Matching families' })
    .getByRole('button', { name: familyOption('Montserrat') })
    .first()
    .click();
};

test('weights 200-600 in Cyrillic and Latin are added together by dragging across the buttons', async ({
  page,
}) => {
  await mockMontserrat(page);
  await chooseMontserrat(page);
  const upright = page.locator('.ff-source__chosen').getByRole('group', { name: 'Upright' });
  const weightButton = (weight: string) =>
    upright.getByRole('button', { name: weight, exact: true });
  await weightButton('200').hover();
  await page.mouse.down();
  for (const weight of ['300', '400', '500', '600']) await weightButton(weight).hover();
  await page.mouse.up();
  for (const weight of ['200', '300', '400', '500', '600']) {
    await expect(upright.getByRole('button', { name: weight, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await expect(upright.getByRole('button', { name: '700', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.getByRole('button', { name: 'cyrillic', exact: true }).click();
  await page.getByRole('button', { name: 'Add to the fonts (10)' }).click();
  await expect(page.getByText('Downloaded Montserrat.')).toBeVisible();
  await expect(page.getByText('Font added: 10', { exact: true })).toBeAttached({ timeout: 30_000 });
  await openStep(page, 'tuning');
  await expect(page.getByRole('button', { name: /^Remove: Montserrat-/ })).toHaveCount(10);
});

test('the font limit explains itself and can be raised', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fontstay:font-limit', '3'));
  await mockMontserrat(page);
  await chooseMontserrat(page);
  const chosen = page.locator('.ff-source__chosen');
  await chosen.getByRole('button', { name: '300', exact: true }).click();
  await chosen.getByRole('button', { name: '500', exact: true }).click();
  await chosen.getByRole('button', { name: '600', exact: true }).click();
  await expect(chosen).toContainText('The limit is 3 fonts and 0 are loaded.');
  await expect(page.getByRole('button', { name: /^Add to the fonts/ })).toBeDisabled();
  await page.getByLabel('Max fonts', { exact: true }).fill('500');
  await page.getByLabel('Max fonts', { exact: true }).press('Enter');
  await expect(page.getByLabel('Max fonts', { exact: true })).toHaveValue('128');
  await page.getByLabel('Max fonts', { exact: true }).fill('8');
  await page.getByLabel('Max fonts', { exact: true }).press('Enter');
  await expect(page.getByLabel('Max fonts', { exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Add to the fonts (4)' })).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem('fontstay:font-limit'))).toBe('8');
});

test('a share link carries Google Fonts choices and downloads them again', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const cors = { 'access-control-allow-origin': '*' };
  const mockGoogle = async (target: Pick<BrowserContext, 'route'>) => {
    await target.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'text/css' },
        body: '/* latin */\n@font-face { font-family: "Open Sans"; src: url(https://fonts.gstatic.com/s/opensans/latin.woff2) format("woff2"); }',
      }),
    );
    await target.route('https://fonts.gstatic.com/**', (route) =>
      route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'font/woff2' },
        body: readFileSync(sourceSans),
      }),
    );
  };
  await mockGoogle(context);
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByLabel('Font name, CSS or copied site data').fill('open sans');
  await page
    .getByRole('list', { name: 'Matching families' })
    .getByRole('button', { name: familyOption('Open Sans') })
    .click();
  await page.getByRole('button', { name: 'Add to the fonts' }).click();
  await expect(page.getByText('Downloaded Open Sans.')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Font added: 1' })).toBeVisible();
  await closePanels(page);
  const link = await copyShareLink(page, 'The link was copied.');

  const fresh = await context.browser()?.newContext();
  if (!fresh) throw new Error('no browser');
  await mockGoogle(fresh);
  const other = await fresh.newPage();
  await other.goto(link);
  await waitForGenerator(other);
  await openStep(other, 'inputs');
  await expect(other.getByText(/This link uses 1 fonts/)).toBeVisible();
  await other.getByRole('button', { name: 'Download the fonts' }).click();
  await expect(other.locator('#ff-dock .ff-dock__panel:not([hidden])')).toHaveCount(0);
  await openStep(other, 'tuning');
  await expect(other.getByRole('button', { name: /^Remove: Open-Sans-400-latin/ })).toBeVisible();
  await fresh.close();
});

test('a Fontsource family is downloaded from jsDelivr', async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/fontsource/fonts/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'font/woff2' },
      body: readFileSync(sourceSans),
    }),
  );
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByLabel('Font name, CSS or copied site data').fill('aileron');
  await page
    .getByRole('list', { name: 'Matching families' })
    .getByRole('button', { name: familyOption('Aileron') })
    .click();
  await page.getByRole('button', { name: 'Add to the fonts' }).click();
  await expect(page.getByText('Downloaded Aileron.')).toBeVisible();
  await openStep(page, 'tuning');
  await expect(page.getByRole('button', { name: /^Remove: Aileron-400-latin/ })).toBeVisible();
  await openExport(page);
  await expect(page.getByRole('checkbox', { name: 'Self-host fonts' })).toBeChecked();
  await page.setViewportSize({ width: 320, height: 640 });
  const codeTop = (await page.getByRole('region', { name: 'Generated CSS' }).boundingBox())?.y;
  await page.getByRole('button', { name: 'About self-hosting' }).focus();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('Fontsource');
  expect((await page.getByRole('region', { name: 'Generated CSS' }).boundingBox())?.y).toBe(
    codeTop,
  );
  const tooltipBox = await tooltip.boundingBox();
  expect(
    tooltipBox && tooltipBox.x >= 0 && tooltipBox.x + tooltipBox.width <= 320,
    JSON.stringify(tooltipBox),
  ).toBe(true);
  await expect(page.getByRole('region', { name: 'Generated CSS' })).toContainText(
    '/fonts/fontsource-1-Aileron-400-latin.woff2',
  );
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download: Generated CSS' }).click();
  const archive = await download;
  expect(archive.suggestedFilename()).toBe('fallback-fonts.zip');
  const files = storedZipEntries(readFileSync(await archive.path()));
  expect(files.get('fonts/fontsource-1-Aileron-400-latin.woff2')).toEqual(readFileSync(sourceSans));
  expect(files.get('licenses/fontsource-1-aileron-400-latin-woff2.txt')?.toString()).toContain(
    'SIL OPEN FONT LICENSE',
  );
  expect(files.get('fonts.css')?.toString()).toContain(
    '/fonts/fontsource-1-Aileron-400-latin.woff2',
  );
  expect(files.get('fonts.css')?.toString()).toContain('Fallback');
  const faces = files.get('fonts.css')?.toString().split('@font-face') ?? [];
  const webFace = faces.find((face) =>
    face.includes('/fonts/fontsource-1-Aileron-400-latin.woff2'),
  );
  expect(webFace).toContain('font-family: "Source Sans Pro";');
  expect(webFace).not.toContain('"aileron"');
  await choose(page.getByLabel('Format'), { label: 'Next.js (next/font/local)' });
  const nextDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download: font.ts' }).click();
  const nextArchive = await nextDownload;
  expect(nextArchive.suggestedFilename()).toBe('fallback-fonts.zip');
  const nextFiles = storedZipEntries(readFileSync(await nextArchive.path()));
  expect(nextFiles.get('font.ts')?.toString()).toContain('localFont');
  expect(nextFiles.has('fonts/fontsource-1-Aileron-400-latin.woff2')).toBe(true);
});

test('a failed Google Fonts download is explained', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByLabel('Font name, CSS or copied site data').fill('lora');
  await page
    .getByRole('list', { name: 'Matching families' })
    .getByRole('button', { name: familyOption('Lora') })
    .click();
  await page.getByRole('button', { name: 'Add to the fonts' }).click();
  await expect(page.getByText(/Could not download the font/)).toBeVisible();
});

test('every export format can be shown, copied and downloaded', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openExport(page);
  const format = page.getByLabel('Format');
  const expected: [string, string, RegExp][] = [
    ['CSS custom properties', 'fallback-fonts.css', /--font-body:/],
    ['Tailwind CSS v4 (@theme)', 'app.css', /@theme \{\s+--font-sans:/],
    ['Next.js (next/font/local)', 'font.ts', /localFont\(/],
    ['Nuxt Fonts', 'nuxt.config.ts', /@nuxt\/fonts/],
    ['Astro fonts config', 'astro.config.mjs', /provider: 'local'/],
    ['WordPress (theme.json)', 'theme.json', /"fontFamilies": \[/],
    ['Fontaine (Vite config)', 'vite.config.ts', /FontaineTransform\.vite/],
    ['Preload tag', 'preload.html', /rel="preload"/],
    ['Font Loading API script', 'font-loading.js', /document\.fonts\.load/],
  ];
  for (const [label, fileName, pattern] of expected) {
    await choose(format, { label });
    await expect(page.getByRole('region', { name: fileName })).toContainText(pattern);
  }
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download: font-loading.js/ }).click();
  expect((await download).suggestedFilename()).toBe('font-loading.js');
});

test('generated CSS expands to the viewport and restores focus and scroll on close', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openExport(page);
  const expand = page.getByRole('button', { name: 'Expand generated CSS' });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  const dock = page.locator('#ff-dock .ff-dock__column[data-id="export"]');
  const before = await dock.boundingBox();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    type Frame = { name: string; width: number; height: number };
    type Record = { before: Frame; after: Frame };
    type Doc = Document & {
      startViewTransition: (update: () => Promise<void>) => { finished: Promise<unknown> };
    };
    const doc = document as Doc;
    const original = doc.startViewTransition.bind(doc);
    const records: Record[] = [];
    (window as Window & { cssFlipRecords?: Record[] }).cssFlipRecords = records;
    const frame = (): Frame => {
      const code = document.querySelector<HTMLElement>(
        '.ff-export[data-expanded] .ff-export__fullscreen .ff-code, .ff-export:not([data-expanded]) .ff-export__inline .ff-code',
      );
      const bounds = code?.getBoundingClientRect();
      return {
        name: code ? getComputedStyle(code).viewTransitionName : '',
        width: bounds?.width ?? 0,
        height: bounds?.height ?? 0,
      };
    };
    doc.startViewTransition = (update) => {
      const prior = frame();
      return original(async () => {
        await (update as () => Promise<void>)();
        records.push({ before: prior, after: frame() });
      });
    };
  });
  await expand.click();
  const dialog = page.getByRole('dialog', { name: 'Generated CSS' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close full-screen CSS' })).toBeFocused();
  const bounds = await dialog.boundingBox();
  expect(bounds?.width).toBe(320);
  expect(bounds?.height).toBe(640);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
    'hidden',
  );
  expect((await dock.boundingBox())?.height).toBe(before?.height);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { cssFlipRecords?: unknown[] }).cssFlipRecords?.length,
      ),
    )
    .toBe(1);
  const [opening] = await page.evaluate(
    () =>
      (
        window as Window & {
          cssFlipRecords?: {
            before: { name: string; width: number; height: number };
            after: { name: string; width: number; height: number };
          }[];
        }
      ).cssFlipRecords ?? [],
  );
  expect(opening?.before.name).toBe('ff-export-code');
  expect(opening?.after.name).toBe('ff-export-code');
  expect(opening?.after.width).toBeGreaterThan(opening?.before.width ?? 0);
  expect(opening?.after.height).toBeGreaterThan(opening?.before.height ?? 0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(expand).toBeFocused();
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe(
    'hidden',
  );
  const restored = await dock.boundingBox();
  expect(restored?.height).toBe(before?.height);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { cssFlipRecords?: unknown[] }).cssFlipRecords?.length,
      ),
    )
    .toBe(2);
  const closing = await page.evaluate(
    () =>
      (
        window as Window & {
          cssFlipRecords?: {
            before: { name: string; width: number; height: number };
            after: { name: string; width: number; height: number };
          }[];
        }
      ).cssFlipRecords?.[1],
  );
  expect(closing?.before.name).toBe('ff-export-code');
  expect(closing?.after.name).toBe('ff-export-code');
  expect(closing?.after.width).toBeLessThan(closing?.before.width ?? 0);
  expect(closing?.after.height).toBeLessThan(closing?.before.height ?? 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expand.click();
  await expect(dialog).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-transition');
  await dialog.getByRole('button', { name: 'Close full-screen CSS' }).click();
  await expect(expand).toBeFocused();
});

test('the impact report is built from the same state as the matrix and can be downloaded', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openExport(page);
  await choose(page.getByLabel('Format'), { label: 'Impact report (Markdown)' });
  const report = page.getByRole('region', { name: 'impact-report.md' });
  await expect(report).toContainText('# Impact report: Source Sans Pro');
  await expect(report).toContainText('## Layout shift');
  await expect(report).toContainText('| Android |');
  await expect(report).toContainText('`size-adjust`');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download: impact-report.md/ }).click();
  expect((await download).suggestedFilename()).toBe('impact-report.md');
});

test('fonts and settings survive a reload and the share link restores the settings', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect(page.getByRole('button', { name: /^Remove: SourceSansPro-Regular/ })).toBeVisible();
  const android = page.getByRole('checkbox', { name: 'Include Android in the stack' });
  await android.uncheck();
  await openExport(page);
  await page.waitForTimeout(800);

  await page.reload();
  await waitForGenerator(page);
  await openStep(page, 'tuning');
  await expect(page.getByRole('button', { name: /^Remove: SourceSansPro-Regular/ })).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: 'Include Android in the stack' }),
  ).not.toBeChecked();

  await closePanels(page);
  const link = await copyShareLink(
    page,
    /The link was copied, but it does not include these files: SourceSansPro-Regular/,
  );
  expect(link).toMatch(/#s=[A-Za-z0-9_-]+$/);

  const fresh = await context.browser()?.newContext();
  if (!fresh) throw new Error('no browser');
  const other = await fresh.newPage();
  await other.goto(link);
  await waitForGenerator(other);
  await other.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openStep(other, 'tuning');
  await expect(
    other.getByRole('checkbox', { name: 'Include Android in the stack' }),
  ).not.toBeChecked();
  await fresh.close();

  await page.getByRole('button', { name: 'Forget', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Remove: .*\.(woff2|ttf)/ })).toHaveCount(0);
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await expect(page.getByText('Add a font', { exact: true })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await page.reload();
  await waitForGenerator(page);
  await expect(page.getByRole('button', { name: /^Remove: .*\.(woff2|ttf)/ })).toHaveCount(0);
});

test('a share link reproduces the open panel and the preview modes with a compact diff', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect(page.getByRole('button', { name: /^Remove: SourceSansPro-Regular/ })).toBeVisible();
  const step = (target: Page, id: string) =>
    target.locator(`#ff-dock .ff-dock__column[data-id="${id}"] .ff-dock__heading button`);
  const pressed = (target: Page, name: string) =>
    target.getByRole('button', { name, exact: true }).first();
  await pressed(page, 'Side by side').click();
  await pressed(page, 'Top and bottom').click();
  await pressed(page, 'X-ray').click();
  await openStep(page, 'export');
  const link = await copyShareLink(page);
  expect(link.split('#s=')[1]?.length).toBeLessThan(220);

  const fresh = await context.browser()?.newContext();
  if (!fresh) throw new Error('no browser');
  const other = await fresh.newPage();
  await other.goto(link);
  await waitForGenerator(other);
  await expect(step(other, 'export')).toHaveAttribute('aria-expanded', 'true');
  await expect(step(other, 'inputs')).toHaveAttribute('aria-expanded', 'false');
  await other.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  for (const name of ['Side by side', 'Top and bottom']) {
    await expect(pressed(other, name)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(pressed(other, 'X-ray')).toHaveAttribute('aria-pressed', 'false');
  await expect(pressed(other, 'Overlay')).toHaveAttribute('aria-pressed', 'false');
  await fresh.close();
});

test('pinning the auto-fit values puts the fit numbers in a compact link', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect(page.getByRole('button', { name: /^Remove: SourceSansPro-Regular/ })).toBeVisible();
  const share = async () => {
    const payload = (await copyShareLink(page)).split('#s=')[1];
    return page.evaluate(async (value) => {
      const text = value.replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return { length: value.length, state: JSON.parse(await new Response(stream).text()) };
    }, payload ?? '');
  };
  const plain = await share();
  expect(plain.state.manual).toBeUndefined();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share settings' });
  await dialog.getByLabel('Pin auto-fit values').check();
  const tuning = dialog.getByRole('checkbox', { name: 'Tuning values and spacing' });
  await tuning.uncheck();
  await expect(tuning).toBeVisible();
  await expect(dialog.getByLabel('Pin auto-fit values')).toBeDisabled();
  await tuning.check();
  await expect(dialog.getByLabel('Pin auto-fit values')).toBeEnabled();
  await expect(dialog.getByLabel('Pin auto-fit values')).toBeChecked();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  const pinned = await share();
  const entries = Object.values(pinned.state.manual ?? {}) as Record<string, number>[];
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries) {
    expect(Object.keys(entry).sort()).toEqual([
      'ascentOverride',
      'descentOverride',
      'lineGapOverride',
      'sizeAdjust',
    ]);
  }
  expect(pinned.length).toBeLessThan(1500);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => localStorage.removeItem('fontstay:settings'));
  await page.goto('about:blank');
  await page.goto(link);
  await waitForGenerator(page);
  await expect
    .poll(async () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('fontstay:settings') ?? '{}').manual),
    )
    .toEqual(pinned.state.manual);
});

const encodeLink = (page: Page, state: object) =>
  page.evaluate(async (value) => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = '';
    for (const byte of packed) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }, state);

test('a link made with other font data is flagged and does not restore its picks', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const payload = await encodeLink(page, {
    v: 1,
    data: '00000000',
    panel: 'export',
    picks: { windows: ['arial'] },
    spacing: { on: false },
  });
  await page.goto(`/en/#s=${payload}`);
  await page.reload();
  await waitForGenerator(page);
  await expect(page.getByRole('status').filter({ hasText: /font data changed/ })).toBeVisible();
  await expect(
    page.locator('#ff-dock .ff-dock__column[data-id="inputs"] .ff-dock__heading button'),
  ).toHaveAttribute('aria-expanded', 'true');
  const notice = page.getByRole('status').filter({ hasText: /font data changed/ });
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});

test('settings saved with other font data raise the same notice', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.waitForTimeout(600);
  await page.evaluate(() =>
    localStorage.setItem(
      'fontstay:settings',
      JSON.stringify({ v: 1, data: '00000000', picks: { windows: ['arial'] } }),
    ),
  );
  await page.reload();
  await waitForGenerator(page);
  await expect(page.getByRole('status').filter({ hasText: /font data changed/ })).toBeVisible();
});

test('a link does not overwrite the saved dock layout', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  const payload = await encodeLink(page, { v: 1, panel: 'export' });
  const column = (id: string) =>
    page.locator(`#ff-dock .ff-dock__column[data-id="${id}"] .ff-dock__heading button`);
  await page.goto('about:blank');
  await page.goto(`/en/#s=${payload}`);
  await waitForGenerator(page);
  await expect(column('export')).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(500);
  await page.goto('about:blank');
  await page.goto('/en/');
  await waitForGenerator(page);
  await expect(column('audience')).toHaveAttribute('aria-expanded', 'true');
});

test.describe('the first visit', () => {
  const expanded = (page: Page, step: string) =>
    page.locator(`#ff-dock .ff-dock__column[data-id="${step}"] .ff-dock__heading button`);

  const visit = async (browser: Browser, baseURL: string | undefined) => {
    const context = await browser.newContext(baseURL ? { baseURL } : {});
    const page = await context.newPage();
    await page.goto('/en/');
    await waitForGenerator(page);
    return { context, page };
  };

  test('opens only the Inputs panel, and keeps a later choice on reload', async ({
    browser,
    baseURL,
  }) => {
    const { context, page } = await visit(browser, baseURL);
    await expect(expanded(page, 'inputs')).toHaveAttribute('aria-expanded', 'true');
    for (const step of ['audience', 'tuning', 'export'] as const) {
      await expect(expanded(page, step)).toHaveAttribute('aria-expanded', 'false');
    }
    await expect(page.locator('#ff-dock .ff-dock__panel:not([hidden])')).toHaveCount(1);

    await openStep(page, 'audience');
    await page.reload();
    await waitForGenerator(page);
    await expect(expanded(page, 'audience')).toHaveAttribute('aria-expanded', 'true');
    await expect(expanded(page, 'inputs')).toHaveAttribute('aria-expanded', 'false');
    await context.close();
  });

  test('stays collapsed after the visitor closes every panel', async ({ browser, baseURL }) => {
    const { context, page } = await visit(browser, baseURL);
    await closePanels(page);
    await page.reload();
    await waitForGenerator(page);
    await expect(page.locator('#ff-dock .ff-dock__panel:not([hidden])')).toHaveCount(0);
    await context.close();
  });

  test('Forget returns to the Inputs default', async ({ browser, baseURL }) => {
    const { context, page } = await visit(browser, baseURL);
    await openStep(page, 'tuning');
    await page.getByRole('button', { name: 'Forget', exact: true }).click();
    await waitForGenerator(page);
    await expect(expanded(page, 'inputs')).toHaveAttribute('aria-expanded', 'true');
    await expect(expanded(page, 'tuning')).toHaveAttribute('aria-expanded', 'false');
    await context.close();
  });

  test('Forget deletes the imported-site handoff database', async ({ browser, baseURL }) => {
    const { context, page } = await visit(browser, baseURL);
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('fontstay-import', 1);
          request.onupgradeneeded = () => request.result.createObjectStore('pending');
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('pending', 'readwrite');
            tx.objectStore('pending').put({ receivedAt: Date.now(), value: {} }, 'latest');
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
          request.onerror = () => reject(request.error);
        }),
    );
    const names = () =>
      page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name));
    expect(await names()).toContain('fontstay-import');
    const reloaded = page.waitForEvent('load');
    await page.getByRole('button', { name: 'Forget', exact: true }).click();
    await reloaded;
    await waitForGenerator(page);
    expect(await names()).not.toContain('fontstay-import');
    await context.close();
  });
});

test('a corrupt share link is ignored', async ({ page }) => {
  await page.goto('/en/#s=!!!not-a-state');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await expect(page.getByRole('region', { name: 'Fonts to adapt' })).toHaveCount(0);
  await expect(page.getByText('Add a font', { exact: true })).toBeVisible();
});

test('the dropdown works from the keyboard, with typeahead, and has no axe violations while open', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openExport(page);
  const format = page.getByRole('combobox', { name: 'Format' });
  await format.focus();
  await page.keyboard.press('ArrowDown');
  await expect(format).toHaveAttribute('aria-expanded', 'true');
  const results = await new AxeBuilder({ page })
    .include('[role="listbox"]')
    .disableRules('scrollable-region-focusable')
    .analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(format).toHaveAttribute('data-value', 'variables');
  await expect(format).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('nuxt');
  await page.keyboard.press('Enter');
  await expect(format).toHaveAttribute('data-value', 'nuxt');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(format).toHaveAttribute('aria-expanded', 'false');
  await expect(format).toHaveAttribute('data-value', 'nuxt');
});

test('the steps are equal columns and only one is open at a time', async ({ page }) => {
  await page.setViewportSize({ width: 1453, height: 1000 });
  await page.goto('/en/');
  await waitForGenerator(page);
  const widths = await page
    .locator('#ff-dock .ff-dock__column')
    .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().width)));
  expect(widths).toHaveLength(4);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  await expect(page.locator('.ff-dock__separator')).toHaveCount(0);

  await openStep(page, 'inputs');
  await openStep(page, 'export');
  await expect(page.getByRole('button', { name: '1. Inputs', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  const dock = await page.locator('#ff-dock').boundingBox();
  const panel = await page.locator('#ff-dock .ff-dock__panel:not([hidden])').boundingBox();
  expect(Math.abs((panel?.width ?? 0) - (dock?.width ?? 1))).toBeLessThanOrEqual(1);
  await expect(page.locator('#ff-dock .ff-dock__panel:not([hidden])')).toHaveCount(1);
});

test('several fonts share the article and the export and are tuned one by one', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles([sourceSans, `${fonts}FiraSans-Regular.ttf`]);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('Source Sans Pro Fallback');
  await expect(code).toContainText('Fira Sans Fallback');
  await expect(code).toContainText('.source-sans-pro {');
  await expect(page.getByLabel('Fallback font 1', { exact: true })).toHaveCount(0);
  await openExport(page);
  await choose(page.getByLabel('Format'), { label: 'Next.js (next/font/local)' });
  const next = page.getByRole('region', { name: 'font.ts' });
  await expect(next).toContainText('export const sourceSansPro = localFont');
  await expect(next).toContainText('export const firaSans = localFont');
  await expect(next).toContainText('SourceSansPro-Regular.woff2');
  await expect(next).toContainText('FiraSans-Regular.ttf');
  await choose(page.getByLabel('Format'), 'css');

  await openStep(page, 'tuning');
  const fira = page.getByRole('button', { name: /^Fira Sans/ }).first();
  await fira.click();
  await expect(fira).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByLabel('Fallback font 1', { exact: true })).toBeVisible();
  await expect(code).not.toContainText('Source Sans Pro Fallback');
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  await openPopover(view, 'Settings');
  await expect(view.getByLabel('Headings font')).toBeVisible();
  await expect(view.getByLabel('Text font')).toBeVisible();
  await expect(view.locator('.ff-article:not([data-probe])').first()).toBeVisible();
});

test('each font keeps its own style across a reload', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles([sourceSans, `${fonts}FiraSans-Regular.ttf`]);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  const open = async (name: RegExp) => {
    const header = page.getByRole('button', { name }).first();
    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
  };
  await open(/^Source Sans/);
  await choose(page.getByLabel('Font style').nth(0), 'bold');
  await open(/^Fira Sans/);
  await choose(page.getByLabel('Font style').nth(1), 'italic');
  await page.waitForTimeout(800);

  await page.reload();
  await waitForGenerator(page);
  await open(/^Source Sans/);
  await expect(code).toContainText('font-weight: 700;');
  await open(/^Fira Sans/);
  await expect(code).toContainText('font-style: italic;');
  await expect(code).not.toContainText('font-weight: 700;');
});

test('scripts with different widths get their own fallback faces', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles(`${fonts}FiraSans-Regular.ttf`);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code).toContainText('unicode-range: U+400-52F');
  await page.getByRole('checkbox', { name: 'Fit each script separately' }).uncheck();
  await expect(code).not.toContainText('unicode-range: U+400-52F');
});

const DEMO_SITE = `<!doctype html><title>Demo site</title>
<style>
@font-face { font-family: "Demo Sans"; src: url(/font.woff2) format("woff2"); font-weight: 400; }
body { font-family: "Demo Sans", sans-serif; font-size: 17px; line-height: 1.6; }
h1 { font-family: "Demo Sans", sans-serif; font-size: 34px; }
</style>
<main>
<h1>Hello from the demo site</h1>
<p>This paragraph is long enough to be taken as the body text sample of the page and it keeps going so the preview has real copy to wrap. This paragraph is long enough to be taken as the body text sample of the page and it keeps going so the preview has real copy to wrap. </p>
<h2>Second section</h2>
<p>This paragraph is long enough to be taken as the body text sample of the page and it keeps going so the preview has real copy to wrap. This paragraph is long enough to be taken as the body text sample of the page and it keeps going so the preview has real copy to wrap. </p>
<ul><li>First item of the list</li><li>Second item of the list</li></ul>
</main>`;

test('the bookmarklet hands only the fonts of a page to the generator after a confirmation', async ({
  page,
  context,
}) => {
  await context.route('https://site.test/**', (route) => {
    const font = new URL(route.request().url()).pathname === '/font.woff2';
    return route.fulfill({
      status: 200,
      headers: { 'content-type': font ? 'font/woff2' : 'text/html' },
      body: font ? readFileSync(sourceSans) : DEMO_SITE,
    });
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  const link = page.getByRole('link', { name: 'Send to fontstay' });
  const href = (await link.getAttribute('href')) ?? '';
  expect(href).toMatch(/^javascript:/);
  expect(href.length).toBeLessThan(16000);

  const site = await context.newPage();
  await site.goto('https://site.test/');
  const popup = site.waitForEvent('popup');
  await site.evaluate(decodeURIComponent(href.slice('javascript:'.length)));
  const generator = await popup;
  await generator.waitForURL(/\/en\/(#.*)?$/);
  const confirm = generator.getByRole('region', { name: 'Import from https://site.test?' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('1 font files');
  await expect(confirm).toContainText('The browser confirmed where the data came from.');
  await confirm.getByRole('button', { name: 'Import' }).click();
  await openStep(generator, 'tuning');
  await expect(generator.getByRole('button', { name: /^Remove: font\.woff2/ })).toBeVisible();
  const article = generator.locator('.ff-article:not([data-probe])');
  await expect(article.first()).toBeVisible();
  await expect(article.getByText('Hello from the demo site')).toHaveCount(0);
  await expect(generator.getByText('Your site')).toHaveCount(0);
  expect(generator.url()).not.toContain('#');
});

test('the bookmarklet reads a cross-origin stylesheet with CRLF, /* in a url() and a cut-off last rule', async ({
  page,
  context,
}) => {
  const sheet =
    '@font-face{font-family:Demo Sans;src:url(/*.woff2)}\r\n@font-face{font-family:Last;src:url(https://site.test/font.woff2)';
  await context.route(/^https:\/\/(site|cdn)\.test\//, (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({
      status: 200,
      headers: {
        'content-type': pathname === '/sheet.css' ? 'text/css' : 'text/html',
        'access-control-allow-origin': '*',
      },
      body:
        pathname === '/sheet.css'
          ? sheet
          : pathname === '/font.woff2'
            ? readFileSync(sourceSans)
            : '<!doctype html><title>Demo site</title><link rel="stylesheet" href="https://cdn.test/sheet.css"><h1>Hello</h1>',
    });
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  const href =
    (await page.getByRole('link', { name: 'Send to fontstay' }).getAttribute('href')) ?? '';
  const site = await context.newPage();
  await site.goto('https://site.test/');
  const popup = site.waitForEvent('popup');
  await site.evaluate(decodeURIComponent(href.slice('javascript:'.length)));
  const generator = await popup;
  const confirm = generator.getByRole('region', { name: 'Import from https://site.test?' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('2 font declarations');
  await expect(confirm).not.toContainText('Not all stylesheets were read in full');
});

test('the generator reads a site directly when it sends CORS headers', async ({ page }) => {
  await page.route('https://open.test/**', (route) => {
    const font = new URL(route.request().url()).pathname === '/font.woff2';
    return route.fulfill({
      status: 200,
      headers: {
        'content-type': font ? 'font/woff2' : 'text/html',
        'access-control-allow-origin': '*',
      },
      body: font ? readFileSync(sourceSans) : DEMO_SITE,
    });
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  await page.getByLabel('Page or stylesheet address').fill('open.test');
  await page.getByRole('button', { name: 'Fetch fonts' }).click();
  const confirm = page.getByRole('region', { name: 'Import from https://open.test?' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('1 font files');
  await confirm.getByRole('button', { name: 'Import' }).click();
  await openStep(page, 'tuning');
  await expect(page.getByRole('button', { name: /^Remove: font\.woff2/ })).toBeVisible();
});

test('the direct import refuses special-use and dotted hosts without a request', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route(/^https:\/\/(?!localhost:)/, (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  for (const host of ['router.home.arpa', 'router.home.arpa.', 'localhost..', 'a.local..']) {
    await page.getByLabel('Page or stylesheet address').fill(`https://${host}/`);
    await page.getByRole('button', { name: 'Fetch fonts' }).click();
    await expect(
      page.getByText(/Local, private and IP-address hosts are not fetched/),
    ).toBeVisible();
    expect(requests).toEqual([]);
    await page.getByLabel('Page or stylesheet address').fill('');
  }
});

test('the import says when a stylesheet was too large to read', async ({ page }) => {
  await page.route('https://large.test/**', (route) => {
    const { pathname } = new URL(route.request().url());
    const font = pathname === '/font.woff2';
    const sheet = pathname === '/big.css';
    return route.fulfill({
      status: 200,
      headers: {
        'content-type': font ? 'font/woff2' : sheet ? 'text/css' : 'text/html',
        'access-control-allow-origin': '*',
      },
      body: font
        ? readFileSync(sourceSans)
        : sheet
          ? ' '.repeat(3_000_001)
          : `<link rel="stylesheet" href="/big.css">${DEMO_SITE}`,
    });
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  await page.getByLabel('Page or stylesheet address').fill('large.test');
  await page.getByRole('button', { name: 'Fetch fonts' }).click();
  const confirm = page.getByRole('region', { name: 'Import from https://large.test?' });
  await expect(confirm).toContainText('Not all stylesheets were read in full');
});

test('a site without CORS headers falls back to the bookmarklet with an explanation', async ({
  page,
}) => {
  await page.route('https://closed.test/**', (route) => route.abort());
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  await page.getByLabel('Page or stylesheet address').fill('https://closed.test/');
  await page.getByRole('button', { name: 'Fetch fonts' }).click();
  await expect(page.getByText(/Most sites do not let other sites read their pages/)).toBeVisible();
  await page.getByLabel('Page or stylesheet address').fill('https://127.0.0.1/');
  await page.getByRole('button', { name: 'Fetch fonts' }).click();
  await expect(page.getByText(/Local, private and IP-address hosts are not fetched/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send to fontstay' })).toBeVisible();
});

test('an import page without a valid handshake explains that nothing was received', async ({
  page,
}) => {
  await page.goto('/en/import/');
  await expect(page.getByText(/Nothing was received/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the generator' })).toBeVisible();
});

test('panels animate with view transitions unless reduced motion is requested', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const original = document.startViewTransition?.bind(document);
    (window as unknown as { transitions: number }).transitions = 0;
    if (original) {
      document.startViewTransition = ((update: () => Promise<void>) => {
        (window as unknown as { transitions: number }).transitions++;
        return original(update);
      }) as typeof document.startViewTransition;
    }
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  const inputs = page.getByRole('button', { name: '3. Fine-tuning' });
  await inputs.click();
  await expect(inputs).toHaveAttribute('aria-expanded', 'false');
  expect(
    await page.evaluate(() => (window as unknown as { transitions: number }).transitions),
  ).toBe(1);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await inputs.click();
  await expect(inputs).toHaveAttribute('aria-expanded', 'true');
  expect(
    await page.evaluate(() => (window as unknown as { transitions: number }).transitions),
  ).toBe(1);
});

test('the export code is syntax highlighted without inline styles', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openExport(page);
  const code = page.getByRole('region', { name: 'Generated CSS', includeHidden: true });
  await expect(code.locator('code span[class^="ff-tok-"]').first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(code.locator('code [style]')).toHaveCount(0);
  await expect(code).toContainText('@font-face');
  await choose(page.getByLabel('Format'), { label: 'Next.js (next/font/local)' });
  const next = page.getByRole('region', { name: 'font.ts' });
  await expect(next.locator('code span[class^="ff-tok-"]').first()).toBeVisible({
    timeout: 15_000,
  });
});

test('the article uses the system font stack until a font is added', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  await expect(page.getByRole('status').filter({ hasText: 'No web font yet' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCSS('font-family', /system-ui/);
});

test('fonts and CSS files can be dropped anywhere on the page', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  const bytes = [...readFileSync(sourceSans)];
  const drop = (name: string, type: string, content: number[] | string) =>
    page.evaluate(
      ([fileName, mime, data]) => {
        const transfer = new DataTransfer();
        const part = typeof data === 'string' ? data : new Uint8Array(data as number[]);
        transfer.items.add(new File([part], fileName as string, { type: mime as string }));
        for (const kind of ['dragenter', 'dragover', 'drop']) {
          window.dispatchEvent(
            new DragEvent(kind, { dataTransfer: transfer, bubbles: true, cancelable: true }),
          );
        }
      },
      [name, type, content],
    );
  await drop('SourceSansPro-Regular.woff2', 'font/woff2', bytes);
  await expect(page.locator('.ff-article-view__slider')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('status').filter({ hasText: 'Font added: 1' })).toBeVisible();
  await drop(
    'fonts.css',
    'text/css',
    '@font-face { font-family: "Remote"; src: url(https://example.com/remote.woff2) format("woff2"); }',
  );
  await expect(page.getByRole('button', { name: '1. Inputs', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(
    page
      .getByRole('list', { name: 'Fonts found in the CSS' })
      .getByRole('link', { name: 'Download the file' }),
  ).toBeVisible();
  await drop('notes.txt', 'text/plain', 'hello');
  await expect(page.getByRole('alert')).toContainText('Only font files');
});

test('an unsupported file dropped while a font is parsing keeps its warning', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  const bytes = [...readFileSync(sourceSans)];
  await page.evaluate((data) => {
    const dropFile = (file: File) => {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      for (const kind of ['dragenter', 'dragover', 'drop']) {
        window.dispatchEvent(
          new DragEvent(kind, { dataTransfer: transfer, bubbles: true, cancelable: true }),
        );
      }
    };
    dropFile(
      new File([new Uint8Array(data)], 'SourceSansPro-Regular.woff2', { type: 'font/woff2' }),
    );
    dropFile(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
  }, bytes);
  await expect(page.locator('.ff-article-view__slider')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('status').filter({ hasText: 'Font added: 1' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Only font files');
});

test.describe('the generator page itself does not shift while it loads', () => {
  for (const [name, width, budget] of [
    ['desktop', 1500, 0.003],
    ['phone', 360, 0.001],
  ] as const) {
    for (const opened of [undefined, 'inputs', 'audience', 'tuning', 'export']) {
      test(`${name}, ${opened ? `${opened} panel saved open` : 'no saved panel'}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((id) => {
          const key = 'fontstay:layout:dock';
          if (id) localStorage.setItem(key, JSON.stringify({ opened: [id] }));
          else localStorage.removeItem(key);
          (window as unknown as { shifts: number }).shifts = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as unknown as {
              value: number;
              hadRecentInput: boolean;
            }[]) {
              if (!entry.hadRecentInput)
                (window as unknown as { shifts: number }).shifts += entry.value;
            }
          }).observe({ type: 'layout-shift', buffered: true });
        }, opened);
        await page.goto('/en/');
        await waitForGenerator(page);
        await page.waitForTimeout(1500);
        const total = await page.evaluate(() => (window as unknown as { shifts: number }).shifts);
        expect(total).toBeLessThan(budget);
      });
    }
  }
});

test('the header keeps its size and position on every page', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const boxes: unknown[] = [];
  for (const path of ['/en/', '/en/fonts/', '/en/presets/', '/en/guide/', '/en/credits/']) {
    await page.goto(path);
    boxes.push(
      await page.evaluate(() => {
        const rect = (selector: string) => {
          const { y, height } = document.querySelector(selector)?.getBoundingClientRect() ?? {};
          return [y, height];
        };
        return { header: rect('.ff-header'), brand: rect('.ff-brand') };
      }),
    );
  }
  for (const box of boxes) expect(box).toEqual(boxes[0]);
});

test('article typography reaches the intro in every comparison mode', async ({ page }) => {
  // Use fixture bytes for local fallback faces so metric geometry is independent of host fonts.
  await page.addInitScript((font) => {
    const replace = CSSStyleSheet.prototype.replaceSync;
    CSSStyleSheet.prototype.replaceSync = function (text) {
      return replace.call(
        this,
        text.includes('ff-web-')
          ? text.replace(/src: [^;]+;/g, `src: url("data:font/woff2;base64,${font}");`)
          : text,
      );
    };
  }, readFileSync(sourceSans).toString('base64'));
  await page.goto('/en/');
  await waitForGenerator(page);
  const view = page.getByRole('region', { name: 'Article' });
  const typography = () =>
    view.locator('.ff-article').evaluateAll((articles) =>
      articles.map((article) => {
        const style = (selector: string) => {
          const element = article.querySelector(selector);
          if (!element) throw new Error(selector);
          return getComputedStyle(element);
        };
        return {
          intro: style('.ff-intro > p').fontFamily,
          body: style('.ff-article__lead').fontFamily,
          title: style('.ff-intro h3').fontFamily,
          heading: style('.ff-article__hero h3').fontFamily,
          demos: [...article.querySelectorAll('.ff-intro__frame p')].map(
            (p) => getComputedStyle(p).fontFamily,
          ),
        };
      }),
    );
  const before = await typography();
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect
    .poll(async () => (await typography()).some((row) => row.intro.includes('ff-web-')))
    .toBe(true);
  await closePanels(page);
  for (const mode of ['Side by side', 'Slider', 'Adjusted fallback', 'Web font']) {
    await view.getByRole('button', { name: mode, exact: true }).click();
    const rows = await typography();
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      expect(row.intro).toBe(row.body);
      expect(row.title).toBe(row.heading);
      expect(row.demos[1]).toContain('Fallback');
      expect(row.demos[2]).toContain('ff-web-');
    }
  }
  expect(await typography()).not.toEqual(before);
  await view.getByRole('button', { name: 'Adjusted fallback', exact: true }).click();
  const intro = view.locator('.ff-article:not([data-probe]) .ff-intro > p').first();
  const textWidth = () =>
    intro.evaluate((element) => {
      const range = document.createRange();
      range.setStart(element.firstChild as Text, 0);
      range.setEnd(element.firstChild as Text, 5);
      return range.getBoundingClientRect().width;
    });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const beforeMetrics = await textWidth();
  await openStep(page, 'tuning');
  const size = page.getByRole('spinbutton', { name: /Size adjust/ });
  await size.fill('130');
  await size.press('Enter');
  await closePanels(page);
  await view.getByRole('button', { name: 'Adjusted fallback', exact: true }).click();
  await expect.poll(textWidth).not.toBe(beforeMetrics);
  await expect
    .poll(async () => (await typography()).every((row) => row.intro === row.body))
    .toBe(true);
});

test('an open panel sits right below its own step heading and fits the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await openStep(page, 'audience');
  const heading = await page
    .getByRole('button', { name: '2. Audience', exact: true })
    .boundingBox();
  const next = await page
    .getByRole('button', { name: '3. Fine-tuning', exact: true })
    .boundingBox();
  const panel = await page.locator('#ff-dock .ff-dock__panel:not([hidden])').boundingBox();
  expect(panel?.y ?? 0).toBeGreaterThan((heading?.y ?? 0) + (heading?.height ?? 0) - 1);
  expect(next?.y ?? 0).toBeGreaterThan((panel?.y ?? 0) + (panel?.height ?? 0) - 1);
  await expect(page.getByRole('button', { name: 'Next: 3. Fine-tuning' })).toBeInViewport();
});

test('the next button moves to the following panel and the last one has none', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'Next: 2. Audience' }).click();
  await expect(page.getByRole('button', { name: '2. Audience', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await openStep(page, 'export');
  await expect(page.getByRole('button', { name: /^Next:/ })).toHaveCount(0);
});

test('the back button returns to the previous step and the first one has none', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  const back = page.getByRole('button', { name: 'Back', exact: true });
  await expect(back).toHaveCount(0);
  await openStep(page, 'export');
  for (const name of ['3. Fine-tuning', '2. Audience', '1. Inputs']) {
    await back.click();
    const step = page.getByRole('button', { name, exact: true });
    await expect(step).toHaveAttribute('aria-expanded', 'true');
    await expect(step).toBeFocused();
  }
  await expect(back).toHaveCount(0);
});

test('a short step does not stretch its panel over a tall window', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1400 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'tuning');
  const panel = page.locator('#ff-dock .ff-dock__panel:not([hidden])');
  await expect
    .poll(() =>
      panel.evaluate((element) => {
        const scroll = element.querySelector('#ff-dock .ff-dock__scroll');
        const footer = element.querySelector('#ff-dock .ff-dock__footer');
        const content = scroll?.lastElementChild?.getBoundingClientRect().bottom ?? 0;
        return (footer?.getBoundingClientRect().top ?? 0) - content;
      }),
    )
    .toBeLessThan(32);
});

test('a click outside keeps settings open beside the article', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'tuning');
  await page.locator('.ff-header').click({ position: { x: 700, y: 5 } });
  await expect(page.locator('#ff-dock .ff-dock__panel:not([hidden])')).toHaveCount(1);
});

test('the layout shift badge is compact', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const badge = page.locator('.ff-shift__change');
  await expect(badge.locator('.ff-shift__score')).toHaveCount(1);
  await expect(badge.locator('.ff-shift__score')).toHaveAttribute('data-rating', 'good');
  await expect(badge).toContainText(/🟢 \d\.\d{3}/);
  await expect(badge.locator('.ff-shift__arrow')).toHaveCount(0);
  // the badge unmounts while the preview is measured again
  await expect
    .poll(async () => (await badge.boundingBox())?.width ?? Number.POSITIVE_INFINITY)
    .toBeLessThan(180);
  await expect(page.getByRole('button', { name: 'Layout shift by width' })).toHaveCount(0);
});

test('the preview toolbar stays above the article while scrolling and its popovers still open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const toolbar = view.locator('.ff-article-view__controls');
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect.poll(async () => (await toolbar.boundingBox())?.y ?? -1).toBeLessThan(2);
  await expect(toolbar).toBeInViewport();
  await openPopover(view, 'Settings');
  const panel = view.getByRole('complementary', { name: 'Settings' });
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box?.y).toBeGreaterThanOrEqual(0);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(800);
});

test('the preview toolbar scrolls away on a phone or a short window', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await closePanels(page);
  const toolbar = page.locator('.ff-article-view__controls');
  await expect(toolbar).toHaveCSS('position', 'relative');
  await page.setViewportSize({ width: 1000, height: 500 });
  await expect(toolbar).toHaveCSS('position', 'relative');
});

test('the last step puts download and copy in the dock footer without share, and spacing is on by default', async ({
  page,
}) => {
  await page.goto('/en/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openStep(page, 'export');
  const panel = page.locator('#ff-dock .ff-dock__panel:not([hidden])');
  const footer = panel.locator('.ff-dock__footer');
  await expect(footer.getByRole('button', { name: /^Download/ })).toBeVisible();
  await expect(footer.getByRole('button', { name: /^Copy code/ })).toBeVisible();
  await expect(footer.getByRole('button').first()).toHaveAccessibleName('Back');
  await expect(footer.getByRole('button').nth(1)).toHaveText(/^Copy code/);
  await expect(footer.getByRole('button').last()).toHaveText(/^Download/);
  await expect(footer.getByRole('button', { name: /^Download/ })).toHaveClass(/ff-button--primary/);
  await expect(footer.getByRole('button', { name: /^Copy code/ })).toHaveClass(
    /ff-button--secondary/,
  );
  await expect(footer.getByRole('button', { name: 'Next', exact: false })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
  await expect(
    panel.locator('.ff-code__header').getByRole('button', { name: 'Expand generated CSS' }),
  ).toHaveCount(1);
  await expect(
    panel.locator('.ff-code__header').getByRole('button', { name: /Copy|Download/ }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy share link' })).toHaveCount(0);

  await openStep(page, 'tuning');
  await page.getByText('Spacing while fonts load', { exact: false }).first().click();
  await expect(
    page.getByRole('checkbox', { name: 'Compensate spacing while the font loads' }),
  ).toBeChecked();
});

test('the generated code stays left to right and queries stay readable on an Arabic page', async ({
  page,
}) => {
  await page.goto('/ar/');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await openStep(page, 'export');
  await expect(
    page.locator('#ff-dock .ff-dock__panel:not([hidden]) .ff-code pre').first(),
  ).toHaveAttribute('dir', 'ltr');
  await openStep(page, 'audience');
  const tag = page.locator('.ff-tags__list .ff-tag', { hasText: '0.5%' }).first();
  await expect(tag).toHaveAttribute('dir', 'auto');
});

test('an imported site hands its element boxes to the layout shift check', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const base64 = readFileSync(sourceSans).toString('base64');
  await page.evaluate(
    (data) =>
      new Promise<void>((resolve, reject) => {
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0)).buffer;
        const box = {
          tag: 'p',
          text: 'A narrow column of imported text that wraps onto several lines.',
          fontPx: 18,
          width: 240,
          indent: 0,
          marginTop: 0,
          marginBottom: 16,
          padX: 0,
          padY: 0,
          lineHeight: 1.5,
        };
        const value = {
          v: 1,
          origin: 'https://site.test',
          verified: false,
          title: 'Site',
          faces: [],
          rules: [],
          used: [],
          blocks: [{ ...box, tag: 'h1', fontPx: 32 }, box],
          files: [{ name: 'SourceSansPro-Regular.woff2', bytes }],
        };
        const request = indexedDB.open('fontstay-import', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('pending');
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('pending', 'readwrite');
          tx.objectStore('pending').put({ receivedAt: Date.now(), value }, 'latest');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        request.onerror = () => reject(request.error);
      }),
    base64,
  );
  await page.goto('/en/#import');
  await page.reload();
  await waitForGenerator(page);
  await expect(page.getByText(/2 page elements \(text and boxes\) are used/)).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await openSupport(page);
  await expect(page.getByText('Layout taken from https://site.test.')).toBeVisible();
  await page.getByRole('button', { name: 'Verify on this device' }).click();
  await expect(page.getByText(/Measured in the browser/)).toBeVisible({ timeout: 25_000 });
  await page.getByRole('button', { name: 'Use the sample page' }).click();
  await expect(page.getByText('Layout taken from https://site.test.')).toHaveCount(0);
});

test('an import link without a pending import explains that it expired', async ({ page }) => {
  await page.goto('/en/#import');
  await page.waitForFunction(() => document.querySelector('astro-island:not([ssr])'));
  await expect(page.getByRole('alert').filter({ hasText: 'no longer available' })).toBeVisible();
});

test('the intro guide explains the jump and step tabs retain their icons', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  const guide = page.getByRole('region', { name: /Stop the page from jumping/ });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('layout shift');
  await expect(page.locator('.ff-intro__steps, .ff-intro__card')).toHaveCount(0);
  await expect(page.locator('#ff-dock .ff-dock__icon .ff-icon')).toHaveCount(4);
  await page.getByRole('button', { name: '2. Audience', exact: true }).click();
  await expect(page.getByLabel('Audience').first()).toBeVisible();
  const heading = page.getByRole('button', { name: '2. Audience', exact: true });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
});

test('the intro guide stays open and reports the loaded font inline', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  const view = page.getByRole('region', { name: 'Article' });
  const status = view.getByRole('status').filter({ hasText: /web font/ });
  await expect(status).toContainText('No web font yet');
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect(status).toContainText('Your web font is loaded');
  await expect(view.locator('.ff-article:not([data-probe]) .ff-intro').first()).toBeVisible();
  await expect(view.getByRole('button', { name: 'Hide the guide' })).toHaveCount(0);
});

test.describe('loading a font keeps the surrounding UI stable', () => {
  for (const [name, width] of [
    ['desktop', 1500],
    ['phone', 360],
  ] as const) {
    test(`${name}: the layout around the article holds`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => {
        const state = window as unknown as { shifts: number };
        state.shifts = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as {
            value: number;
            hadRecentInput: boolean;
          }[]) {
            if (!entry.hadRecentInput) state.shifts += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto('/en/');
      await waitForGenerator(page);
      await closePanels(page);
      const view = page.getByRole('region', { name: 'Article' });
      const layout = () =>
        view.evaluate((root) => {
          const top = (selector: string) =>
            Math.round(root.querySelector(selector)?.getBoundingClientRect().top ?? -1);
          return {
            toolbar: top('.ff-toolbar'),
            frame: top('.ff-article-view__frame'),
            intro: top('.ff-article:not([data-probe]) .ff-intro'),
          };
        });
      const shifts = () => page.evaluate(() => (window as unknown as { shifts: number }).shifts);
      const before = await layout();
      const loadShifts = await shifts();
      await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
      await expect(
        view.getByRole('status').filter({ hasText: 'Your web font is loaded' }),
      ).toBeVisible();
      const article = view
        .locator('.ff-article-view__slider .ff-article:not([data-probe]) .ff-article__title')
        .first();
      await expect(article).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const settled = await article.boundingBox();
      await page.waitForTimeout(1000);
      expect(await layout()).toEqual(before);
      expect(await article.boundingBox()).toEqual(settled);
      expect(
        await view.evaluate((root) =>
          [...root.querySelectorAll('.ff-article:not([data-probe])')].some((element) =>
            /^"[^"]+", "[^"]+ Fallback"/.test(
              getComputedStyle(element).getPropertyValue('--ff-article-body').trim(),
            ),
          ),
        ),
      ).toBe(true);

      if (width > 1000) expect(loadShifts).toBeLessThan(0.02);
    });
  }
});

test.describe('the single input field', () => {
  const open = async (page: Page) => {
    await page.goto('/en/');
    await waitForGenerator(page);
    await openStep(page, 'inputs');
    return page.getByLabel('Font name, CSS or copied site data');
  };

  test('catalog suggestions are available on open and Tab accepts the highlighted match', async ({
    page,
  }) => {
    const field = await open(page);
    const list = page.getByRole('list', { name: 'Matching families' });
    await expect(list.getByRole('listitem').first()).toBeVisible();
    await expect(list.getByRole('listitem').first()).toContainText('Roboto');
    await expect(list.getByRole('button', { name: familyOption('Geist Sans') })).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'catalog fonts available' }),
    ).toContainText('catalog fonts available');
    await expect(list.getByRole('link', { name: /on Fontsource$/ }).first()).toBeVisible();
    await expect(list.getByRole('link', { name: /on Google Fonts$/ }).first()).toBeVisible();
    await field.focus();
    await field.pressSequentially('Open S');
    await expect(list.locator('.ff-source__name--active')).toContainText('Open Sans');
    await expect(list.getByRole('button', { pressed: true })).toHaveCount(0);
    await expect(field).not.toHaveAttribute('aria-controls');
    await expect(field).not.toHaveAttribute('aria-autocomplete');
    await expect(
      page.getByRole('status').filter({ hasText: 'Highlighted font: Open Sans.' }),
    ).toContainText('Highlighted font: Open Sans.');
    await field.press('Tab');
    await expect(field).toHaveValue('Open Sans');
    await expect(list.getByRole('button', { name: familyOption('Open Sans') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: 'Add to the fonts' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'choose a font or CSS file…' }),
    ).not.toBeFocused();
    await expect(page.getByRole('button', { name: 'import from a website…' })).not.toBeFocused();
    await field.fill('Lora');
    await field.press('Enter');
    await expect(
      page
        .getByRole('list', { name: 'Matching families' })
        .getByRole('button', { name: familyOption('Lora') }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('Tab skips incomplete matches only once and preserves the chosen style', async ({
    page,
  }) => {
    const field = await open(page);
    const list = page.getByRole('list', { name: 'Matching families' });
    await expect(list.getByRole('listitem').first()).toBeVisible();
    await field.focus();
    await field.press('Tab');
    await expect(field).toHaveValue('');
    await expect(page.locator('#ff-input-hint').getByRole('link').first()).toBeFocused();
    await expect(list).not.toBeFocused();
    await expect(list).not.toHaveAttribute('tabindex');

    await field.fill('sans');
    await field.press('Tab');
    await expect(field).toHaveValue('sans');
    await expect(page.locator('.ff-source__chosen')).toHaveCount(0);

    await field.fill('Open S');
    await field.press('Tab');
    await expect(field).toHaveValue('Open Sans');
    const chosen = page.locator('.ff-source__chosen');
    await expect(chosen).toBeVisible();
    const styles = chosen.getByRole('group', { name: 'Upright' });
    await styles.getByRole('button', { name: '700' }).click();
    await expect(styles.getByRole('button', { name: '700' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await field.focus();
    await field.press('Tab');
    await expect(styles.getByRole('button', { name: '700' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await field.focus();
    await field.press('Shift+Tab');
    await expect(field).toHaveValue('Open Sans');
    await expect(styles.getByRole('button', { name: '700' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('style and subset buttons wrap inside a 320 px panel and ext subsets get their own row', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const field = await open(page);
    await field.fill('Open S');
    await field.press('Tab');
    const chosen = page.locator('.ff-source__chosen');
    await expect(chosen).toBeVisible();
    const subsets = chosen.getByRole('group', { name: 'Script subsets' });
    await expect(subsets.getByRole('group', { name: 'Base' })).toBeVisible();
    await expect(subsets.getByRole('group', { name: 'Ext' })).toBeVisible();
    await chosen.getByRole('button', { name: 'About ext subsets' }).click();
    await expect(chosen).toContainText('extra letters for the same script');
    const overflow = await chosen.evaluate((root) => {
      const limit = root.getBoundingClientRect().right;
      return [...root.querySelectorAll('button')].filter(
        (button) => button.getBoundingClientRect().right > limit + 1,
      ).length;
    });
    expect(overflow).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });

  test('button groups are joined, aligned in two columns and the ext hint sits behind an info button', async ({
    page,
  }) => {
    const field = await open(page);
    await field.fill('Open S');
    await field.press('Tab');
    const chosen = page.locator('.ff-source__chosen');
    const subsets = chosen.getByRole('group', { name: 'Script subsets' });
    const base = subsets.getByRole('group', { name: 'Base' }).getByRole('button').first();
    const ext = subsets.getByRole('group', { name: 'Ext' }).getByRole('button').first();
    const [baseBox, extBox] = [await base.boundingBox(), await ext.boundingBox()];
    expect(Math.abs((baseBox?.x ?? 0) - (extBox?.x ?? 1))).toBeLessThanOrEqual(1);
    const group = chosen.getByRole('group', { name: 'Upright' });
    const [first, second] = [
      await group.getByRole('button').nth(0).boundingBox(),
      await group.getByRole('button').nth(1).boundingBox(),
    ];
    expect((second?.x ?? 0) - ((first?.x ?? 0) + (first?.width ?? 0))).toBeLessThanOrEqual(0);
    await expect(chosen.getByText('extra letters for the same script')).toBeHidden();
    const info = chosen.getByRole('button', { name: 'About ext subsets' });
    await info.focus();
    await page.keyboard.press('Enter');
    await expect(chosen.getByText('extra letters for the same script')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(chosen.getByText('extra letters for the same script')).toBeHidden();
  });

  test('the style panel opens inside the chosen row and keeps its own keys', async ({ page }) => {
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      const list = page.getByRole('list', { name: 'Matching families' });
      const row = list
        .locator('.ff-source__item')
        .filter({ has: page.getByRole('button', { name: familyOption('Montserrat') }) });
      const button = row.getByRole('button', { name: familyOption('Montserrat') });
      await expect(button).toHaveAccessibleDescription('license OFL-1.1');
      await button.scrollIntoViewIfNeeded();
      const pageScroll = await page.evaluate(() => window.scrollY);
      await button.click();
      const chosen = row.locator('.ff-source__chosen');
      await expect(chosen).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
      const clipped = await row.evaluate((item) => {
        const right = item.closest('.ff-source__scroll')?.getBoundingClientRect().right ?? 0;
        return [...item.querySelectorAll('button, a, input')].filter(
          (control) => control.getBoundingClientRect().right > right + 1,
        ).length;
      });
      expect(clipped).toBe(0);
      await expect(page.locator('.ff-source__chosen')).toHaveCount(1);
      const add = chosen.getByRole('button', { name: 'Add to the fonts' });
      await expect(add).toBeVisible();
      const limit = chosen.getByLabel('Max fonts', { exact: true });
      const before = Number(await limit.inputValue());
      await limit.focus();
      await page.keyboard.press('ArrowUp');
      await expect(limit).toBeFocused();
      await expect(limit).toHaveValue(String(before + 1));
      await button.click();
      await expect(page.locator('.ff-source__chosen')).toHaveCount(0);
    }
  });

  test('each list row is one button group with equal segments and no clipped focus ring', async ({
    page,
  }) => {
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      const list = page.getByRole('list', { name: 'Matching families' });
      const rows = list.getByRole('listitem');
      await expect(rows.first()).toBeVisible();
      const spans = await rows.evaluateAll((items) =>
        items.slice(0, 20).map((item) => {
          const group = item.firstElementChild ?? item;
          const boxes = [...group.children].map((child) => child.getBoundingClientRect());
          const row = group.getBoundingClientRect();
          return {
            segments: boxes.length,
            tops: boxes.map((box) => Math.round(box.top)),
            heights: boxes.map((box) => Math.round(box.height)),
            fits: boxes.every((box) => box.right <= row.right + 1 && box.left >= row.left - 1),
          };
        }),
      );
      for (const span of spans) {
        expect(span.segments).toBe(2);
        expect(new Set(span.tops).size).toBe(1);
        expect(new Set(span.heights).size).toBe(1);
        expect(span.fits).toBe(true);
      }
      const first = list.locator('.ff-source__name').first();
      await first.focus();
      const clipped = await first.evaluate((button) => {
        const scroll = button.closest('.ff-source__scroll');
        if (!scroll) return true;
        const ring = button.getBoundingClientRect();
        const box = scroll.getBoundingClientRect();
        return ring.left - 3 < box.left || ring.top - 3 < box.top;
      });
      expect(clipped).toBe(false);
    }
  });

  test('arrows move the highlighted suggestion and Enter accepts it', async ({ page }) => {
    const field = await open(page);
    const list = page.getByRole('list', { name: 'Matching families' });
    await field.fill('Open S');
    await field.press('ArrowDown');
    await expect(list.locator('.ff-source__name--active')).not.toContainText('Open Sans');
    await field.press('ArrowUp');
    await expect(list.locator('.ff-source__name--active')).toContainText('Open Sans');
    await field.press('Enter');
    await expect(field).toHaveValue('Open Sans');
  });

  test('Enter inserts newlines after choosing a font and inside multi-line text', async ({
    page,
  }) => {
    const field = await open(page);
    await field.fill('Open S');
    await field.press('Enter');
    await expect(field).toHaveValue('Open Sans');
    await field.press('End');
    await field.press('Enter');
    await expect(field).toHaveValue('Open Sans\n');
    await field.press('Enter');
    await expect(field).toHaveValue('Open Sans\n\n');
  });

  test('a font name lists families of both catalogs with their source', async ({ page }) => {
    const field = await open(page);
    await field.fill('roboto');
    const list = page.getByRole('list', { name: 'Matching families' });
    await expect(list).toBeVisible();
    await expect(
      list.getByRole('link', { name: /^Open Roboto\b.* on Google Fonts$/ }).first(),
    ).toBeVisible();
    await field.fill('a');
    await expect(list.getByRole('link', { name: /on Fontsource$/ }).first()).toBeVisible();
    await expect(list.getByRole('link', { name: /on Google Fonts$/ }).first()).toBeVisible();
  });

  test('arrow keys move focus through the list and Enter and Escape act on it', async ({
    page,
  }) => {
    const field = await open(page);
    await field.fill('roboto');
    const list = page.getByRole('list', { name: 'Matching families' });
    const options = list.locator('.ff-source__name');
    await expect(options.first()).toBeVisible();
    await expect(list.locator('.ff-source__name[tabindex="0"]')).toHaveCount(1);
    await options.first().focus();
    const scrollY = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(options.first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(options.last()).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
    await page.keyboard.press('Enter');
    await expect(options.last()).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(field).toBeFocused();
  });

  test('a list row shows the license and links to the family page', async ({ page }) => {
    const field = await open(page);
    await field.fill('roboto');
    const row = page
      .getByRole('list', { name: 'Matching families' })
      .getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: familyOption('Roboto') }) });
    await expect(row).toContainText('OFL-1.1');
    await expect(row.getByText('license OFL-1.1')).toBeAttached();
    await expect(row.getByRole('link', { name: 'Open Roboto on Google Fonts' })).toHaveAttribute(
      'href',
      'https://fonts.google.com/specimen/Roboto',
    );
    await row.getByRole('button', { name: familyOption('Roboto') }).hover();
    await expect(page.locator('.ff-source__tip')).toHaveCount(0);
  });

  test('the ways to add a font stay on one line each and hold the file and site buttons', async ({
    page,
  }) => {
    await open(page);
    const items = page.locator('#ff-input-hint li');
    await expect(items).toHaveCount(5);
    await expect(items.nth(3).getByRole('button')).toHaveText('choose a font or CSS file…');
    await expect(items.nth(4).getByRole('button')).toHaveText('import from a website…');
    await expect(page.getByText('Arrow keys move through the list')).toHaveCount(0);
    const lines = await items.evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        const line = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;
        return Math.round(node.getBoundingClientRect().height / line);
      }),
    );
    expect(lines.every((count) => count <= 2)).toBe(true);
    const widths = await items.evaluateAll((nodes) =>
      nodes.map((node) => node.scrollWidth <= node.clientWidth + 1),
    );
    expect(widths.every(Boolean)).toBe(true);
  });

  test('style lists fit one row each at the narrowest width', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await open(page);
    await page
      .getByRole('list', { name: 'Matching families' })
      .getByRole('button', { name: familyOption('Montserrat') })
      .click();
    for (const name of ['Upright', 'Italic']) {
      const buttons = page
        .locator('.ff-source__chosen')
        .getByRole('group', { name })
        .getByRole('button');
      await expect(buttons).toHaveCount(9);
      const tops = await buttons.evaluateAll((nodes) =>
        nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
      );
      expect(new Set(tops).size).toBe(1);
      const label = page.locator('.ff-toggle-group__label').filter({ hasText: name });
      const [labelBox, firstBox] = await Promise.all([
        label.boundingBox(),
        buttons.first().boundingBox(),
      ]);
      expect(labelBox && firstBox && labelBox.y + labelBox.height <= firstBox.y).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });

  test('the Ext info button is a small icon and its tip stays inside the viewport', async ({
    page,
  }) => {
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      await page
        .getByRole('list', { name: 'Matching families' })
        .getByRole('button', { name: familyOption('Montserrat') })
        .click();
      const info = page.getByRole('button', { name: 'About ext subsets' });
      await info.scrollIntoViewIfNeeded();
      const box = await info.boundingBox();
      expect(box?.width).toBeLessThanOrEqual(26);
      expect(box?.height).toBeLessThanOrEqual(26);
      await info.click();
      const tip = page.locator('.ff-source .ff-popover__panel:not([hidden])');
      await expect(tip).toBeVisible();
      const tipBox = await tip.boundingBox();
      expect(tipBox && tipBox.x >= 0 && tipBox.x + tipBox.width <= width).toBe(true);
      await page.keyboard.press('Escape');
    }
  });

  test('the list tips open upward near the bottom edge', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await open(page);
    await page
      .getByRole('list', { name: 'Matching families' })
      .getByRole('button', { name: familyOption('Montserrat') })
      .click();
    for (const dir of ['ltr', 'rtl']) {
      await page.evaluate((value) => {
        document.documentElement.dir = value;
      }, dir);
      for (const name of ['About ext subsets', 'About the font limit']) {
        const info = page.getByRole('button', { name });
        await info.evaluate((el) => el.scrollIntoView({ block: 'end' }));
        await info.click();
        const tip = page.locator('.ff-source .ff-popover__panel:not([hidden])');
        await expect(tip).toBeVisible();
        const placement = () =>
          tip.evaluate((el) => {
            const panel = el.getBoundingClientRect();
            const button = el.parentElement?.querySelector('button')?.getBoundingClientRect();
            return {
              above: !!button && panel.bottom <= button.top,
              inside:
                panel.left >= 0 &&
                panel.top >= 0 &&
                panel.right <= document.documentElement.clientWidth &&
                panel.bottom <= innerHeight,
            };
          });
        await expect.poll(placement, `${dir}: ${name}`).toEqual({ above: true, inside: true });
        await page.keyboard.press('Escape');
      }
    }
  });

  test('an anchored tip shrinks and scrolls when neither side fits', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 256 });
    expect(
      await page.evaluate(() =>
        CSS.supports('(position-area: block-end) and (anchor-scope: --ff-popover)'),
      ),
    ).toBe(true);
    await open(page);
    await page
      .getByRole('list', { name: 'Matching families' })
      .getByRole('button', { name: familyOption('Montserrat') })
      .click();
    for (const theme of ['light', 'dark']) {
      for (const dir of ['ltr', 'rtl']) {
        await page.evaluate(
          ({ theme, dir }) => {
            document.documentElement.dataset.theme = theme;
            document.documentElement.dir = dir;
          },
          { theme, dir },
        );
        const info = page.getByRole('button', { name: 'About the font limit' });
        await info.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await info.click();
        const tip = page.locator('.ff-source .ff-popover__panel:not([hidden])');
        await expect(tip).toBeVisible();
        await expect(tip).toHaveAttribute('data-manual-position', '');
        await expect
          .poll(() =>
            tip.evaluate((el) => {
              const panel = el.getBoundingClientRect();
              return {
                inside:
                  panel.left >= 0 &&
                  panel.top >= 0 &&
                  panel.right <= document.documentElement.clientWidth &&
                  panel.bottom <= innerHeight,
                scrollable: el.scrollHeight > el.clientHeight,
              };
            }),
          )
          .toEqual({ inside: true, scrollable: true });
        await page.screenshot({ path: `test-results/issue-596-${theme}-${dir}.png` });
        await tip.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        expect(await tip.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        await page.keyboard.press('Escape');
      }
    }
  });

  test('without anchor positioning the list tips are not clipped', async ({ page }) => {
    await page.addInitScript(() => {
      CSS.supports = () => false;
    });
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 600 });
      await open(page);
      await page.evaluate(() => {
        for (const sheet of document.styleSheets) {
          for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
            if (sheet.cssRules[i]?.cssText.startsWith('@supports (position-area')) {
              sheet.deleteRule(i);
            }
          }
        }
      });
      await page
        .getByRole('list', { name: 'Matching families' })
        .getByRole('button', { name: familyOption('Montserrat') })
        .click();
      for (const name of ['About ext subsets', 'About the font limit']) {
        const info = page.getByRole('button', { name });
        await info.evaluate((el) => el.scrollIntoView({ block: 'end' }));
        await info.click();
        const tip = page.locator('.ff-source .ff-popover__panel:not([hidden])');
        await expect(tip).toBeVisible();
        const unclipped = () =>
          tip.evaluate((el) => {
            const { left, right, top, bottom } = el.getBoundingClientRect();
            return [left + 8, right - 8].every((x) =>
              [top + 8, bottom - 8].every((y) => el.contains(document.elementFromPoint(x, y))),
            );
          });
        await expect.poll(unclipped).toBe(true);
        await page.keyboard.press('Escape');
      }
    }
  });

  test('the font limit has a help tip and a stepper', async ({ page }) => {
    await open(page);
    await page
      .getByRole('list', { name: 'Matching families' })
      .getByRole('button', { name: familyOption('Montserrat') })
      .click();
    const limit = page.getByLabel('Max fonts', { exact: true });
    const before = Number(await limit.inputValue());
    await page.getByRole('button', { name: 'Raise the font limit' }).click();
    await expect(limit).toHaveValue(String(before + 1));
    await page.getByRole('button', { name: 'Lower the font limit' }).click();
    await expect(limit).toHaveValue(String(before));
    await page.getByRole('button', { name: 'About the font limit' }).click();
    await expect(page.getByText('Each style and script is one font file')).toBeVisible();
  });

  test('the hint links both services and the catalog link line is gone', async ({ page }) => {
    await open(page);
    const hint = page.locator('#ff-input-hint');
    await expect(hint.getByRole('link', { name: 'Google Fonts' })).toHaveAttribute(
      'href',
      'https://fonts.google.com/',
    );
    await expect(hint.getByRole('link', { name: 'Fontsource' })).toBeVisible();
    await expect(page.getByText('Browse the catalogs')).toHaveCount(0);
  });

  test('a name that matches nothing says so', async ({ page }) => {
    const field = await open(page);
    await field.fill('zzzzqqqq');
    await expect(page.getByText('No family matches this name.')).toBeVisible();
  });

  test('pasted CSS lists its faces and drops the name search', async ({ page }) => {
    const field = await open(page);
    await field.fill(
      '@font-face { font-family: "Demo Sans"; font-weight: 700; src: url(https://fonts.test/demo.woff2) format("woff2"); }',
    );
    const faces = page.getByRole('list', { name: 'Fonts found in the CSS' });
    await expect(faces).toContainText('Demo Sans');
    await expect(faces.getByRole('link', { name: 'Download the file' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Matching families' })).toHaveCount(0);
  });

  test('pasted CSS split into subsets lists one row per weight and style', async ({ page }) => {
    const field = await open(page);
    const face = (weight: number, range: string, name: string) =>
      `@font-face { font-family: "Split"; font-weight: ${weight}; src: url(https://fonts.test/${name}.woff2) format("woff2"); unicode-range: ${range}; }`;
    await field.fill(
      [400, 700]
        .flatMap((weight) => [
          face(weight, 'U+0400-045F', `cyr-${weight}`),
          face(weight, 'U+0000-00FF', `latin-${weight}`),
        ])
        .join('\n'),
    );
    const faces = page.getByRole('list', { name: 'Fonts found in the CSS' });
    await expect(faces.getByRole('listitem')).toHaveCount(2);
    await expect(faces).toContainText('Other subsets skipped: 1');
    await expect(faces.getByRole('link', { name: 'Download the file' }).first()).toHaveAttribute(
      'href',
      'https://fonts.test/latin-400.woff2',
    );
  });

  test('text that looks like CSS but has no fonts reports it', async ({ page }) => {
    const field = await open(page);
    await field.fill('@import url("x.css");');
    await expect(
      page.getByText('No @font-face rules or Google Fonts links were found.'),
    ).toBeVisible();
  });

  test('pasted site data opens the import confirmation and clears the field', async ({ page }) => {
    const field = await open(page);
    await field.fill(
      JSON.stringify({ v: 1, origin: 'https://site.test', faces: [{ family: 'Inter' }] }),
    );
    await expect(
      page.getByRole('region', { name: 'Import from https://site.test?' }),
    ).toBeVisible();
    await expect(field).toHaveValue('');
  });

  test('accepting or discarding the pasted site data closes the confirmation', async ({ page }) => {
    const field = await open(page);
    const data = JSON.stringify({
      v: 1,
      origin: 'https://site.test',
      faces: [{ family: 'Inter' }],
    });
    const confirm = page.getByRole('region', { name: 'Import from https://site.test?' });
    await field.fill(data);
    await confirm.getByRole('button', { name: 'Discard' }).click();
    await expect(confirm).toHaveCount(0);
    await field.fill(data);
    await confirm.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Fonts to adapt' })).toHaveCount(0);
  });

  test('broken site data is rejected', async ({ page }) => {
    const field = await open(page);
    await field.fill('{"v":1');
    await expect(page.getByText('The pasted text is not valid import data.')).toBeVisible();
  });

  test('a CSS file chosen through the field is read into it', async ({ page }) => {
    const field = await open(page);
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles({
      name: 'fonts.css',
      mimeType: 'text/css',
      buffer: Buffer.from(
        '@font-face { font-family: "From File"; src: url(https://f.test/a.woff2); }',
      ),
    });
    await expect(field).toHaveValue(/From File/);
    await expect(page.getByRole('list', { name: 'Fonts found in the CSS' })).toContainText(
      'From File',
    );
  });

  test('the import instructions open from the link under the field', async ({ page }) => {
    await open(page);
    const toggle = page.getByRole('button', { name: 'import from a website…' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('heading', { name: 'Bookmarklet' })).toBeVisible();
  });
});

test('the input field with suggestions and CSS results has no axe violations', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  const field = page.getByLabel('Font name, CSS or copied site data');
  await field.fill('roboto');
  await page
    .getByRole('list', { name: 'Matching families' })
    .getByRole('listitem')
    .first()
    .getByRole('button')
    .click();
  await page.getByRole('button', { name: 'import from a website…' }).click();
  const names = await new AxeBuilder({ page }).analyze();
  expect(names.violations).toEqual([]);
  await field.fill('@font-face { font-family: A; src: url(https://f.test/a.woff2); }');
  const css = await new AxeBuilder({ page }).analyze();
  expect(css.violations).toEqual([]);
});

test('the tag input commits on Enter, comma and blur, pastes lists and backspaces', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  await fillQuery(page, 'defaults');
  const input = page.getByLabel('Add a query');
  const field = queryField(page);

  await input.fill('chrome 120');
  await input.press('Enter');
  await expect(field).toHaveAttribute('data-query', 'defaults, chrome 120');

  await input.fill('firefox 121');
  await input.press(',');
  await expect(field).toHaveAttribute('data-query', 'defaults, chrome 120, firefox 121');

  await input.fill('safari 17');
  await input.blur();
  await expect(field).toHaveAttribute('data-query', 'defaults, chrome 120, firefox 121, safari 17');

  await input.press('Backspace');
  await expect(field).toHaveAttribute('data-query', 'defaults, chrome 120, firefox 121');

  await input.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text', '# comment\nedge 120\n> 2%');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
  });
  await expect(field).toHaveAttribute(
    'data-query',
    'defaults, chrome 120, firefox 121, edge 120, > 2%',
  );

  await expect(page.getByRole('button', { name: '> 2%', exact: true })).toBeDisabled();
});

test('a dropped .browserslistrc opens the audience step and sets the query', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await closePanels(page);
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['last 2 chrome versions\nnot dead\n'], '.browserslistrc'));
    for (const kind of ['dragenter', 'dragover', 'drop']) {
      window.dispatchEvent(
        new DragEvent(kind, { dataTransfer: transfer, bubbles: true, cancelable: true }),
      );
    }
  });
  await expect(page.getByRole('button', { name: '2. Audience', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(queryField(page)).toHaveAttribute('data-query', 'last 2 chrome versions, not dead');
});

test('Baseline tags and chips carry their widely and newly available icons', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'audience');
  const symbols = await page.evaluate(async () => {
    const response = await fetch('/brands.svg');
    return response.text();
  });
  expect(symbols).toContain('id="baseline-widely"');
  expect(symbols).toContain('id="baseline-newly"');

  const icon = (scope: ReturnType<Page['locator']>) => scope.locator('svg use').first();
  const chips = page.locator('.ff-chip__label');
  await expect(icon(chips.filter({ hasText: 'baseline widely available' }))).toHaveAttribute(
    'href',
    '/brands.svg#baseline-widely',
  );
  const widely = page.getByRole('button', { name: 'baseline widely available', exact: true });
  const newly = page.getByRole('button', { name: 'baseline newly available', exact: true });
  await expect(icon(widely)).toHaveAttribute('href', '/brands.svg#baseline-widely');
  await expect(icon(newly)).toHaveAttribute('href', '/brands.svg#baseline-newly');

  await newly.click();
  await expect(icon(chips.filter({ hasText: 'baseline newly available' }))).toHaveAttribute(
    'href',
    '/brands.svg#baseline-newly',
  );
});

test.describe('touch input', () => {
  test.use({ hasTouch: true });

  test('the x-ray lens follows a finger and goes away when it lifts', async ({ page }) => {
    await page.goto('/en/');
    await waitForGenerator(page);
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
    await closePanels(page);
    const view = page.getByRole('region', { name: 'Article' });
    const loupe = view.getByRole('application', { name: /^X-ray:/ });
    await loupe.evaluate((node) => node.scrollIntoView({ block: 'start' }));
    const box = await loupe.boundingBox();
    if (!box) throw new Error('no loupe');
    const lens = () =>
      loupe.evaluate((node) => ({
        radius: Number.parseFloat(node.style.getPropertyValue('--ff-lens-r') || '0'),
        x: Number.parseFloat(node.style.getPropertyValue('--ff-lens-x') || '0'),
      }));
    const client = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y: box.y + 150 }],
      });

    await touch('touchStart', box.x + 100);
    await touch('touchMove', box.x + 120);
    await expect.poll(async () => (await lens()).radius).toBe(100);
    const first = (await lens()).x;
    await touch('touchMove', box.x + 220);
    await expect.poll(async () => (await lens()).x).toBeGreaterThan(first);
    await touch('touchEnd', 0);
    await expect.poll(async () => (await lens()).radius).toBe(0);
  });
});

test('accepting a site import while a font is still being read keeps the offer', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      setTimeout(() => (post as (...a: unknown[]) => void).apply(this, args), 1500);
    } as typeof Worker.prototype.postMessage;
  });
  await context.route('https://busy.test/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/html' },
      body: `<!doctype html><style>body { font-family: sans-serif; }</style><h1>Hello</h1><p>${'Words. '.repeat(120)}</p><p>${'More words. '.repeat(120)}</p>`,
    }),
  );
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  const href =
    (await page.getByRole('link', { name: 'Send to fontstay' }).getAttribute('href')) ?? '';

  const site = await context.newPage();
  await site.goto('https://busy.test/');
  const popup = site.waitForEvent('popup');
  await site.evaluate(decodeURIComponent(href.slice('javascript:'.length)));
  const generator = await popup;
  await generator.waitForURL(/\/en\/(#.*)?$/);
  const offer = generator.getByRole('region', { name: 'Import from https://busy.test?' });
  await expect(offer).toBeVisible();

  await generator.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await offer.getByRole('button', { name: 'Import' }).click();
  await expect(generator.getByText('Another file is still being read.')).toBeVisible();
  await expect(offer).toBeVisible();
});

test('the bookmarklet copies the metadata to the clipboard when the new tab is blocked', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await context.route('https://blocked.test/**', async (route) => {
    const font = new URL(route.request().url()).pathname === '/font.woff2';
    if (font) await new Promise((resolve) => setTimeout(resolve, 1000));
    return route.fulfill({
      status: 200,
      headers: { 'content-type': font ? 'font/woff2' : 'text/html' },
      body: font
        ? readFileSync(sourceSans)
        : `<!doctype html><title>Blocked page</title><style>@font-face { font-family: "Blocked Sans"; src: url(/font.woff2) format("woff2"); } body { font-family: "Blocked Sans", sans-serif; }</style><h1>Hello</h1><p>${'Words. '.repeat(120)}</p>`,
    });
  });
  await page.goto('/en/');
  await waitForGenerator(page);
  await openStep(page, 'inputs');
  await page.getByRole('button', { name: 'import from a website…' }).click();
  const href =
    (await page.getByRole('link', { name: 'Send to fontstay' }).getAttribute('href')) ?? '';

  const site = await context.newPage();
  await site.goto('https://blocked.test/');
  await site.evaluate(() => {
    window.open = () => null;
  });
  const dialog = site.waitForEvent('dialog');
  await site.evaluate(decodeURIComponent(href.slice('javascript:'.length)));
  const alert = await dialog;
  expect(alert.message()).toContain('copied to the clipboard');
  await alert.accept();

  const copied = JSON.parse(await site.evaluate(() => navigator.clipboard.readText()));
  expect(copied.files).toEqual([]);
  expect(copied.title).toBe('Blocked page');
  expect(JSON.stringify(copied)).toContain('Blocked Sans');
});

test('desktop settings never overlap the article and survive mobile resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/en/');
  await waitForGenerator(page);
  for (const step of ['inputs', 'audience', 'tuning', 'export'] as const) {
    await openStep(page, step);
    const panel = await page.locator('#ff-dock .ff-dock__panel:not([hidden])').boundingBox();
    const article = await page.locator('.ff-generator__stage').boundingBox();
    expect(panel).not.toBeNull();
    expect(article).not.toBeNull();
    if (!panel || !article) throw new Error('Missing settings or preview');
    expect(panel.x + panel.width).toBeLessThanOrEqual(article.x);
    expect(article.width).toBeGreaterThan(400);
  }
  await openStep(page, 'audience');
  for (const width of [375, 320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole('button', { name: '2. Audience', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test('metric sliders update the visible article with settings open', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'windows');
  const slider = page.getByRole('slider', { name: /Size adjust/ }).first();
  await slider.focus();
  const before = await slider.inputValue();
  await slider.press('ArrowRight');
  const track = await slider.boundingBox();
  if (!track) throw new Error('Missing metric slider');
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.7, track.y + track.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(slider).not.toHaveValue(before);
  const value = await slider.inputValue();
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.adoptedStyleSheets
          .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
          .join('\n'),
      ),
    )
    .toContain(`size-adjust: ${value}%`);
  await expect(
    page
      .locator('#ff-dock .ff-dock__column[data-id="tuning"] button[aria-expanded="true"]')
      .first(),
  ).toBeVisible();
  await expect(page.locator('.ff-generator__stage')).toBeInViewport();
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(slider).toHaveValue(value);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(slider).toHaveValue(value);
});

for (const width of [320, 768, 1280]) {
  test(`toolbar panels stay inside the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/en/');
    await waitForGenerator(page);
    await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
    await closePanels(page);
    const view = page.getByRole('region', { name: 'Article' });
    await openPopover(view, 'Settings');
    const panel = view.getByRole('complementary', { name: 'Settings' });
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(-0.5);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width + 0.5);
  });
}

for (const locale of SAMPLE_LOCALES) {
  for (const width of [320, 1280]) {
    test(`${locale}: the settings panel has no horizontal scroll at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/${locale}/`);
      await waitForGenerator(page);
      await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
      await closePanels(page);
      const view = page.locator('.ff-article-view');
      await view.locator('button[aria-controls="ff-article-settings"]').click();
      const panel = page.locator('#ff-article-settings');
      await expect(panel).toBeVisible();
      const fit = await panel.evaluate((node) => ({
        clipped: [
          ...(node.scrollWidth > node.clientWidth
            ? [`panel ${node.scrollWidth}>${node.clientWidth}`]
            : []),
          ...[...node.querySelectorAll('*')]
            .filter((element) => element.scrollWidth > element.clientWidth + 1)
            .map((element) => `${element.tagName}.${element.className}`),
        ],
        list: [...node.querySelectorAll('.ff-details__checklist')].some(
          (list) => list.scrollHeight > list.clientHeight,
        ),
        sections: node.querySelectorAll('.ff-settings__section').length,
      }));
      expect(fit.sections).toBeGreaterThanOrEqual(4);
      expect(
        fit.clipped.filter(
          (entry) => !entry.includes('sr-only') && !entry.includes('select__value'),
        ),
      ).toEqual([]);
      expect(fit.list).toBe(false);
      const overlap = await panel.evaluate((node) => {
        const boxes = [...node.querySelectorAll('.ff-preview__label')].map((label) => {
          const caption = label.firstElementChild?.getBoundingClientRect();
          const value = label.lastElementChild?.getBoundingClientRect();
          return { caption, value };
        });
        return boxes.some(
          ({ caption, value }) =>
            caption &&
            value &&
            caption.top < value.bottom &&
            value.top < caption.bottom &&
            caption.left < value.right &&
            value.left < caption.right,
        );
      });
      expect(overlap).toBe(false);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
    });
  }
}

test('fallback options show the predicted shift and a labelled scale, with a hint on the order', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await selectSystem(page, 'windows');

  await expect(page.getByText(/Listed by best overall fit/)).toBeVisible();
  await page.getByLabel('Fallback font 1', { exact: true }).click();
  const first = page.getByRole('option').first();
  await expect(first).toContainText(/Shift: (Good|Needs improvement|Poor) · scale \d+\.\d%/);
  await expect(first).not.toContainText('(');
});

async function copyShareLink(page: Page, copied: string | RegExp = /link was copied/) {
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share settings' });
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: copied })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  return link;
}

const decodeLinkState = (page: Page, link: string) =>
  page.evaluate(async (value) => {
    const text = (value.split('#s=')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(stream).text()) as Record<string, unknown>;
  }, link);

test('Share opens a centered modal dialog that closes on Escape and the backdrop', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect(page.getByRole('button', { name: /^Remove: SourceSansPro-Regular/ })).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Share', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Share settings' });
  await expect(page.getByLabel('Pin auto-fit values')).toHaveCount(0);

  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Pin auto-fit values')).toBeVisible();
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('no layout');
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(8);
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
    'hidden',
  );

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe(
    'hidden',
  );

  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('the Share dialog stays inside a 320 px screen and has no accessibility violations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share settings' });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(640);
  const results = await new AxeBuilder({ page }).include('.ff-share-dialog').analyze();
  expect(results.violations).toEqual([]);
});

test('unchecking an item leaves it out of the link and updates the length live', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(sourceSans);
  await expect(page.getByRole('button', { name: /^Remove: SourceSansPro-Regular/ })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Include Android in the stack' }).uncheck();
  await pressedLayout(page);

  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share settings' });
  const field = dialog.getByTestId('share-link');
  const systems = dialog.getByRole('checkbox', { name: 'Fallback picks per system' });
  const layout = dialog.getByRole('checkbox', { name: /^Preview settings/ });
  await expect(systems).toBeChecked();
  await expect(layout).toBeChecked();
  const full = await field.inputValue();
  expect(await decodeLinkState(page, full)).toHaveProperty('disabled');

  await systems.uncheck();
  await expect.poll(async () => (await field.inputValue()).length).toBeLessThan(full.length);
  await layout.uncheck();
  await expect(dialog.getByTestId('share-length')).toContainText(/\d+ characters/);
  const trimmed = await decodeLinkState(page, await field.inputValue());
  expect(trimmed).not.toHaveProperty('disabled');
  expect(trimmed).not.toHaveProperty('view');
  expect(trimmed).toHaveProperty('v');

  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect(dialog.getByRole('status')).toContainText(/link was copied/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await field.inputValue());
});

function forgedFont(groups: [number, number, number][], weight: number) {
  const bytes = Buffer.from(buildFont(groups, 30));
  const tables = bytes.readUInt16BE(4);
  for (let index = 0; index < tables; index++) {
    const record = 12 + index * 16;
    if (bytes.toString('latin1', record, record + 4) === 'OS/2') {
      bytes.writeUInt16BE(weight, bytes.readUInt32BE(record + 8) + 4);
    }
  }
  return bytes;
}

const forgedUpload = (name: string, buffer: Buffer) => ({
  name,
  mimeType: 'font/ttf',
  buffer,
});

test('two weights of one family export distinct fonts and fallback faces', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  const latin: [number, number, number][] = [[0x20, 0x7e, 1]];
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles([
      forgedUpload('Regular.ttf', forgedFont(latin, 400)),
      forgedUpload('Medium.ttf', forgedFont(latin, 500)),
    ]);
  await openExport(page);
  await choose(page.getByLabel('Format'), { label: 'Astro fonts config' });
  const astro = page.getByRole('region', { name: 'astro.config.mjs' });
  await expect(astro).toContainText("weight: 400, style: 'normal'");
  await expect(astro).toContainText("weight: 500, style: 'normal'");
  await choose(page.getByLabel('Format'), { label: 'WordPress (theme.json)' });
  const theme = page.getByRole('region', { name: 'theme.json' });
  await expect(theme).toContainText('"fontWeight": "500"');
  await choose(page.getByLabel('Format'), { label: /^CSS$/ });
  await expect(
    page.getByRole('region', { name: 'Generated CSS', includeHidden: true }),
  ).toContainText('font-weight: 500;');
});

test('a manual bold switch exports the nearest bold weight of a light font', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles([forgedUpload('Light.ttf', forgedFont([[0x20, 0x7e, 1]], 300))]);
  await choose(page.getByLabel('Font style'), 'bold');
  await openExport(page);
  await choose(page.getByLabel('Format'), { label: 'Astro fonts config' });
  const astro = page.getByRole('region', { name: 'astro.config.mjs' });
  await expect(astro).toContainText("weight: 600, style: 'normal'");
  await choose(page.getByLabel('Format'), { label: 'WordPress (theme.json)' });
  await expect(page.getByRole('region', { name: 'theme.json' })).toContainText(
    '"fontWeight": "600"',
  );
  await choose(page.getByLabel('Format'), { label: /^CSS$/ });
  await expect(
    page.getByRole('region', { name: 'Generated CSS', includeHidden: true }),
  ).toContainText('font-weight: 600;');
});

test('subset files of one weight and style export their own unicode-range', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles([
    forgedUpload('Latin.ttf', forgedFont([[0x20, 0x7e, 1]], 400)),
    forgedUpload(
      'Cyrillic.ttf',
      forgedFont(
        [
          [0x20, 0x7e, 1],
          [0x410, 0x44f, 2],
        ],
        400,
      ),
    ),
  ]);
  await openExport(page);
  await choose(page.getByLabel('Format'), { label: 'Astro fonts config' });
  const astro = page.getByRole('region', { name: 'astro.config.mjs' });
  await expect(astro).toContainText("unicodeRange: ['U+20-7E']");
  await expect(astro).toContainText("unicodeRange: ['U+20-7E', 'U+410-44F']");
  await choose(page.getByLabel('Format'), { label: 'WordPress (theme.json)' });
  const theme = page.getByRole('region', { name: 'theme.json' });
  await expect(theme).toContainText('"unicodeRange": "U+20-7E, U+410-44F"');
  await choose(page.getByLabel('Format'), { label: 'Next.js (next/font/local)' });
  await expect(page.getByRole('region', { name: 'font.ts' })).toContainText(
    'cannot set unicode-range per file',
  );
});

async function pressedLayout(page: Page) {
  await page.getByRole('button', { name: 'Top and bottom', exact: true }).first().click();
}
