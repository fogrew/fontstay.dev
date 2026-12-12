import { splitRanges } from '@/modules/fallback-fit';
import type { FontMetrics } from '@/modules/font-metrics';

export const targetFamilyOf = (metrics: Pick<FontMetrics, 'names'>) =>
  metrics.names.family?.trim().slice(0, 200) || 'Custom font';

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
  const keys = fonts.map((metrics) =>
    JSON.stringify([
      targetFamilyOf(metrics).toLowerCase(),
      metrics.style.weight,
      metrics.style.italic,
    ]),
  );
  for (const [index, metrics] of fonts.entries()) {
    const key = keys[index] ?? '';
    const group = groups.get(key) ?? new Set<number>();
    for (const point of metrics.codePoints) group.add(point);
    groups.set(key, group);
  }
  return keys.map((key) => groups.get(key) ?? new Set<number>());
}
