import { describe, expect, it } from 'vitest';
import { loadFontParse } from '@/modules/font-metrics';
import { withStaticFamily } from '../../../../tests/support/static-family';
import { withUnquotedReservedName } from '../../../../tests/support/unquoted-rfn';
import { gateFace } from './gate';
import { KitError } from './model';
import { renameFont } from './rename';
import { readSfnt, writeSfnt } from './sfnt';
import { fixture } from './test-util';

const mada = fixture('Mada-VF.ttf');
const gate = await gateFace('subset', mada);
const reservedNames = gate.info.reservedFontNames;

async function codeOf(run: () => Promise<unknown>) {
  try {
    await run();
    return null;
  } catch (error) {
    if (!(error instanceof KitError)) throw error;
    return error.code;
  }
}

const rename = (newFamily: string, source = mada) =>
  renameFont(source, { reservedNames, newFamily }, gate.font);

describe('renameFont', () => {
  it('renames family, full and PostScript names and keeps license metadata', async () => {
    const output = await rename('Zeta Sans');
    const font = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
    expect(font.names.family).toContain('Zeta Sans');
    expect(font.names.fullName).toContain('Zeta Sans');
    expect(font.names.postscript).toContain('ZetaSans');
    expect(font.names.family).not.toContain('Mada');
    expect(font.details.names.copyright).toBe(gate.font.details.names.copyright);
    expect(font.details.names.license).toBe(gate.font.details.names.license);
    expect(font.details.fsType).toBe(gate.font.details.fsType);
    expect(Array.from(font.codePoints)).toEqual(Array.from(gate.font.codePoints));
    expect(font.isVariable).toBe(true);
  });

  it('writes a valid checksum adjustment', async () => {
    const output = await rename('Zeta Sans');
    const view = new DataView(output.buffer, output.byteOffset, output.byteLength);
    let sum = 0;
    for (let i = 0; i < output.length; i += 4) sum = (sum + view.getUint32(i)) >>> 0;
    expect(sum).toBe(0xb1b0afba);
  });

  it('does not mutate the source bytes', async () => {
    const copy = new Uint8Array(mada);
    await rename('Zeta Sans');
    expect(copy).toEqual(mada);
  });

  it.each([
    ['', 'empty'],
    ['   ', 'blank'],
    ['Source Pro', 'a reserved name'],
    ['SOURCE', 'a reserved name in other case'],
    ['Mada', 'the original family'],
    ['Zeta\u0000', 'a control character'],
    ['x'.repeat(65), 'too long'],
    ['ЖЖ', 'no PostScript-safe characters'],
  ])('rejects the new family %j (%s)', async (family) => {
    expect(await codeOf(() => rename(family))).toBe('rename-invalid');
  });

  it('accepts a source whose coverage is smaller than the original font', async () => {
    const wider = {
      ...gate.font,
      codePoints: Uint32Array.from([...gate.font.codePoints, 0x10ffff]),
    };
    const output = await renameFont(mada, { reservedNames, newFamily: 'Zeta Sans' }, wider);
    expect(output.length).toBeGreaterThan(0);
  });

  it('refuses tables that overlap beyond the input size', async () => {
    const bytes = new Uint8Array(mada);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < view.getUint16(4); i++) view.setUint32(12 + i * 16 + 12, bytes.length);
    expect(await codeOf(() => rename('Zeta', bytes))).toBe('rename-unsupported');
  });

  it('treats a zero-width character inside a reserved name as that name', async () => {
    expect(await codeOf(() => rename('Sou\u200brce Pro'))).toBe('rename-invalid');
  });

  it('refuses a name table whose language tags exceed the storage cap', async () => {
    const tags = 4096;
    const table = new Uint8Array(6 + 2 + tags * 4 + 0xffff);
    const view = new DataView(table.buffer);
    view.setUint16(0, 1);
    view.setUint16(4, 8 + tags * 4);
    view.setUint16(6, tags);
    for (let i = 0; i < tags; i++) view.setUint16(8 + i * 4, 0xffff);
    const sfnt = readSfnt(mada);
    const hostile = writeSfnt({
      ...sfnt,
      tables: sfnt.tables.map((t) => (t.tag === 'name' ? { tag: 'name', data: table } : t)),
    });
    expect(await codeOf(() => rename('Zeta', hostile))).toBe('rename-unsupported');
  });

  it('treats a combining grapheme joiner inside a reserved name as that name', async () => {
    expect(await codeOf(() => rename('Sou\u034frce Pro'))).toBe('rename-invalid');
  });

  it.each(['Sou\u{e0100}rce Pro', 'S\u0327ource', 'Sou\u115frce', 'S\u00f3urce'])(
    'treats %j as a reserved name',
    async (family) => {
      expect(await codeOf(() => rename(family))).toBe('rename-invalid');
    },
  );

  it('fails verification when a language tag carries a reserved name', async () => {
    const tag = new Uint8Array([0, 0x53, 0, 0x6f, 0, 0x75, 0, 0x72, 0, 0x63, 0, 0x65]);
    const sfnt = readSfnt(mada);
    const names = sfnt.tables.find((t) => t.tag === 'name');
    expect(names).toBeDefined();
    const original = names?.data ?? new Uint8Array();
    const base = new DataView(original.buffer, original.byteOffset, original.byteLength);
    expect(base.getUint16(0)).toBe(0);
    const count = base.getUint16(2);
    const storage = base.getUint16(4);
    const header = 6 + count * 12 + 2 + 4;
    const out = new Uint8Array(header + (original.length - storage) + tag.length);
    const outView = new DataView(out.buffer);
    out.set(original.subarray(6, 6 + count * 12), 6);
    out.set(original.subarray(storage), header);
    outView.setUint16(0, 1);
    outView.setUint16(2, count);
    outView.setUint16(4, header);
    outView.setUint16(6 + count * 12, 1);
    outView.setUint16(6 + count * 12 + 2, tag.length);
    outView.setUint16(6 + count * 12 + 4, original.length - storage);
    out.set(tag, header + original.length - storage);
    const hostile = writeSfnt({
      ...sfnt,
      tables: sfnt.tables.map((t) => (t.tag === 'name' ? { tag: 'name', data: out } : t)),
    });
    expect(await codeOf(() => rename('Zeta', hostile))).toBe('rename-unverified');
  });

  it('renames a CFF font and keeps its outlines', async () => {
    const otf = fixture('SourceSansPro-Regular.otf');
    const source = await gateFace('subset', otf);
    const output = await renameFont(
      otf,
      { reservedNames: source.info.reservedFontNames, newFamily: 'Zeta Sans' },
      source.font,
    );
    const font = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
    expect(font.names.family).toContain('Zeta Sans');
    expect(font.names.postscript).toContain('ZetaSans');
    expect(Array.from(font.codePoints)).toEqual(Array.from(source.font.codePoints));
    const cff = (bytes: Uint8Array) => readSfnt(bytes).tables.find((table) => table.tag === 'CFF ');
    expect(cff(output)?.data.length).not.toBe(cff(otf)?.data.length);
    const text = new TextDecoder('latin1').decode(cff(output)?.data);
    expect(text).toContain('ZetaSans');
    expect(text).not.toContain('SourceSans');
  });

  it('refuses CFF2 fonts', async () => {
    const sfnt = readSfnt(mada);
    const tables = [...sfnt.tables, { tag: 'CFF2', data: new Uint8Array(8) }];
    expect(await codeOf(() => rename('Zeta', writeSfnt({ version: sfnt.version, tables })))).toBe(
      'rename-unsupported',
    );
  });

  it('refuses non-sfnt and truncated input', async () => {
    expect(await codeOf(() => rename('Zeta', new Uint8Array(8)))).toBe('rename-unsupported');
    expect(await codeOf(() => rename('Zeta', mada.slice(0, 200)))).toBe('rename-unsupported');
  });

  it('fails verification when a reserved name survives outside the protected fields', async () => {
    expect(
      await codeOf(() =>
        renameFont(
          mada,
          { reservedNames: ['Medium', ...reservedNames], newFamily: 'Zeta' },
          gate.font,
        ),
      ),
    ).toBe('rename-unverified');
  });
});

describe('renameFont without declared reserved names', () => {
  const unquoted = withUnquotedReservedName(mada);

  it('declares no names but still requires a rename', async () => {
    const { info } = await gateFace('convert', unquoted);
    expect(info).toMatchObject({ renameRequired: true, reservedFontNames: [] });
  });

  it('falls back to the font family names as the reserved set', async () => {
    const { font } = await gateFace('convert', unquoted);
    const output = await renameFont(unquoted, { reservedNames: [], newFamily: 'Zeta Sans' }, font);
    const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
    expect(parsed.names.family).toContain('Zeta Sans');
    expect(parsed.names.family).not.toContain('Mada');
  });

  it.each([
    ['Mada', 'the original family'],
    ['Mada Pro', 'a name containing the family'],
    ['MADA', 'the family in other case'],
  ])('rejects %s (%s) as the new family', async (family) => {
    const { font } = await gateFace('convert', unquoted);
    expect(
      await codeOf(() => renameFont(unquoted, { reservedNames: [], newFamily: family }, font)),
    ).toBe('rename-invalid');
  });

  it('refuses a font with no family name to fall back on', async () => {
    const stripped = readSfnt(unquoted);
    const name = stripped.tables.find((table) => table.tag === 'name');
    if (!name) throw new Error('fixture has no name table');
    name.data = name.data.slice(0, 6);
    new DataView(name.data.buffer).setUint16(2, 0);
    const { font } = await gateFace('convert', unquoted);
    expect(
      await codeOf(() =>
        renameFont(writeSfnt(stripped), { reservedNames: [], newFamily: 'Zeta Sans' }, font),
      ),
    ).toBe('rename-unsupported');
  });

  it('refuses to rename when no reserved name survives normalization', async () => {
    const { font } = await gateFace('convert', mada);
    expect(
      await codeOf(() =>
        renameFont(mada, { reservedNames: ['-', '.'], newFamily: 'Zeta Sans' }, font),
      ),
    ).toBe('rename-invalid');
  });

  it('rejects a new family that reuses the brand word of a multi-word family', async () => {
    const source = withUnquotedReservedName(await rename('Foo Sans'));
    const { font } = await gateFace('convert', source);
    expect(
      await codeOf(() => renameFont(source, { reservedNames: [], newFamily: 'Foo Bar' }, font)),
    ).toBe('rename-invalid');
  });

  it('rewrites the full name together with the family', async () => {
    const { font } = await gateFace('convert', unquoted);
    const output = await renameFont(unquoted, { reservedNames: [], newFamily: 'Zeta Sans' }, font);
    const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
    expect(parsed.names.fullName).toContain('Zeta Sans');
    expect(parsed.names.fullName).not.toContain('Mada');
  });

  it('refuses a font that carries an excessive number of distinct family names', async () => {
    const sfnt = readSfnt(unquoted);
    const name = sfnt.tables.find((table) => table.tag === 'name');
    if (!name) throw new Error('fixture has no name table');
    const count = 40;
    const strings = Array.from({ length: count }, (_, index) => `Family ${index}`);
    const size = strings.reduce((sum, text) => sum + text.length * 2, 0);
    const header = 6 + count * 12;
    const data = new Uint8Array(header + size);
    const view = new DataView(data.buffer);
    view.setUint16(2, count);
    view.setUint16(4, header);
    let at = header;
    for (const [index, text] of strings.entries()) {
      const record = 6 + index * 12;
      view.setUint16(record, 3);
      view.setUint16(record + 2, 1);
      view.setUint16(record + 4, 0x400 + index);
      view.setUint16(record + 6, 1);
      view.setUint16(record + 8, text.length * 2);
      view.setUint16(record + 10, at - header);
      for (const char of text) {
        view.setUint16(at, char.charCodeAt(0));
        at += 2;
      }
    }
    name.data = data;
    const { font } = await gateFace('convert', unquoted);
    expect(
      await codeOf(() =>
        renameFont(writeSfnt(sfnt), { reservedNames: [], newFamily: 'Zeta Sans' }, font),
      ),
    ).toBe('rename-unsupported');
  });
});

describe('renameFont fallback on static families', () => {
  const otf = fixture('SourceSansPro-Regular.otf');
  const staticLight = (localized?: { family: string; language: number }) =>
    withStaticFamily(otf, { family: 'Foo', style: 'Light', localized });

  async function renamed(source: Uint8Array, newFamily = 'Zeta Sans') {
    const { font } = await gateFace('convert', source);
    return renameFont(source, { reservedNames: [], newFamily }, font);
  }

  async function fallback(source: Uint8Array, newFamily = 'Zeta Sans') {
    const output = await renamed(source, newFamily);
    return (await loadFontParse()).parseFontBuffer(output.slice().buffer);
  }

  it('keeps the style when the family and the legacy family differ', async () => {
    const parsed = await fallback(staticLight());
    expect(parsed.names.family).toBe('Zeta Sans Light');
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
    expect(parsed.names.postscript).toBe('ZetaSans-Light');
  });

  it('gives distinct faces of one family distinct names', async () => {
    const weights = ['Light', 'Medium', 'Bold'];
    const fullNames = new Set<string | null | undefined>();
    for (const style of weights) {
      const source = withStaticFamily(otf, { family: 'Foo', style });
      fullNames.add((await fallback(source)).names.fullName);
    }
    expect(fullNames.size).toBe(weights.length);
  });

  it('keeps the style when the legacy family abbreviates the preferred family', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo Condensed',
      legacyFamily: 'Foo Cond',
      style: 'Light',
    });
    const parsed = await fallback(source);
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
  });

  it('keeps the style when the family has no preferred name', async () => {
    const parsed = await fallback(
      withStaticFamily(otf, { family: 'Foo', style: 'Light', legacyOnly: true }),
    );
    expect(parsed.names.family).toBe('Zeta Sans Light');
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
    expect(parsed.names.postscript).toBe('ZetaSans-Light');
  });

  it('keeps a multi-word family intact when stripping the style from the legacy name', async () => {
    const source = withStaticFamily(otf, { family: 'Foo Sans', style: 'Light', legacyOnly: true });
    expect((await fallback(source)).names.fullName).toBe('Zeta Sans Light');
  });

  it('gives distinct faces distinct names without a preferred name', async () => {
    const fullNames = new Set<string | null | undefined>();
    for (const style of ['Light', 'Medium', 'Bold']) {
      const source = withStaticFamily(otf, { family: 'Foo', style, legacyOnly: true });
      fullNames.add((await fallback(source)).names.fullName);
    }
    expect(fullNames.size).toBe(3);
  });

  it('keeps the style without a preferred name when reserved names are declared', async () => {
    const source = withStaticFamily(otf, { family: 'Foo', style: 'Light', legacyOnly: true });
    const { font } = await gateFace('convert', source);
    const output = await renameFont(
      source,
      { reservedNames: ['Foo'], newFamily: 'Zeta Sans' },
      font,
    );
    const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
  });

  it('replaces the legacy family stem when reserved names are declared', async () => {
    const source = withStaticFamily(otf, { family: 'Foo', legacyFamily: 'Bar', style: 'Light' });
    const { font } = await gateFace('convert', source);
    const output = await renameFont(
      source,
      { reservedNames: ['Foo'], newFamily: 'Zeta Sans' },
      font,
    );
    const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
    const name = readSfnt(output).tables.find((table) => table.tag === 'name');
    expect(new TextDecoder('latin1').decode(name?.data)).not.toContain('B\0a\0r');
  });

  it.each([[[]], [['Foo']]])(
    'keeps the style when the PostScript style is abbreviated (reserved %j)',
    async (reservedNames) => {
      const source = withStaticFamily(otf, {
        family: 'Foo',
        style: 'Light',
        legacyOnly: true,
        postscript: 'Foo-Lt',
      });
      const { font } = await gateFace('convert', source);
      const output = await renameFont(source, { reservedNames, newFamily: 'Zeta Sans' }, font);
      const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
      expect(parsed.names.family).toBe('Zeta Sans Light');
      expect(parsed.names.fullName).toBe('Zeta Sans Light');
    },
  );

  it.each([[[]], [['Foo']]])(
    'refuses when the style of an ID1-only family cannot be derived (reserved %j)',
    async (reservedNames) => {
      const source = withStaticFamily(otf, {
        family: 'Foo Sans',
        style: 'Light',
        legacyOnly: true,
        postscript: 'FS-Lt',
      });
      const { font } = await gateFace('convert', source);
      expect(
        await codeOf(() => renameFont(source, { reservedNames, newFamily: 'Zeta Sans' }, font)),
      ).toBe('rename-unsupported');
    },
  );

  it.each([[[]], [['Foo']]])(
    'derives the style when the legacy tail abbreviates the PostScript suffix (reserved %j)',
    async (reservedNames) => {
      const source = withStaticFamily(otf, {
        family: 'Foo Sans',
        style: 'SemiBd',
        legacyOnly: true,
        postscript: 'FooSans-SemiBold',
      });
      const { font } = await gateFace('convert', source);
      const output = await renameFont(source, { reservedNames, newFamily: 'Zeta Sans' }, font);
      const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
      expect(parsed.names.family).toBe('Zeta Sans SemiBd');
      expect(parsed.names.fullName).toBe('Zeta Sans SemiBd');
    },
  );

  it.each([
    ['a tail that is not a subsequence of the suffix', 'Sbx'],
    ['a tail that starts with another letter', 'Bd'],
    ['a one-letter tail', 'S'],
    ['an unrelated tail', 'Display'],
  ])('still refuses an ID1-only family whose legacy tail is %s', async (_label, tail) => {
    const source = withStaticFamily(otf, {
      family: 'Foo Sans',
      style: tail,
      legacyOnly: true,
      postscript: 'FooSans-SemiBold',
    });
    const { font } = await gateFace('convert', source);
    expect(
      await codeOf(() => renameFont(source, { reservedNames: [], newFamily: 'Zeta Sans' }, font)),
    ).toBe('rename-unsupported');
  });

  it('renames a font whose legacy family shares no word with the preferred family', async () => {
    const source = withStaticFamily(otf, { family: 'Foo', legacyFamily: 'Qux', style: 'Light' });
    const parsed = await fallback(source);
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
    const name = readSfnt(await renamed(source)).tables.find((table) => table.tag === 'name');
    expect(new TextDecoder('latin1').decode(name?.data)).not.toContain('Q\0u\0x');
  });

  it('keeps the style of a legacy name when the PostScript name has no style suffix', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo',
      style: 'Medium',
      postscript: 'FooMedium',
    });
    expect((await fallback(source)).names.fullName).toBe('Zeta Sans Medium');
  });

  it('renames a font whose legacy family starts with a non-Latin word', async () => {
    const source = withStaticFamily(otf, { family: 'Foo', legacyFamily: 'Фууу', style: 'Light' });
    const parsed = await fallback(source);
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
    const name = readSfnt(await renamed(source)).tables.find((table) => table.tag === 'name');
    expect(new TextDecoder('latin1').decode(name?.data)).not.toContain('\x04\x24');
  });

  it('strips the style from a long separator run in linear time', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo',
      legacyFamily: `a${' '.repeat(30000)}b`,
      style: 'y',
      postscript: 'Foo-y',
    });
    const started = performance.now();
    await codeOf(() => renamed(source));
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('treats a PostScript name without a hyphen as the whole family', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo',
      style: 'Light',
      legacyOnly: true,
      postscript: 'FooLight',
    });
    expect((await fallback(source)).names.family).toBe('Zeta Sans');
  });

  it('does not refuse when the PostScript prefix equals the whole legacy family', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo Sans',
      style: 'Light',
      legacyOnly: true,
      postscript: 'FooSansLight-Lt',
    });
    expect((await fallback(source)).names.fullName).toBe('Zeta Sans');
  });

  it('rejects a new family that contains a replaced legacy stem on the declared path', async () => {
    const source = withStaticFamily(otf, { family: 'Foo', legacyFamily: 'Qux', style: 'Light' });
    const { font } = await gateFace('convert', source);
    expect(
      await codeOf(() =>
        renameFont(source, { reservedNames: ['Foo'], newFamily: 'Qux Open' }, font),
      ),
    ).toBe('rename-invalid');
  });

  it('refuses instead of treating a family word as style for an abbreviated suffix', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo Sans',
      style: 'Light',
      legacyOnly: true,
      postscript: 'Foo-Lt',
    });
    const { font } = await gateFace('convert', source);
    expect(
      await codeOf(() => renameFont(source, { reservedNames: [], newFamily: 'Zeta Sans' }, font)),
    ).toBe('rename-unsupported');
  });

  it('keeps a trailing family word that the PostScript name omits', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo Sans',
      style: 'Bold',
      legacyOnly: true,
      postscript: 'Foo-Bold',
    });
    expect((await fallback(source)).names.fullName).toBe('Zeta Sans Bold');
  });

  it('does not refuse a regular face whose PostScript suffix is a regular alias', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo Sans',
      style: 'Regular',
      legacyOnly: true,
      postscript: 'Foo-Book',
    });
    expect((await fallback(source)).names.fullName).toBe('Zeta Sans');
  });

  it('derives the style from the PostScript name prefix in linear time', async () => {
    const source = withStaticFamily(otf, {
      family: `a${' '.repeat(30000)}b`,
      style: 'y',
      legacyOnly: true,
      postscript: 'ab-z',
    });
    const started = performance.now();
    await codeOf(() => renamed(source));
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('keeps the width word of a legacy name when the PostScript name omits it', async () => {
    const source = withStaticFamily(otf, {
      family: 'Foo',
      legacyFamily: 'Foo Condensed',
      style: 'Light',
      postscript: 'Foo-Light',
    });
    expect((await fallback(source)).names.family).toBe('Zeta Sans Condensed Light');
  });

  it('drops localized family records it cannot rewrite', async () => {
    const source = staticLight({ family: 'フー', language: 0x411 });
    const { font } = await gateFace('convert', source);
    const output = await renameFont(source, { reservedNames: [], newFamily: 'Zeta Sans' }, font);
    const parsed = (await loadFontParse()).parseFontBuffer(output.slice().buffer);
    expect(parsed.names.fullName).toBe('Zeta Sans Light');
    const name = readSfnt(output).tables.find((table) => table.tag === 'name');
    const text = new TextDecoder('latin1').decode(name?.data);
    expect(text).not.toContain('\x30\xd5\x30\xfc');
  });

  it('renames a CFF font that declares no reserved names', async () => {
    const source = withStaticFamily(otf, { family: 'Source Sans Pro', style: 'Regular' });
    const { font } = await gateFace('convert', source);
    const output = await renameFont(source, { reservedNames: [], newFamily: 'Zeta Sans' }, font);
    const cff = readSfnt(output).tables.find((table) => table.tag === 'CFF ');
    const text = new TextDecoder('latin1').decode(cff?.data);
    expect(text).toContain('ZetaSans');
    expect(text).not.toContain('SourceSans');
  });

  it.each([
    ['Foo-Sans', 'Foo Bar'],
    ['Foo_Sans', 'Foo Bar'],
  ])('rejects %s brand reuse in %s', async (family, next) => {
    const source = withStaticFamily(otf, { family, style: 'Light' });
    const { font } = await gateFace('convert', source);
    expect(
      await codeOf(() => renameFont(source, { reservedNames: [], newFamily: next }, font)),
    ).toBe('rename-invalid');
  });
});
