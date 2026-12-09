import { expect, test } from '@playwright/test';
import type { runWorkerTask } from '../../src/common/lib';
import type { KitRunner } from '../../src/modules/font-kit';
import type { FontParser } from '../../src/modules/font-metrics';

declare global {
  interface Window {
    fontParser: FontParser;
    runWorkerTask: typeof runWorkerTask;
    createKit: () => Promise<KitRunner>;
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.fontParser);
});

test('bundled worker parses all formats, transfers buffers and keeps the main thread responsive', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const file of [
    'SourceSansPro-Regular.woff2',
    'SourceSansPro-Regular.woff',
    'SourceSansPro-Regular.otf',
    'FiraSans-Regular.ttf',
    'Mada-VF.ttf',
  ]) {
    const result = await page.evaluate(async (filename) => {
      const buffer = await (await fetch(`/fonts/${filename}`)).arrayBuffer();
      let last = performance.now();
      let maxGap = 0;
      const timer = setInterval(() => {
        const now = performance.now();
        maxGap = Math.max(maxGap, now - last);
        last = now;
      }, 5);
      const result = await window.fontParser.parse(buffer);
      clearInterval(timer);
      maxGap = Math.max(maxGap, performance.now() - last);
      if (!result.ok) throw new Error(result.error.code);
      return {
        maxGap,
        transferred: buffer.byteLength === 0,
        name: result.font.names.family,
        unitsPerEm: result.font.unitsPerEm,
        typedArrays:
          result.font.codePoints instanceof Uint32Array &&
          result.font.advances instanceof Float64Array,
        advanceA: result.font.advances[result.font.codePoints.indexOf(65)],
      };
    }, file);
    expect(result.maxGap).toBeLessThan(100);
    expect(result.transferred).toBe(true);
    expect(result.typedArrays).toBe(true);
    expect(result.unitsPerEm).toBe(1000);
    expect(result.advanceA).toBe(
      file.startsWith('Fira') ? 573 : file.startsWith('Mada') ? 553 : 544,
    );
  }
  expect(errors).toEqual([]);
});

test('recovers after corrupt input reaches the worker', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const corrupt = new ArrayBuffer(28);
    const view = new DataView(corrupt);
    view.setUint32(0, 0x00010000);
    view.setUint16(4, 1);
    view.setUint32(12, 0x68656164);
    view.setUint32(20, 28);
    const bad = await window.fontParser.parse(corrupt);
    const buffer = await (await fetch('/fonts/SourceSansPro-Regular.woff2')).arrayBuffer();
    const good = await window.fontParser.parse(buffer);
    return { bad, transferred: corrupt.byteLength === 0, good: good.ok };
  });
  expect(result.bad).toEqual({ ok: false, error: { code: 'invalid-font' } });
  expect(result.transferred).toBe(true);
  expect(result.good).toBe(true);
});

test('main-thread watchdog terminates an infinite loop in a real worker', async ({ page }) => {
  const result = await page.evaluate(async () => {
    try {
      await window.runWorkerTask(() => new Worker('/hang-worker.js'), null, { timeoutMs: 100 });
      return 'unexpected-success';
    } catch (error) {
      return (error as { code: string }).code;
    }
  });
  expect(result).toBe('timeout');
});

test.describe('font kit worker', () => {
  const sizes = async (page: import('@playwright/test').Page, file: string, request: object) =>
    page.evaluate(
      async ([name, extra]) => {
        const bytes = new Uint8Array(await (await fetch(`/fonts/${name}`)).arrayBuffer());
        const kit = await window.createKit();
        const result = await kit.run({ fileName: 'a', bytes, ...(extra as object) } as never);
        const parsed = result.ok
          ? await window.fontParser.parse(result.result.bytes.slice().buffer)
          : null;
        return {
          ok: result.ok,
          code: result.ok ? null : result.error.code,
          sourceUntouched: bytes.byteLength > 0,
          out: result.ok ? result.result.bytes.byteLength : 0,
          family: parsed?.ok ? parsed.font.names.family : null,
          codePoints: parsed?.ok ? parsed.font.codePoints.length : 0,
          isWoff2:
            result.ok && new DataView(result.result.bytes.buffer).getUint32(0) === 0x774f4632,
        };
      },
      [file, request] as const,
    );

  test('converts to WOFF2 and subsets in a real worker', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const converted = await sizes(page, 'FiraSans-Regular.ttf', {
      operation: 'convert',
      format: 'woff2',
    });
    expect(converted).toMatchObject({ ok: true, isWoff2: true, sourceUntouched: true });
    expect(converted.out).toBeLessThan(200_000);
    const subset = await sizes(page, 'FiraSans-Regular.ttf', {
      operation: 'subset',
      format: 'woff2',
      ranges: [[0x20, 0x7e]],
    });
    expect(subset).toMatchObject({ ok: true, isWoff2: true });
    expect(subset.codePoints).toBe(95);
    expect(subset.out).toBeLessThan(converted.out);
    const renamed = await sizes(page, 'Mada-VF.ttf', {
      operation: 'subset',
      format: 'woff',
      ranges: [[0x20, 0x7e]],
      newFamily: 'Zeta Sans',
    });
    expect(renamed.ok).toBe(true);
    expect(renamed.family).toContain('Zeta Sans');
    expect(errors).toEqual([]);
  });

  test('reports typed errors and recovers', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const kit = await window.createKit();
      const font = new Uint8Array(await (await fetch('/fonts/Mada-VF.ttf')).arrayBuffer());
      const needsName = await kit.run({
        fileName: 'a',
        bytes: font,
        operation: 'subset',
        format: 'woff2',
        ranges: [[0x20, 0x7e]],
      });
      const garbage = await kit.run({
        fileName: 'a',
        bytes: new Uint8Array(64).fill(7),
        operation: 'convert',
        format: 'woff2',
      });
      const good = await kit.run({
        fileName: 'a',
        bytes: font,
        operation: 'convert',
        format: 'woff2',
      });
      return [
        needsName.ok ? null : needsName.error.code,
        garbage.ok ? null : garbage.error.code,
        good.ok,
      ];
    });
    expect(result).toEqual(['rename-required', 'unsupported-format', true]);
  });

  test('can be cancelled', async ({ page }) => {
    const code = await page.evaluate(async () => {
      const kit = await window.createKit();
      const font = new Uint8Array(await (await fetch('/fonts/Mada-VF.ttf')).arrayBuffer());
      const pending = kit.run({
        fileName: 'a',
        bytes: font,
        operation: 'convert',
        format: 'woff2',
      });
      kit.dispose();
      const result = await pending;
      return result.ok ? 'ok' : result.error.code;
    });
    expect(code).toBe('aborted');
  });
});
