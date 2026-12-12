import { loadCjkWeights } from '@/modules/fallback-fit';
import { loadCjkMetrics } from '@/modules/os-fonts';

export const isCjkLocale = (locale: string): locale is 'ja' | 'zh' | 'zh-Hant' =>
  locale === 'ja' || locale === 'zh' || locale === 'zh-Hant';

let ready = false;

export const cjkLoaded = (): boolean => ready;

export async function loadCjkData(): Promise<void> {
  await Promise.all([loadCjkWeights(), loadCjkMetrics()]);
  ready = true;
}
