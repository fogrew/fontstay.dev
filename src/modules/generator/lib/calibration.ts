import type { FontMetrics } from '@/modules/font-metrics';
import { type PredictFont, type SampleLanguage, samples, textWidth } from '@/modules/layout-shift';
import type { Candidate, Language } from './per-os';
import { type ShapedRatios, shapedLanguage, shapedScripts } from './scripts';
import { type ShapeOptions, shapedWidthEm } from './shaping';

const PROBE_PX = 100;
const RATIO_BOUNDS = [0.9, 1.1] as const;
// joined Arabic letters are far narrower than the isolated advances
const ARABIC_BOUNDS = [0.5, 1.5] as const;

export function corpusOf(language: SampleLanguage): string {
  const sample = samples[language];
  return [sample.intro, ...sample.paragraphs, ...sample.items, sample.quote].join(' ');
}

function clamp(ratio: number, language: SampleLanguage) {
  const [min, max] = language === 'ar' ? ARABIC_BOUNDS : RATIO_BOUNDS;
  return Math.min(max, Math.max(min, ratio));
}

function modelFont(metrics: {
  unitsPerEm: number;
  codePoints: ArrayLike<number>;
  advances: ArrayLike<number>;
}): PredictFont {
  return {
    unitsPerEm: metrics.unitsPerEm,
    codePoints: metrics.codePoints,
    advances: metrics.advances,
    scale: 1,
    ascent: 0,
    descent: 0,
    lineGap: 0,
    letterEm: 0,
    wordEm: 0,
  };
}

export async function shapedRatio(
  bytes: ArrayBuffer | Uint8Array,
  metrics: Pick<FontMetrics, 'unitsPerEm' | 'codePoints' | 'advances'>,
  language: SampleLanguage,
  options: ShapeOptions = {},
): Promise<number> {
  const covered = new Set<number>(Array.from(metrics.codePoints));
  const drawn = (char: string) => covered.has(char.codePointAt(0) ?? -1);
  const words = corpusOf(language)
    .split(/\s+/)
    .map((word) => [...word])
    .filter((word) => word.some(drawn));
  const space = drawn(' ');
  const own = words.map((word) => word.filter(drawn).join('')).join(space ? ' ' : '');
  const model = textWidth(modelFont(metrics), own, PROBE_PX);
  if (model <= 0) return 1;
  // a subset file is compared on its own characters only; the non-joiner stands in for the rest
  const text = words
    .map((word) => word.map((char) => (drawn(char) ? char : '\u200c')).join(''))
    .join(space ? ' ' : '\u200c');
  const shaped = await shapedWidthEm(bytes, text, options);
  if (!(shaped > 0)) throw new Error('Shaping produced no width');
  return clamp(shaped * (PROBE_PX / model), language);
}

export async function measureWebRatio(
  bytes: ArrayBuffer | Uint8Array,
  metrics: FontMetrics,
  language: SampleLanguage,
): Promise<{ ratio: number; failed: boolean }> {
  try {
    return { ratio: await shapedRatio(bytes, metrics, language), failed: false };
  } catch {
    return { ratio: 1, failed: true };
  }
}

export async function webRatio(
  bytes: ArrayBuffer | Uint8Array,
  metrics: FontMetrics,
  language: SampleLanguage,
): Promise<number> {
  return (await measureWebRatio(bytes, metrics, language)).ratio;
}

export function fallbackRatio(candidate: Candidate, language: SampleLanguage): number | null {
  return candidate.fit?.ratios?.[language] ?? null;
}

export async function measureShapedScripts(
  bytes: ArrayBuffer | Uint8Array,
  metrics: FontMetrics,
  language: Language,
): Promise<ShapedRatios> {
  const found: ShapedRatios = {};
  for (const script of shapedScripts(metrics.codePoints, language)) {
    const used = shapedLanguage(script);
    if (!used) continue;
    const { ratio, failed } = await measureWebRatio(bytes, metrics, used);
    if (!failed) found[script] = ratio;
  }
  return found;
}
