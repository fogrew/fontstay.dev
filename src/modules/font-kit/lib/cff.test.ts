import { describe, expect, it } from 'vitest';
import { describeCff, renameCff, sameCffBlocks } from './cff';
import { KitError } from './model';

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const concat = (...parts: (Uint8Array | number[])[]) =>
  Uint8Array.from(parts.flatMap((p) => [...p]));
const int5 = (value: number) => [
  29,
  value >>> 24,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
];

function index(items: Uint8Array[]): Uint8Array {
  if (items.length === 0) return Uint8Array.of(0, 0);
  const offsets = [1];
  for (const item of items) offsets.push((offsets.at(-1) ?? 1) + item.length);
  return concat(
    [items.length >> 8, items.length & 0xff, 2],
    offsets.flatMap((o) => [o >> 8, o & 0xff]),
    ...items,
  );
}

const rename = {
  fontName: (old: string) => old.replace('TestFont', 'ZetaSansExtra'),
  display: (old: string) => old.replace('Test Font', 'Zeta Sans Extra'),
};
const shorter = {
  fontName: (old: string) => old.replace('TestFont', 'Z'),
  display: (old: string) => old.replace('Test Font', 'Z'),
};

const STRINGS = [
  ascii('Test Font Regular'),
  ascii('Test Font'),
  ascii('Copyright, Reserved Font Name Test Font'),
];
const CHARSET = Uint8Array.of(0, 0, 1);
const CHAR_STRINGS = index([Uint8Array.of(14), Uint8Array.of(14, 14)]);
const SUBRS = index([Uint8Array.of(11)]);
const PRIVATE = Uint8Array.of(189, 20, 28, 0, 6, 19);

function plain(): Uint8Array {
  const header = Uint8Array.of(1, 0, 4, 1);
  const name = index([ascii('TestFont-Regular')]);
  const strings = index(STRINGS);
  const gsubr = index([]);
  const top = (charset: number, charStrings: number, priv: number) =>
    index([
      concat(
        [...int5(391), 2, ...int5(392), 3, ...int5(393), 1],
        [...int5(charset), 15, ...int5(charStrings), 17],
        [...int5(PRIVATE.length), ...int5(priv), 18],
      ),
    ]);
  const base = header.length + name.length + top(0, 0, 0).length + strings.length + gsubr.length;
  const charset = base;
  const charStrings = charset + CHARSET.length;
  const priv = charStrings + CHAR_STRINGS.length;
  return concat(
    header,
    name,
    top(charset, charStrings, priv),
    strings,
    gsubr,
    CHARSET,
    CHAR_STRINGS,
    PRIVATE,
    SUBRS,
  );
}

function cid(fdFirst = false): Uint8Array {
  const header = Uint8Array.of(1, 0, 4, 1);
  const name = index([ascii('TestFont-Regular')]);
  const strings = index(STRINGS);
  const gsubr = index([]);
  const fdSelect = Uint8Array.of(0, 0, 1);
  const top = (charset: number, charStrings: number, fdArray: number, select: number) =>
    index([
      concat(
        [...int5(391), ...int5(392), 139, 12, 30],
        [...int5(391), 2, ...int5(392), 3, ...int5(393), 1],
        [...int5(charset), 15, ...int5(charStrings), 17],
        [...int5(fdArray), 12, 36, ...int5(select), 12, 37],
      ),
    ]);
  const fdArray = (offsets: number[]) =>
    index(
      offsets.map((offset) =>
        concat([
          offset === 0 ? 139 : PRIVATE.length + 139,
          offset >= 108 ? 28 : 139,
          ...(offset >= 108 ? [offset >> 8, offset & 0xff] : []),
          18,
        ]),
      ),
    );
  const base = header.length + name.length + top(0, 0, 0, 0).length + strings.length + gsubr.length;
  const fdSize = fdArray([300, 300, 0]).length;
  const body = fdFirst
    ? { fd: base, charset: base + fdSize }
    : { charset: base, fd: base + CHARSET.length + fdSelect.length + CHAR_STRINGS.length };
  const select = body.charset + CHARSET.length;
  const charStrings = select + fdSelect.length;
  const privateAt = fdFirst ? charStrings + CHAR_STRINGS.length : body.fd + fdSize;
  const privateBlock = concat(PRIVATE, SUBRS);
  const fd = fdArray([privateAt, privateAt + privateBlock.length, 0]);
  const data = concat(CHARSET, fdSelect, CHAR_STRINGS);
  return concat(
    header,
    name,
    top(body.charset, charStrings, body.fd, select),
    strings,
    gsubr,
    ...(fdFirst ? [fd, data] : [data, fd]),
    privateBlock,
    privateBlock,
  );
}

const textOf = (table: Uint8Array) => new TextDecoder('latin1').decode(table);

describe.each([
  ['name-keyed', plain],
  ['CID-keyed', () => cid()],
  ['CID-keyed with the FDArray first', () => cid(true)],
])('renameCff (%s)', (_name, build) => {
  it.each([
    ['a longer name', rename],
    ['a shorter name', shorter],
  ])('rewrites the names with %s and keeps every referenced block', (_label, rewrite) => {
    const source = build();
    const output = renameCff(source, rewrite);
    expect(sameCffBlocks(describeCff(source), describeCff(output))).toBe(true);
    const described = describeCff(output);
    expect(described.fontName).toBe(rewrite === rename ? 'ZetaSansExtra-Regular' : 'Z-Regular');
    expect(described.texts.join('|')).not.toContain('Test Font');
    expect(textOf(output)).toContain('Reserved Font Name Test Font');
  });

  it('never throws anything but a KitError on truncated input', () => {
    const source = build();
    for (let length = 0; length < source.length; length++) {
      try {
        const output = renameCff(source.slice(0, length), rename);
        describeCff(output);
      } catch (error) {
        expect(error).toBeInstanceOf(KitError);
      }
    }
  });
});

describe('renameCff hostile input', () => {
  const refuses = (table: Uint8Array) => {
    expect(() => renameCff(table, rename)).toThrow(KitError);
  };

  it('refuses a name index with more than one font', () => {
    const source = plain();
    const doubled = concat(
      source.subarray(0, 4),
      index([ascii('TestFont-A'), ascii('TestFont-B')]),
      source.subarray(4 + index([ascii('TestFont-Regular')]).length),
    );
    refuses(doubled);
  });

  it('refuses an offset size outside 1 to 4 and a bad first offset', () => {
    const source = plain();
    const badSize = source.slice();
    badSize[4 + 2] = 9;
    refuses(badSize);
    const badOffset = source.slice();
    badOffset[4 + 3 + 1] = 5;
    refuses(badOffset);
  });

  it('refuses a charstrings offset that points into the header area', () => {
    const source = plain();
    const hostile = source.slice();
    const at = hostile.findIndex((_, i) => hostile[i] === 17 && hostile[i - 5] === 29);
    hostile.set([0, 0, 0, 2], at - 4);
    refuses(hostile);
  });

  it('refuses reserved DICT bytes', () => {
    const source = plain();
    const at = source.findIndex((_, i) => source[i] === 17 && source[i - 5] === 29);
    const hostile = source.slice();
    hostile[at] = 22;
    refuses(hostile);
  });

  it('rejects font names that are not valid PostScript names', () => {
    const source = plain();
    for (const fontName of ['', 'A B', 'A(B)', `A${'x'.repeat(130)}`])
      expect(() => renameCff(source, { ...rename, fontName: () => fontName })).toThrow(KitError);
  });

  it('refuses an oversized name with a KitError instead of a RangeError', () => {
    const source = plain();
    expect(() => renameCff(source, { ...rename, fontName: () => 'A'.repeat(200000) })).toThrow(
      KitError,
    );
  });

  it('detects a layout whose blocks moved', () => {
    const source = plain();
    const output = renameCff(source, rename).slice();
    const described = describeCff(output.slice());
    output[output.length - 1] = (output[output.length - 1] ?? 0) ^ 0xff;
    expect(sameCffBlocks(described, describeCff(output))).toBe(false);
  });
});
