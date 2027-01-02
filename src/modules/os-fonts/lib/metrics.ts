import raw from '../data/metrics.json';

export type FitScript = 'ar' | 'th' | 'ka' | 'hy';

export interface MetricsSource {
  kind: 'local' | 'download';
  file: string;
  sha256: string;
  url?: string;
  license?: string;
}

export type StyleVariant = 'bold' | 'italic' | 'bold-italic';

export interface FaceMetrics {
  localNames: string[];
  unitsPerEm: number;
  hhea: { ascent: number; descent: number; lineGap: number };
  typo: { ascent: number; descent: number; lineGap: number; useTypoMetrics: boolean } | null;
  win: { ascent: number; descent: number } | null;
  codePoints: Uint32Array;
  advances: Float64Array;
  ratios?: Record<string, number> | undefined;
  source: MetricsSource;
}

export interface OsFontMetrics extends FaceMetrics {
  id: string;
  cjk?: true;
  family: string;
  script?: FitScript | readonly FitScript[];
  drawsOn?: Partial<Record<FitScript, readonly string[]>>;
  isVariable: boolean;
  variants: Partial<Record<StyleVariant, FaceMetrics>>;
}

interface RawFace {
  source: MetricsSource;
  localNames: string[];
  unitsPerEm: number;
  hhea: FaceMetrics['hhea'];
  typo: FaceMetrics['typo'];
  win: FaceMetrics['win'];
  codePoints: number[];
  advances: number[];
  ratios?: Record<string, number>;
}

interface RawMetrics extends RawFace {
  id: string;
  family: string;
  script?: FitScript | readonly FitScript[];
  drawsOn?: Partial<Record<FitScript, readonly string[]>>;
  isVariable: boolean;
  variants?: Partial<Record<StyleVariant, RawFace>>;
}

function decodeFace(id: string, entry: RawFace): FaceMetrics {
  const points: number[] = [];
  for (let index = 0; index + 1 < entry.codePoints.length; index += 2) {
    const start = entry.codePoints[index] ?? 0;
    const length = entry.codePoints[index + 1] ?? 0;
    for (let offset = 0; offset < length; offset++) points.push(start + offset);
  }
  if (points.length !== entry.advances.length) {
    throw new Error(`Metrics for ${id}: code points and advances differ in length`);
  }
  return {
    localNames: entry.localNames,
    unitsPerEm: entry.unitsPerEm,
    hhea: entry.hhea,
    typo: entry.typo,
    win: entry.win,
    codePoints: Uint32Array.from(points),
    advances: Float64Array.from(entry.advances),
    ratios: entry.ratios,
    source: entry.source,
  };
}

export function decodeMetrics(entry: RawMetrics): OsFontMetrics {
  const variants: OsFontMetrics['variants'] = {};
  for (const [style, face] of Object.entries(entry.variants ?? {}) as [StyleVariant, RawFace][]) {
    variants[style] = decodeFace(`${entry.id} ${style}`, face);
  }
  return {
    ...decodeFace(entry.id, entry),
    id: entry.id,
    family: entry.family,
    ...(entry.script ? { script: entry.script } : {}),
    ...(entry.drawsOn ? { drawsOn: entry.drawsOn } : {}),
    isVariable: entry.isVariable,
    variants,
  };
}

let decoded: OsFontMetrics[] | undefined;

export function osFontMetrics(): readonly OsFontMetrics[] {
  decoded ??= (raw as { fonts: RawMetrics[] }).fonts.map(decodeMetrics);
  return decoded;
}

let cjkLoading: Promise<void> | undefined;

export function loadCjkMetrics(): Promise<void> {
  cjkLoading ??= import('../data/cjk-metrics.json').then(
    (module) => {
      const fonts = (module.default as unknown as { fonts: RawMetrics[] }).fonts;
      decoded = [
        ...osFontMetrics(),
        ...fonts.map((entry) => ({ ...decodeMetrics(entry), cjk: true as const })),
      ];
    },
    (failure: unknown) => {
      cjkLoading = undefined;
      throw failure;
    },
  );
  return cjkLoading;
}

let variantsLoaded: Promise<void> | undefined;

export function loadVariantMetrics(): Promise<void> {
  variantsLoaded ??= import('../data/variants.json').then((module) => {
    const data = module.default as unknown as {
      variants: Record<string, Partial<Record<StyleVariant, RawFace>>>;
    };
    for (const font of osFontMetrics()) {
      const entry = data.variants[font.id];
      if (!entry) continue;
      for (const [style, face] of Object.entries(entry) as [StyleVariant, RawFace][]) {
        font.variants[style] = decodeFace(`${font.id} ${style}`, face);
      }
    }
  });
  return variantsLoaded;
}
