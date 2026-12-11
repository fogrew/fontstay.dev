import { KitError } from './model';

export interface CffRewrite {
  fontName: (old: string) => string;
  display: (old: string) => string;
}

interface CffIndex {
  count: number;
  items: Uint8Array[];
  end: number;
}

interface DictEntry {
  op: number;
  raw: Uint8Array;
  ints: number[];
}

const MAX_DICT_ENTRIES = 4096;
const MAX_INT32 = 0x7fffffff;
const STANDARD_STRINGS = 391;
const OP_NOTICE = 1;
const OP_FULL_NAME = 2;
const OP_FAMILY_NAME = 3;
const OP_CHARSET = 15;
const OP_ENCODING = 16;
const OP_CHAR_STRINGS = 17;
const OP_PRIVATE = 18;
const OP_SUBRS = 19;
const OP_COPYRIGHT = 1200;
const OP_FD_ARRAY = 1236;
const OP_FD_SELECT = 1237;
const FONT_NAME_PATTERN = /^[\x21-\x7e]{1,127}$/;
const FONT_NAME_DELIMITERS = /[[\]{}()<>/%]/;

const unsupported = () => new KitError('rename-unsupported');
const MAX_DICT_BYTES = 0xffff;
const MAX_DICT_OPERANDS = 48;
const MAX_FONT_DICTS = 256;

function latin1(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 4096)
    text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return text;
}

function toLatin1(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0xff) throw new KitError('rename-invalid');
    out[i] = code;
  }
  return out;
}

function readIndex(data: Uint8Array, start: number, keep: boolean): CffIndex {
  if (start < 0 || start + 2 > data.length) throw unsupported();
  const count = (data[start] ?? 0) * 256 + (data[start + 1] ?? 0);
  if (count === 0) return { count, items: [], end: start + 2 };
  const offSize = data[start + 2] ?? 0;
  if (offSize < 1 || offSize > 4) throw unsupported();
  const offsets = start + 3;
  const dataStart = offsets + (count + 1) * offSize - 1;
  if (dataStart + 1 > data.length) throw unsupported();
  const offsetAt = (index: number) => {
    let value = 0;
    for (let k = 0; k < offSize; k++)
      value = value * 256 + (data[offsets + index * offSize + k] ?? 0);
    return value;
  };
  let previous = offsetAt(0);
  if (previous !== 1) throw unsupported();
  const items: Uint8Array[] = [];
  for (let i = 1; i <= count; i++) {
    const current = offsetAt(i);
    if (current < previous || dataStart + current > data.length) throw unsupported();
    if (keep) items.push(data.subarray(dataStart + previous, dataStart + current));
    previous = current;
  }
  return { count, items, end: dataStart + previous };
}

function writeIndex(items: readonly Uint8Array[]): Uint8Array {
  if (items.length === 0) return new Uint8Array(2);
  const total = items.reduce((sum, item) => sum + item.length, 0);
  const offSize = total + 1 <= 0xff ? 1 : total + 1 <= 0xffff ? 2 : total + 1 <= 0xffffff ? 3 : 4;
  const out = new Uint8Array(3 + (items.length + 1) * offSize + total);
  out[0] = items.length >> 8;
  out[1] = items.length & 0xff;
  out[2] = offSize;
  const put = (index: number, value: number) => {
    for (let k = 0; k < offSize; k++)
      out[3 + index * offSize + k] = (value >>> (8 * (offSize - 1 - k))) & 0xff;
  };
  let offset = 1;
  put(0, offset);
  let at = 3 + (items.length + 1) * offSize;
  for (const [i, item] of items.entries()) {
    out.set(item, at);
    at += item.length;
    offset += item.length;
    put(i + 1, offset);
  }
  return out;
}

function readDict(data: Uint8Array): DictEntry[] {
  if (data.length > MAX_DICT_BYTES) throw unsupported();
  const entries: DictEntry[] = [];
  let start = 0;
  let ints: number[] = [];
  let i = 0;
  while (i < data.length) {
    const b = data[i] ?? 0;
    if (ints.length > MAX_DICT_OPERANDS) throw unsupported();
    if (b <= 21) {
      const operandsEnd = i;
      let op = b;
      i++;
      if (b === 12) {
        if (i >= data.length) throw unsupported();
        op = 1200 + (data[i] ?? 0);
        i++;
      }
      if (entries.length >= MAX_DICT_ENTRIES) throw unsupported();
      entries.push({ op, raw: data.subarray(start, operandsEnd), ints });
      ints = [];
      start = i;
    } else if (b >= 32 && b <= 246) {
      ints.push(b - 139);
      i++;
    } else if ((b >= 247 && b <= 254) || b === 28) {
      const size = b === 28 ? 3 : 2;
      if (i + size > data.length) throw unsupported();
      const b1 = data[i + 1] ?? 0;
      const b2 = data[i + 2] ?? 0;
      if (b === 28) ints.push((((b1 << 8) | b2) << 16) >> 16);
      else if (b <= 250) ints.push((b - 247) * 256 + b1 + 108);
      else ints.push(-(b - 251) * 256 - b1 - 108);
      i += size;
    } else if (b === 29) {
      if (i + 5 > data.length) throw unsupported();
      ints.push(
        ((data[i + 1] ?? 0) << 24) |
          ((data[i + 2] ?? 0) << 16) |
          ((data[i + 3] ?? 0) << 8) |
          (data[i + 4] ?? 0) |
          0,
      );
      i += 5;
    } else if (b === 30) {
      i++;
      for (;;) {
        if (i >= data.length) throw unsupported();
        const byte = data[i++] ?? 0;
        if (byte >> 4 === 0xf || (byte & 0xf) === 0xf) break;
      }
      ints.push(Number.NaN);
    } else throw unsupported();
  }
  if (ints.length > 0) throw unsupported();
  return entries;
}

function operator(op: number): number[] {
  return op >= 1200 ? [12, op - 1200] : [op];
}

function fixedInt(value: number): number[] {
  if (!Number.isInteger(value) || value < 0 || value > MAX_INT32) throw unsupported();
  return [29, value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function writeDict(entries: readonly DictEntry[], patch: (entry: DictEntry) => number[] | null) {
  const parts: Uint8Array[] = [];
  for (const entry of entries) {
    const patched = patch(entry);
    parts.push(patched ? Uint8Array.from(patched) : entry.raw, Uint8Array.from(operator(entry.op)));
  }
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

interface Cff {
  hdrSize: number;
  name: Uint8Array;
  top: DictEntry[];
  strings: Uint8Array[];
  nameEnd: number;
  topEnd: number;
  stringEnd: number;
  gsubrEnd: number;
}

function parseCff(table: Uint8Array): Cff {
  if (table.length < 4 || table[0] !== 1) throw unsupported();
  const hdrSize = table[2] ?? 0;
  if (hdrSize < 4 || hdrSize > table.length) throw unsupported();
  const names = readIndex(table, hdrSize, true);
  const tops = readIndex(table, names.end, true);
  const strings = readIndex(table, tops.end, true);
  const gsubr = readIndex(table, strings.end, false);
  const name = names.items[0];
  const top = tops.items[0];
  if (names.items.length !== 1 || tops.items.length !== 1 || !name || !top) throw unsupported();
  return {
    hdrSize,
    name,
    top: readDict(top),
    strings: strings.items,
    nameEnd: names.end,
    topEnd: tops.end,
    stringEnd: strings.end,
    gsubrEnd: gsubr.end,
  };
}

const find = (entries: readonly DictEntry[], op: number) =>
  entries.find((entry) => entry.op === op);

function ints(entry: DictEntry | undefined, count: number): number[] | null {
  if (!entry) return null;
  if (
    entry.ints.length !== count ||
    entry.ints.some((value) => !Number.isInteger(value) || value < 0)
  )
    throw unsupported();
  return entry.ints;
}

function sidIndex(entry: DictEntry | undefined, strings: number): number | null {
  const value = ints(entry, 1)?.[0];
  if (value === undefined || value < STANDARD_STRINGS) return null;
  if (value - STANDARD_STRINGS >= strings) throw unsupported();
  return value - STANDARD_STRINGS;
}

export function renameCff(table: Uint8Array, rewrite: CffRewrite): Uint8Array {
  return guarded(() => renameCffUnguarded(table, rewrite));
}

function guarded<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof KitError) throw error;
    throw unsupported();
  }
}

function renameCffUnguarded(table: Uint8Array, rewrite: CffRewrite): Uint8Array {
  const cff = parseCff(table);
  const { top, gsubrEnd } = cff;
  const fontName = rewrite.fontName(latin1(cff.name));
  if (!FONT_NAME_PATTERN.test(fontName) || FONT_NAME_DELIMITERS.test(fontName))
    throw new KitError('rename-invalid');

  const strings = cff.strings.slice();
  const rewritten = new Set<number>();
  for (const op of [OP_FULL_NAME, OP_FAMILY_NAME]) {
    const index = sidIndex(find(top, op), strings.length);
    if (index === null || rewritten.has(index)) continue;
    rewritten.add(index);
    strings[index] = toLatin1(rewrite.display(latin1(strings[index] ?? new Uint8Array())));
  }

  const fdOffset = ints(find(top, OP_FD_ARRAY), 1)?.[0];
  const fdArray = fdOffset === undefined ? null : readIndex(table, fdOffset, true);
  if (fdOffset !== undefined && (fdOffset < gsubrEnd || !fdArray)) throw unsupported();
  const fdEnd = fdArray?.end ?? 0;
  if (fdArray && fdArray.count > MAX_FONT_DICTS) throw unsupported();
  const fdDicts = fdArray?.items.map(readDict) ?? [];

  const nameIndex = writeIndex([toLatin1(fontName)]);
  const stringIndex = writeIndex(strings);

  type Map = (offset: number, allowFdStart?: boolean) => number;
  const buildTop = (map: Map) =>
    writeIndex([
      writeDict(top, (entry) => {
        if (entry.op === OP_CHARSET || entry.op === OP_ENCODING) {
          const value = ints(entry, 1)?.[0] ?? 0;
          const predefined = entry.op === OP_CHARSET ? 2 : 1;
          return value <= predefined ? null : fixedInt(map(value));
        }
        if (entry.op === OP_CHAR_STRINGS || entry.op === OP_FD_SELECT)
          return fixedInt(map(ints(entry, 1)?.[0] ?? 0));
        if (entry.op === OP_FD_ARRAY) return fixedInt(map(ints(entry, 1)?.[0] ?? 0, true));
        if (entry.op === OP_PRIVATE) {
          const [size = 0, offset = 0] = ints(entry, 2) ?? [];
          return size === 0 ? null : [...fixedInt(size), ...fixedInt(map(offset))];
        }
        return null;
      }),
    ]);
  const buildFd = (map: Map) =>
    writeIndex(
      fdDicts.map((dict) =>
        writeDict(dict, (entry) => {
          if (entry.op !== OP_PRIVATE) return null;
          const [size = 0, offset = 0] = ints(entry, 2) ?? [];
          return size === 0 ? null : [...fixedInt(size), ...fixedInt(map(offset))];
        }),
      ),
    );

  const placeholder: Map = () => 0;
  const delta =
    nameIndex.length +
    buildTop(placeholder).length +
    stringIndex.length -
    (cff.stringEnd - cff.hdrSize);
  const fdDelta = fdArray ? buildFd(placeholder).length - (fdEnd - (fdOffset ?? 0)) : 0;
  const map: Map = (offset, allowFdStart) => {
    if (offset < gsubrEnd || offset > table.length) throw unsupported();
    if (fdArray && offset >= (fdOffset ?? 0) && offset < fdEnd) {
      if (allowFdStart && offset === fdOffset) return offset + delta;
      throw unsupported();
    }
    return offset + delta + (fdArray && offset >= fdEnd ? fdDelta : 0);
  };

  const parts = [
    table.subarray(0, cff.hdrSize),
    nameIndex,
    buildTop(map),
    stringIndex,
    table.subarray(cff.stringEnd, gsubrEnd),
  ];
  if (fdArray) {
    parts.push(table.subarray(gsubrEnd, fdOffset), buildFd(map), table.subarray(fdEnd));
  } else parts.push(table.subarray(gsubrEnd));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export interface CffDescription {
  fontName: string;
  texts: string[];
  blocks: Uint8Array[];
}

export function describeCff(table: Uint8Array): CffDescription {
  return guarded(() => describeCffUnguarded(table));
}

function describeCffUnguarded(table: Uint8Array): CffDescription {
  const cff = parseCff(table);
  const protectedStrings = new Set<number>();
  for (const op of [OP_NOTICE, OP_COPYRIGHT]) {
    const index = sidIndex(find(cff.top, op), cff.strings.length);
    if (index !== null) protectedStrings.add(index);
  }
  const texts = cff.strings
    .filter((_, index) => !protectedStrings.has(index))
    .map((item) => latin1(item));

  const blocks: Uint8Array[] = [table.subarray(cff.stringEnd, cff.gsubrEnd)];
  const seenBlocks = new Set<string>();
  let blockBytes = 0;
  const block = (offset: number, length: number) => {
    if (offset < cff.gsubrEnd || length < 0 || offset + length > table.length) throw unsupported();
    if (seenBlocks.has(`${offset}:${length}`)) return;
    seenBlocks.add(`${offset}:${length}`);
    blockBytes += length;
    if (blockBytes > 4 * table.length) throw unsupported();
    blocks.push(table.subarray(offset, offset + length));
  };
  const indexBlock = (offset: number) =>
    block(offset, readIndex(table, offset, false).end - offset);
  const byteAt = (offset: number) => {
    const value = table[offset];
    if (value === undefined) throw unsupported();
    return value;
  };
  const wordAt = (offset: number) => byteAt(offset) * 256 + byteAt(offset + 1);
  const charsetLength = (offset: number, glyphs: number) => {
    const format = byteAt(offset);
    if (format === 0) return 1 + 2 * Math.max(0, glyphs - 1);
    if (format !== 1 && format !== 2) throw unsupported();
    const step = format === 1 ? 3 : 4;
    let covered = 1;
    let at = offset + 1;
    while (covered < glyphs) {
      covered += (format === 1 ? byteAt(at + 2) : wordAt(at + 2)) + 1;
      at += step;
    }
    return at - offset;
  };
  const encodingLength = (offset: number) => {
    const format = byteAt(offset);
    const base =
      (format & 0x7f) === 0
        ? 2 + byteAt(offset + 1)
        : (format & 0x7f) === 1
          ? 2 + 2 * byteAt(offset + 1)
          : -1;
    if (base < 0) throw unsupported();
    return format & 0x80 ? base + 1 + 3 * byteAt(offset + base) : base;
  };
  const fdSelectLength = (offset: number, glyphs: number) => {
    const format = byteAt(offset);
    if (format === 0) return 1 + glyphs;
    if (format !== 3) throw unsupported();
    return 5 + 3 * wordAt(offset + 1);
  };
  const seenPrivates = new Set<string>();
  const privateBlock = (entry: DictEntry | undefined) => {
    const pair = ints(entry, 2);
    if (!pair) return;
    const [size = 0, offset = 0] = pair;
    if (size === 0 || seenPrivates.has(`${offset}:${size}`)) return;
    seenPrivates.add(`${offset}:${size}`);
    block(offset, size);
    const subrs = find(readDict(table.subarray(offset, offset + size)), OP_SUBRS);
    const relative = ints(subrs, 1)?.[0];
    if (relative !== undefined) indexBlock(offset + relative);
  };

  const charStrings = ints(find(cff.top, OP_CHAR_STRINGS), 1)?.[0];
  if (charStrings === undefined) throw unsupported();
  const glyphs = readIndex(table, charStrings, false).count;
  indexBlock(charStrings);
  const charset = ints(find(cff.top, OP_CHARSET), 1)?.[0];
  if (charset !== undefined && charset > 2) block(charset, charsetLength(charset, glyphs));
  const encoding = ints(find(cff.top, OP_ENCODING), 1)?.[0];
  if (encoding !== undefined && encoding > 1) block(encoding, encodingLength(encoding));
  const fdSelect = ints(find(cff.top, OP_FD_SELECT), 1)?.[0];
  if (fdSelect !== undefined) block(fdSelect, fdSelectLength(fdSelect, glyphs));
  privateBlock(find(cff.top, OP_PRIVATE));
  const fdArray = ints(find(cff.top, OP_FD_ARRAY), 1)?.[0];
  if (fdArray !== undefined) {
    const { items } = readIndex(table, fdArray, true);
    if (items.length > MAX_FONT_DICTS) throw unsupported();
    blocks.push(Uint8Array.of(items.length >> 8, items.length & 0xff));
    for (const item of items) privateBlock(find(readDict(item), OP_PRIVATE));
  }
  return { fontName: latin1(cff.name), texts, blocks };
}

export function sameCffBlocks(a: CffDescription, b: CffDescription): boolean {
  return (
    a.blocks.length === b.blocks.length &&
    a.blocks.every((block, index) => {
      const other = b.blocks[index];
      return (
        !!other && block.length === other.length && block.every((byte, i) => byte === other[i])
      );
    })
  );
}
