import { sfntOf } from '../../src/modules/generator/lib/sfnt.ts';

// Advance of each code point at a variation, taken from the shaper: HVAR moves advances without gvar or glyf (Apple `hvgl`)
export async function shapedAdvances(
  bytes: Uint8Array,
  codePoints: readonly number[],
  variation: Readonly<Record<string, number>>,
): Promise<number[]> {
  const { Blob, Buffer, Face, Font, Variation, shape } = await import('harfbuzzjs');
  const sfnt = sfntOf(bytes);
  if (!sfnt) throw new Error('Cannot extract the font tables for shaping');
  const face = new Face(new Blob(sfnt));
  const font = new Font(face);
  font.setVariations(Object.entries(variation).map(([tag, value]) => new Variation(tag, value)));
  return codePoints.map((codePoint) => {
    const buffer = new Buffer();
    buffer.addText(String.fromCodePoint(codePoint));
    buffer.guessSegmentProperties();
    shape(font, buffer);
    return buffer.getGlyphPositions()[0]?.xAdvance ?? 0;
  });
}

export function hasOutlineVariations(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tags = new Set<string>();
  for (let table = 0; table < view.getUint16(4); table++) {
    const at = 12 + table * 16;
    tags.add(String.fromCharCode(...bytes.subarray(at, at + 4)));
  }
  return tags.has('gvar') || tags.has('CFF2');
}
