import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, openStep, test, waitForGenerator } from './fixtures';

const fonts = 'tests/fixtures/fonts/';
const cors = { 'access-control-allow-origin': '*' };

const mockGoogle = async (page: Page) => {
  const requested: string[] = [];
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/css' },
      body: ['cyrillic', 'latin']
        .map(
          (subset) =>
            `/* ${subset} */\n@font-face { font-family: "Montserrat"; src: url(https://fonts.gstatic.com/s/m/${subset}.woff2) format("woff2"); }`,
        )
        .join('\n'),
    }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) => {
    requested.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'font/woff2' },
      body: readFileSync(
        `${fonts}${route.request().url().includes('latin') ? 'SourceSansPro-Regular.woff2' : 'FiraSans-Regular.ttf'}`,
      ),
    });
  });
  return requested;
};

const open = async (page: Page, locale: string) => {
  await page.goto(`/${locale}/`);
  await waitForGenerator(page);
  await openStep(page, 'inputs');
};

const choose = async (page: Page, family: string) => {
  await page.locator('#ff-input-text').fill(family);
  await page
    .locator('.ff-source__name', { has: page.getByText(family, { exact: true }) })
    .first()
    .click();
};

const subset = (page: Page, name: string) =>
  page.locator('.ff-source__chosen').getByRole('button', { name, exact: true });

test('the Russian page preselects Cyrillic with Latin and downloads both', async ({ page }) => {
  const requested = await mockGoogle(page);
  await open(page, 'ru');
  await choose(page, 'Montserrat');
  await expect(subset(page, 'latin')).toHaveAttribute('aria-pressed', 'true');
  await expect(subset(page, 'cyrillic')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Для вашего языка заранее выбран набор: кириллица')).toBeVisible();
  await expect(page.locator('.ff-source__script').first()).toBeVisible();
  const results = await new AxeBuilder({ page }).include('.ff-source').analyze();
  expect(results.violations).toEqual([]);
  await page.locator('.ff-source__add button').click();
  await expect.poll(() => requested.sort()).toEqual(['/s/m/cyrillic.woff2', '/s/m/latin.woff2']);
});

test('a deselected Cyrillic stays deselected for the next family', async ({ page }) => {
  await mockGoogle(page);
  await open(page, 'ru');
  await choose(page, 'Montserrat');
  await subset(page, 'cyrillic').click();
  await expect(page.getByText('заранее выбран набор')).toHaveCount(0);
  await choose(page, 'Roboto');
  await expect(subset(page, 'cyrillic')).toHaveAttribute('aria-pressed', 'false');
});

test('a family without the script is explained, and English keeps Latin only', async ({ page }) => {
  await open(page, 'ru');
  await choose(page, 'Poppins');
  await expect(page.getByText('нет набора: кириллица')).toBeVisible();
  await open(page, 'en');
  await choose(page, 'Montserrat');
  await expect(subset(page, 'latin')).toHaveAttribute('aria-pressed', 'true');
  await expect(subset(page, 'cyrillic')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.ff-source__script')).toHaveCount(0);
});

test('a loaded font without the script is reported', async ({ page }) => {
  await open(page, 'ru');
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(`${fonts}Mada-VF.woff2`);
  await expect(page.getByText('Не покрывают набор «кириллица»: Mada')).toBeVisible();
});

test('the web and fallback faces of two subset files do not override each other', async ({
  page,
}) => {
  await mockGoogle(page);
  await open(page, 'ru');
  await choose(page, 'Montserrat');
  await page.locator('.ff-source__add button').click();
  await openStep(page, 'export');
  const css = page.locator('#ff-dock pre').first();
  await expect(css).toContainText('Fallback');
  for (const source of ['local(', 'url(']) {
    await expect
      .poll(async () => {
        const rules = ((await css.textContent())?.match(/@font-face \{[^}]*\}/g) ?? []).filter(
          (rule) => rule.includes(source),
        );
        return rules.length > 1 && rules.every((rule) => rule.includes('unicode-range'));
      })
      .toBe(true);
  }
});

const sizes = async (page: Page, locale: string, file: string) => {
  await open(page, locale);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(`${fonts}${file}`);
  await openStep(page, 'export');
  const css = page.locator('#ff-dock pre').first();
  await expect(css).toContainText('size-adjust');
  return (await css.textContent()) ?? '';
};

test('a font with Arabic letters gets its own Arabic face on the English page', async ({
  page,
}) => {
  expect(await sizes(page, 'en', 'Mada-VF.woff2')).toContain('unicode-range: U+600-6FF, U+750-77F');
});

test('the Arabic page fits the primary face on Arabic', async ({ page }) => {
  const css = await sizes(page, 'ar', 'Mada-VF.woff2');
  expect(css).toContain('unicode-range: U+41-5A');
  expect(css).not.toContain('unicode-range: U+600-6FF');
});

test('the Japanese page adds Latin and one numbered slice', async ({ page }) => {
  const requested: string[] = [];
  const face = (file: string, range: string) =>
    `@font-face { font-family: "Noto Sans JP"; src: url(https://fonts.gstatic.com/s/jp/${file}.woff2) format("woff2"); unicode-range: ${range}; }`;
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/css' },
      body: [
        face('118', 'U+4E00-4EFF'),
        face('119', 'U+3040-30FF'),
        `/* latin */\n${face('latin', 'U+0000-00FF')}`,
      ].join('\n'),
    }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) => {
    requested.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'font/woff2' },
      body: readFileSync(`${fonts}SourceSansPro-Regular.woff2`),
    });
  });
  const ja = JSON.parse(readFileSync('messages/ja.json', 'utf8')) as Record<string, string>;
  const note = (ja.source_script_slice ?? '').replace('{script}', '日本語の文字');
  await open(page, 'ja');
  await choose(page, 'Noto Sans JP');
  await expect(subset(page, 'japanese')).toHaveAttribute('aria-pressed', 'true');
  await expect(subset(page, 'chinese-simplified')).toHaveCount(0);
  await expect(page.locator('.ff-source__chosen [role="status"]').first()).toContainText(
    note.slice(note.indexOf('番号')),
  );
  const results = await new AxeBuilder({ page }).include('.ff-source').analyze();
  expect(results.violations).toEqual([]);
  await page.locator('.ff-source__add button').click();
  await expect.poll(() => requested.sort()).toEqual(['/s/jp/119.woff2', '/s/jp/latin.woff2']);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const ranges = [...document.fonts]
          .filter((face) => face.family.includes('ff-web-'))
          .map((face) => face.unicodeRange);
        return ranges.length >= 2 && ranges.every((range) => range !== 'U+0-10FFFF');
      }),
    )
    .toBe(true);
});

test('the Korean page adds Latin and one numbered slice', async ({ page }) => {
  const requested: string[] = [];
  const face = (file: string, range: string) =>
    `@font-face { font-family: "Noto Sans KR"; src: url(https://fonts.gstatic.com/s/kr/${file}.woff2) format("woff2"); unicode-range: ${range}; }`;
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/css' },
      body: [
        face('3', 'U+4E00-4EFF'),
        face('7', 'U+AC00-D7A3'),
        `/* latin */\n${face('latin', 'U+0000-00FF')}`,
      ].join('\n'),
    }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) => {
    requested.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'font/woff2' },
      body: readFileSync(`${fonts}SourceSansPro-Regular.woff2`),
    });
  });
  await open(page, 'ko');
  await choose(page, 'Noto Sans KR');
  await expect(subset(page, 'korean')).toHaveAttribute('aria-pressed', 'true');
  await expect(subset(page, 'japanese')).toHaveCount(0);
  await expect(page.locator('.ff-source__chosen [role="status"]').first()).toContainText(
    '번호가 붙은 조각',
  );
  const results = await new AxeBuilder({ page }).include('.ff-source').analyze();
  expect(results.violations).toEqual([]);
  await page.locator('.ff-source__add button').click();
  await expect.poll(() => requested.sort()).toEqual(['/s/kr/7.woff2', '/s/kr/latin.woff2']);
});

test('the English page offers no numbered slices', async ({ page }) => {
  await open(page, 'en');
  await choose(page, 'Noto Sans JP');
  await expect(subset(page, 'latin')).toHaveAttribute('aria-pressed', 'true');
  await expect(subset(page, 'japanese')).toHaveCount(0);
});
