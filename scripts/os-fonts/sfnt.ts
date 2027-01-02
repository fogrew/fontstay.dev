export function isCollection(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'ttcf';
}

const OUTLINES = ['glyf', 'CFF ', 'CFF2'];
const tagOf = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

// `empty` tables keep their record but lose their data; `loca` is zeroed, which makes every glyph empty.
// A member left without any outline table (Apple `hvgl`) gets empty `glyf` and `loca` so the parser still reads it
export function collectionMember(
  bytes: Uint8Array,
  index: number,
  empty: ReadonlySet<string> = new Set(),
): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const collection = isCollection(bytes);
  if (collection && (index < 0 || index >= view.getUint32(8)))
    throw new Error('Collection member out of range');
  const start = collection ? view.getUint32(12 + index * 4) : 0;
  const tableCount = view.getUint16(start + 4);
  if (tableCount > 256) throw new Error('Too many tables');
  const tables = new Map<string, Uint8Array>();
  for (let table = 0; table < tableCount; table++) {
    const record = start + 12 + table * 16;
    const from = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    if (from + length > bytes.length) throw new Error('Table outside the collection');
    const tag = tagOf(bytes, record);
    if (!empty.has(tag)) tables.set(tag, bytes.subarray(from, from + length));
    else tables.set(tag, new Uint8Array(tag === 'loca' ? length : 0));
  }
  const head = tables.get('head');
  const maxp = tables.get('maxp');
  if (empty.size > 0 && head && maxp && !OUTLINES.some((tag) => tables.has(tag))) {
    const glyphs = new DataView(maxp.buffer, maxp.byteOffset, maxp.byteLength).getUint16(4);
    const patched = new Uint8Array(head);
    new DataView(patched.buffer).setUint16(50, 1);
    tables.set('head', patched);
    tables.set('glyf', new Uint8Array(0));
    tables.set('loca', new Uint8Array((glyphs + 1) * 4));
  }
  const tags = [...tables.keys()].sort();
  const headerSize = 12 + tags.length * 16;
  let offset = headerSize;
  const size = tags.reduce(
    (sum, tag) => sum + Math.ceil((tables.get(tag)?.length ?? 0) / 4) * 4,
    0,
  );
  const result = new Uint8Array(headerSize + size);
  result.set(bytes.subarray(start, start + 4));
  const out = new DataView(result.buffer);
  out.setUint16(4, tags.length);
  tags.forEach((tag, table) => {
    const data = tables.get(tag) ?? new Uint8Array(0);
    const record = 12 + table * 16;
    result.set(new TextEncoder().encode(tag), record);
    out.setUint32(record + 8, offset);
    out.setUint32(record + 12, data.length);
    result.set(data, offset);
    offset += Math.ceil(data.length / 4) * 4;
  });
  return result;
}

export interface MemberName {
  family: string;
  subfamily: string;
}

// the wanted subfamily (Regular by default) of the wanted family, else its first member
export function preferredMember(
  members: readonly MemberName[],
  family?: string,
  subfamily = 'Regular',
): number {
  const matching = members
    .map((member, index) => ({ member, index }))
    .filter(({ member }) => !family || member.family === family);
  const regular = matching.find(({ member }) => member.subfamily === subfamily);
  const found = regular ?? matching[0];
  if (!found) throw new Error(`no collection member for ${family}`);
  return found.index;
}
