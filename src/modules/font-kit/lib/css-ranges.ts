export const MAX_RANGE_RULES = 2000;

const hex = (value: number) => value.toString(16).toUpperCase();

export function cssRanges(points: readonly number[]): string {
  let runs: [number, number][] = [];
  for (let i = 0; i < points.length; ) {
    let end = i;
    while (points[end + 1] === (points[end] ?? 0) + 1) end++;
    runs.push([points[i] ?? 0, points[end] ?? 0]);
    i = end + 1;
  }
  if (runs.length > MAX_RANGE_RULES) {
    const gaps = runs
      .slice(1)
      .map((run, index) => ({ index: index + 1, size: run[0] - (runs[index]?.[1] ?? 0) }))
      .sort((a, b) => b.size - a.size || a.index - b.index)
      .slice(0, MAX_RANGE_RULES - 1)
      .map((gap) => gap.index)
      .sort((a, b) => a - b);
    const merged: [number, number][] = [];
    let start = 0;
    for (const split of [...gaps, runs.length]) {
      merged.push([runs[start]?.[0] ?? 0, runs[split - 1]?.[1] ?? 0]);
      start = split;
    }
    runs = merged;
  }
  return runs
    .map(([first, last]) => (first === last ? `U+${hex(first)}` : `U+${hex(first)}-${hex(last)}`))
    .join(', ');
}
