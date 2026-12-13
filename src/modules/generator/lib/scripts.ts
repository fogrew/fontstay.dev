import {
  compactRanges,
  type FitAdjustment,
  FitError,
  type FitFont,
  fitFont,
  formatUnicodeRange,
  type GlyphWeight,
  languageWeights,
  type WeightsLanguage,
} from '@/modules/fallback-fit';
import type { FontMetrics } from '@/modules/font-metrics';
import type { Language } from './per-os';

export const SCRIPT_IDS = [
  'latin',
  'cyrillic',
  'greek',
  'arabic',
  'thai',
  'georgian',
  'armenian',
] as const;
export type ScriptId = (typeof SCRIPT_IDS)[number];

type Span = readonly [number, number];

const SPANS: Record<ScriptId, readonly Span[]> = {
  latin: [
    [0x41, 0x5a],
    [0x61, 0x7a],
    [0xc0, 0x24f],
    [0x1e00, 0x1eff],
  ],
  cyrillic: [
    [0x400, 0x52f],
    [0x1c80, 0x1c8f],
    [0x2de0, 0x2dff],
    [0xa640, 0xa69f],
  ],
  greek: [
    [0x370, 0x3ff],
    [0x1f00, 0x1fff],
  ],
  arabic: [
    [0x600, 0x6ff],
    [0x750, 0x77f],
  ],
  thai: [[0xe00, 0xe7f]],
  georgian: [
    [0x10a0, 0x10ff],
    [0x1c90, 0x1cbf],
    [0x2d00, 0x2d2f],
  ],
  armenian: [[0x530, 0x58f]],
};

const rangeOf = (spans: readonly Span[]) =>
  formatUnicodeRange(spans.map(([from, to]): [number, number] => [from, to]));

const MIN_LETTERS = 20;
const SCRIPT_TOLERANCE = 0.01;

const inScript = (codePoint: number, script: ScriptId) =>
  SPANS[script].some(([from, to]) => codePoint >= from && codePoint <= to);

const detected = new WeakMap<object, ScriptId[]>();

export function detectScripts(codePoints: ArrayLike<number>): ScriptId[] {
  const cached = detected.get(codePoints);
  if (cached) return cached;
  const counts = Object.fromEntries(SCRIPT_IDS.map((id) => [id, 0])) as Record<ScriptId, number>;
  for (let index = 0; index < codePoints.length; index++) {
    const codePoint = codePoints[index] as number;
    for (const script of SCRIPT_IDS) {
      if (inScript(codePoint, script) && /\p{L}/u.test(String.fromCodePoint(codePoint))) {
        counts[script]++;
      }
    }
  }
  const result = SCRIPT_IDS.filter((script) => counts[script] >= MIN_LETTERS);
  detected.set(codePoints, result);
  return result;
}

const PRIMARY: Record<Language, ScriptId | 'cjk'> = {
  en: 'latin',
  vi: 'latin',
  ru: 'cyrillic',
  el: 'greek',
  ar: 'arabic',
  th: 'thai',
  ka: 'georgian',
  hy: 'armenian',
  ja: 'cjk',
  zh: 'cjk',
  'zh-Hant': 'cjk',
};

const WEIGHTS: Record<ScriptId, WeightsLanguage> = {
  latin: 'en',
  cyrillic: 'ru',
  greek: 'el',
  arabic: 'ar',
  thai: 'th',
  georgian: 'ka',
  armenian: 'hy',
};

export const primaryScript = (language: Language): ScriptId | 'cjk' => PRIMARY[language];

export function scriptWeights(script: ScriptId): GlyphWeight[] {
  return languageWeights(WEIGHTS[script]).filter(
    ({ codePoint }) =>
      /\p{L}/u.test(String.fromCodePoint(codePoint)) && inScript(codePoint, script),
  );
}

const fits = new WeakMap<object, WeakMap<object, Map<ScriptId, FitAdjustment | null>>>();

function scriptFit(
  web: FontMetrics,
  fallback: FitFont | null,
  script: ScriptId,
): FitAdjustment | null {
  if (!fallback) return null;
  const byFallback = fits.get(web) ?? new WeakMap();
  fits.set(web, byFallback);
  const byScript = byFallback.get(fallback) ?? new Map();
  byFallback.set(fallback, byScript);
  if (byScript.has(script)) return byScript.get(script) ?? null;
  let result: FitAdjustment | null = null;
  try {
    result = fitFont(web, fallback, scriptWeights(script));
  } catch (failure) {
    if (!(failure instanceof FitError)) throw failure;
  }
  byScript.set(script, result);
  return result;
}

export interface Applied {
  sizeAdjust: number;
  ascentOverride: number;
  descentOverride: number;
  lineGapOverride: number;
}

const SHAPED_LANGUAGE: Partial<Record<ScriptId, Language>> = { arabic: 'ar' };

export type ShapedRatios = Partial<Record<ScriptId, number>>;

export function shapedScripts(codePoints: ArrayLike<number>, language: Language): ScriptId[] {
  return detectScripts(codePoints).filter(
    (script) => SHAPED_LANGUAGE[script] && primaryScript(language) !== script,
  );
}

export const shapedLanguage = (script: ScriptId): Language | undefined => SHAPED_LANGUAGE[script];

function shapeCorrection(
  script: ScriptId,
  fallback: FitFont,
  webShaped: ShapedRatios | undefined,
): number {
  const used = SHAPED_LANGUAGE[script];
  const web = webShaped?.[script];
  const own = used ? fallback.ratios?.[used] : undefined;
  return web && own && web > 0 && own > 0 ? web / own : 1;
}

export interface ScriptOverride {
  script: ScriptId;
  unicodeRange: string;
  adjustment: Applied;
}

export function scriptFaces(
  web: FontMetrics,
  fallback: FitFont | null,
  language: Language,
  fitted: FitAdjustment,
  applied: Applied,
  coveredOnly = false,
  webShaped?: ShapedRatios,
): ScriptOverride[] {
  const primary = primaryScript(language);
  const scale = applied.sizeAdjust / fitted.sizeAdjust;
  const faces: ScriptOverride[] = [];
  for (const script of detectScripts(web.codePoints)) {
    if (script === primary) continue;
    const fit = scriptFit(web, fallback, script);
    if (!fit || !fallback) continue;
    const shaped = fit.sizeAdjust * shapeCorrection(script, fallback, webShaped);
    if (Math.abs(shaped / fitted.sizeAdjust - 1) < SCRIPT_TOLERANCE) continue;
    const sizeAdjust = shaped * scale;
    const ratio = applied.sizeAdjust / sizeAdjust;
    const own = coveredOnly
      ? compactRanges([...web.codePoints].filter((codePoint) => inScript(codePoint, script)))
      : undefined;
    faces.push({
      script,
      unicodeRange: own ? formatUnicodeRange(own) : rangeOf(SPANS[script]),
      adjustment: {
        sizeAdjust,
        ascentOverride: applied.ascentOverride * ratio,
        descentOverride: applied.descentOverride * ratio,
        lineGapOverride: applied.lineGapOverride * ratio,
      },
    });
  }
  return faces;
}
