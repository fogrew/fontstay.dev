import { readFileSync } from 'node:fs';
import { create } from 'fontkitten';
import { describe, expect, it } from 'vitest';
import { hasOutlineVariations, shapedAdvances } from './shaped-advances';

const fixture = new Uint8Array(
  readFileSync(new URL('../../tests/fixtures/fonts/Mada-VF.ttf', import.meta.url)),
);
const POINTS = [...'Hamburgefonstiv0'].map((char) => char.codePointAt(0) ?? 0);

describe('shapedAdvances', () => {
  it('follows the weight axis like the outline-based variation', async () => {
    const variation = { wght: 900 };
    const base = create(fixture as Parameters<typeof create>[0]);
    if (base.isCollection) throw new Error('unexpected collection');
    const font = base.getVariation(variation);
    const expected = POINTS.map((point) => font.glyphForCodePoint(point).advanceWidth);
    const actual = await shapedAdvances(fixture, POINTS, variation);
    actual.forEach((advance, index) => {
      expect(advance).toBeCloseTo(expected[index] ?? 0, 0);
    });
    expect(actual).not.toEqual(await shapedAdvances(fixture, POINTS, { wght: 200 }));
  });

  it('tells fonts with outline variations from static ones', () => {
    const fira = new Uint8Array(
      readFileSync(new URL('../../tests/fixtures/fonts/FiraSans-Regular.ttf', import.meta.url)),
    );
    expect(hasOutlineVariations(fixture)).toBe(true);
    expect(hasOutlineVariations(fira)).toBe(false);
  });
});
