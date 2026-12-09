import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const menu = (page: import('@playwright/test').Page) => page.locator('[data-locale-menu]');
const visibleLinks = (page: import('@playwright/test').Page) =>
  menu(page).locator('[data-locale-item]:not([hidden]) a');

test('filters the language list by native name, English name and code', async ({ page }) => {
  await page.goto('/en/');
  await menu(page).locator('summary').click();
  const search = page.getByRole('searchbox', { name: 'Search languages' });
  await expect(search).toBeFocused();
  await expect(visibleLinks(page)).toHaveCount(26);

  await search.fill('Русский');
  await expect(visibleLinks(page)).toHaveText(['Русский']);
  await search.fill('japanese');
  await expect(visibleLinks(page)).toHaveText(['日本語']);
  await search.fill('zh-hant');
  await expect(visibleLinks(page)).toHaveText(['繁體中文']);
  await expect(menu(page).locator('[data-locale-status]')).toHaveText('Results: 1');

  await search.fill('qqq');
  await expect(visibleLinks(page)).toHaveCount(0);
  await expect(page.locator('[data-locale-empty]')).toBeVisible();
  await expect(menu(page).locator('[data-locale-status]')).toHaveText('Results: 0');

  await menu(page).locator('summary').click();
  await menu(page).locator('summary').click();
  await expect(search).toHaveValue('');
  await expect(visibleLinks(page)).toHaveCount(26);
});

test('navigates the language menu with the keyboard', async ({ page }) => {
  await page.goto('/en/');
  const summary = menu(page).locator('summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  const search = page.getByRole('searchbox', { name: 'Search languages' });
  await expect(search).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(visibleLinks(page).first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(visibleLinks(page).nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(search).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveJSProperty('open', false);
  await expect(summary).toBeFocused();

  await page.keyboard.press('Enter');
  await search.fill('deutsch');
  await expect(visibleLinks(page)).toHaveCount(0);
  await search.fill('español');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/es\/$/);
});

test.describe('layout', () => {
  test('uses several columns on a wide viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/');
    await menu(page).locator('summary').click();
    const tops = await visibleLinks(page).evaluateAll((links) =>
      links.slice(0, 6).map((link) => Math.round(link.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBeLessThan(tops.length);
  });

  for (const locale of ['en', 'ar']) {
    test(`${locale}: stays in one column inside a 320 px viewport`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await page.goto(`/${locale}/`);
      await menu(page).locator('summary').click();
      const box = await menu(page).locator('.ff-locale__panel').boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
      const lefts = await visibleLinks(page).evaluateAll((links) =>
        links.slice(0, 4).map((link) => Math.round(link.getBoundingClientRect().left)),
      );
      expect(new Set(lefts).size).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    });
  }
});

test('the open language menu has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/en/');
  await menu(page).locator('summary').click();
  const results = await new AxeBuilder({ page })
    .include('[data-locale-menu]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('keeps a single dropdown open between the language and appearance menus', async ({ page }) => {
  await page.goto('/en/');
  const appearance = page.locator('[data-appearance-menu]');
  await appearance.locator('summary').click();
  await expect(appearance).toHaveJSProperty('open', true);
  await menu(page).locator('summary').click();
  await expect(menu(page)).toHaveJSProperty('open', true);
  await expect(appearance).toHaveJSProperty('open', false);
  await appearance.locator('summary').click();
  await expect(appearance).toHaveJSProperty('open', true);
  await expect(menu(page)).toHaveJSProperty('open', false);
});
