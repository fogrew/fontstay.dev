import frequencies from './frequencies.json';
import type { GlyphWeight } from './model';

export type WeightsLanguage = keyof typeof frequencies;

export function languageWeights(language: WeightsLanguage): GlyphWeight[] {
  return frequencies[language].map((entry) => ({ ...entry }));
}
