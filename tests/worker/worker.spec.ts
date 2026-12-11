import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { runWorkerTask } from '../../src/common/lib';
import type { KitRunner } from '../../src/modules/font-kit';
import type { FontParser } from '../../src/modules/font-metrics';
import { hostileLookupFont } from '../support/hostile-font';
import { withStaticFamily } from '../support/static-family';
import { withUnquotedReservedName } from '../support/unquoted-rfn';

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
  const run = (page: import('@playwright/test').Page, file: string, request: object) =>
    page.evaluate(
      async ([name, extra]) => {
        const bytes = new Uint8Array(await (await fetch(`/fonts/${name}`)).arrayBuffer());
        const length = bytes.byteLength;
        const kit = await window.createKit();
        const result = await kit.run({ fileName: 'a', bytes, ...(extra as object) } as never);
        const parsed = result.ok
          ? await window.fontParser.parse(result.result.bytes.slice().buffer)
          : null;
        return {
          ok: result.ok,
          code: result.ok ? null : result.error.code,
          callerBufferIntact: bytes.byteLength === length,
          out: result.ok ? result.result.bytes.byteLength : 0,
          family: parsed?.ok ? parsed.font.names.family : null,
          codePoints: parsed?.ok ? parsed.font.codePoints.length : 0,
          isWoff2:
            result.ok && new DataView(result.result.bytes.buffer).getUint32(0) === 0x774f4632,
        };
      },
      [file, request] as const,
    );

  test('converts to WOFF2 and subsets in a real worker, loading the subset wasm only when needed', async ({
    page,
  }) => {
    const errors: string[] = [];
    const wasm: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('request', (request) => {
      if (request.url().endsWith('.wasm')) wasm.push(request.url());
    });
    expect(wasm).toEqual([]);
    const converted = await run(page, 'FiraSans-Regular.ttf', {
      operation: 'convert',
      format: 'woff2',
    });
    expect(converted).toMatchObject({ ok: true, isWoff2: true, callerBufferIntact: true });
    expect(converted.out).toBeLessThan(200_000);
    expect(wasm).toEqual([]);
    const subset = await run(page, 'FiraSans-Regular.ttf', {
      operation: 'subset',
      format: 'woff2',
      ranges: [[0x20, 0x7e]],
    });
    expect(subset).toMatchObject({ ok: true, isWoff2: true });
    expect(subset.codePoints).toBe(95);
    expect(subset.out).toBeLessThan(converted.out);
    expect(wasm).toHaveLength(1);
    expect(new URL(wasm[0] ?? '').origin).toBe(new URL(page.url()).origin);
    const renamed = await run(page, 'Mada-VF.ttf', {
      operation: 'subset',
      format: 'woff',
      ranges: [[0x20, 0x7e]],
      newFamily: 'Zeta Sans',
    });
    expect(renamed.ok).toBe(true);
    expect(renamed.family).toContain('Zeta Sans');
    const convertedRfn = await run(page, 'Mada-VF.ttf', {
      operation: 'convert',
      format: 'woff2',
      newFamily: 'Zeta Sans',
    });
    expect(convertedRfn.ok).toBe(true);
    expect(convertedRfn.family).toContain('Zeta Sans');
    const cffSubset = await run(page, 'SourceSansPro-Regular.otf', {
      operation: 'subset',
      format: 'woff2',
      ranges: [[0x20, 0x7e]],
      newFamily: 'Zeta Sans',
    });
    expect(cffSubset).toMatchObject({ ok: true, codePoints: 95 });
    expect(cffSubset.family).toContain('Zeta Sans');
    const cffConvert = await run(page, 'SourceSansPro-Regular.otf', {
      operation: 'convert',
      format: 'woff',
      newFamily: 'Zeta Sans',
    });
    expect(cffConvert.ok).toBe(true);
    expect(cffConvert.family).toContain('Zeta Sans');
    expect(errors).toEqual([]);
  });

  test('renames a font whose Reserved Font Name notice has no quoted names', async ({ page }) => {
    await page.route('**/fonts/Mada-unquoted.ttf', (route) =>
      route.fulfill({
        contentType: 'font/ttf',
        body: Buffer.from(
          withUnquotedReservedName(readFileSync('tests/fixtures/fonts/Mada-VF.ttf')),
        ),
      }),
    );
    const needsName = await run(page, 'Mada-unquoted.ttf', {
      operation: 'convert',
      format: 'woff2',
    });
    expect(needsName).toMatchObject({ ok: false, code: 'rename-required' });
    const converted = await run(page, 'Mada-unquoted.ttf', {
      operation: 'convert',
      format: 'woff2',
      newFamily: 'Zeta Sans',
    });
    expect(converted.ok).toBe(true);
    expect(converted.family).toContain('Zeta Sans');
    const subset = await run(page, 'Mada-unquoted.ttf', {
      operation: 'subset',
      format: 'woff',
      ranges: [[0x20, 0x7e]],
      newFamily: 'Zeta Sans',
    });
    expect(subset.ok).toBe(true);
    expect(subset.family).toContain('Zeta Sans');
  });

  test('keeps the style when a static family with no declared names is renamed', async ({
    page,
  }) => {
    await page.route('**/fonts/Foo-Light.otf', (route) =>
      route.fulfill({
        contentType: 'font/otf',
        body: Buffer.from(
          withStaticFamily(readFileSync('tests/fixtures/fonts/SourceSansPro-Regular.otf'), {
            family: 'Foo',
            style: 'Light',
          }),
        ),
      }),
    );
    const renamed = await page.evaluate(async () => {
      const bytes = new Uint8Array(await (await fetch('/fonts/Foo-Light.otf')).arrayBuffer());
      const kit = await window.createKit();
      const result = await kit.run({
        fileName: 'a',
        bytes,
        operation: 'convert',
        format: 'woff2',
        newFamily: 'Zeta Sans',
      } as never);
      if (!result.ok) return { ok: false, fullName: null };
      const parsed = await window.fontParser.parse(result.result.bytes.slice().buffer);
      return { ok: true, fullName: parsed.ok ? parsed.font.names.fullName : null };
    });
    expect(renamed).toEqual({ ok: true, fullName: 'Zeta Sans Light' });
  });

  test('reports typed errors for hostile input and recovers', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const kit = await window.createKit();
      const font = new Uint8Array(await (await fetch('/fonts/Mada-VF.ttf')).arrayBuffer());
      const woff = new Uint8Array(
        await (await fetch('/fonts/SourceSansPro-Regular.woff')).arrayBuffer(),
      );
      const code = async (request: object) => {
        const outcome = await kit.run({ fileName: 'a', ...request } as never);
        return outcome.ok ? 'ok' : outcome.error.code;
      };
      const bomb = new Uint8Array(woff);
      new DataView(bomb.buffer).setUint32(44 + 12, 0x7fffffff);
      const base = { operation: 'convert', format: 'woff2' } as const;
      return [
        await code({ bytes: font, operation: 'subset', format: 'woff2', ranges: [[0x20, 0x7e]] }),
        await code({ bytes: new Uint8Array(64).fill(7), ...base }),
        await code({ bytes: new Uint8Array(11 * 1024 * 1024), ...base }),
        await code({ bytes: woff.slice(0, woff.length - 40), ...base }),
        await code({
          bytes: font,
          operation: 'subset',
          format: 'woff2',
          ranges: [[5, 1]],
          newFamily: 'Zeta',
        }),
        await code({ bytes: bomb, ...base }),
        await code({ bytes: font, ...base }),
        await code({ bytes: font, ...base, newFamily: 'Zeta Sans' }),
      ];
    });
    expect(result).toEqual([
      'rename-required',
      'unsupported-format',
      'too-large',
      'invalid-font',
      'invalid-ranges',
      'too-large',
      'rename-required',
      'ok',
    ]);
  });

  test('refuses a font with an excessive lookup workload before subsetting', async ({ page }) => {
    const fira = readFileSync(new URL('../fixtures/fonts/FiraSans-Regular.ttf', import.meta.url));
    const hostile = Array.from(hostileLookupFont(new Uint8Array(fira), 3500, 4800));
    const result = await page.evaluate(async (bytes) => {
      const kit = await window.createKit();
      const outcome = await kit.run({
        fileName: 'a',
        bytes: new Uint8Array(bytes),
        operation: 'subset',
        format: 'woff2',
        ranges: [[0x20, 0x7e]],
      });
      return { code: outcome.ok ? 'ok' : outcome.error.code };
    }, hostile);
    expect(result.code).toBe('too-complex');
  });

  test('cancels a running request, terminates its worker and works with a new runner', async ({
    page,
  }) => {
    const result = await page.evaluate(async () => {
      const font = new Uint8Array(await (await fetch('/fonts/Mada-VF.ttf')).arrayBuffer());
      const request = {
        fileName: 'a',
        bytes: font,
        operation: 'convert',
        format: 'woff2',
        newFamily: 'Zeta Sans',
      } as const;
      const kit = await window.createKit();
      const pending = kit.run(request);
      await new Promise((resolve) => setTimeout(resolve, 30));
      kit.dispose();
      const cancelled = await pending;
      const again = await (await window.createKit()).run(request);
      return [cancelled.ok ? 'ok' : cancelled.error.code, again.ok];
    });
    expect(result).toEqual(['aborted', true]);
  });
});
