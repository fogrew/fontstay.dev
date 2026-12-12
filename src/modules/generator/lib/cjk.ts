import { loadCjkWeights } from '@/modules/fallback-fit';
import { loadCjkMetrics } from '@/modules/os-fonts';

export const isCjkLocale = (locale: string): locale is 'ja' | 'zh' =>
  locale === 'ja' || locale === 'zh';

let ready = false;

export const cjkLoaded = (): boolean => ready;

export async function loadCjkData(): Promise<void> {
  await Promise.all([loadCjkWeights(), loadCjkMetrics()]);
  ready = true;
}
