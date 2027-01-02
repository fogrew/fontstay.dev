import { describe, expect, it } from 'vitest';
import { FontSourceError } from './download';
import {
  cssUrl,
  decodeCatalog,
  downloadFont,
  isFileUrl,
  parseGoogleCss,
  pickSlice,
} from './google';
import { bestMatchIndex, parseStyle, searchFamilies } from './types';

const families = decodeCatalog({
  categories: ['Sans Serif', 'Serif', 'Monospace'],
  licenses: ['OFL-1.1', 'Apache-2.0'],
  families: [
    ['Open Sans', 0, ['latin', 'cyrillic'], ['400', '700', '400i'], [], 0],
    ['Lora', 1, ['latin'], ['400'], [], 1],
    ['Fira Code', 2, ['latin'], ['400'], ['wght'], 0],
  ],
});

const CSS = `/* cyrillic */
@font-face {
  font-family: 'Open Sans';
  src: url(https://fonts.gstatic.com/s/opensans/v1/cyr.woff2) format('woff2');
  unicode-range: U+0301, U+0400-045F;
}
/* latin */
@font-face {
  font-family: 'Open Sans';
  src: url(https://fonts.gstatic.com/s/opensans/v1/latin.woff2) format('woff2');
  unicode-range: U+0000-00FF;
}`;

function fakeFetch(map: Record<string, Response>) {
  return async (url: string) => {
    const response = map[url];
    if (!response) throw new Error(`unexpected ${url}`);
    return response;
  };
}

describe('catalog search', () => {
  it('matches names case-insensitively and filters by category', () => {
    expect(searchFamilies(families, 'open').map((item) => item.name)).toEqual(['Open Sans']);
    expect(searchFamilies(families, '', 'Serif').map((item) => item.name)).toEqual(['Lora']);
    expect(searchFamilies(families, '').length).toBe(3);
    expect(searchFamilies(families, '', '', 2)).toHaveLength(2);
  });

  it('prefers the beginning of a name for autocomplete', () => {
    expect(bestMatchIndex(['Sans Open', 'Open Sans', 'Open Sauce'], 'Open S')).toBe(1);
    expect(bestMatchIndex(['Open Sans', 'Open Sauce'], 'open s')).toBe(0);
    expect(bestMatchIndex(['Open Sans'], 'Open Sans')).toBe(0);
    expect(bestMatchIndex(['Open Sans', 'Sans Open'], 'sans')).toBe(1);
    expect(bestMatchIndex(['Open Sans'], 'sans')).toBe(-1);
    expect(bestMatchIndex(['Open Sans'], '')).toBe(-1);
    expect(bestMatchIndex(['Open Sans'], 'Lora')).toBe(-1);
  });
});

describe('cssUrl and parseStyle', () => {
  it('builds the css2 URL for a style', () => {
    expect(cssUrl('Open Sans', '700')).toBe(
      'https://fonts.googleapis.com/css2?family=Open+Sans:ital,wght@0,700&display=swap',
    );
    expect(cssUrl('Lora', '400i')).toContain('ital,wght@1,400');
    expect(parseStyle('400i')).toEqual({ weight: 400, italic: true });
    expect(parseStyle('nonsense')).toEqual({ weight: 400, italic: false });
  });
});

describe('parseGoogleCss', () => {
  it('pairs each subset comment with its font file', () => {
    expect(parseGoogleCss(CSS)).toEqual([
      { subset: 'cyrillic', url: 'https://fonts.gstatic.com/s/opensans/v1/cyr.woff2' },
      { subset: 'latin', url: 'https://fonts.gstatic.com/s/opensans/v1/latin.woff2' },
    ]);
  });

  it('is bounded on hostile text', () => {
    const started = performance.now();
    parseGoogleCss('/* '.repeat(200_000));
    parseGoogleCss('/* a */ @font-face {'.repeat(50_000));
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('isFileUrl', () => {
  it('only accepts gstatic over https', () => {
    expect(isFileUrl('https://fonts.gstatic.com/s/a.woff2')).toBe(true);
    expect(isFileUrl('http://fonts.gstatic.com/s/a.woff2')).toBe(false);
    expect(isFileUrl('https://fonts.gstatic.com.evil.example/a.woff2')).toBe(false);
    expect(isFileUrl('https://user@fonts.gstatic.com/a.woff2')).toBe(false);
    expect(isFileUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('downloadFont', () => {
  const cssResponse = () => new Response(CSS);
  const font = () => new Response(new Uint8Array([1, 2, 3]));

  it('downloads the file of the chosen subset', async () => {
    const file = await downloadFont(
      'Open Sans',
      '400',
      'latin',
      fakeFetch({
        [cssUrl('Open Sans', '400')]: cssResponse(),
        'https://fonts.gstatic.com/s/opensans/v1/latin.woff2': font(),
      }),
    );
    expect(file.name).toBe('Open-Sans-400-latin.woff2');
    expect(file.size).toBe(3);
  });

  it('reports a missing subset', async () => {
    await expect(
      downloadFont(
        'Open Sans',
        '400',
        'greek',
        fakeFetch({ [cssUrl('Open Sans', '400')]: cssResponse() }),
      ),
    ).rejects.toMatchObject({ code: 'no-subset' });
  });

  it('refuses files outside gstatic', async () => {
    const evil = CSS.replaceAll('fonts.gstatic.com', 'evil.example');
    await expect(
      downloadFont(
        'Open Sans',
        '400',
        'latin',
        fakeFetch({ [cssUrl('Open Sans', '400')]: new Response(evil) }),
      ),
    ).rejects.toMatchObject({ code: 'bad-file' });
  });

  it('turns network failures and oversize files into typed errors', async () => {
    await expect(
      downloadFont('Open Sans', '400', 'latin', async () => {
        throw new Error('offline');
      }),
    ).rejects.toBeInstanceOf(FontSourceError);
    await expect(
      downloadFont(
        'Open Sans',
        '400',
        'latin',
        fakeFetch({
          [cssUrl('Open Sans', '400')]: cssResponse(),
          'https://fonts.gstatic.com/s/opensans/v1/latin.woff2': new Response('x', {
            headers: { 'content-length': String(50 * 1024 * 1024) },
          }),
        }),
      ),
    ).rejects.toMatchObject({ code: 'too-large' });
  });
});

describe('decodeCatalog license', () => {
  it('maps the license index to its name', () => {
    expect(families.map((family) => family.license)).toEqual(['OFL-1.1', 'Apache-2.0', 'OFL-1.1']);
  });
});

describe('numbered slices', () => {
  const slice = (name: string, range: string, host = 'fonts.gstatic.com') =>
    `@font-face { src: url(https://${host}/s/jp/${name}.woff2) format('woff2'); unicode-range: ${range}; }\n`;
  const sliced = [
    slice('0', 'U+4E00-4EFF'),
    slice('1', 'U+3042, U+3044'),
    slice('119', 'U+3040-30FF'),
    `/* latin */\n${slice('latin', 'U+0000-00FF')}`,
  ].join('');
  const points = [0x3042, 0x3044, 0x3046, 0x30a2];
  const url = cssUrl('Noto Sans JP', '400');
  const download = (css: string, files: Record<string, Response> = {}) =>
    downloadFont(
      'Noto Sans JP',
      '400',
      'japanese',
      fakeFetch({ [url]: new Response(css), ...files }),
    );

  it('takes the one slice that covers most of the probe', async () => {
    expect(pickSlice(sliced, points)).toBe('https://fonts.gstatic.com/s/jp/119.woff2');
    const file = await download(sliced, {
      'https://fonts.gstatic.com/s/jp/119.woff2': new Response(new Uint8Array([1, 2, 3])),
    });
    expect(file.name).toBe('Noto-Sans-JP-400-japanese.woff2');
  });

  it('takes the Korean slice with the most common syllables', async () => {
    const korean = [
      slice('0', 'U+AC00-ACFF'),
      slice('7', 'U+C774, U+B2E4, U+B294, U+C5D0, U+C758, U+AC00, U+C744'),
      `/* latin */\n${slice('latin', 'U+0000-00FF')}`,
    ].join('');
    const file = await downloadFont(
      'Noto Sans KR',
      '400',
      'korean',
      fakeFetch({
        [cssUrl('Noto Sans KR', '400')]: new Response(korean),
        'https://fonts.gstatic.com/s/jp/7.woff2': new Response(new Uint8Array([1])),
      }),
    );
    expect(file.name).toBe('Noto-Sans-KR-400-korean.woff2');
  });

  it('takes nothing when no slice covers half of the probe', async () => {
    expect(pickSlice(slice('1', 'U+3042'), points)).toBeUndefined();
    await expect(download(slice('latin', 'U+0000-00FF'))).rejects.toMatchObject({
      code: 'no-subset',
    });
  });

  it('refuses a slice outside gstatic', async () => {
    await expect(
      download(slice('119', 'U+3040-30FF', 'fonts.gstatic.com.evil.example')),
    ).rejects.toMatchObject({ code: 'bad-file' });
  });

  it('ignores rules without a range and stops at the rule limit', () => {
    expect(pickSlice('@font-face { src: url(https://x/a) }', points)).toBeUndefined();
    const filler = slice('f', 'U+4E00').repeat(512);
    expect(pickSlice(`${filler}${slice('119', 'U+3040-30FF')}`, points)).toBeUndefined();
    expect(pickSlice('@font-face { unterminated', points)).toBeUndefined();
  });
});

describe('hostile face blocks', () => {
  it('reads an unterminated run of url( in linear time', () => {
    const started = performance.now();
    pickSlice(`@font-face{${'url('.repeat(200_000)}}`, [0x3042]);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
