export function countCovered(range: string | undefined, points: readonly number[]): number {
  if (!range) return points.length;
  const spans = range.split(',').flatMap((part): [number, number][] => {
    const match = /^u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?$/i.exec(part.trim());
    if (!match) return [];
    const first = match[1] ?? '';
    const wild = first.includes('?');
    const low = Number.parseInt(first.replace(/\?/g, '0'), 16);
    const high = wild
      ? Number.parseInt(first.replace(/\?/g, 'f'), 16)
      : match[2]
        ? Number.parseInt(match[2], 16)
        : low;
    return [[low, high]];
  });
  return points.filter((point) => spans.some(([low, high]) => point >= low && point <= high))
    .length;
}

const ASCII = Array.from({ length: 95 }, (_, index) => 0x20 + index);

// how much of ASCII a rule for A or a covers, zero for other rules
export const latinCoverage = (range: string | undefined): number =>
  countCovered(range, [0x41, 0x61]) > 0 ? countCovered(range, ASCII) : 0;

// more rules for one face than any split by named subsets has
const MANY_RULES = 16;

export function hasSlices(
  rules: readonly { family: string; weight: string; style: string; unicodeRange?: string }[],
): boolean {
  const counts = new Map<string, number>();
  return rules.some(({ family, weight, style, unicodeRange }) => {
    if (!unicodeRange) return false;
    const key = `${family}|${weight}|${style}`;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count > MANY_RULES;
  });
}
