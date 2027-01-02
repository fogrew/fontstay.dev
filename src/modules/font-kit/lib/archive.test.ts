import { unzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildKitArchive, kitFileNames } from './archive';
import { createKitEngine, type KitFaceRequest } from './engine';
import { KitError } from './model';
import { fixture, loadSubsetWasm } from './test-util';

const run = createKitEngine({ loadSubsetWasm });
const fira = fixture('FiraSans-Regular.ttf');
const mada = fixture('Mada-VF.ttf');

const base = { fileName: 'a', operation: 'subset', format: 'woff2' } as const;
const latin = (bytes: Uint8Array, extra: Partial<KitFaceRequest> = {}) =>
  run({ ...base, bytes, ranges: [[0x20, 0x7e]], ...extra });

function entries(zip: Uint8Array): Map<string, Uint8Array> {
  const map = new Map<string, Uint8Array>();
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let at = 0; view.getUint32(at, true) === 0x04034b50; ) {
    const method = view.getUint16(at + 8, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extra;
    const data = zip.slice(start, start + size);
    map.set(name, method === 8 ? new Uint8Array(unzipSync(data)) : data);
    at = start + size;
  }
  return map;
}

describe('buildKitArchive', () => {
  it('packs fonts, per-face licenses, css and readme', async () => {
    const faces = [await latin(fira), await latin(mada, { newFamily: 'Zeta Sans' })];
    const zip = entries(
      buildKitArchive(faces, { operation: 'subset', fontDisplay: 'swap', inlineBase64: false }),
    );
    const names = [...zip.keys()];
    expect(names.filter((n) => n.startsWith('fonts/'))).toHaveLength(2);
    expect(names.filter((n) => n.startsWith('licenses/'))).toHaveLength(2);
    expect(names).toContain('fonts.css');
    expect(names).toContain('README.txt');
    const css = new TextDecoder().decode(zip.get('fonts.css'));
    expect(css).toContain('font-display: swap;');
    expect(css).toContain('unicode-range: U+20-7E');
    expect(css).toContain('font-family: "Zeta Sans"');
    expect(css).toContain('format("woff2")');
    expect(css).toMatch(/font-weight: \d+ \d+;/);
    const readme = new TextDecoder().decode(zip.get('README.txt'));
    expect(readme).toContain('Reserved Font Name');
  });

  it('inlines fonts as base64 when asked', async () => {
    const zip = entries(
      buildKitArchive([await latin(fira)], {
        operation: 'subset',
        fontDisplay: 'optional',
        inlineBase64: true,
      }),
    );
    const css = new TextDecoder().decode(zip.get('fonts.css'));
    expect(css).toContain('url("data:font/woff2;base64,');
    expect(css).toContain('font-display: optional;');
  });

  it('omits unicode-range for a plain conversion', async () => {
    const face = await run({ fileName: 'a', bytes: fira, operation: 'convert', format: 'woff' });
    const zip = entries(
      buildKitArchive([face], { operation: 'convert', fontDisplay: 'swap', inlineBase64: false }),
    );
    const css = new TextDecoder().decode(zip.get('fonts.css'));
    expect(css).not.toContain('unicode-range');
    expect(css).toContain('format("woff")');
    expect(new TextDecoder().decode(zip.get('README.txt'))).toContain('converted fonts');
  });

  it('rejects untrusted descriptor values and unusable family names', async () => {
    const face = await latin(fira);
    const options = { operation: 'subset', fontDisplay: 'swap', inlineBase64: false } as const;
    for (const bad of [
      { ...face, cssWeight: '400;}\n@import' },
      { ...face, unicodeRange: 'U+20; x' },
      { ...face, format: 'ttf' as never },
      { ...face, meta: { ...face.meta, family: '' } },
    ])
      expect(() => buildKitArchive([bad], options)).toThrow(KitError);
  });

  it('gives faces of one family distinct file names', async () => {
    const face = await latin(fira);
    expect(new Set(kitFileNames([face, face, face])).size).toBe(3);
  });

  it('rejects an empty kit, an unknown font-display and oversized output', async () => {
    const face = await latin(fira);
    const options = { operation: 'subset', fontDisplay: 'swap', inlineBase64: false } as const;
    expect(() => buildKitArchive([], options)).toThrow(KitError);
    expect(() => buildKitArchive([face], { ...options, fontDisplay: 'x' as never })).toThrow(
      KitError,
    );
    const huge = { ...face, bytes: { length: 200 * 1024 * 1024 } as Uint8Array };
    expect(() => buildKitArchive([huge], options)).toThrow(KitError);
  });
});
