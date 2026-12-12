import frequencies from './frequencies.json';
import type { GlyphWeight } from './model';

type CjkLanguage = 'ja' | 'zh' | 'zh-Hant';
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

const isCjkLanguage = (language: WeightsLanguage): language is CjkLanguage =>
  language === 'ja' || language === 'zh' || language === 'zh-Hant';

export function languageWeights(language: WeightsLanguage): GlyphWeight[] {
  const table = isCjkLanguage(language) ? cjk?.[language] : frequencies[language];
  if (!table) throw new Error('The Japanese and Chinese letter profiles are not loaded');
  return table.map((entry) => ({ ...entry }));
}
