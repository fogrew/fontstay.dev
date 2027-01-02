import { describe, expect, it } from 'vitest';
import { subsetRanges } from './FontKitPanel';

const covers = (ranges: readonly (readonly [number, number])[], point: number) =>
  ranges.some(([start, end]) => point >= start && point <= end);

describe('subsetRanges', () => {
  it('joins the selected scripts and the custom ranges', () => {
    const ranges = subsetRanges(['latin', 'cyrillic'], 'U+2603');
    expect(covers(ranges, 0x41)).toBe(true);
    expect(covers(ranges, 0x416)).toBe(true);
    expect(covers(ranges, 0x2603)).toBe(true);
    expect(covers(ranges, 0x3b1)).toBe(false);
  });

  it('adds the extended blocks of a script', () => {
    expect(covers(subsetRanges(['greek'], ''), 0x1f00)).toBe(true);
  });

  it('is empty without a selection', () => {
    expect(subsetRanges([], '  ')).toEqual([]);
  });

  it('rejects a custom list longer than the range limit before expanding it', () => {
    expect(() => subsetRanges(['latin'], Array(200).fill('U+0-10FFFF').join(','))).toThrow();
  });

  it('rejects malformed custom ranges', () => {
    expect(() => subsetRanges(['latin'], 'U+ZZ')).toThrow();
  });
});
