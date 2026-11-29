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
