import { describe, expect, it } from 'vitest';
import { font } from './font.test-util';
import { sameFace, webRangeOf } from './split-fonts';

describe('the preview of a split family', () => {
  const named = (family: string, codePoints: number[], weight = 400) => ({
    ...font(codePoints, 1000),
    names: { family, fullName: family, postscript: family },
    style: { weight, italic: false, category: null },
  });

  it('keeps the spaces and marks of a CJK file out of its range', () => {
    const slice = named('Brand', [0x20, 0x2e, ...Array.from({ length: 40 }, (_, i) => 0x4e00 + i)]);
    expect(webRangeOf(slice)).toBe('U+4E00-4E27');
    const latin = named(
      'Brand',
      Array.from({ length: 26 }, (_, i) => 0x61 + i),
    );
    expect(webRangeOf(latin)).toBe('U+61-7A');
  });

  it('pairs files of one family, weight and style', () => {
    const regular = named('Brand', [0x61]);
    expect(sameFace(regular, named('brand', [0x4e00]))).toBe(true);
    expect(sameFace(regular, named('Brand', [0x4e00], 700))).toBe(false);
    expect(sameFace(regular, named('Other', [0x4e00]))).toBe(false);
  });
});
