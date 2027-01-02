import {
  type FitAdjustment,
  FitError,
  type FitFont,
  fitFont,
  fitFromAverages,
  languageWeights,
  resolveStack,
  type StackResolution,
  systemFonts,
} from '@/modules/fallback-fit';
import { type FontMetrics, weightRangeOf } from '@/modules/font-metrics';
import {
  type Block,
  DEFAULT_VIEWPORTS,
  type PredictModel,
  predictViewport,
  type SampleLanguage,
  sampleBlocks,
  widthMismatch,
} from '@/modules/layout-shift';
import {
  type Category,
  type OsFont,
  type OsId,
  osAvailability,
  osFontMetrics,
  osFontsDataset,
  type StyleVariant,
} from '@/modules/os-fonts';
import { articleBlocks, BUILT_IN } from './articles';
import { coversLatin } from './compute';
import { fallbackPredictFont, webPredictFont } from './predict-input';
import { SHARE_VERSION, type ShareState } from './share';

export type Language = SampleLanguage;
export type FontStyleKey = 'regular' | StyleVariant;

export function styleKeyOf(style: { weight: number; italic: boolean }): FontStyleKey {
  const bold = style.weight >= 600;
  if (bold && style.italic) return 'bold-italic';
  if (bold) return 'bold';
  return style.italic ? 'italic' : 'regular';
}

export function styleWeight(style: FontStyleKey, weight: number): number {
  const value = Math.min(1000, Math.max(1, Math.round(weight)));
  if (style === 'bold' || style === 'bold-italic') return Math.max(value, 600);
  return Math.min(value, 500);
}

export function exportWeights(
  style: FontStyleKey,
  metrics: Pick<FontMetrics, 'details' | 'style'>,
): { weight: number; weightMax?: number } {
  const range = weightRangeOf(metrics);
  return range
    ? { weight: range.min, weightMax: range.max }
    : { weight: styleWeight(style, metrics.style.weight) };
}

export function faceWeights(
  style: FontStyleKey,
  metrics: Pick<FontMetrics, 'details' | 'style'>,
): { fontWeight?: number; fontWeightMax?: number } {
  const range = weightRangeOf(metrics);
  if (range) return { fontWeight: range.min, fontWeightMax: range.max };
  const weight = faceWeight(style, metrics.style.weight);
  return weight === undefined ? {} : { fontWeight: weight };
}

export function faceWeight(style: FontStyleKey, weight: number): number | undefined {
  const value = styleWeight(style, weight);
  return value === 400 ? undefined : value;
}

interface FaceInfo {
  localNames: readonly string[];
  fit: FitFont | null;
  native: Vertical;
}

interface PoolFont {
  id: string;
  family: string;
  localNames: readonly string[];
  category: Category;
  script?: readonly Language[];
  drawsOn?: Partial<Record<string, readonly string[]>>;
  fit: FitFont | null;
  latinWidthEm: number | null;
  native: Vertical;
  dataset: OsFont;
  cjk: boolean;
  styles: Partial<Record<StyleVariant, FaceInfo>>;
}

export interface Vertical {
  ascent: number;
  descent: number;
  lineGap: number;
}

function nativeOf(metrics: {
  unitsPerEm: number;
  hhea: { ascent: number; descent: number; lineGap: number };
  typo: { ascent: number; descent: number; lineGap: number; useTypoMetrics: boolean } | null;
}): Vertical {
  const used = metrics.typo?.useTypoMetrics ? metrics.typo : metrics.hhea;
  return {
    ascent: used.ascent / metrics.unitsPerEm,
    descent: Math.abs(used.descent) / metrics.unitsPerEm,
    lineGap: Math.max(0, used.lineGap) / metrics.unitsPerEm,
  };
}

export interface Candidate {
  id: string;
  family: string;
  localNames: readonly string[];
  category: Category;
  adjustment: FitAdjustment;
  coverage: number;
  latinOnly: boolean;
  language: Language;
  fit: FitFont | null;
  native: Vertical;
  style: FontStyleKey;
  cost: number;
  shift: number | null;
}

export interface Ranking {
  candidates: Candidate[];
  coverage: number;
  web: { ascent: number; descent: number; lineGap: number };
}

let pool: PoolFont[] | undefined;
let poolSource: unknown;

function fonts(): PoolFont[] {
  const source = osFontMetrics();
  if (pool && poolSource === source) return pool;
  poolSource = source;
  const result: PoolFont[] = [];
  const measured = new Set<string>();
  for (const metrics of source) {
    const dataset = osFontsDataset.fonts.find((font) => font.id === metrics.id);
    if (!dataset) continue;
    measured.add(metrics.id);
    result.push({
      id: metrics.id,
      family: dataset.family,
      localNames: metrics.localNames.length > 0 ? metrics.localNames : [dataset.family],
      category: dataset.category,
      ...(metrics.script
        ? { script: typeof metrics.script === 'string' ? [metrics.script] : metrics.script }
        : {}),
      ...(metrics.drawsOn ? { drawsOn: metrics.drawsOn } : {}),
      fit: metrics,
      latinWidthEm: null,
      native: nativeOf(metrics),
      dataset,
      cjk: metrics.cjk === true,
      get styles() {
        return Object.fromEntries(
          Object.entries(metrics.variants).map(([style, face]) => [
            style,
            {
              localNames: face.localNames.length > 0 ? face.localNames : [dataset.family],
              fit: face,
              native: nativeOf(face),
            },
          ]),
        );
      },
    });
  }
  for (const system of systemFonts) {
    const dataset = osFontsDataset.fonts.find((font) => font.family === system.family);
    if (!dataset || measured.has(dataset.id)) continue;
    result.push({
      id: dataset.id,
      family: dataset.family,
      localNames: system.localNames,
      category: dataset.category,
      fit: null,
      latinWidthEm: system.latinWidthEm,
      native: nativeOf(system.metrics),
      dataset,
      cjk: false,
      styles: {},
    });
  }
  pool = result;
  return result;
}

function preinstalledOn(font: OsFont, os: OsId): boolean {
  return osAvailability(font, os, osFontsDataset).level === 'preinstalled';
}

export function catalogFontState(id: string): ShareState | null {
  const font = fonts().find((item) => item.id === id);
  if (!font?.fit) return null;
  const systems = systemsWithFonts().filter((os) => preinstalledOn(font.dataset, os));
  const os = systems[0];
  if (!os) return null;
  return {
    v: SHARE_VERSION,
    kind: font.category,
    picks: Object.fromEntries(systems.map((os) => [os, [id]])),
    os,
    panel: 'inputs',
  };
}

function presentOn(font: OsFont, os: OsId): boolean {
  return font.availability.some((entry) => entry.os === os && entry.status === 'preinstalled');
}

export function systemsWithFonts(): OsId[] {
  return (['windows', 'macos', 'ios', 'android', 'linux', 'chromeos'] as const).filter((os) =>
    fonts().some((font) => preinstalledOn(font.dataset, os)),
  );
}

const WIDTH_WEIGHT = 0.05;
const SIZE_WEIGHT = 0.05;

const documents = new Map<Language, Block[][]>();

function documentsFor(language: Language, imported?: readonly Block[]): Block[][] {
  if (imported && imported.length > 0) return [[...imported]];
  const cached = documents.get(language);
  if (cached) return cached;
  const article = language === 'en' || language === 'ru' ? BUILT_IN[language] : undefined;
  const list = [sampleBlocks(language), ...(article ? [articleBlocks(article)] : [])];
  documents.set(language, list);
  return list;
}

function predictCandidate(
  candidate: Candidate,
  model: PredictModel,
  imported?: readonly Block[],
): { cost: number; shift: number | null } {
  const font = fallbackPredictFont(candidate, candidate.adjustment, { letter: 0, word: 0 });
  if (!font) return { cost: 1, shift: null };
  const scores = documentsFor(model.language, imported).flatMap((blocks) =>
    DEFAULT_VIEWPORTS.map((viewport) => predictViewport(model.web, font, blocks, viewport).score),
  );
  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const worst = Math.max(...scores);
  return {
    cost:
      worst +
      mean +
      WIDTH_WEIGHT * widthMismatch(model, font) +
      SIZE_WEIGHT * Math.abs(Math.log(candidate.adjustment.sizeAdjust)),
    shift: worst,
  };
}

const OWN_LETTERS: Record<Exclude<Language, 'en'>, RegExp> = {
  ru: /[\u0400-\u04ff]/u,
  el: /[\u0370-\u03ff]/u,
  ar: /[\u0621-\u064a]/u,
  th: /[\u0e01-\u0e4e]/u,
  vi: /[\u00c0-\u01b0\u1ea0-\u1ef9]/u,
  ka: /[\u10d0-\u10ff]/u,
  hy: /[\u0531-\u0556\u0561-\u0587]/u,
  ja: /[\u3040-\u30ff\u4e00-\u9fff]/u,
  zh: /[\u4e00-\u9fff]/u,
  'zh-Hant': /[\u4e00-\u9fff]/u,
};
const OWN_COVERAGE = 0.9;

function draws(font: FitFont, language: Language): boolean {
  if (language === 'en') return true;
  const covered = new Set(font.codePoints);
  let total = 0;
  let present = 0;
  for (const { codePoint, weight } of languageWeights(language)) {
    if (!OWN_LETTERS[language].test(String.fromCodePoint(codePoint))) continue;
    total += weight;
    if (covered.has(codePoint)) present += weight;
  }
  return present >= total * OWN_COVERAGE;
}

export function rankFor(
  web: FontMetrics,
  os: OsId,
  language: Language,
  style: FontStyleKey = 'regular',
  imported?: readonly Block[],
): Ranking {
  const basisOf = (used: Language) => {
    const weights = languageWeights(used);
    const own = fitFont(web, web, weights);
    const model = {
      web: webPredictFont(web, {
        web: {
          ascent: own.ascentOverride,
          descent: own.descentOverride,
          lineGap: own.lineGapOverride,
        },
      }),
      language: used,
    };
    return { language: used, weights, own, model };
  };
  const primary = basisOf(language);
  const { own } = primary;
  // a system font without the script is fitted on Latin, when the web font has it
  const hasLatin = language !== 'en' && coversLatin(web);
  let latin: ReturnType<typeof basisOf> | undefined;
  const latinBasis = () => {
    latin ??= basisOf('en');
    return latin;
  };
  const basisFor = (fallback: FitFont, base: PoolFont) => {
    const systems = base.drawsOn?.[language];
    if ((!systems || systems.includes(os)) && draws(fallback, language)) return primary;
    return hasLatin ? latinBasis() : undefined;
  };
  // Russian pages never offered width-only fallbacks
  const widthOnly = language === 'en' || (hasLatin && language !== 'ru');
  const candidates: Candidate[] = [];
  const cjkLanguage = language === 'ja' || language === 'zh' || language === 'zh-Hant';
  for (const base of fonts()) {
    if (!preinstalledOn(base.dataset, os)) continue;
    if (!cjkLanguage && base.cjk) continue;
    if (base.script && !base.script.includes(language)) continue;
    const variant = style === 'regular' ? undefined : base.styles[style];
    const font = variant ? { ...base, ...variant } : base;
    try {
      if (font.fit) {
        const basis = basisFor(font.fit, base);
        if (!basis) continue;
        const result = fitFont(web, font.fit, basis.weights);
        const candidate: Candidate = {
          id: font.id,
          family: font.family,
          localNames: font.localNames,
          category: font.category,
          adjustment: result,
          coverage: basis.own.coverage > 0 ? Math.min(1, result.coverage / basis.own.coverage) : 0,
          latinOnly: false,
          language: basis.language,
          fit: font.fit,
          native: font.native,
          style: variant ? style : 'regular',
          cost: 1,
          shift: null,
        };
        Object.assign(candidate, predictCandidate(candidate, basis.model, imported));
        candidates.push(candidate);
      } else if (font.latinWidthEm !== null && widthOnly) {
        const basis = language === 'en' ? primary : latinBasis();
        candidates.push({
          id: font.id,
          family: font.family,
          localNames: font.localNames,
          category: font.category,
          adjustment: fitFromAverages(web, basis.own.targetWidthEm, font.latinWidthEm),
          coverage: 1,
          latinOnly: true,
          language: 'en',
          fit: null,
          native: font.native,
          style: 'regular',
          cost: 1,
          shift: null,
        });
      }
    } catch (failure) {
      if (!(failure instanceof FitError)) throw failure;
    }
  }
  candidates.sort(
    (a, b) =>
      Number(b.language === language) - Number(a.language === language) ||
      Number(b.coverage >= 0.95) - Number(a.coverage >= 0.95) ||
      a.cost - b.cost ||
      Math.abs(Math.log(a.adjustment.sizeAdjust)) - Math.abs(Math.log(b.adjustment.sizeAdjust)),
  );
  return {
    candidates,
    coverage: own.coverage,
    web: {
      ascent: own.ascentOverride,
      descent: own.descentOverride,
      lineGap: own.lineGapOverride,
    },
  };
}

export interface SystemPick {
  os: OsId;
  share: number;
  faceId: string;
}

export interface Plan {
  order: string[];
  resolution: StackResolution;
}

export function rankKey(os: string, rank: number): string {
  return rank === 0 ? os : `${os}#${rank + 1}`;
}

export function planStack(picks: readonly SystemPick[], order?: readonly string[]): Plan {
  const ranked = [...picks].sort((a, b) => b.share - a.share);
  const defaults = [...new Set(ranked.map((pick) => pick.faceId))];
  const valid =
    order &&
    order.length === defaults.length &&
    defaults.every((id) => order.includes(id)) &&
    new Set(order).size === order.length;
  const finalOrder = valid ? [...order] : defaults;
  const byId = new Map(fonts().map((font) => [font.id, font]));

  const bySystem = new Map<OsId, string[]>();
  for (const pick of picks) bySystem.set(pick.os, [...(bySystem.get(pick.os) ?? []), pick.faceId]);

  const availability = new Map<string, string[]>(finalOrder.map((id) => [id, []]));
  const preferences: { platform: string; preferredFace: string }[] = [];
  for (const [os, list] of bySystem) {
    for (const [rank, faceId] of list.entries()) {
      const key = rankKey(os, rank);
      preferences.push({ platform: key, preferredFace: faceId });
      const earlier = new Set(list.slice(0, rank));
      for (const id of finalOrder) {
        const font = byId.get(id);
        if (font && presentOn(font.dataset, os) && !earlier.has(id))
          availability.get(id)?.push(key);
      }
    }
  }
  const faces = finalOrder.map((id) => ({ id, availableOn: availability.get(id) ?? [] }));
  return { order: finalOrder, resolution: resolveStack(faces, preferences) };
}

export function candidateById(id: string) {
  return fonts().find((font) => font.id === id);
}

const COST_TOLERANCE = 0.004;
const COST_RELATIVE = 0.5;

export function consolidate(
  lists: Partial<Record<OsId, readonly Candidate[]>>,
  shares: Partial<Record<OsId, number>>,
): Partial<Record<OsId, Candidate>> {
  const best = new Map<OsId, Candidate>();
  for (const [os, list] of Object.entries(lists) as [OsId, readonly Candidate[]][]) {
    const first = list[0];
    if (first) best.set(os, first);
  }
  const acceptable = (os: OsId, candidate: Candidate) => {
    const top = best.get(os);
    return (
      top !== undefined &&
      candidate.language === top.language &&
      candidate.coverage >= 0.95 &&
      candidate.cost <= top.cost + Math.max(COST_TOLERANCE, top.cost * COST_RELATIVE)
    );
  };
  const options = new Map<string, Candidate>();
  for (const list of Object.values(lists))
    for (const item of list ?? []) options.set(item.id, item);
  const result: Partial<Record<OsId, Candidate>> = {};
  let pending = [...best.keys()];
  while (pending.length > 0) {
    let choice: { candidate: Candidate; covers: OsId[]; share: number } | undefined;
    for (const candidate of options.values()) {
      const covers = pending.filter(
        (os) => lists[os]?.some((item) => item.id === candidate.id) && acceptable(os, candidate),
      );
      if (covers.length === 0) continue;
      const share = covers.reduce((sum, os) => sum + (shares[os] ?? 0), 0);
      if (
        !choice ||
        share > choice.share ||
        (share === choice.share && candidate.cost < choice.candidate.cost)
      ) {
        choice = { candidate, covers, share };
      }
    }
    if (!choice) break;
    for (const os of choice.covers) {
      const match = lists[os]?.find((item) => item.id === choice?.candidate.id);
      if (match) result[os] = match;
    }
    pending = pending.filter((os) => !choice?.covers.includes(os));
  }
  for (const [os, candidate] of best) result[os] ??= candidate;
  return result;
}
