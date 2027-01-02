import { describe, expect, it } from 'vitest';
import { languageWeights } from './weights';

const letterWeights = (language: 'ka' | 'hy', from: number, to: number) =>
  languageWeights(language).filter(({ codePoint }) => codePoint >= from && codePoint <= to);

describe('Georgian and Armenian profiles', () => {
  it('weights every Mkhedruli letter, most of all ა, and no other Georgian letters', () => {
    const letters = letterWeights('ka', 0x10a0, 0x10ff);
    expect(letters.map(({ codePoint }) => codePoint)).toEqual(
      Array.from({ length: 33 }, (_, index) => 0x10d0 + index),
    );
    const top = [...letters].sort((a, b) => b.weight - a.weight)[0];
    expect(top?.codePoint).toBe(0x10d0);
  });

  it('weights every lowercase Armenian letter, most of all ա', () => {
    const letters = letterWeights('hy', 0x561, 0x586);
    expect(letters).toHaveLength(38);
    const top = [...letterWeights('hy', 0x531, 0x58a)].sort((a, b) => b.weight - a.weight)[0];
    expect(top?.codePoint).toBe(0x561);
  });

  it.each(['ka', 'hy'] as const)('%s also counts the space and ASCII digits', (language) => {
    const points = new Set(languageWeights(language).map(({ codePoint }) => codePoint));
    expect(points.has(0x20)).toBe(true);
    expect(points.has(0x31)).toBe(true);
  });

  it.each(['ka', 'hy'] as const)('%s returns fresh copies', (language) => {
    const first = languageWeights(language);
    const original = first[0]?.weight;
    if (first[0]) first[0].weight = -1;
    expect(languageWeights(language)[0]?.weight).toBe(original);
  });
});
