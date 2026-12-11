import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFontBuffer } from '@/modules/font-metrics/lib/parse';
import { fitFonts } from '@/modules/generator/lib/fit-fonts';
import { FitRunError, fit } from './index';

const fixture = (path: string) =>
  readFileSync(new URL(`../../../tests/fixtures/${path}`, import.meta.url));

const load = (fileName: string) => ({ fileName, data: fixture(`fonts/${fileName}`) });

const sourceSans = () => load('SourceSansPro-Regular.woff2');
const fira = () => load('FiraSans-Regular.ttf');

describe('fit', () => {
  it('matches the CSS the web app generates for Source Sans Pro and the defaults audience', async () => {
    const result = await fit({ fonts: [sourceSans()], audience: 'defaults' });
    expect(`${result.css}\n`).toBe(fixture('parity/source-sans-pro.defaults.expected').toString());
  });

  it('matches the CSS the web app generates for Fira Sans on Windows and macOS only', async () => {
    const result = await fit({
      fonts: [fira()],
      audience: 'defaults',
      systems: ['windows', 'macos'],
    });
    expect(`${result.css}\n`).toBe(fixture('parity/fira-sans.windows-macos.expected').toString());
    expect(result.systems.sort()).toEqual(['macos', 'windows']);
  });

  it('is deterministic: repeated runs and the woff and woff2 builds of a font agree', async () => {
    const first = await fit({ fonts: [sourceSans()], audience: 'defaults' });
    const second = await fit({ fonts: [sourceSans()], audience: 'defaults' });
    const woff = await fit({
      fonts: [
        {
          fileName: 'SourceSansPro-Regular.woff',
          data: fixture('fonts/SourceSansPro-Regular.woff'),
        },
      ],
      audience: 'defaults',
    });
    expect(second.css).toBe(first.css);
    expect(woff.css).toBe(first.css);
  });

  it('treats the systems option like os parts of the audience query', async () => {
    const byOption = await fit({
      fonts: [fira()],
      audience: 'defaults',
      systems: ['windows', 'macos'],
    });
    const byQuery = await fit({ fonts: [fira()], audience: 'defaults, os windows, os macos' });
    expect(byQuery.css).toBe(byOption.css);
  });

  it('reports the fitted fallbacks per system with their audience share', async () => {
    const { fonts, shares } = await fit({
      fonts: [sourceSans()],
      audience: 'defaults',
      systems: ['windows'],
    });
    expect(fonts).toHaveLength(1);
    expect(fonts[0]?.family).toBe('Source Sans Pro');
    expect(fonts[0]?.picks.map((pick) => pick.system)).toEqual(['windows']);
    expect(Object.keys(shares)).toEqual(['windows']);
    expect(shares.windows).toBeGreaterThan(1);
    expect(shares.windows).toBeLessThan(100);
  });

  it('adds unicode-range of the covered glyphs on request and omits per-script faces on request', async () => {
    const plain = await fit({ fonts: [sourceSans()], systems: ['windows'], scripts: false });
    expect(plain.css.match(/@font-face/g)).toHaveLength(1);
    expect(plain.css).not.toContain('unicode-range');
    const ranged = await fit({
      fonts: [sourceSans()],
      systems: ['windows'],
      unicodeRange: true,
    });
    expect(ranged.css).toContain('unicode-range: U+');
  });

  it('gives the faces of a split font pair their own unicode-range without the option', async () => {
    const parsed = parseFontBuffer(Uint8Array.from(fixture('fonts/FiraSans-Regular.ttf')).buffer);
    const subset = (name: string, keep: (point: number) => boolean) => ({
      fileName: `${name}.ttf`,
      metrics: {
        ...parsed,
        codePoints: parsed.codePoints.filter(keep),
        advances: parsed.advances.filter((_, index) => keep(parsed.codePoints[index] ?? 0)),
      },
    });
    const result = await fitFonts({
      fonts: [
        subset('latin', (point) => point < 0x250),
        subset('cyrillic', (point) => point >= 0x400 && point < 0x530),
      ],
      audience: 'defaults',
      systems: ['windows'],
      locale: 'ru',
      optimize: false,
    });
    const faces = result.input.fontFaces.split('\n\n');
    expect(faces.length).toBeGreaterThan(1);
    expect(faces.every((face) => face.includes('unicode-range: U+'))).toBe(true);
    expect(faces.some((face) => face.includes('unicode-range: U+4'))).toBe(true);
  });

  it('merges several fonts into one stylesheet', async () => {
    const result = await fit({
      fonts: [sourceSans(), fira()],
      audience: 'defaults',
      systems: ['windows'],
    });
    expect(result.fonts.map((font) => font.family)).toEqual(['Source Sans Pro', 'Fira Sans']);
    expect(result.css).toContain('.source-sans-pro {');
    expect(result.css).toContain('.fira-sans {');
  });

  it('rejects an invalid audience query', async () => {
    await expect(fit({ fonts: [fira()], audience: 'not a query' })).rejects.toMatchObject({
      name: 'FitRunError',
      code: 'invalid-audience',
    });
  });

  it('fails when the audience has no system with fallback fonts', async () => {
    await expect(
      fit({ fonts: [fira()], audience: 'defaults, os ios, not os ios' }),
    ).rejects.toBeInstanceOf(FitRunError);
  });
});

describe('script-aware stacks', () => {
  it('adds a :lang() rule for a ticked script the font cannot draw, in css and tailwind', async () => {
    const result = await fit({
      fonts: [sourceSans()],
      audience: 'defaults',
      systems: ['windows'],
      stackScripts: ['arabic'],
      format: 'tailwind',
    });
    expect(result.css).toContain(':lang(ar)');
    expect(result.file.text).toContain(':lang(ar)');
    const plain = await fit({ fonts: [sourceSans()], audience: 'defaults', systems: ['windows'] });
    expect(plain.css).not.toContain(':lang(');
  });
});

describe('emoji stack', () => {
  it('appends the system emoji fonts to the stack of a font with few emoji', async () => {
    const options = { fonts: [sourceSans()], audience: 'defaults', systems: ['windows' as const] };
    const result = await fit({ ...options, emoji: true });
    expect(result.css).toContain('"Segoe UI Emoji"');
    expect((await fit(options)).css).not.toContain('Emoji');
  });
});

describe('font-face descriptors of bold and italic fonts', () => {
  it('are added to every face of a bold font with bold fallback faces', async () => {
    const parsed = parseFontBuffer(Uint8Array.from(fixture('fonts/FiraSans-Regular.ttf')).buffer);
    const bold = { ...parsed, style: { ...parsed.style, weight: 700 } };
    const result = await fitFonts({
      fonts: [{ fileName: 'FiraSans-Bold.ttf', metrics: bold }],
      audience: 'defaults',
      scripts: false,
    });
    const faces = result.input.fontFaces.split('\n\n');
    const weighted = faces.filter((face) => face.includes('font-weight: 700'));
    expect(weighted.length).toBeGreaterThan(0);
    expect(weighted).toHaveLength(faces.length);
  });
});

describe('weights of a family', () => {
  const parsed = () =>
    parseFontBuffer(Uint8Array.from(fixture('fonts/FiraSans-Regular.ttf')).buffer);
  const withWeight = (fileName: string, weight: number) => {
    const metrics = parsed();
    return { fileName, metrics: { ...metrics, style: { ...metrics.style, weight } } };
  };

  it('keeps the real weight of every file and gives fallback faces of other weights their own font-weight', async () => {
    const result = await fitFonts({
      fonts: [withWeight('Regular.ttf', 400), withWeight('Medium.ttf', 500)],
      audience: 'defaults',
      systems: ['windows'],
      scripts: false,
      optimize: false,
    });
    expect(result.input.families[0]?.fonts.map((font) => font.weight)).toEqual([400, 500]);
    const faces = result.input.fontFaces.split('\n\n');
    expect(faces.filter((face) => face.includes('font-weight: 500')).length).toBeGreaterThan(0);
    expect(faces.some((face) => face.includes('font-weight: 400'))).toBe(false);
    expect(new Set(faces).size).toBe(faces.length);
  });

  it('hands the unicode-range of split files to the export input', async () => {
    const subset = (name: string, keep: (point: number) => boolean) => {
      const metrics = parsed();
      return {
        fileName: `${name}.ttf`,
        metrics: {
          ...metrics,
          codePoints: metrics.codePoints.filter(keep),
          advances: metrics.advances.filter((_, index) => keep(metrics.codePoints[index] ?? 0)),
        },
      };
    };
    const result = await fitFonts({
      fonts: [
        subset('latin', (point) => point < 0x250),
        subset('cyrillic', (point) => point >= 0x400 && point < 0x530),
      ],
      audience: 'defaults',
      systems: ['windows'],
      locale: 'ru',
      optimize: false,
    });
    const [latin, cyrillic] = result.input.families[0]?.fonts ?? [];
    expect(latin?.unicodeRange).toMatch(/^U\+/);
    expect(cyrillic?.unicodeRange).toContain('U+4');
    expect(latin?.unicodeRange).not.toBe(cyrillic?.unicodeRange);
  });

  it('writes the wght axis range of a variable font into the fallback rules', async () => {
    const result = await fit({ fonts: [load('Mada-VF.ttf')], audience: 'defaults' });
    expect(result.css).toMatch(/font-weight: \d+ \d+;/);
  });
});
