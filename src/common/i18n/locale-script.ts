export interface LocaleScript {
  subset: string;
  code: string;
  kind: 'script' | 'language';
  probe: string;
  sample: string;
}

const script = (
  subset: string,
  code: string,
  probe: string,
  sample: string,
  kind: LocaleScript['kind'] = 'script',
): LocaleScript => ({ subset, code, kind, probe, sample });

// these subsets come in numbered slices; the probe picks one of them
const SLICED_PROBES = {
  japanese: 'あいうえおアイウ',
  korean: '이다는에의가을하고한',
  'chinese-simplified': '的一是在不了有和人这',
  'chinese-traditional': '的一是在不了有和人這',
};

// the share of the probe one slice has to cover
export const SLICE_COVERAGE = 0.5;

export const isSlicedSubset = (subset: string): subset is keyof typeof SLICED_PROBES =>
  Object.hasOwn(SLICED_PROBES, subset);

export const slicedPoints = (subset: string): number[] | undefined =>
  isSlicedSubset(subset)
    ? [...SLICED_PROBES[subset]].map((char) => char.codePointAt(0) ?? 0)
    : undefined;

// es and pt need nothing beyond the basic latin subset
const SCRIPTS: Record<string, LocaleScript> = {
  ar: script('arabic', 'Arab', 'ابتجحدرسعم', 'عر'),
  he: script('hebrew', 'Hebr', 'אבגדהוזחטי', 'אב'),
  hi: script('devanagari', 'Deva', 'अआइईउऊकखगघ', 'अक'),
  bn: script('bengali', 'Beng', 'অআইঈউঊকখগঘ', 'অক'),
  ta: script('tamil', 'Taml', 'அஆஇஈஉஊகஙசஞ', 'அக'),
  ko: script('korean', 'Kore', SLICED_PROBES.korean, '가나'),
  'zh-Hant': script('chinese-traditional', 'Hant', SLICED_PROBES['chinese-traditional'], '漢'),
  km: script('khmer', 'Khmr', 'កខគឃងចឆជ', 'កខ'),
  te: script('telugu', 'Telu', 'అఆఇఈఉఊకఖగఘ', 'అక'),
  gu: script('gujarati', 'Gujr', 'અઆઇઈઉઊકખગઘ', 'અક'),
  pa: script('gurmukhi', 'Guru', 'ਅਆਇਈਉਊਕਖਗਘ', 'ਅਕ'),
  kn: script('kannada', 'Knda', 'ಅಆಇಈಉಊಕಖಗಘ', 'ಅಕ'),
  ml: script('malayalam', 'Mlym', 'അആഇഈഉഊകഖഗഘ', 'അക'),
  si: script('sinhala', 'Sinh', 'අආඇඈඉඊකඛගඝ', 'අක'),
  am: script('ethiopic', 'Ethi', 'ሀሁሂሃሄህለሉ', 'ሀለ'),
  hy: script('armenian', 'Armn', 'աբգդեզէըթժ', 'Աա'),
  lo: script('lao', 'Laoo', 'ກຂຄງຈສຊຍດຕ', 'ກຂ'),
  el: script('greek', 'Grek', 'αβγδεζηθικλμ', 'Ωω'),
  ja: script('japanese', 'Jpan', SLICED_PROBES.japanese, 'あ'),
  ru: script('cyrillic', 'Cyrl', 'абвгдежзиклмн', 'Яя'),
  uk: script('cyrillic', 'Cyrl', 'абвгдежзиклмн', 'Яя'),
  th: script('thai', 'Thai', 'กขคงจชดตนบ', 'กข'),
  vi: script('vietnamese', 'vi', 'ạảấầẩậắằ', 'Ệệ', 'language'),
  zh: script('chinese-simplified', 'Hans', SLICED_PROBES['chinese-simplified'], '汉'),
};

export const localeScript = (locale: string): LocaleScript | undefined => SCRIPTS[locale];

// an array means a sliced script: the rule covering most of the points stands for it
export function localeScriptPoint(locale: string): number | number[] | undefined {
  const entry = SCRIPTS[locale];
  if (!entry) return undefined;
  return slicedPoints(entry.subset) ?? entry.probe.codePointAt(0);
}

export function localeScriptName(locale: string): string {
  const entry = SCRIPTS[locale];
  if (!entry) return '';
  return new Intl.DisplayNames([locale], { type: entry.kind }).of(entry.code) ?? entry.subset;
}
