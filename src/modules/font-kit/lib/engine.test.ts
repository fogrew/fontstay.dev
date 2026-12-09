import { describe, expect, it, vi } from 'vitest';
import { loadFontParse } from '@/modules/font-metrics';
import { createKitEngine } from './engine';
import { KitError } from './model';
import { readSfnt } from './sfnt';
import { fixture, loadSubsetWasm, withFsType } from './test-util';
import { decodeWoff, isWoff } from './woff';
import { decodeWoff2, isWoff2 } from './woff2';

const fira = fixture('FiraSans-Regular.ttf');
const mada = fixture('Mada-VF.ttf');
const latin = [[0x20, 0x7e]] as const;

const parse = async (bytes: Uint8Array) =>
  (await loadFontParse()).parseFontBuffer(bytes.slice().buffer);

async function code(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    if (!(error instanceof KitError)) throw error;
    return error.code;
  }
}

const tablesOf = (bytes: Uint8Array) =>
  Object.fromEntries(
    readSfnt(bytes).tables.map((table) => {
      const data = new Uint8Array(table.data);
      if (table.tag === 'head') new DataView(data.buffer).setUint32(8, 0);
      return [table.tag, data];
    }),
  );

describe('conversion', () => {
  const run = createKitEngine({ loadSubsetWasm });

  it('converts TTF to WOFF and back without changing a table', async () => {
    const out = await run({ fileName: 'a', bytes: fira, operation: 'convert', format: 'woff' });
    expect(isWoff(out.bytes)).toBe(true);
    expect(out.bytes.length).toBeLessThan(fira.length);
    const back = await decodeWoff(out.bytes);
    const source = tablesOf(fira);
    const round = tablesOf(back);
    expect(Object.keys(round).sort()).toEqual(Object.keys(source).sort());
    for (const tag of Object.keys(source)) expect(round[tag]).toEqual(source[tag]);
    expect((await parse(out.bytes)).codePoints.length).toBe((await parse(fira)).codePoints.length);
  });

  it('converts TTF to WOFF2 and back with the same coverage', async () => {
    const out = await run({ fileName: 'a', bytes: fira, operation: 'convert', format: 'woff2' });
    expect(isWoff2(out.bytes)).toBe(true);
    expect(out.bytes.length).toBeLessThan(fira.length);
    const source = await parse(fira);
    expect(Array.from((await parse(out.bytes)).codePoints)).toEqual(Array.from(source.codePoints));
    expect(Array.from((await parse(await decodeWoff2(out.bytes))).codePoints)).toEqual(
      Array.from(source.codePoints),
    );
  });

  it('accepts WOFF and WOFF2 input', async () => {
    for (const name of ['SourceSansPro-Regular.woff', 'SourceSansPro-Regular.woff2']) {
      const out = await run({
        fileName: 'a',
        bytes: fixture(name),
        operation: 'convert',
        format: 'woff2',
      });
      expect(isWoff2(out.bytes)).toBe(true);
    }
  });

  it('converts a variable font keeping its axes', async () => {
    const out = await run({ fileName: 'a', bytes: mada, operation: 'convert', format: 'woff2' });
    expect((await parse(out.bytes)).isVariable).toBe(true);
  });

  it('blocks conversion of restricted fonts before any codec runs', async () => {
    expect(
      await code(() =>
        run({
          fileName: 'a',
          bytes: withFsType(fira, 0x0002),
          operation: 'convert',
          format: 'woff2',
        }),
      ),
    ).toBe('conversion-blocked');
  });
});

describe('subsetting', () => {
  it('keeps exactly the requested characters the font covers and the license metadata', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    const out = await run({
      fileName: 'a',
      bytes: fira,
      operation: 'subset',
      format: 'woff2',
      ranges: latin,
    });
    const source = await parse(fira);
    const expected = Array.from(source.codePoints).filter((p) => p >= 0x20 && p <= 0x7e);
    const subset = await parse(out.bytes);
    expect(Array.from(subset.codePoints)).toEqual(expected);
    expect(out.codePoints).toBe(expected.length);
    expect(out.bytes.length).toBeLessThan(fira.length / 2);
    expect(subset.details.names.copyright).toBe(source.details.names.copyright);
    expect(subset.details.names.license).toBe(source.details.names.license);
    expect(subset.details.names.licenseUrl).toBe(source.details.names.licenseUrl);
    expect(subset.details.fsType).toBe(source.details.fsType);
  });

  it('keeps variation axes when subsetting a variable font', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    const out = await run({
      fileName: 'a',
      bytes: mada,
      operation: 'subset',
      format: 'woff',
      ranges: latin,
      newFamily: 'Zeta Sans',
    });
    const subset = await parse(out.bytes);
    expect(subset.isVariable).toBe(true);
    expect(subset.names.family).toContain('Zeta Sans');
    expect(out.meta.renamedFrom).toContain('Mada');
  });

  it('requires a new family for a Reserved Font Name font and never loads the codec without it', async () => {
    const load = vi.fn(loadSubsetWasm);
    const run = createKitEngine({ loadSubsetWasm: load });
    expect(
      await code(() =>
        run({ fileName: 'a', bytes: mada, operation: 'subset', format: 'woff2', ranges: latin }),
      ),
    ).toBe('rename-required');
    expect(load).not.toHaveBeenCalled();
  });

  it('blocks subsetting for the no-subsetting bit but still converts', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    const bytes = withFsType(fira, 0x0100);
    expect(
      await code(() =>
        run({ fileName: 'a', bytes, operation: 'subset', format: 'woff2', ranges: latin }),
      ),
    ).toBe('subsetting-blocked');
    expect(
      await code(() => run({ fileName: 'a', bytes, operation: 'convert', format: 'woff2' })),
    ).toBeNull();
  });

  it.each([
    [undefined],
    [[]],
    [[[5, 1]]],
    [[[0, 0x110000]]],
    [[[-1, 4]]],
    [[[1.5, 4]]],
    [Array.from({ length: 65 }, (_, i) => [i, i])],
  ])('rejects the ranges %j', async (ranges) => {
    const run = createKitEngine({ loadSubsetWasm });
    expect(
      await code(() =>
        run({
          fileName: 'a',
          bytes: fira,
          operation: 'subset',
          format: 'woff2',
          ranges: ranges as never,
        }),
      ),
    ).toBe('invalid-ranges');
  });

  it('rejects a range the font does not cover', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    expect(
      await code(() =>
        run({
          fileName: 'a',
          bytes: fira,
          operation: 'subset',
          format: 'woff2',
          ranges: [[0x4e00, 0x4e10]],
        }),
      ),
    ).toBe('empty-subset');
  });
});

describe('hostile WOFF', () => {
  it('rejects a truncated file and a length mismatch', async () => {
    const woff = fixture('SourceSansPro-Regular.woff');
    expect(await code(() => decodeWoff(woff.slice(0, 100)))).toBe('invalid-font');
    expect(await code(() => decodeWoff(woff.slice(0, woff.length - 8)))).toBe('invalid-font');
  });

  it('rejects a table that inflates beyond its declared length', async () => {
    const woff = new Uint8Array(fixture('SourceSansPro-Regular.woff'));
    const view = new DataView(woff.buffer);
    for (let i = 0; i < view.getUint16(12); i++) {
      const record = 44 + i * 20;
      if (view.getUint32(record + 8) < view.getUint32(record + 12))
        view.setUint32(record + 12, view.getUint32(record + 8) + 1);
    }
    expect(await code(() => decodeWoff(woff))).toBe('too-large');
  });

  it('rejects declared sizes above the decode limit', async () => {
    const woff = new Uint8Array(fixture('SourceSansPro-Regular.woff'));
    new DataView(woff.buffer).setUint32(44 + 12, 0x7fffffff);
    expect(await code(() => decodeWoff(woff))).toBe('too-large');
  });

  it('rejects a table whose compressed length exceeds the declared length', async () => {
    const woff = new Uint8Array(fixture('SourceSansPro-Regular.woff'));
    new DataView(woff.buffer).setUint32(44 + 8, 0x7fffffff);
    expect(await code(() => decodeWoff(woff))).toBe('invalid-font');
  });
});
