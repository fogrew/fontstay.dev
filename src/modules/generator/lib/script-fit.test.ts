import { beforeAll, describe, expect, it } from 'vitest';
import { type FitFont, languageWeights } from '@/modules/fallback-fit';
import { loadVariantMetrics, osFontMetrics } from '@/modules/os-fonts';
import { loadCjkData } from './cjk';
import { cjkOnlyPoints, fitLanguage, localeShare, profileCoverage } from './compute';
import { fitFonts } from './fit-fonts';
import { font } from './font.test-util';
import { rankFor } from './per-os';
import { scriptStackCandidates } from './script-stacks';
import { detectScripts, scriptFaces, scriptWeights } from './scripts';
import { groupCodePoints } from './split-fonts';

const span = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

const latin = span(0x20, 0x7e);
const greek = span(0x370, 0x3ff);
const arabic = span(0x621, 0x652);
const thai = span(0x0e01, 0x0e3a).concat(span(0x0e40, 0x0e4e));
const georgian = span(0x10d0, 0x10ff);
const armenian = span(0x531, 0x556).concat(span(0x561, 0x587));
const vietnamese = [0x102, 0x103, 0x110, 0x111, 0x1a0, 0x1a1, 0x1af, 0x1b0].concat(
  span(0x1ea0, 0x1ef9),
);
const vietnameseText = [...new Set([...latin, ...span(0xc0, 0x17f), ...vietnamese])].sort(
  (a, b) => a - b,
);

const ids = (web: ReturnType<typeof font>, os: Parameters<typeof rankFor>[1], language: 'th') =>
  rankFor(web, os, language).candidates.map((item) => item.id);

describe('reference weights', () => {
  it.each([
    ['el', 0x3b1],
    ['ar', 0x627],
    ['th', 0x0e32],
    ['vi', 0x1ebf],
    ['ka', 0x10d0],
    ['hy', 0x561],
  ] as const)('has letters of its own for %s', (language, letter) => {
    const weights = languageWeights(language);
    expect(weights.find(({ codePoint }) => codePoint === letter)?.weight).toBeGreaterThan(0);
    expect(weights.some(({ codePoint }) => codePoint === 0x20)).toBe(true);
  });

  it.each(['greek', 'arabic', 'thai', 'georgian', 'armenian'] as const)(
    'weighs %s letters for its own face',
    (script) => {
      const weights = scriptWeights(script);
      expect(weights.length).toBeGreaterThan(20);
      expect(weights.every(({ codePoint }) => codePoint > 0x36f)).toBe(true);
    },
  );
});

describe('fitLanguage', () => {
  it.each([
    ['el', greek],
    ['ar', arabic],
    ['th', thai],
    ['vi', vietnamese],
    ['ka', georgian],
    ['hy', armenian],
  ] as const)('follows a %s file on its own locale only', (locale, codePoints) => {
    const web = font(codePoints, 500);
    expect(fitLanguage(web, locale)).toBe(locale);
    expect(fitLanguage(web, 'en')).toBe('en');
    expect(fitLanguage(font(latin, 500), locale)).toBe('en');
  });

  it('ignores locales without a frequency profile', () => {
    expect(fitLanguage(font(latin, 500), 'ja')).toBe('en');
    expect(fitLanguage(font(latin, 500), '__proto__')).toBe('en');
  });
});

describe('rankFor for Georgian and Armenian', () => {
  it.each([
    ['macos', 'ka', georgian, ['helvetica', 'helvetica-neue', 'arial-unicode-ms']],
    ['ios', 'ka', georgian, ['helvetica', 'helvetica-neue']],
    ['windows', 'ka', georgian, ['segoe-ui', 'sylfaen']],
    ['android', 'ka', georgian, ['noto-sans-georgian']],
    ['chromeos', 'ka', georgian, ['noto-sans-georgian']],
    ['macos', 'hy', armenian, ['mshtakan', 'arial-unicode-ms']],
    ['windows', 'hy', armenian, ['arial', 'segoe-ui', 'sylfaen', 'tahoma']],
    ['android', 'hy', armenian, ['noto-sans-armenian']],
    ['chromeos', 'hy', armenian, ['noto-sans-armenian']],
  ] as const)(
    'offers the %s %s system fonts, all above the coverage threshold',
    (os, language, letters, expected) => {
      const web = font([...latin, ...letters], 520);
      const candidates = rankFor(web, os, language).candidates;
      const own = candidates.filter((item) => item.language === language);
      expect(own.map((item) => item.id).sort()).toEqual([...expected].sort());
      for (const item of own) expect(item.coverage, item.id).toBeGreaterThan(0.95);
    },
  );

  it('offers the multi-script fonts only for their scripts', () => {
    for (const [os, id] of [
      ['macos', 'arial-unicode-ms'],
      ['windows', 'sylfaen'],
    ] as const) {
      const english = rankFor(font(latin, 520), os, 'en').candidates;
      expect(
        english.some((item) => item.id === id),
        id,
      ).toBe(false);
      const greekRanking = rankFor(font([...latin, ...greek], 520), os, 'el').candidates;
      expect(
        greekRanking.some((item) => item.id === id),
        id,
      ).toBe(false);
    }
  });

  it('sets size-adjust from the Georgian advances of the system font', () => {
    const web = font([...latin, ...georgian], 520);
    const candidate = rankFor(web, 'macos', 'ka').candidates.find(
      (item) => item.id === 'helvetica-neue',
    );
    const fit = osFontMetrics().find((item) => item.id === 'helvetica-neue');
    if (!candidate || !fit) throw new Error('Helvetica Neue is not measured');
    const advance = new Map(
      Array.from(fit.codePoints, (point, index) => [point, fit.advances[index]]),
    );
    let weighted = 0;
    let total = 0;
    for (const { codePoint, weight } of languageWeights('ka')) {
      const width = advance.get(codePoint);
      if (width === undefined) continue;
      weighted += weight * (width / fit.unitsPerEm);
      total += weight;
    }
    expect(candidate.adjustment.sizeAdjust).toBeCloseTo(0.52 / (weighted / total), 3);
  });
});

describe('bold and italic faces for Georgian and Armenian', () => {
  beforeAll(async () => {
    await loadVariantMetrics();
  });

  it.each([
    ['windows', 'ka', georgian, 'segoe-ui', 'bold'],
    ['windows', 'ka', georgian, 'segoe-ui', 'italic'],
    ['windows', 'hy', armenian, 'segoe-ui', 'bold-italic'],
    ['macos', 'ka', georgian, 'helvetica', 'bold'],
    ['macos', 'ka', georgian, 'helvetica-neue', 'italic'],
    ['macos', 'hy', armenian, 'mshtakan', 'bold'],
    ['android', 'ka', georgian, 'noto-sans-georgian', 'bold'],
    ['android', 'hy', armenian, 'noto-sans-armenian', 'bold'],
  ] as const)('ranks %s %s on the %s %s face', (os, language, letters, id, style) => {
    const candidate = rankFor(
      font([...latin, ...letters], 520),
      os,
      language,
      style,
    ).candidates.find((item) => item.id === id);
    expect(candidate?.style).toBe(style);
    expect(candidate?.language).toBe(language);
  });

  it('names only known systems in drawsOn', () => {
    const systems = ['windows', 'macos', 'ios', 'android', 'linux', 'chromeos'];
    for (const metrics of osFontMetrics()) {
      for (const list of Object.values(metrics.drawsOn ?? {})) {
        for (const os of list) expect(systems, metrics.id).toContain(os);
      }
    }
  });

  it('draws Armenian with Arial and Tahoma on Windows only', () => {
    const web = font([...latin, ...armenian], 520);
    for (const id of ['arial', 'tahoma']) {
      const windows = rankFor(web, 'windows', 'hy', 'bold').candidates.find(
        (item) => item.id === id,
      );
      expect(windows?.language, id).toBe('hy');
      expect(windows?.style, id).toBe('bold');
      const macos = rankFor(web, 'macos', 'hy').candidates.find((item) => item.id === id);
      expect(macos?.language, id).toBe('en');
    }
  });
});

describe('Georgian and Armenian stack order', () => {
  const reference = (id: string) => {
    const entry = osFontMetrics().find((item) => item.id === id);
    if (!entry) throw new Error(`${id} is not measured`);
    return {
      ...font(Array.from(entry.codePoints), 500),
      unitsPerEm: entry.unitsPerEm,
      hhea: entry.hhea,
      advances: Float64Array.from(entry.advances),
    };
  };

  it.each([
    ['georgian', 'ka', 'noto-sans-georgian'],
    ['armenian', 'hy', 'noto-sans-armenian'],
  ] as const)(
    'lists the %s system fonts of each system in fit-cost order',
    (script, language, id) => {
      const web = reference(id);
      for (const os of ['windows', 'macos', 'ios'] as const) {
        const listed = scriptStackCandidates(script, os).filter((name) => name !== 'system-ui');
        const ranked = rankFor(web, os, language)
          .candidates.filter((item) => item.language === language)
          .map((item) => item.family)
          .filter((family) => listed.includes(family));
        expect([...new Set(ranked)], os).toEqual(listed);
      }
    },
  );
});

describe('rankFor with a script profile', () => {
  it('falls back to Latin for a system font without the script', () => {
    const web = font([...latin, ...arabic], 500);
    const android = rankFor(web, 'android', 'ar').candidates;
    expect(android.find((item) => item.id === 'roboto')?.language).toBe('en');
    const windows = rankFor(web, 'windows', 'ar').candidates;
    expect(windows[0]?.language).toBe('ar');
    expect(windows.find((item) => item.id === 'arial')?.language).toBe('ar');
  });

  it('offers a script-only file only system fonts that draw the script', () => {
    const web = font(thai, 500);
    expect(ids(web, 'windows', 'th')).toContain('tahoma');
    expect(ids(web, 'windows', 'th')).not.toContain('arial');
    expect(ids(web, 'android', 'th')).not.toContain('roboto');
  });

  it.each([
    ['el', greek],
    ['vi', vietnamese],
    ['ar', arabic],
  ] as const)('fits a %s subset file on its own letters', (language, codePoints) => {
    const web = font(codePoints, 500);
    const arial = rankFor(web, 'windows', language).candidates.find((item) => item.id === 'arial');
    expect(arial?.language).toBe(language);
    expect(arial?.coverage).toBeGreaterThan(0.95);
  });

  it('keeps the Vietnamese profile for a full font', () => {
    const web = font(vietnameseText, 500);
    const vi = rankFor(web, 'windows', 'vi').candidates.find((item) => item.id === 'arial');
    const en = rankFor(web, 'windows', 'en').candidates.find((item) => item.id === 'arial');
    expect(vi?.language).toBe('vi');
    expect(vi?.adjustment.sizeAdjust).not.toBeCloseTo(en?.adjustment.sizeAdjust ?? 0, 4);
    expect(detectScripts(web.codePoints)).toEqual(['latin']);
  });
});

describe('scriptFaces for Arabic and Thai', () => {
  it.each([
    ['arabic', arabic, 'U+600-6FF, U+750-77F'],
    ['thai', thai, 'U+E00-E7F'],
  ] as const)('adds a %s face with its own size-adjust', (script, letters, range) => {
    const web = font([...latin, ...letters], 500);
    web.advances = Float64Array.from(web.codePoints, (codePoint) =>
      codePoint > 0x500 ? 800 : 500,
    );
    const tahoma = rankFor(web, 'windows', 'en').candidates.find((item) => item.id === 'tahoma');
    if (!tahoma) throw new Error('no Tahoma');
    const faces = scriptFaces(web, tahoma.fit, 'en', tahoma.adjustment, tahoma.adjustment);
    expect(faces.map((face) => [face.script, face.unicodeRange])).toEqual([[script, range]]);
    expect(faces[0]?.adjustment.sizeAdjust).toBeGreaterThan(tahoma.adjustment.sizeAdjust);
  });
});

describe('scriptFaces shaped Arabic correction', () => {
  const web = font([...latin, ...arabic], 500);
  web.advances = Float64Array.from(web.codePoints, (codePoint) => (codePoint > 0x500 ? 800 : 500));
  const tahoma = rankFor(web, 'windows', 'en').candidates.find((item) => item.id === 'tahoma');
  if (!tahoma?.fit) throw new Error('no Tahoma');
  const fit: FitFont = tahoma.fit;
  const own = fit.ratios?.ar;
  const sizeOf = (webShaped?: Partial<Record<'arabic', number>>) =>
    scriptFaces(web, tahoma.fit, 'en', tahoma.adjustment, tahoma.adjustment, false, webShaped)[0]
      ?.adjustment.sizeAdjust ?? 0;

  it('scales the face by the web font and fallback shaped ratios', () => {
    if (!own) throw new Error('no Tahoma Arabic ratio');
    const plain = sizeOf();
    expect(sizeOf({ arabic: own * 0.8 })).toBeCloseTo(plain * 0.8, 6);
    expect(sizeOf({ arabic: own * 1.25 })).toBeCloseTo(plain * 1.25, 6);
  });

  it('keeps the isolated fit when the fallback has no Arabic ratio', () => {
    const bare: FitFont = { ...fit, ratios: undefined };
    const faces = scriptFaces(web, bare, 'en', tahoma.adjustment, tahoma.adjustment, false, {
      arabic: 0.5,
    });
    expect(faces[0]?.adjustment.sizeAdjust).toBe(sizeOf());
  });

  it('keeps the isolated fit without a web font ratio', () => {
    expect(sizeOf({})).toBe(sizeOf());
  });
});

describe('cjkOnlyPoints', () => {
  const web = (text: string) => ({
    codePoints: Uint32Array.from([...text], (char) => char.codePointAt(0) ?? 0),
  });

  it('keeps only the CJK points of a slice with a few ASCII marks', () => {
    expect(cjkOnlyPoints(web(' "あい漢'))).toEqual([...web('あい漢').codePoints]);
  });

  it('leaves Latin fonts and other scripts alone', () => {
    expect(cjkOnlyPoints(web('abcdefghijklmnopqrstuvwxyzあいう'))).toBeUndefined();
    expect(cjkOnlyPoints(web(' абвгд'))).toBeUndefined();
    expect(cjkOnlyPoints(web(''))).toBeUndefined();
  });
});

describe('subset files', () => {
  const greekLetters = greek.filter((point) => point !== 0x20);
  const viSubset = font(vietnamese, 500);
  const latinFile = font(
    vietnameseText.filter((point) => !vietnamese.includes(point)),
    500,
  );

  it('does not count a missing space against a script file', () => {
    expect(profileCoverage(greekLetters, 'el')).toBeGreaterThan(0.9);
    expect(profileCoverage(greekLetters.concat(0x20), 'el')).toBe(
      profileCoverage(greekLetters, 'el'),
    );
  });

  it('measures a split family together', () => {
    const [alone] = groupCodePoints([viSubset]);
    const [joined] = groupCodePoints([viSubset, latinFile]);
    expect(profileCoverage(alone ?? [], 'vi')).toBeLessThan(0.9);
    expect(profileCoverage(joined ?? [], 'vi')).toBeGreaterThan(0.9);
  });

  it('keeps faces of other families apart', () => {
    const other = { ...latinFile, names: { ...latinFile.names, family: 'Other' } };
    const [first] = groupCodePoints([viSubset, other]);
    expect(first?.has(0x61)).toBe(false);
  });

  it('keeps other weights and italics apart', () => {
    const bold = { ...latinFile, style: { ...latinFile.style, weight: 700 } };
    const italic = { ...latinFile, style: { ...latinFile.style, italic: true } };
    const [first] = groupCodePoints([viSubset, bold, italic]);
    expect(first?.has(0x61)).toBe(false);
  });

  it('still reports low coverage for an incomplete subset', async () => {
    const result = await fitFonts({
      fonts: [
        { fileName: 'vi.ttf', metrics: viSubset },
        {
          fileName: 'latin.ttf',
          metrics: { ...latinFile, names: { ...latinFile.names, family: 'Other' } },
        },
      ],
      audience: 'defaults',
      systems: ['windows'],
      locale: 'vi',
      optimize: false,
    });
    expect(result.fonts[0]?.coverage).toBeLessThan(0.9);
  });

  it('puts the file that carries most of the locale profile first', () => {
    expect(localeShare(latinFile, 'vi')).toBeGreaterThan(localeShare(viSubset, 'vi'));
    expect(localeShare(font(vietnameseText, 500), 'vi')).toBeGreaterThan(
      localeShare(latinFile, 'vi'),
    );
    expect(localeShare(latinFile, 'ja')).toBeLessThan(0.1);
  });

  it('reports no low coverage for a Vietnamese subset next to its Latin file', async () => {
    const result = await fitFonts({
      fonts: [
        { fileName: 'vi.ttf', metrics: viSubset },
        { fileName: 'latin.ttf', metrics: latinFile },
      ],
      audience: 'defaults',
      systems: ['windows'],
      locale: 'vi',
      optimize: false,
    });
    expect(result.fonts.map((entry) => entry.coverage).every((value) => value >= 0.9)).toBe(true);
  });
});

describe('Japanese and Chinese', () => {
  beforeAll(loadCjkData);

  const profile = (language: 'ja' | 'zh' | 'zh-Hant') =>
    languageWeights(language)
      .map(({ codePoint }) => codePoint)
      .filter((codePoint) => codePoint >= 0x3040);
  const slice = (language: 'ja' | 'zh' | 'zh-Hant') => ({
    ...font(profile(language), 1000),
    names: { family: 'Slice', fullName: 'Slice', postscript: 'Slice' },
  });
  const latinOf = (family: string) => ({
    ...font(latin, 500),
    names: { family, fullName: family, postscript: family },
  });

  it.each([
    ['ja', 0x3042],
    ['zh', 0x7684],
    ['zh-Hant', 0x9019],
  ] as const)('has a letter profile for %s', (language, letter) => {
    const weights = languageWeights(language);
    expect(weights.find(({ codePoint }) => codePoint === letter)?.weight).toBeGreaterThan(0);
    expect(weights.length).toBeGreaterThan(400);
  });

  it('follows a slice that covers half of the probe', () => {
    const half = font([0x3042, 0x3044, 0x3046, 0x3048, ...span(0x4e00, 0x4e20)], 1000);
    expect(fitLanguage(half, 'ja')).toBe('ja');
    expect(fitLanguage(half, 'en')).toBe('en');
    expect(fitLanguage(font(span(0x4e00, 0x4e20), 1000), 'ja')).toBe('en');
    expect(fitLanguage(slice('zh'), 'zh')).toBe('zh');
    expect(fitLanguage(slice('zh-Hant'), 'zh-Hant')).toBe('zh-Hant');
    expect(fitLanguage(font(span(0x4e00, 0x4e20), 1000), 'zh-Hant')).toBe('en');
  });

  it('keeps the Traditional profile apart from the Simplified one', () => {
    const traditional = new Set(languageWeights('zh-Hant').map(({ codePoint }) => codePoint));
    const simplified = new Set(languageWeights('zh').map(({ codePoint }) => codePoint));
    expect(traditional.has(0x9019)).toBe(true);
    expect(traditional.has(0x8fd9)).toBe(false);
    expect(simplified.has(0x8fd9)).toBe(true);
    expect(simplified.has(0x9019)).toBe(false);
  });

  it('ranks the Traditional Chinese system fonts for a Traditional slice', () => {
    const web = slice('zh-Hant');
    const windows = rankFor(web, 'windows', 'zh-Hant').candidates;
    expect(windows.map((item) => item.id)).toContain('microsoft-jhenghei');
    expect(windows.every((item) => item.language === 'zh-Hant')).toBe(true);
    const android = rankFor(web, 'android', 'zh-Hant').candidates.map((item) => item.id);
    expect(android).toEqual(expect.arrayContaining(['noto-sans-cjk-tc', 'noto-serif-cjk-tc']));
  });

  it('fits a Traditional Chinese slice on the zh-Hant locale', async () => {
    const result = await fitFonts({
      fonts: [{ fileName: 'slice.ttf', metrics: slice('zh-Hant') }],
      audience: 'defaults',
      systems: ['windows'],
      locale: 'zh-Hant',
      optimize: false,
    });
    expect(result.fonts[0]?.language).toBe('zh-Hant');
    expect(result.fonts[0]?.picks.map((pick) => pick.system)).toEqual(['windows']);
  });

  it('ranks the system fonts that draw the script for a slice without Latin', () => {
    const web = slice('ja');
    const windows = rankFor(web, 'windows', 'ja').candidates;
    expect(windows.map((item) => item.id)).toEqual(
      expect.arrayContaining(['microsoft-yahei', 'simsun']),
    );
    expect(windows.every((item) => item.language === 'ja')).toBe(true);
    const android = rankFor(web, 'android', 'ja').candidates;
    expect(android.map((item) => item.id)).toEqual(
      expect.arrayContaining(['noto-sans-cjk', 'noto-serif-cjk']),
    );
    const chinese = rankFor(slice('zh'), 'windows', 'zh').candidates.map((item) => item.id);
    expect(chinese).toContain('microsoft-yahei');
  });

  it.each([
    ['macos', 'ja', ['hiragino-mincho-pron']],
    ['macos', 'zh', ['songti-sc']],
    ['macos', 'zh-Hant', ['songti-tc']],
    ['windows', 'ja', ['ms-gothic']],
    ['chromeos', 'ja', ['noto-sans-cjk', 'noto-serif-cjk']],
    ['chromeos', 'zh', ['noto-sans-cjk', 'noto-serif-cjk-sc']],
    ['chromeos', 'zh-Hant', ['noto-sans-cjk-tc', 'noto-serif-cjk-tc']],
    ['android', 'zh', ['noto-serif-cjk-sc']],
  ] as const)('offers the measured CJK system fonts on %s for %s', (os, language, ids) => {
    const candidates = rankFor(slice(language), os, language).candidates.map((item) => item.id);
    expect(candidates).toEqual(expect.arrayContaining([...ids]));
  });

  it('keeps the CJK system fonts out of fits of other languages', () => {
    const cjk = [
      'hiragino-sans',
      'hiragino-mincho-pron',
      'pingfang-sc',
      'pingfang-tc',
      'songti-sc',
      'songti-tc',
      'ms-gothic',
      'ms-mincho',
      'meiryo',
      'yu-mincho',
      'pmingliu',
      'yu-gothic',
      'microsoft-yahei',
      'simsun',
      'microsoft-jhenghei',
      'noto-sans-cjk',
      'noto-serif-cjk',
      'noto-sans-cjk-tc',
      'noto-serif-cjk-sc',
      'noto-serif-cjk-tc',
    ];
    for (const os of ['windows', 'macos', 'android', 'linux', 'chromeos'] as const) {
      const english = rankFor(font(latin, 500), os, 'en').candidates.map((item) => item.id);
      expect(english.filter((id) => cjk.includes(id))).toEqual([]);
    }
  });

  it('fits a slice and its Latin file separately', async () => {
    const result = await fitFonts({
      fonts: [
        { fileName: 'latin.ttf', metrics: latinOf('Slice') },
        { fileName: 'slice.ttf', metrics: slice('ja') },
      ],
      audience: 'defaults',
      systems: ['android'],
      locale: 'ja',
      optimize: false,
    });
    const [latinReport, sliceReport] = result.fonts;
    expect(latinReport?.language).toBe('en');
    expect(sliceReport?.language).toBe('ja');
    expect(sliceReport?.picks.map((pick) => pick.family)).toEqual(['Noto Sans CJK JP']);
    expect(result.input.fontFaces).toContain('Noto Sans CJK JP');
  });
});
