import frequencies from './frequencies.json';
import type { GlyphWeight } from './model';

type CjkLanguage = 'ja' | 'zh';
export type WeightsLanguage = keyof typeof frequencies | CjkLanguage;

let cjk: Record<CjkLanguage, GlyphWeight[]> | undefined;
let cjkLoading: Promise<void> | undefined;

export function loadCjkWeights(): Promise<void> {
  cjkLoading ??= import('./frequencies-cjk.json').then(
    (module) => {
      cjk = module.default as Record<CjkLanguage, GlyphWeight[]>;
    },
    (failure: unknown) => {
      cjkLoading = undefined;
      throw failure;
    },
  );
  return cjkLoading;
}

export const cjkWeightsLoaded = (): boolean => cjk !== undefined;

export function languageWeights(language: WeightsLanguage): GlyphWeight[] {
  const table = language === 'ja' || language === 'zh' ? cjk?.[language] : frequencies[language];
  if (!table) throw new Error('The Japanese and Chinese letter profiles are not loaded');
  return table.map((entry) => ({ ...entry }));
}
