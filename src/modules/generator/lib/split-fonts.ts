import { compactRanges, formatUnicodeRange, splitRanges } from '@/modules/fallback-fit';
import type { FontMetrics } from '@/modules/font-metrics';
import { cjkOnlyPoints } from './compute';

export const targetFamilyOf = (metrics: Pick<FontMetrics, 'names'>) =>
  metrics.names.family?.trim().slice(0, 200) || 'Custom font';

const faceKey = (metrics: Pick<FontMetrics, 'names' | 'style'>) =>
  JSON.stringify([
    targetFamilyOf(metrics).toLowerCase(),
    metrics.style.weight,
    metrics.style.italic,
  ]);

export const sameFace = (
  a: Pick<FontMetrics, 'names' | 'style'>,
  b: Pick<FontMetrics, 'names' | 'style'>,
): boolean => faceKey(a) === faceKey(b);

const webRanges = new WeakMap<object, string | undefined>();

// the characters a file of a split family draws in the preview; a CJK file leaves the spaces and marks to its Latin file
export function webRangeOf(metrics: Pick<FontMetrics, 'codePoints'>): string | undefined {
  if (webRanges.has(metrics)) return webRanges.get(metrics);
  const ranges = compactRanges(cjkOnlyPoints(metrics) ?? metrics.codePoints);
  const range = ranges.length > 0 ? formatUnicodeRange(ranges) : undefined;
  webRanges.set(metrics, range);
  return range;
}

export function splitFontRanges(
  fonts: readonly Pick<FontMetrics, 'names' | 'style' | 'codePoints'>[],
): (string | undefined)[] {
  return splitRanges(
    fonts.map((metrics) => ({
      family: targetFamilyOf(metrics),
      weight: metrics.style.weight,
      italic: metrics.style.italic,
      codePoints: metrics.codePoints,
    })),
  );
}

export function groupCodePoints(
  fonts: readonly Pick<FontMetrics, 'names' | 'style' | 'codePoints'>[],
): Set<number>[] {
  const groups = new Map<string, Set<number>>();
  const keys = fonts.map(faceKey);
  for (const [index, metrics] of fonts.entries()) {
    const key = keys[index] ?? '';
    const group = groups.get(key) ?? new Set<number>();
    for (const point of metrics.codePoints) group.add(point);
    groups.set(key, group);
  }
  return keys.map((key) => groups.get(key) ?? new Set<number>());
}
