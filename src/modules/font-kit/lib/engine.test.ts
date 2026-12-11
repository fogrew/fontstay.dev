import { describe, expect, it, vi } from 'vitest';
import { loadFontParse } from '@/modules/font-metrics';
import { createKitEngine } from './engine';
import { KitError } from './model';
import { checksum, readSfnt } from './sfnt';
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
    for (const name of ['Mada-VF.woff', 'Mada-VF.woff2']) {
      const out = await run({
        fileName: 'a',
        bytes: fixture(name),
        operation: 'convert',
        format: 'woff2',
        newFamily: 'Zeta Sans',
      });
      expect(isWoff2(out.bytes)).toBe(true);
    }
  });

  it('writes valid table checksums into the WOFF directory', async () => {
    const out = await run({ fileName: 'a', bytes: fira, operation: 'convert', format: 'woff' });
    const sfnt = tablesOf(await decodeWoff(out.bytes));
    const view = new DataView(out.bytes.buffer);
    for (let i = 0; i < view.getUint16(12); i++) {
      const record = 44 + i * 20;
      const tag = String.fromCharCode(...out.bytes.subarray(record, record + 4));
      expect(view.getUint32(record + 16)).toBe(checksum(sfnt[tag] ?? new Uint8Array()));
    }
  });

  it('rejects a font collection as an unsupported format', async () => {
    const collection = new Uint8Array(fira);
    new DataView(collection.buffer).setUint32(0, 0x74746366);
    expect(
      await code(() =>
        run({ fileName: 'a', bytes: collection, operation: 'convert', format: 'woff2' }),
      ),
    ).not.toBeNull();
  });

  it('converts a variable font keeping its axes', async () => {
    const out = await run({
      fileName: 'a',
      bytes: mada,
      operation: 'convert',
      format: 'woff2',
      newFamily: 'Zeta Sans',
    });
    const converted = await parse(out.bytes);
    expect(converted.isVariable).toBe(true);
    expect(converted.names.family).toContain('Zeta Sans');
    expect(out.meta.renamedFrom).toContain('Mada');
  });

  it('renames a CFF Reserved Font Name font on conversion', async () => {
    const out = await run({
      fileName: 'a',
      bytes: fixture('SourceSansPro-Regular.otf'),
      operation: 'convert',
      format: 'woff2',
      newFamily: 'Zeta Sans',
    });
    expect((await parse(out.bytes)).names.family).toContain('Zeta Sans');
    expect(out.meta.renamedFrom).toContain('Source');
  });

  it('requires a new family to convert a Reserved Font Name font', async () => {
    for (const format of ['woff', 'woff2'] as const)
      expect(
        await code(() => run({ fileName: 'a', bytes: mada, operation: 'convert', format })),
      ).toBe('rename-required');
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

  it('subsets a CFF Reserved Font Name font under a new family', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    const out = await run({
      fileName: 'a',
      bytes: fixture('SourceSansPro-Regular.otf'),
      operation: 'subset',
      format: 'woff2',
      ranges: latin,
      newFamily: 'Zeta Sans',
    });
    const subset = await parse(out.bytes);
    expect(subset.names.family).toContain('Zeta Sans');
    expect(subset.names.postscript).toContain('ZetaSans');
    expect(out.codePoints).toBeGreaterThan(90);
  });

  it('keeps the layout features and variation ranges of the source', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    const out = await run({
      fileName: 'a',
      bytes: fira,
      operation: 'subset',
      format: 'woff2',
      ranges: [[0x41, 0x7a]],
    });
    const source = await parse(fira);
    const subset = await parse(out.bytes);
    const tags = (font: typeof source) => font.details.features.map((f) => f.tag);
    expect(tags(source).length).toBeGreaterThan(0);
    for (const tag of ['kern', 'liga']) {
      if (tags(source).includes(tag)) expect(tags(subset)).toContain(tag);
    }
    const madaOut = await createKitEngine({ loadSubsetWasm })({
      fileName: 'a',
      bytes: mada,
      operation: 'subset',
      format: 'woff2',
      ranges: latin,
      newFamily: 'Zeta Sans',
    });
    expect((await parse(madaOut.bytes)).details.axes).toEqual((await parse(mada)).details.axes);
  });

  it('reports the css weight, style and actual unicode-range of the output', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    const out = await run({
      fileName: 'a',
      bytes: mada,
      operation: 'subset',
      format: 'woff2',
      ranges: [[0x20, 0x7e]],
      newFamily: 'Zeta Sans',
    });
    expect(out.cssWeight).toMatch(/^\d+ \d+$/);
    expect(out.italic).toBe(false);
    expect(out.unicodeRange).toMatch(/^U\+20-7E/);
    const whole = await run({ fileName: 'a', bytes: fira, operation: 'convert', format: 'woff' });
    expect(whole).toMatchObject({ cssWeight: '400', unicodeRange: null });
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

  it('rejects overlapping tables and a wrong total size', async () => {
    const overlap = new Uint8Array(fixture('SourceSansPro-Regular.woff'));
    const view = new DataView(overlap.buffer);
    view.setUint32(44 + 20 + 4, view.getUint32(44 + 4));
    expect(await code(() => decodeWoff(overlap))).toBe('invalid-font');
    const total = new Uint8Array(fixture('SourceSansPro-Regular.woff'));
    new DataView(total.buffer).setUint32(16, 1);
    expect(await code(() => decodeWoff(total))).toBe('invalid-font');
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

describe('runtime failures', () => {
  it('maps a failing wasm load to unsupported-runtime and retries on the next call', async () => {
    let attempts = 0;
    const run = createKitEngine({
      loadSubsetWasm: () => {
        attempts++;
        return attempts === 1 ? Promise.reject(new Error('offline')) : loadSubsetWasm();
      },
    });
    const request = {
      fileName: 'a',
      bytes: fira,
      operation: 'subset',
      format: 'woff2',
      ranges: latin,
    } as const;
    expect(await code(() => run(request))).toBe('unsupported-runtime');
    expect(await code(() => run(request))).toBeNull();
  });

  it('maps invalid wasm bytes to unsupported-runtime', async () => {
    const run = createKitEngine({ loadSubsetWasm: async () => new Uint8Array([1, 2, 3]) });
    expect(
      await code(() =>
        run({ fileName: 'a', bytes: fira, operation: 'subset', format: 'woff2', ranges: latin }),
      ),
    ).toBe('unsupported-runtime');
  });
});
