import { describe, expect, it } from 'vitest';
import { cssWeightOf, weightRangeOf } from './weight';

const font = (min: number, max: number, weight = 400) =>
  ({
    details: { axes: [{ tag: 'wght', name: 'Weight', min, default: 400, max }] },
    style: { weight },
  }) as never;

describe('weightRangeOf', () => {
  it('reads the wght axis range', () => {
    expect(weightRangeOf(font(100, 900))).toEqual({ min: 100, max: 900 });
    expect(weightRangeOf({ details: { axes: [] } } as never)).toBeUndefined();
  });

  it('treats an axis that rounds to one weight as static', () => {
    expect(weightRangeOf(font(400, 400))).toBeUndefined();
    expect(weightRangeOf(font(400.1, 400.4))).toBeUndefined();
  });

  it('rounds both ends before comparing', () => {
    expect(weightRangeOf(font(400.4, 400.6))).toEqual({ min: 400, max: 401 });
  });
});

describe('cssWeightOf', () => {
  it('formats a range or falls back to the style weight', () => {
    expect(cssWeightOf(font(100, 900))).toBe('100 900');
    expect(cssWeightOf(font(400.1, 400.4, 500))).toBe('500');
    expect(cssWeightOf({ details: { axes: [] }, style: { weight: 1200 } } as never)).toBe('1000');
  });
});
