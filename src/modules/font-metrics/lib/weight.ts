import type { FontMetrics } from './model';

const clampWeight = (value: number) => Math.min(1000, Math.max(1, Math.round(value)));

export function weightRangeOf(
  metrics: Pick<FontMetrics, 'details'>,
): { min: number; max: number } | undefined {
  const axis = metrics.details.axes.find((candidate) => candidate.tag === 'wght');
  if (!axis) return undefined;
  const min = clampWeight(axis.min);
  const max = clampWeight(axis.max);
  return min < max ? { min, max } : undefined;
}

export function cssWeightOf(metrics: Pick<FontMetrics, 'details' | 'style'>): string {
  const range = weightRangeOf(metrics);
  return range ? `${range.min} ${range.max}` : String(clampWeight(metrics.style.weight));
}
