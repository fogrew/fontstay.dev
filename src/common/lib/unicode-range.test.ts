import { describe, expect, it } from 'vitest';
import { hasSlices, latinCoverage } from './unicode-range';

const rules = (count: number, weight = '400') =>
  Array.from({ length: count }, (_, index) => ({
    family: 'J',
    weight,
    style: 'normal',
    unicodeRange: `U+${(0x4e00 + index).toString(16)}`,
  }));

describe('hasSlices', () => {
  it('needs many ranged rules for one face', () => {
    expect(hasSlices(rules(100))).toBe(true);
    expect(hasSlices([...rules(10), ...rules(10, '700')])).toBe(false);
  });
});

describe('latinCoverage', () => {
  it('ranks the Latin rule above a slice with some letters', () => {
    expect(latinCoverage('U+0000-00FF')).toBeGreaterThan(latinCoverage('U+0041-004D'));
    expect(latinCoverage('U+0100-024F')).toBe(0);
  });
});
