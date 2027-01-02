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
  const keys = faces.map((face) =>
    JSON.stringify([face.family.toLowerCase(), face.weight, face.italic]),
  );
  const members = new Map<string, number>();
  for (const key of keys) members.set(key, (members.get(key) ?? 0) + 1);
  const ranges = faces.map((face, index) =>
    (members.get(keys[index] ?? '') ?? 0) > 1
      ? formatUnicodeRange(compactRanges(face.codePoints))
      : '',
  );
  const coverages = new Map<string, Set<string>>();
  for (const [index, key] of keys.entries()) {
    const range = ranges[index];
    if (range) coverages.set(key, (coverages.get(key) ?? new Set()).add(range));
  }
  return ranges.map((range, index) =>
    range && range.length <= MAX_RANGE_LENGTH && (coverages.get(keys[index] ?? '')?.size ?? 0) > 1
      ? range
      : undefined,
  );
}
