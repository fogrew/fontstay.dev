import { compactRanges, formatUnicodeRange } from './unicode-range';

export interface FaceCoverage {
  family: string;
  weight: number;
  italic: boolean;
  codePoints: Iterable<number>;
}

const MAX_RANGE_LENGTH = 100_000;

/** The `unicode-range` of each face that shares family, weight and style with a face of other coverage. */
export function splitRanges(faces: readonly FaceCoverage[]): (string | undefined)[] {
  const keyed = faces.map((face) => ({
    key: JSON.stringify([face.family.toLowerCase(), face.weight, face.italic]),
    range: formatUnicodeRange(compactRanges(face.codePoints)),
  }));
  const coverages = new Map<string, Set<string>>();
  for (const { key, range } of keyed) {
    if (range) coverages.set(key, (coverages.get(key) ?? new Set()).add(range));
  }
  return keyed.map(({ key, range }) =>
    range && range.length <= MAX_RANGE_LENGTH && (coverages.get(key)?.size ?? 0) > 1
      ? range
      : undefined,
  );
}
