import { KitError } from './model';

export interface SfntTable {
  tag: string;
  data: Uint8Array;
}

export interface Sfnt {
  version: number;
  tables: SfntTable[];
}

const MAX_SFNT_TABLES = 128;
const SFNT_VERSIONS = new Set([0x00010000, 0x4f54544f, 0x74727565]);
const TAG_HEAD = 'head';

export function readSfnt(bytes: Uint8Array): Sfnt {
  if (bytes.byteLength < 12) throw new KitError('rename-unsupported');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(0);
  if (!SFNT_VERSIONS.has(version)) throw new KitError('rename-unsupported');
  const count = view.getUint16(4);
  if (count === 0 || count > MAX_SFNT_TABLES || 12 + count * 16 > bytes.byteLength)
    throw new KitError('rename-unsupported');
  const tables: SfntTable[] = [];
  let total = 0;
  const seen = new Set<string>();
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16;
    const tag = String.fromCharCode(...bytes.subarray(record, record + 4));
    const offset = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    if (seen.has(tag) || offset > bytes.byteLength || length > bytes.byteLength - offset)
      throw new KitError('rename-unsupported');
    seen.add(tag);
    total += length;
    if (total > bytes.byteLength) throw new KitError('rename-unsupported');
    tables.push({ tag, data: bytes.slice(offset, offset + length) });
  }
  return { version, tables };
}

export function checksum(data: Uint8Array): number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let sum = 0;
  const whole = data.byteLength - (data.byteLength % 4);
  for (let i = 0; i < whole; i += 4) sum = (sum + view.getUint32(i)) >>> 0;
  if (whole < data.byteLength) {
    let tail = 0;
    for (let i = whole; i < whole + 4; i++) tail = tail * 256 + (data[i] ?? 0);
    sum = (sum + tail) >>> 0;
  }
  return sum;
}

export function writeSfnt(sfnt: Sfnt): Uint8Array {
  const tables = [...sfnt.tables].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const count = tables.length;
  const padded = (length: number) => (length + 3) & ~3;
  const headerSize = 12 + count * 16;
  const total = tables.reduce((sum, table) => sum + padded(table.data.length), headerSize);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let entrySelector = 0;
  while (2 ** (entrySelector + 1) <= count) entrySelector++;
  const searchRange = 2 ** entrySelector * 16;
  view.setUint32(0, sfnt.version);
  view.setUint16(4, count);
  view.setUint16(6, searchRange);
  view.setUint16(8, entrySelector);
  view.setUint16(10, count * 16 - searchRange);
  let offset = headerSize;
  let headOffset = -1;
  for (const [i, table] of tables.entries()) {
    const record = 12 + i * 16;
    for (let c = 0; c < 4; c++) out[record + c] = table.tag.charCodeAt(c);
    out.set(table.data, offset);
    if (table.tag === TAG_HEAD) {
      if (table.data.length < 54) throw new KitError('rename-unsupported');
      headOffset = offset;
      view.setUint32(offset + 8, 0);
    }
    view.setUint32(record + 4, checksum(out.subarray(offset, offset + table.data.length)));
    view.setUint32(record + 8, offset);
    view.setUint32(record + 12, table.data.length);
    offset += padded(table.data.length);
  }
  if (headOffset >= 0) view.setUint32(headOffset + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}
