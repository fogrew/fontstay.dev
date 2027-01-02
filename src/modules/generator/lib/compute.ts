import { SLICE_COVERAGE } from '@/common/i18n';
import { FitError, languageWeights } from '@/modules/fallback-fit';
import type { FontMetrics } from '@/modules/font-metrics';
import { cjkLoaded, isCjkLocale } from './cjk';
import type { Language } from './per-os';

export function isNoCoverage(error: unknown): boolean {
  return error instanceof FitError && error.code === 'no-shared-glyphs';
}

export const LOW_COVERAGE = 0.9;

const SAMPLE_COVERAGE = 0.8;
const CYRILLIC_PROBE = 'абвгдежзийклмнопрстуфхцчшщъыьэюя';

export function covers(
  web: Pick<FontMetrics, 'codePoints'>,
  text: string,
  share = SAMPLE_COVERAGE,
): boolean {
  const covered = new Set(web.codePoints);
  const letters = [...text].filter((char) => char.trim() !== '');
  const present = letters.filter((char) => covered.has(char.codePointAt(0) ?? -1)).length;
  return letters.length === 0 || present / letters.length >= share;
}

const LATIN_PROBE = 'abcdefghijklmnopqrstuvwxyz';

export function uncoveredFamilies(
  fonts: readonly { fileName: string; metrics: Pick<FontMetrics, 'codePoints' | 'names'> }[],
  probe: string,
  share?: number,
): string[] {
  const families = new Map<string, boolean>();
  for (const { fileName, metrics } of fonts) {
    const name = metrics.names.family?.trim().slice(0, 200) || fileName;
    families.set(name, families.get(name) === true || covers(metrics, probe, share));
  }
  return [...families].filter(([, covered]) => !covered).map(([name]) => name);
}

const PROBES: Record<Exclude<Language, 'en'>, string> = {
  ru: CYRILLIC_PROBE,
  el: 'αβγδεζηθικλμνξοπρστυφχψω',
  ar: 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي',
  th: 'กขคงจชดตถทนบปพมยรลวสหอ',
  vi: 'ạảấầẩậắằđơưế',
  ka: 'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ',
  hy: 'աբգդեզէըթժիլխծկհձղճմյնշոչպջռսվտրցւփքօֆ',
  ja: 'あいうえおアイウ',
  zh: '的一是在不了有和人这',
  'zh-Hant': '的一是在不了有和人這',
};

const isFitted = (locale: string): locale is keyof typeof PROBES => Object.hasOwn(PROBES, locale);

export function fitLanguage(
  web: Pick<FontMetrics, 'codePoints'> | undefined,
  locale: string,
): Language {
  if (!isFitted(locale) || !web || (isCjkLocale(locale) && !cjkLoaded())) return 'en';
  return covers(web, PROBES[locale], isCjkLocale(locale) ? SLICE_COVERAGE : undefined)
    ? locale
    : 'en';
}

export function profileCoverage(codePoints: Iterable<number>, language: Language): number {
  const covered = new Set(codePoints);
  let total = 0;
  let present = 0;
  for (const { codePoint, weight } of languageWeights(language)) {
    if (/\s/u.test(String.fromCodePoint(codePoint))) continue;
    total += weight;
    if (covered.has(codePoint)) present += weight;
  }
  return total === 0 ? 1 : present / total;
}

export const localeShare = (web: Pick<FontMetrics, 'codePoints'>, locale: string): number =>
  isFitted(locale) && (!isCjkLocale(locale) || cjkLoaded())
    ? profileCoverage(web.codePoints, locale)
    : 0;

export const coversLatin = (web: Pick<FontMetrics, 'codePoints'>) => covers(web, LATIN_PROBE);

const CJK_SPANS = [
  [0x2e80, 0x9fff],
  [0xf900, 0xfaff],
  [0xff00, 0xffef],
  [0x20000, 0x3ffff],
] as const;

// a CJK file without Latin letters: its few spaces and marks must not carry a Latin fit
export function cjkOnlyPoints(web: Pick<FontMetrics, 'codePoints'>): number[] | undefined {
  if (coversLatin(web)) return undefined;
  const all = [...web.codePoints];
  const own = all.filter((point) => CJK_SPANS.some(([from, to]) => point >= from && point <= to));
  return own.length > all.length / 2 ? own : undefined;
}

export function sampleText(web: FontMetrics, preferred: string): string {
  if (covers(web, preferred)) return preferred;
  const own = [...web.codePoints]
    .map((codePoint) => String.fromCodePoint(codePoint))
    .filter((char) => /\p{L}|\p{N}/u.test(char));
  const pool = own.length > 0 ? own : [...web.codePoints].map((cp) => String.fromCodePoint(cp));
  const chunks: string[] = [];
  for (let index = 0; index < Math.min(pool.length, 40); index += 8) {
    chunks.push(pool.slice(index, index + 8).join(''));
  }
  return chunks.join(' ') || preferred;
}

const BIDI_CONTROLS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function displayName(name: string): string {
  return name.replace(BIDI_CONTROLS, '');
}
