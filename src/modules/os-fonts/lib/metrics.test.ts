import { describe, expect, it } from 'vitest';
import { languageWeights, systemFonts } from '@/modules/fallback-fit';
import { osFontsDataset } from './dataset';
import { decodeMetrics, loadCjkMetrics, loadVariantMetrics, osFontMetrics } from './metrics';

const byId = (id: string) => {
  const font = osFontMetrics().find((item) => item.id === id);
  if (!font) throw new Error(`missing ${id}`);
  return font;
};

function averageWidthEm(id: string, language: 'en' | 'ru'): number {
  const font = byId(id);
  const advance = new Map<number, number>();
  for (const [index, cp] of font.codePoints.entries()) advance.set(cp, font.advances[index] ?? 0);
  let width = 0;
  let total = 0;
  for (const { codePoint, weight } of languageWeights(language)) {
    const value = advance.get(codePoint);
    if (value === undefined) continue;
    width += weight * (value / font.unitsPerEm);
    total += weight;
  }
  return width / total;
}

describe('bundled metrics', () => {
  it('belongs to families that exist in the availability dataset', () => {
    const ids = new Set(osFontsDataset.fonts.map((font) => font.id));
    for (const font of osFontMetrics()) expect(ids.has(font.id), font.id).toBe(true);
  });

  it('carries shaped width ratios for every face and every language it draws', () => {
    for (const font of osFontMetrics()) {
      for (const face of [font, ...Object.values(font.variants)]) {
        const ratios = Object.entries(face.ratios ?? {});
        expect(ratios.length, font.id).toBeGreaterThan(0);
        for (const [language, ratio] of ratios)
          expect(ratio, `${font.id} ${language}`).toBeGreaterThan(0.5);
      }
    }
  });

  it('measures the Arabic and Thai faces Android ships', () => {
    expect(byId('noto-naskh-arabic').ratios?.ar).toBeGreaterThan(0.5);
    expect(byId('noto-naskh-arabic').ratios?.th).toBeUndefined();
    expect(byId('noto-sans-thai').ratios?.th).toBeGreaterThan(0.5);
    expect(byId('noto-sans-thai').ratios?.ar).toBeUndefined();
  });

  it('measures the Apple Arabic and Thai faces and the cursive fonts', () => {
    expect(byId('geeza-pro').ratios?.ar).toBeGreaterThan(0.5);
    expect(byId('thonburi').ratios?.th).toBeGreaterThan(0.5);
    for (const id of ['apple-chancery', 'snell-roundhand', 'bradley-hand', 'marker-felt'])
      expect(byId(id).ratios?.en, id).toBeGreaterThan(0.5);
  });

  it('measures Apple SD Gothic Neo on the macOS runner', () => {
    expect(byId('apple-sd-gothic-neo').ratios?.en).toBeGreaterThan(0.5);
  });

  it('carries the runner-measured CJK fonts with their own scripts', async () => {
    await loadCjkMetrics();
    for (const id of ['hiragino-sans', 'hiragino-mincho-pron', 'ms-gothic', 'ms-mincho', 'meiryo'])
      expect(byId(id).ratios?.ja, id).toBeGreaterThan(0.5);
    for (const id of ['pingfang-sc', 'songti-sc'])
      expect(byId(id).ratios?.zh, id).toBeGreaterThan(0.5);
    expect(byId('pmingliu').ratios?.['zh-Hant']).toBeGreaterThan(0.5);
  });

  it('measures Noto Serif CJK for Simplified Chinese', async () => {
    await loadCjkMetrics();
    expect(byId('noto-serif-cjk-sc').ratios?.zh).toBeGreaterThan(0.5);
    expect(byId('noto-serif-cjk').ratios?.zh).toBeUndefined();
  });

  it('measures the bold faces of the CJK fonts', async () => {
    await loadCjkMetrics();
    await loadVariantMetrics();
    const bold = [
      'yu-gothic',
      'microsoft-yahei',
      'microsoft-jhenghei',
      'yu-mincho',
      'meiryo',
      'hiragino-sans',
      'hiragino-mincho-pron',
      'songti-sc',
      'songti-tc',
      'pingfang-sc',
      'pingfang-tc',
      'noto-sans-cjk',
      'noto-sans-cjk-tc',
      'noto-serif-cjk',
      'noto-serif-cjk-sc',
      'noto-serif-cjk-tc',
    ];
    for (const id of bold) {
      const face = byId(id).variants.bold;
      expect(face, id).toBeDefined();
      expect(face?.codePoints.length, id).toBeGreaterThan(1000);
    }
    expect(Object.keys(byId('meiryo').variants).sort()).toEqual(['bold', 'bold-italic', 'italic']);
  });

  it('measures PingFang Regular and Semibold on the weight axis, not the Medium default', async () => {
    await loadCjkMetrics();
    await loadVariantMetrics();
    const width = (face: {
      codePoints: Uint32Array;
      advances: Float64Array;
      unitsPerEm: number;
    }) => {
      const at = (char: string) => face.advances[face.codePoints.indexOf(char.codePointAt(0) ?? 0)];
      return (
        [...'Hamburgefonstiv'].reduce((sum, char) => sum + (at(char) ?? 0), 0) /
        15 /
        face.unitsPerEm
      );
    };
    for (const id of ['pingfang-sc', 'pingfang-tc']) {
      const regular = width(byId(id));
      const bold = width(byId(id).variants.bold as Parameters<typeof width>[0]);
      expect(regular, id).toBeCloseTo(0.528, 2);
      expect(bold, id).toBeCloseTo(0.554, 2);
    }
  });

  it('keeps sorted code points and positive units per em', () => {
    for (const font of osFontMetrics()) {
      expect(font.unitsPerEm, font.id).toBeGreaterThan(0);
      for (let index = 1; index < font.codePoints.length; index++) {
        expect(font.codePoints[index], font.id).toBeGreaterThan(font.codePoints[index - 1] ?? 0);
      }
    }
  });

  it('agrees with the Capsize-based system fonts on vertical metrics and Latin width', () => {
    for (const system of systemFonts) {
      const own = osFontMetrics().find(
        (font) => font.family.toLowerCase() === system.family.toLowerCase(),
      );
      if (!own) continue;
      expect(own.hhea, system.family).toEqual(system.metrics.hhea);
      expect(averageWidthEm(own.id, 'en') / system.latinWidthEm, system.family).toBeGreaterThan(
        0.97,
      );
      expect(averageWidthEm(own.id, 'en') / system.latinWidthEm, system.family).toBeLessThan(1.03);
    }
  });

  it('covers Cyrillic where the font supports it', () => {
    expect(averageWidthEm('arial', 'ru')).toBeGreaterThan(0.3);
    expect(averageWidthEm('liberation-sans', 'ru')).toBeGreaterThan(0.3);
  });
});

describe('decodeMetrics', () => {
  it('expands code point runs and rejects inconsistent entries', () => {
    const base = {
      id: 'x',
      family: 'X',
      source: { kind: 'local' as const, file: 'x.ttf', sha256: '0' },
      localNames: [],
      unitsPerEm: 1000,
      hhea: { ascent: 1, descent: -1, lineGap: 0 },
      typo: null,
      win: null,
      isVariable: false,
    };
    const ok = decodeMetrics({ ...base, codePoints: [65, 2, 97, 1], advances: [1, 2, 3] });
    expect([...ok.codePoints]).toEqual([65, 66, 97]);
    expect(() => decodeMetrics({ ...base, codePoints: [65, 2], advances: [1] })).toThrow();
  });
});
