import { describe, expect, it } from 'vitest';
import { cssRanges, MAX_RANGE_RULES } from './css-ranges';

const covered = (css: string) =>
  css.split(', ').map((part) => {
    const [a, b] = part.slice(2).split('-');
    return [Number.parseInt(a ?? '', 16), Number.parseInt(b ?? a ?? '', 16)] as const;
  });

describe('cssRanges', () => {
  it('merges consecutive code points and keeps single ones', () => {
    expect(cssRanges([0x20, 0x21, 0x22, 0x30, 0x41, 0x42])).toBe('U+20-22, U+30, U+41-42');
  });

  it('returns an empty string for no code points', () => {
    expect(cssRanges([])).toBe('');
  });

  it('keeps every code point covered when it must coalesce small gaps', () => {
    const points = Array.from({ length: 5000 }, (_, i) => 0x4e00 + i * 3 + Math.floor(i / 7) * 40);
    const css = cssRanges(points);
    const ranges = covered(css);
    expect(ranges.length).toBeLessThanOrEqual(MAX_RANGE_RULES);
    for (const point of points)
      expect(ranges.some(([a, b]) => point >= a && point <= b)).toBe(true);
    for (let i = 1; i < ranges.length; i++)
      expect(ranges[i]?.[0] ?? 0).toBeGreaterThan(ranges[i - 1]?.[1] ?? 0);
  });
});
