import { describe, expect, it } from 'vitest';
import { splitRanges } from './split-ranges';

const latin = { family: 'A', weight: 400, italic: false, codePoints: [0x41, 0x42] };
const cyrillic = { ...latin, codePoints: [0x410, 0x411] };

describe('splitRanges', () => {
  it('ranges every face of a family, weight and style with several coverages', () => {
    expect(splitRanges([latin, { ...cyrillic, family: 'a' }])).toEqual(['U+41-42', 'U+410-411']);
  });

  it('leaves faces that do not collide, or cover the same characters, without a range', () => {
    expect(splitRanges([latin, latin])).toEqual([undefined, undefined]);
    expect(splitRanges([latin, { ...cyrillic, weight: 700 }])).toEqual([undefined, undefined]);
    expect(splitRanges([latin, { ...cyrillic, italic: true }])).toEqual([undefined, undefined]);
    expect(splitRanges([latin, { ...cyrillic, family: 'B' }])).toEqual([undefined, undefined]);
  });

  it('ignores faces without known coverage', () => {
    expect(splitRanges([latin, { ...latin, codePoints: [] }])).toEqual([undefined, undefined]);
  });

  it('omits a range too long for the CSS export', () => {
    const sparse = Array.from({ length: 20_000 }, (_, index) => index * 2);
    expect(splitRanges([latin, { ...latin, codePoints: sparse }])).toEqual(['U+41-42', undefined]);
  });
});
