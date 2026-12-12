import data from './zh-variants.json';

export type Span = readonly [number, number];

function decodeRanges(encoded: readonly number[]): Span[] {
  const ranges: Span[] = [];
  let prevEnd = 0;
  for (let index = 0; index < encoded.length; index += 2) {
    const start = prevEnd + (encoded[index] as number);
    const end = start + (encoded[index + 1] as number);
    ranges.push([start, end]);
    prevEnd = end;
  }
  return ranges;
}

export const HANS_ONLY_SPANS = decodeRanges(data.hans);
export const HANT_ONLY_SPANS = decodeRanges(data.hant);
