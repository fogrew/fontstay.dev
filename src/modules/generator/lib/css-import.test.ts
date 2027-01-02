import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  decodeDataUrl,
  MAX_FACES,
  MAX_RULES,
  parseFaceRules,
  parseFontFaces,
  parseGoogleFontsLinks,
  pickSource,
  readFontFaces,
  safeHttpsUrl,
} from './css-import';

describe('parseFontFaces', () => {
  it('reads family, weight, style and sources', () => {
    const faces = parseFontFaces(`
      /* comment */
      @font-face {
        font-family: "Inter";
        font-style: italic;
        font-weight: 700;
        src: url(https://example.com/a.woff2) format("woff2"), url('/b.ttf') format('truetype');
        unicode-range: U+0000-00FF;
      }
    `);
    expect(faces).toEqual([
      {
        family: 'Inter',
        weight: '700',
        style: 'italic',
        sources: [
          { url: 'https://example.com/a.woff2', format: 'woff2' },
          { url: '/b.ttf', format: 'truetype' },
        ],
        skipped: 0,
      },
    ]);
  });

  it('keeps semicolons inside data URLs', () => {
    const [face] = parseFontFaces(
      '@font-face{font-family:A;src:url(data:font/woff2;base64,AAAA) format(woff2);font-weight:400}',
    );
    expect(face?.sources[0]?.url).toBe('data:font/woff2;base64,AAAA');
    expect(face?.weight).toBe('400');
  });

  it('lets the last src declaration win', () => {
    const [face] = parseFontFaces(
      '@font-face{font-family:A;src:url(a.eot);src:url(a.eot?#iefix) format(embedded-opentype),url(b.woff2) format(woff2)}',
    );
    expect(face?.sources.map((source) => source.url)).toEqual(['a.eot?#iefix', 'b.woff2']);
  });

  it('skips faces without a family or a source', () => {
    expect(
      parseFontFaces('@font-face { src: url(a.woff2) } @font-face { font-family: A }'),
    ).toEqual([]);
  });

  it('keeps the Latin subset of a Google Fonts stylesheet', () => {
    const subsets: [string, string][] = [
      ['cyrillic-ext', 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F'],
      ['cyrillic', 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116'],
      ['greek', 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF'],
      ['vietnamese', 'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1'],
      ['latin-ext', 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF'],
      ['latin', 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC'],
    ];
    const css = subsets
      .map(
        ([name, range]) =>
          `/* ${name} */@font-face{font-family:'Inter';font-style:normal;font-weight:400;src:url(https://fonts.gstatic.com/${name}.woff2) format('woff2');unicode-range:${range};}`,
      )
      .join('\n');
    const faces = parseFontFaces(css);
    expect(faces).toHaveLength(1);
    expect(faces[0]?.sources[0]?.url).toBe('https://fonts.gstatic.com/latin.woff2');
    expect(faces[0]?.skipped).toBe(5);
  });

  it('understands wildcard ranges and keeps the first face when none covers Latin', () => {
    const [wild] = parseFontFaces(
      '@font-face{font-family:A;src:url(x.woff2);unicode-range:U+4??}@font-face{font-family:A;src:url(y.woff2);unicode-range:U+0-7F}',
    );
    expect(wild?.sources[0]?.url).toBe('y.woff2');
    const [none] = parseFontFaces(
      '@font-face{font-family:A;src:url(x.woff2);unicode-range:U+0400-045F}@font-face{font-family:A;src:url(y.woff2);unicode-range:U+0370-03FF}',
    );
    expect(none?.sources[0]?.url).toBe('x.woff2');
    expect(none?.skipped).toBe(1);
  });

  it('groups faces without unicode-range by family, weight and style only', () => {
    const faces = parseFontFaces(
      '@font-face{font-family:A;font-weight:400;src:url(a.woff2)}@font-face{font-family:a;font-weight:400;src:url(b.woff2)}@font-face{font-family:A;font-weight:700;src:url(c.woff2)}',
    );
    expect(faces.map((face) => [face.weight, face.skipped])).toEqual([
      ['400', 1],
      ['700', 0],
    ]);
    expect(faces[0]?.sources[0]?.url).toBe('a.woff2');
  });

  it('keeps a Latin face seen first and counts later subsets', () => {
    const [face] = parseFontFaces(
      '@font-face{font-family:A;src:url(x.woff2);unicode-range:U+0000-00FF}@font-face{font-family:A;src:url(y.woff2);unicode-range:U+0400-045F}',
    );
    expect(face?.sources[0]?.url).toBe('x.woff2');
    expect(face?.skipped).toBe(1);
  });

  it('treats equivalent weight and style spellings as one group', () => {
    const faces = parseFontFaces(
      '@font-face{font-family:A;src:url(a.woff2);unicode-range:U+0400-045F}@font-face{font-family:A;font-weight:400;src:url(b.woff2)}@font-face{font-family:A;font-weight:bold;src:url(c.woff2)}@font-face{font-family:A;font-weight:700;src:url(d.woff2)}@font-face{font-family:A;font-style:oblique 10deg;src:url(e.woff2)}@font-face{font-family:A;font-style:italic;src:url(f.woff2)}',
    );
    expect(faces.map((face) => face.skipped)).toEqual([1, 1, 1]);
  });

  it('is bounded', () => {
    const many = Array.from(
      { length: MAX_FACES + 10 },
      (_, weight) => `@font-face{font-family:A;font-weight:${weight};src:url(a.woff2)}`,
    ).join('');
    expect(parseFontFaces(many)).toHaveLength(MAX_FACES);
  });

  it('never throws on arbitrary text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 500 }), (text) => {
        expect(() => parseFontFaces(text)).not.toThrow();
        expect(() => parseGoogleFontsLinks(text)).not.toThrow();
      }),
    );
  });

  it.each([
    ['unterminated comments', '/* '.repeat(130_000)],
    ['unterminated blocks', '@font-face{'.repeat(35_000)],
    ['unterminated urls', `@font-face{font-family:A;src:${'url('.repeat(100_000)}}`],
    ['unterminated quoted urls', `@font-face{font-family:A;src:${'url("'.repeat(80_000)}}`],
    ['spaced urls', `@font-face{font-family:A;src:${'url( '.repeat(80_000)}}`],
  ])('stays fast on %s', (_name, input) => {
    const started = performance.now();
    parseFontFaces(input);
    parseGoogleFontsLinks(input);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('decodeDataUrl', () => {
  it('decodes base64 font data URLs', () => {
    const font = decodeDataUrl('data:font/woff2;base64,AAECAw==');
    expect([...new Uint8Array(font?.bytes ?? new ArrayBuffer(0))]).toEqual([0, 1, 2, 3]);
    expect(font?.mime).toBe('font/woff2');
  });

  it.each([
    'data:text/html;base64,AAAA',
    'data:font/woff2,AAAA',
    'https://example.com/a.woff2',
    'data:font/woff2;base64,***',
  ])('rejects %s', (url) => {
    expect(decodeDataUrl(url)).toBeNull();
  });
});

describe('safeHttpsUrl', () => {
  it('only accepts absolute https URLs without credentials', () => {
    expect(safeHttpsUrl('https://example.com/a.woff2')?.hostname).toBe('example.com');
    expect(safeHttpsUrl('http://example.com/a.woff2')).toBeNull();
    expect(safeHttpsUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpsUrl('/relative.woff2')).toBeNull();
    expect(safeHttpsUrl('https://user:pass@example.com/a.woff2')).toBeNull();
    expect(safeHttpsUrl('data:font/woff2;base64,AAAA')).toBeNull();
  });
});

describe('pickSource', () => {
  const face = (...urls: string[]) => ({
    family: 'A',
    weight: '400',
    style: 'normal',
    sources: urls.map((url) => ({ url, format: null })),
    skipped: 0,
  });

  it('prefers an embedded font over a link, wherever it is listed', () => {
    expect(
      pickSource(face('https://example.com/a.woff2', 'data:font/woff2;base64,AAAA')).kind,
    ).toBe('data');
  });

  it('falls back to a link and then to nothing', () => {
    expect(pickSource(face('https://example.com/a.woff2')).kind).toBe('link');
    expect(pickSource(face('javascript:alert(1)', '/relative.woff2')).kind).toBe('none');
  });
});

describe('parseGoogleFontsLinks', () => {
  it('lists the families of css and css2 links', () => {
    const html =
      '<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;700&amp;family=Roboto&display=swap" rel="stylesheet">' +
      '@import url("https://fonts.googleapis.com/css?family=Lato:400,700");';
    expect(parseGoogleFontsLinks(html)).toEqual({
      families: [
        { name: 'Open Sans', styles: 'wght@400;700' },
        { name: 'Roboto', styles: '' },
        { name: 'Lato', styles: '400,700' },
      ],
      truncated: false,
    });
  });

  it('ignores other hosts', () => {
    expect(parseGoogleFontsLinks('https://evil.example/css2?family=Inter').families).toEqual([]);
  });

  it('reports families beyond the cap', () => {
    const link = (count: number) =>
      `https://fonts.googleapis.com/css2?${Array.from({ length: count }, (_, index) => `family=F${index}`).join('&')}`;
    const full = parseGoogleFontsLinks(link(MAX_FACES));
    expect(full.families).toHaveLength(MAX_FACES);
    expect(full.truncated).toBe(false);
    const over = parseGoogleFontsLinks(`${link(MAX_FACES)} ${link(3)}`);
    expect(over.families).toHaveLength(MAX_FACES);
    expect(over.truncated).toBe(true);
    expect(parseGoogleFontsLinks(link(MAX_FACES + 1)).truncated).toBe(true);
  });
});

describe('parseFaceRules', () => {
  it('keeps every rule with its unicode-range', () => {
    expect(
      parseFaceRules(
        "@font-face{font-family:'A';src:url(a.woff2);unicode-range:U+0-FF}@font-face{font-family:A;font-weight:700;src:url(b.woff2)}@font-face{src:url(c.woff2)}",
      ),
    ).toEqual([
      { family: 'A', weight: 'normal', style: 'normal', unicodeRange: 'U+0-FF' },
      { family: 'A', weight: '700', style: 'normal' },
    ]);
  });

  it('is bounded', () => {
    const css = '@font-face{font-family:A;src:url(a.woff2)}'.repeat(5000);
    expect(parseFaceRules(css.repeat(2)).length).toBeLessThanOrEqual(MAX_RULES);
  });
});

describe('parseFontFaces with a locale script', () => {
  const rule = (range: string, file: string) =>
    `@font-face{font-family:A;src:url(https://a.test/${file}.woff2);unicode-range:${range}}`;
  const css = `${rule('U+0400-045F', 'cyr')}${rule('U+0000-00FF', 'lat')}`;

  it('keeps only the Latin rule without a script', () => {
    expect(parseFontFaces(css).map((face) => [face.script, face.skipped])).toEqual([
      [undefined, 1],
    ]);
  });

  it('also keeps the rule that covers the script', () => {
    const faces = parseFontFaces(css, 0x430);
    expect(faces.map((face) => face.script)).toEqual([undefined, true]);
    expect(faces[1]?.sources[0]?.url).toContain('cyr');
  });

  it('leaves a family without a Latin counterpart in place', () => {
    const lone = rule('U+0400-045F', 'x').replace('font-family:A', 'font-family:B');
    expect(parseFontFaces(`${lone}${css}`, 0x430).map((face) => face.family)).toEqual([
      'B',
      'A',
      'A',
    ]);
  });

  it('adds nothing for a rule that covers both', () => {
    expect(parseFontFaces(rule('U+0000-00FF, U+0400-045F', 'all'), 0x430)).toHaveLength(1);
  });
});

describe('parseFontFaces with a sliced script', () => {
  const rule = (range: string, file: string) =>
    `@font-face{font-family:J;src:url(https://cdn.example/${file}.woff2);unicode-range:${range}}`;
  const points = [0x3042, 0x3044, 0x3046, 0x30a2];
  const css = [
    rule('U+4E00-4EFF', 'han'),
    rule('U+3042', 'one'),
    rule('U+0020-007E, U+3040-30FF', 'kana'),
    rule('U+3042-3046', 'some'),
    rule('U+0000-00FF', 'latin'),
  ].join('');
  const urls = (text: string) =>
    parseFontFaces(text, points).map((face) => face.sources[0]?.url.split('/').pop());

  it('keeps the Latin rule and the one slice covering most points', () => {
    expect(urls(css)).toEqual(['latin.woff2', 'kana.woff2']);
    expect(parseFontFaces(css, points)[1]).toMatchObject({ script: true });
  });

  it('keeps a slice as the main file when there is no Latin rule', () => {
    expect(urls(rule('U+3042', 'one') + rule('U+3040-30FF', 'kana'))).toEqual(['kana.woff2']);
  });

  it('leaves a face without a range alone', () => {
    const faces = parseFontFaces('@font-face{font-family:J;src:url(a.woff2)}', points);
    expect(faces).toEqual([expect.not.objectContaining({ script: true })]);
  });
});

describe('a slice with some Latin letters ahead of the Latin rule', () => {
  const rule = (range: string, file: string) =>
    `@font-face{font-family:J;src:url(https://cdn.example/${file}.woff2);unicode-range:${range}}`;
  const css = [
    rule('U+0041-004D, U+0061, U+4E00', 'partial'),
    rule('U+3040-30FF', 'kana'),
    rule('U+0000-00FF', 'latin'),
  ].join('');
  const urls = (points?: number[]) =>
    parseFontFaces(css, points).map((face) => face.sources[0]?.url.split('/').pop());

  it('does not take the slice for the Latin file', () => {
    expect(urls([0x3042, 0x3044])).toEqual(['latin.woff2', 'kana.woff2']);
    expect(urls()).toEqual(['latin.woff2']);
  });
});

describe('limits of pasted CSS', () => {
  const rule = (weight: number, slice: number, file: string, range: string) =>
    `@font-face{font-family:Noto;font-weight:${weight};src:url(https://a.test/${file}-${weight}-${slice}.woff2);unicode-range:${range}}`;

  it('keeps the Latin rule of the last weight of a nine-weight, 124-slice family', () => {
    const css = [100, 200, 300, 400, 500, 600, 700, 800, 900]
      .flatMap((weight) => [
        ...Array.from({ length: 123 }, (_, slice) =>
          rule(weight, slice, 'cjk', `U+${(0x4e00 + slice).toString(16)}`),
        ),
        rule(weight, 123, 'latin', 'U+0000-00FF'),
      ])
      .join('');
    const reading = readFontFaces(css);
    expect(reading.faces).toHaveLength(9);
    expect(reading.faces.every((face) => face.sources[0]?.url.includes('latin'))).toBe(true);
    expect(reading.droppedRules).toBe(0);
  });

  it('counts the rules beyond the limit', () => {
    const css = '@font-face{font-family:A;src:url(a.woff2)}'.repeat(MAX_RULES + 3);
    expect(readFontFaces(css).droppedRules).toBe(3);
  });

  it('counts the faces beyond the limit', () => {
    const many = Array.from(
      { length: MAX_FACES + 10 },
      (_, weight) => `@font-face{font-family:A;font-weight:${weight};src:url(a.woff2)}`,
    ).join('');
    expect(readFontFaces(many)).toMatchObject({ droppedFaces: 10, droppedRules: 0 });
  });

  it('keeps the rules after a comment opener inside a string', () => {
    const css =
      '@font-face{font-family:"a/*b";src:url(a.woff2)}@font-face{font-family:B;src:url(b.woff2)}';
    expect(parseFontFaces(css).map((face) => face.family)).toEqual(['a/*b', 'B']);
    expect(parseFaceRules(css).map((rule) => rule.family)).toEqual(['a/*b', 'B']);
  });
});

describe('a sheet that overflows the comment regex', () => {
  it('reads as empty instead of throwing', () => {
    const css = `@font-face{font-family:"${'a\\a'.repeat(3_500_000)}`;
    expect(() => parseFontFaces(css)).not.toThrow();
    expect(() => parseFaceRules(css)).not.toThrow();
  });
});
