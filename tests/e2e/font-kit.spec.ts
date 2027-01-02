import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { kitFullNames } from '../support/kit-zip';
import { withStaticFamily } from '../support/static-family';
import { withUnquotedReservedName } from '../support/unquoted-rfn';
import { choose, expect, openExport, test, waitForGenerator } from './fixtures';

const fonts = new URL('../fixtures/fonts/', import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  '$1',
);
const fira = `${fonts}FiraSans-Regular.ttf`;

async function load(page: import('@playwright/test').Page) {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(fira);
  await openExport(page);
  const kit = page.getByRole('region', { name: 'Web font kit' });
  await kit.getByRole('button', { name: 'Web font kit' }).click();
  return kit;
}

async function zipNames(path: string) {
  const bytes = await readFile(path);
  return [
    ...bytes.toString('latin1').matchAll(/(?:fonts|licenses)\/[\w.-]+|fonts\.css|README\.txt/g),
  ]
    .map((match) => match[0])
    .filter((name, index, all) => all.indexOf(name) === index);
}

test('the kit panel stays out of the cold load and converts to a WOFF2 archive', async ({
  page,
}) => {
  const heavy: string[] = [];
  page.on('request', (request) => {
    if (/harfbuzz-subset|kit\.worker/.test(new URL(request.url()).pathname))
      heavy.push(request.url());
  });
  const kit = await load(page);
  await expect(kit).toBeVisible();
  expect(heavy).toEqual([]);
  const download = page.waitForEvent('download');
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('font-kit.zip');
  await expect(kit).toContainText('Kit downloaded');
  const names = await zipNames((await file.path()) as string);
  expect(names).toEqual(expect.arrayContaining(['fonts.css', 'README.txt']));
  expect(names.some((name) => name.startsWith('licenses/'))).toBe(true);
  expect(names.some((name) => name.endsWith('.woff2'))).toBe(true);
  expect(heavy.some((url) => url.includes('kit.worker'))).toBe(true);
  expect(heavy.some((url) => url.includes('harfbuzz-subset'))).toBe(false);
});

test('subsetting loads the subset engine only on demand and downloads WOFF2 files', async ({
  page,
}) => {
  const subsetWasm: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('harfbuzz-subset')) subsetWasm.push(request.url());
  });
  const kit = await load(page);
  await choose(kit.getByRole('combobox', { name: 'Operation' }), 'subset');
  expect(subsetWasm).toEqual([]);
  const download = page.waitForEvent('download');
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  const names = await zipNames((await (await download).path()) as string);
  expect(names.some((name) => name.endsWith('.woff2'))).toBe(true);
  expect(subsetWasm.length).toBeGreaterThan(0);
});

test('a reserved font name asks for a new family name before subsetting', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles(`${fonts}SourceSansPro-Regular.otf`);
  await openExport(page);
  const kit = page.getByRole('region', { name: 'Web font kit' });
  await kit.getByRole('button', { name: 'Web font kit' }).click();
  await choose(kit.getByRole('combobox', { name: 'Operation' }), 'subset');
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  await expect(kit.getByRole('alert')).toContainText('Enter a new family name');
  await expect(kit.getByLabel('New family name')).toHaveAttribute('aria-invalid', 'true');
});

test('a reserved font name asks for a new family name before a plain conversion', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(`${fonts}Mada-VF.ttf`);
  await openExport(page);
  const kit = page.getByRole('region', { name: 'Web font kit' });
  await kit.getByRole('button', { name: 'Web font kit' }).click();
  const family = kit.getByLabel('New family name');
  await expect(family).toBeVisible();
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  await expect(kit.getByRole('alert')).toContainText('Enter a new family name');
  await expect(family).toHaveAttribute('aria-invalid', 'true');
  await family.fill('Zeta Sans');
  const download = page.waitForEvent('download');
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  const names = await zipNames((await (await download).path()) as string);
  expect(names.some((name) => name.endsWith('.woff2'))).toBe(true);
});

test('a reserved font name without quoted names still converts under a new family name', async ({
  page,
}) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles({
    name: 'Mada-VF.ttf',
    mimeType: 'font/ttf',
    buffer: Buffer.from(withUnquotedReservedName(await readFile(`${fonts}Mada-VF.ttf`))),
  });
  await openExport(page);
  const kit = page.getByRole('region', { name: 'Web font kit' });
  await kit.getByRole('button', { name: 'Web font kit' }).click();
  await kit.getByLabel('New family name').fill('Zeta Sans');
  const download = page.waitForEvent('download');
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  const names = await zipNames((await (await download).path()) as string);
  expect(names.some((name) => name.endsWith('.woff2'))).toBe(true);
  await expect(kit).toContainText('Kit downloaded');
});

test('the faces of a static family keep their styles under the new family name', async ({
  page,
}) => {
  const otf = await readFile(`${fonts}SourceSansPro-Regular.otf`);
  await page.goto('/en/');
  await waitForGenerator(page);
  await page.locator('input[type="file"][accept*="woff2"]').setInputFiles(
    ['Light', 'Medium', 'Bold'].map((style) => ({
      name: `Foo-${style}.otf`,
      mimeType: 'font/otf',
      buffer: Buffer.from(withStaticFamily(otf, { family: 'Foo', style })),
    })),
  );
  await openExport(page);
  const kit = page.getByRole('region', { name: 'Web font kit' });
  await kit.getByRole('button', { name: 'Web font kit' }).click();
  await kit.getByLabel('New family name').fill('Zeta Sans');
  const download = page.waitForEvent('download');
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  const zip = await readFile((await (await download).path()) as string);
  expect((await kitFullNames(zip)).sort()).toEqual([
    'Zeta Sans Bold',
    'Zeta Sans Light',
    'Zeta Sans Medium',
  ]);
});

test('a font without a reserved name shows no family field', async ({ page }) => {
  const kit = await load(page);
  await expect(kit.getByLabel('New family name')).toHaveCount(0);
});

test('a CFF font with a reserved name converts under a new family name', async ({ page }) => {
  await page.goto('/en/');
  await waitForGenerator(page);
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles(`${fonts}SourceSansPro-Regular.otf`);
  await openExport(page);
  const kit = page.getByRole('region', { name: 'Web font kit' });
  await kit.getByRole('button', { name: 'Web font kit' }).click();
  await kit.getByLabel('New family name').fill('Zeta Sans');
  const download = page.waitForEvent('download');
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  const names = await zipNames((await (await download).path()) as string);
  expect(names.some((name) => name.endsWith('.woff2'))).toBe(true);
  await expect(kit).toContainText('Kit downloaded');
});

test('the open kit panel has no axe violations in subset mode', async ({ page }) => {
  const kit = await load(page);
  await choose(kit.getByRole('combobox', { name: 'Operation' }), 'subset');
  const results = await new AxeBuilder({ page }).include('.ff-kit').analyze();
  expect(results.violations).toEqual([]);
});

test('a font whose licence forbids embedding is refused with its reason', async ({ page }) => {
  const bytes = await readFile(fira);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < view.getUint16(4); index++) {
    const record = 12 + index * 16;
    if (String.fromCharCode(...bytes.subarray(record, record + 4)) === 'OS/2')
      view.setUint16(view.getUint32(record + 8) + 8, 2);
  }
  await page.goto('/en/');
  await waitForGenerator(page);
  await page
    .locator('input[type="file"][accept*="woff2"]')
    .setInputFiles({ name: 'Restricted.ttf', mimeType: 'font/ttf', buffer: bytes });
  await openExport(page);
  const kit = page.getByRole('region', { name: 'Web font kit' });
  await kit.getByRole('button', { name: 'Web font kit' }).click();
  await kit.getByRole('button', { name: 'Build kit (ZIP)' }).click();
  await expect(kit.getByRole('alert')).toContainText('forbids embedding or conversion');
});
