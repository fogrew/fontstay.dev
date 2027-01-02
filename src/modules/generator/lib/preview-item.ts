import type { FontMetrics } from '@/modules/font-metrics';
import type { Category } from '@/modules/os-fonts';
import type { Overrides } from './css';

export interface PreviewItem {
  id: number;
  name: string;
  family: string;
  bytes: ArrayBuffer;
  codePoints: Uint32Array;
  metrics: FontMetrics;
  fallback: { family: string; localNames: readonly string[]; category: Category };
  adjustment: Overrides;
  scripts?: readonly { unicodeRange: string; adjustment: Overrides }[] | undefined;
  unicodeRange?: string | undefined;
  webRange?: string | undefined;
  fontWeight?: number | undefined;
  fontWeightMax?: number | undefined;
  fontStyle?: 'italic' | undefined;
}

export function previewWeightOf(item: Pick<PreviewItem, 'fontWeight' | 'fontWeightMax'>): string {
  const weight = item.fontWeight ?? 400;
  return item.fontWeightMax === undefined ? String(weight) : `${weight} ${item.fontWeightMax}`;
}
