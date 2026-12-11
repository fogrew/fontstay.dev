import { KitError, MAX_SUBSET_LOOKUP_WORK, MAX_SUBSET_TABLES } from './model';

const LAYOUT_TAGS = new Set(['GSUB', 'GPOS']);
const MAX_GLYPHS = 0xffff;
const SFNT_VERSIONS = new Set([0x00010000, 0x4f54544f, 0x74727565]);

export function assertSubsetComplexity(sfnt: Uint8Array): void {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  if (sfnt.byteLength < 12) throw new KitError('invalid-font');
  if (!SFNT_VERSIONS.has(view.getUint32(0))) throw new KitError('invalid-font');
  const count = view.getUint16(4);
  if (count === 0 || count > MAX_SUBSET_TABLES || 12 + count * 16 > sfnt.byteLength)
    throw new KitError('too-complex');
  let glyphs = -1;
  let lookups = 0;
  const seen = new Set<string>();
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16;
    const tag = String.fromCharCode(...sfnt.subarray(record, record + 4));
    if (seen.has(tag)) throw new KitError('invalid-font');
    seen.add(tag);
    const offset = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    if (offset > sfnt.byteLength || length > sfnt.byteLength - offset)
      throw new KitError('invalid-font');
    if (tag === 'maxp' && length >= 6) glyphs = view.getUint16(offset + 4);
    if (LAYOUT_TAGS.has(tag)) lookups += lookupCount(view, offset, length);
  }
  if (glyphs < 0 || glyphs > MAX_GLYPHS) throw new KitError('invalid-font');
  if (lookups * glyphs > MAX_SUBSET_LOOKUP_WORK) throw new KitError('too-complex');
}

function lookupCount(view: DataView, offset: number, length: number): number {
  if (length < 10) return 0;
  const list = view.getUint16(offset + 8);
  if (list === 0 || list + 2 > length) return 0;
  return view.getUint16(offset + list);
}
