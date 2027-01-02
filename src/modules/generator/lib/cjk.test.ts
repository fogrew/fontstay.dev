import { describe, expect, it } from 'vitest';
import { languageWeights } from '@/modules/fallback-fit';
import { cjkLoaded, loadCjkData } from './cjk';
import { fitLanguage } from './compute';
import { fitFonts } from './fit-fonts';
import { font } from './font.test-util';

const kana = [0x3042, 0x3044, 0x3046, 0x3048, 0x304a, 0x30a2, 0x30a4, 0x30a6];

describe('Japanese and Chinese data', () => {
  it('is loaded on demand', async () => {
    expect(cjkLoaded()).toBe(false);
    expect(() => languageWeights('ja')).toThrow();
    expect(fitLanguage(font(kana, 1000), 'ja')).toBe('en');
    await fitFonts({
      fonts: [{ fileName: 'ja.ttf', metrics: font(kana, 1000) }],
      audience: 'defaults',
      systems: ['android'],
      locale: 'ja',
      optimize: false,
    });
    expect(cjkLoaded()).toBe(true);
    expect(fitLanguage(font(kana, 1000), 'ja')).toBe('ja');
    await loadCjkData();
    expect(languageWeights('zh').length).toBeGreaterThan(400);
  });
});
