import { describe, expect, it } from 'vitest';
import { HANS_ONLY_SPANS, HANT_ONLY_SPANS } from '../../src/modules/generator/lib/zh-variants';
import { zhVariantSets } from './zh-variants.ts';

const expand = (spans: readonly (readonly [number, number])[]) =>
  spans.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, index) => from + index));

describe('Chinese variant characters', () => {
  it('match the GB 2312-only and Big5-only sets decoded from the legacy encodings', () => {
    const { hans, hant } = zhVariantSets();
    expect(expand(HANS_ONLY_SPANS)).toEqual(hans);
    expect(expand(HANT_ONLY_SPANS)).toEqual(hant);
  });

  it('separate the variants', () => {
    const has = (spans: readonly (readonly [number, number])[], cp: number) =>
      spans.some(([from, to]) => cp >= from && cp <= to);
    expect(has(HANS_ONLY_SPANS, 0x5b66)).toBe(true);
    expect(has(HANT_ONLY_SPANS, 0x5b78)).toBe(true);
    expect(has(HANS_ONLY_SPANS, 0x4eba) || has(HANT_ONLY_SPANS, 0x4eba)).toBe(false);
  });
});
