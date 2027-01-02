import { describe, expect, it, vi } from 'vitest';
import { hostileLookupFont } from '../../../../tests/support/hostile-font';
import { assertSubsetComplexity } from './complexity';
import { createKitEngine } from './engine';
import { KitError, MAX_SUBSET_LOOKUP_WORK } from './model';
import { fixture, loadSubsetWasm } from './test-util';

const fira = fixture('FiraSans-Regular.ttf');

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (!(error instanceof KitError)) throw error;
    return error.code;
  }
}

describe('subset complexity guard', () => {
  it('accepts the realistic fixtures', () => {
    for (const name of ['FiraSans-Regular.ttf', 'SourceSansPro-Regular.otf', 'Mada-VF.ttf'])
      expect(codeOf(() => assertSubsetComplexity(fixture(name)))).toBeNull();
  });

  it('accepts lookup work just under the limit and refuses just over it', () => {
    const lookups = 3500;
    const limit = Math.floor(MAX_SUBSET_LOOKUP_WORK / lookups);
    expect(
      codeOf(() => assertSubsetComplexity(hostileLookupFont(fira, lookups, limit - 100))),
    ).toBeNull();
    expect(
      codeOf(() => assertSubsetComplexity(hostileLookupFont(fira, lookups, limit + 100))),
    ).toBe('too-complex');
  });

  it('refuses a malformed table directory', () => {
    expect(codeOf(() => assertSubsetComplexity(fira.slice(0, 8)))).toBe('invalid-font');
    const many = fira.slice();
    new DataView(many.buffer).setUint16(4, 129);
    expect(codeOf(() => assertSubsetComplexity(many))).toBe('too-complex');
    const outside = fira.slice();
    new DataView(outside.buffer).setUint32(12 + 12, 0xfffffff0);
    expect(codeOf(() => assertSubsetComplexity(outside))).toBe('invalid-font');
  });

  it('refuses duplicate tags and unknown sfnt versions', () => {
    const duplicate = fira.slice();
    duplicate.copyWithin(12 + 16, 12, 12 + 16);
    expect(codeOf(() => assertSubsetComplexity(duplicate))).toBe('invalid-font');
    const collection = fira.slice();
    new DataView(collection.buffer).setUint32(0, 0x74746366);
    expect(codeOf(() => assertSubsetComplexity(collection))).toBe('invalid-font');
  });

  it('refuses a font without maxp', () => {
    const noMaxp = fira.slice();
    const tables = new DataView(noMaxp.buffer).getUint16(4);
    for (let i = 0; i < tables; i++) {
      const record = 12 + i * 16;
      if (String.fromCharCode(...noMaxp.subarray(record, record + 4)) === 'maxp')
        noMaxp.set([0x78, 0x78, 0x78, 0x78], record);
    }
    expect(codeOf(() => assertSubsetComplexity(noMaxp))).toBe('invalid-font');
  });

  it('refuses a hostile font in the engine before loading the subset module', async () => {
    const loadSubsetWasmSpy = vi.fn(loadSubsetWasm);
    const run = createKitEngine({ loadSubsetWasm: loadSubsetWasmSpy });
    await expect(
      run({
        fileName: 'a',
        bytes: hostileLookupFont(fira, 3500, 4800),
        operation: 'subset',
        format: 'woff2',
        ranges: [[0x20, 0x7e]],
      }),
    ).rejects.toMatchObject({ code: 'too-complex' });
    expect(loadSubsetWasmSpy).not.toHaveBeenCalled();
  });

  it('still converts a hostile font, which never reaches the subsetter', async () => {
    const run = createKitEngine({ loadSubsetWasm });
    const out = await run({
      fileName: 'a',
      bytes: hostileLookupFont(fira, 3500, 4800),
      operation: 'convert',
      format: 'woff',
    });
    expect(out.bytes.length).toBeGreaterThan(0);
  });
});
