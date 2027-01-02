import { quoteName } from '@/modules/export';
import { type OsId, scriptCoverage, scriptShare } from '@/modules/os-fonts';
import { HANS_ONLY_SPANS, HANT_ONLY_SPANS, type Span } from './zh-variants';

export const STACK_SCRIPTS = [
  'arabic',
  'hebrew',
  'syriac',
  'thaana',
  'devanagari',
  'bengali',
  'tamil',
  'gujarati',
  'gurmukhi',
  'telugu',
  'kannada',
  'malayalam',
  'oriya',
  'sinhala',
  'tibetan',
  'thai',
  'lao',
  'khmer',
  'myanmar',
  'ethiopic',
  'georgian',
  'armenian',
  'mongolian',
  'japanese',
  'korean',
  'chinese_hans',
  'chinese_hant',
] as const;
export type StackScript = (typeof STACK_SCRIPTS)[number];

const IDEOGRAPHS = [0x4e00, 0x9fff] as const;

interface ScriptStack {
  langs: readonly string[];
  spans: readonly Span[];
  core: readonly Span[];
  minShare: number;
  fonts: Partial<Record<OsId, readonly string[]>>;
}

// Apple draws Georgian and Armenian with the hidden .SF faces that only this keyword reaches
const SYSTEM_UI = 'system-ui';
const NOTO = (name: string) => [`Noto Sans ${name}`];
const CJK = (region: string) => [`Noto Sans CJK ${region}`];

const STACKS: Record<StackScript, ScriptStack> = {
  arabic: {
    langs: ['ar', 'fa', 'ur', 'ps', 'ckb', 'sd'],
    spans: [
      [0x600, 0x6ff],
      [0x750, 0x77f],
      [0x8a0, 0x8ff],
      [0xfb50, 0xfdff],
      [0xfe70, 0xfeff],
    ],
    core: [[0x600, 0x6ff]],
    minShare: 0.8,
    fonts: {
      windows: ['Segoe UI', 'Tahoma'],
      macos: ['Geeza Pro'],
      ios: ['Geeza Pro'],
      android: ['Noto Naskh Arabic', ...NOTO('Arabic')],
      linux: NOTO('Arabic'),
      chromeos: NOTO('Arabic'),
    },
  },
  hebrew: {
    langs: ['he', 'iw', 'yi'],
    spans: [
      [0x590, 0x5ff],
      [0xfb1d, 0xfb4f],
    ],
    core: [[0x590, 0x5ff]],
    minShare: 0.8,
    fonts: {
      windows: ['Segoe UI', 'Arial'],
      macos: ['Arial Hebrew'],
      ios: ['Arial Hebrew'],
      android: NOTO('Hebrew'),
      linux: NOTO('Hebrew'),
      chromeos: NOTO('Hebrew'),
    },
  },
  syriac: {
    langs: ['syr', 'aii', 'arc', 'cld', 'tru'],
    spans: [
      [0x700, 0x74f],
      [0x860, 0x86f],
    ],
    core: [[0x700, 0x74f]],
    minShare: 0.8,
    fonts: {
      windows: ['Segoe UI Historic'],
      macos: ['Noto Sans Syriac'],
      ios: ['Noto Sans Syriac'],
      android: [
        'Noto Sans Syriac Estrangela',
        'Noto Sans Syriac Eastern',
        'Noto Sans Syriac Western',
      ],
      linux: NOTO('Syriac'),
    },
  },
  thaana: {
    langs: ['dv'],
    spans: [[0x780, 0x7bf]],
    core: [[0x780, 0x7bf]],
    minShare: 0.8,
    fonts: {
      windows: ['MV Boli'],
      android: NOTO('Thaana'),
      linux: NOTO('Thaana'),
      chromeos: NOTO('Thaana'),
    },
  },
  devanagari: {
    langs: ['hi', 'mr', 'ne', 'sa'],
    spans: [
      [0x900, 0x97f],
      [0xa8e0, 0xa8ff],
    ],
    core: [[0x900, 0x97f]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Devanagari Sangam MN'],
      ios: ['Devanagari Sangam MN'],
      android: NOTO('Devanagari'),
      linux: NOTO('Devanagari'),
      chromeos: NOTO('Devanagari'),
    },
  },
  bengali: {
    langs: ['bn', 'as'],
    spans: [[0x980, 0x9ff]],
    core: [[0x980, 0x9ff]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Bangla Sangam MN'],
      ios: ['Kohinoor Bangla'],
      android: NOTO('Bengali'),
      linux: NOTO('Bengali'),
      chromeos: NOTO('Bengali'),
    },
  },
  tamil: {
    langs: ['ta'],
    spans: [[0xb80, 0xbff]],
    core: [[0xb80, 0xbff]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Tamil Sangam MN'],
      ios: ['Tamil Sangam MN'],
      android: NOTO('Tamil'),
      linux: NOTO('Tamil'),
      chromeos: NOTO('Tamil'),
    },
  },
  tibetan: {
    langs: ['bo', 'dz'],
    spans: [[0xf00, 0xfff]],
    core: [[0xf00, 0xfff]],
    minShare: 0.8,
    fonts: {
      windows: ['Microsoft Himalaya'],
      macos: ['Kailasa'],
      ios: ['Kailasa'],
      android: ['Noto Sans Tibetan', 'Noto Serif Tibetan'],
      linux: ['Noto Serif Tibetan'],
      chromeos: NOTO('Tibetan'),
    },
  },
  thai: {
    langs: ['th'],
    spans: [[0xe00, 0xe7f]],
    core: [[0xe00, 0xe7f]],
    minShare: 0.8,
    fonts: {
      windows: ['Leelawadee UI', 'Tahoma'],
      macos: ['Thonburi'],
      ios: ['Thonburi'],
      android: NOTO('Thai'),
      linux: NOTO('Thai'),
      chromeos: NOTO('Thai'),
    },
  },
  gujarati: {
    langs: ['gu'],
    spans: [[0xa80, 0xaff]],
    core: [[0xa80, 0xaff]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Gujarati Sangam MN'],
      ios: ['Kohinoor Gujarati'],
      android: NOTO('Gujarati'),
      linux: NOTO('Gujarati'),
      chromeos: NOTO('Gujarati'),
    },
  },
  gurmukhi: {
    langs: ['pa'],
    spans: [[0xa00, 0xa7f]],
    core: [[0xa00, 0xa7f]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Gurmukhi Sangam MN'],
      ios: ['Mukta Mahee'],
      android: NOTO('Gurmukhi'),
      linux: NOTO('Gurmukhi'),
      chromeos: NOTO('Gurmukhi'),
    },
  },
  telugu: {
    langs: ['te'],
    spans: [[0xc00, 0xc7f]],
    core: [[0xc00, 0xc7f]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Telugu Sangam MN'],
      ios: ['Kohinoor Telugu'],
      android: NOTO('Telugu'),
      linux: NOTO('Telugu'),
      chromeos: NOTO('Telugu'),
    },
  },
  kannada: {
    langs: ['kn'],
    spans: [[0xc80, 0xcff]],
    core: [[0xc80, 0xcff]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Kannada Sangam MN'],
      ios: ['Noto Sans Kannada'],
      android: NOTO('Kannada'),
      linux: NOTO('Kannada'),
      chromeos: NOTO('Kannada'),
    },
  },
  malayalam: {
    langs: ['ml'],
    spans: [[0xd00, 0xd7f]],
    core: [[0xd00, 0xd7f]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Malayalam Sangam MN'],
      ios: ['Malayalam Sangam MN'],
      android: NOTO('Malayalam'),
      linux: NOTO('Malayalam'),
      chromeos: NOTO('Malayalam'),
    },
  },
  oriya: {
    langs: ['or'],
    spans: [[0xb00, 0xb7f]],
    core: [[0xb00, 0xb7f]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Noto Sans Oriya', 'Oriya Sangam MN'],
      ios: ['Noto Sans Oriya'],
      android: NOTO('Oriya'),
      linux: NOTO('Oriya'),
      chromeos: NOTO('Oriya'),
    },
  },
  sinhala: {
    langs: ['si'],
    spans: [[0xd80, 0xdff]],
    core: [[0xd80, 0xdff]],
    minShare: 0.8,
    fonts: {
      windows: ['Nirmala UI'],
      macos: ['Sinhala Sangam MN'],
      ios: ['Sinhala Sangam MN'],
      android: NOTO('Sinhala'),
      linux: NOTO('Sinhala'),
      chromeos: NOTO('Sinhala'),
    },
  },
  lao: {
    langs: ['lo'],
    spans: [[0xe80, 0xeff]],
    core: [[0xe80, 0xeff]],
    minShare: 0.8,
    fonts: {
      windows: ['Leelawadee UI'],
      macos: ['Lao Sangam MN'],
      ios: ['Lao Sangam MN'],
      android: NOTO('Lao'),
      linux: NOTO('Lao'),
      chromeos: NOTO('Lao'),
    },
  },
  khmer: {
    langs: ['km'],
    spans: [[0x1780, 0x17ff]],
    core: [[0x1780, 0x17ff]],
    minShare: 0.8,
    fonts: {
      windows: ['Leelawadee UI'],
      macos: ['Khmer Sangam MN'],
      ios: ['Khmer Sangam MN'],
      android: NOTO('Khmer'),
      linux: NOTO('Khmer'),
      chromeos: NOTO('Khmer'),
    },
  },
  myanmar: {
    langs: ['my'],
    spans: [[0x1000, 0x109f]],
    core: [[0x1000, 0x109f]],
    minShare: 0.8,
    fonts: {
      windows: ['Myanmar Text'],
      macos: ['Myanmar Sangam MN'],
      ios: ['Noto Sans Myanmar'],
      android: NOTO('Myanmar'),
      linux: NOTO('Myanmar'),
      chromeos: NOTO('Myanmar'),
    },
  },
  ethiopic: {
    langs: ['am', 'ti', 'byn', 'tig', 'gez'],
    spans: [
      [0x1200, 0x139f],
      [0x2d80, 0x2ddf],
      [0xab00, 0xab2f],
    ],
    core: [[0x1200, 0x137f]],
    minShare: 0.8,
    fonts: {
      windows: ['Ebrima', 'Nyala'],
      macos: ['Kefa III', 'Kefa'],
      ios: ['Kefa III', 'Kefa'],
      android: NOTO('Ethiopic'),
      linux: NOTO('Ethiopic'),
      chromeos: NOTO('Ethiopic'),
    },
  },
  georgian: {
    langs: ['ka'],
    spans: [
      [0x10a0, 0x10ff],
      [0x1c90, 0x1cbf],
      [0x2d00, 0x2d2f],
    ],
    core: [[0x10d0, 0x10ff]],
    minShare: 0.8,
    fonts: {
      windows: ['Segoe UI', 'Sylfaen'],
      macos: [SYSTEM_UI, 'Helvetica Neue', 'Arial Unicode MS'],
      ios: [SYSTEM_UI, 'Helvetica Neue'],
      android: NOTO('Georgian'),
      linux: NOTO('Georgian'),
      chromeos: NOTO('Georgian'),
    },
  },
  armenian: {
    langs: ['hy'],
    spans: [[0x530, 0x58f]],
    core: [[0x530, 0x58f]],
    minShare: 0.8,
    fonts: {
      windows: ['Segoe UI', 'Sylfaen'],
      macos: [SYSTEM_UI, 'Mshtakan', 'Arial Unicode MS'],
      ios: [SYSTEM_UI],
      android: NOTO('Armenian'),
      linux: NOTO('Armenian'),
      chromeos: NOTO('Armenian'),
    },
  },
  mongolian: {
    langs: ['mn-Mong'],
    spans: [[0x1800, 0x18af]],
    core: [[0x1800, 0x18af]],
    minShare: 0.8,
    fonts: {
      windows: ['Mongolian Baiti'],
      android: NOTO('Mongolian'),
      linux: NOTO('Mongolian'),
      chromeos: NOTO('Mongolian'),
    },
  },
  japanese: {
    langs: ['ja'],
    spans: [[0x3040, 0x30ff]],
    core: [[0x3040, 0x30ff]],
    minShare: 0.9,
    fonts: {
      windows: ['Yu Gothic', 'MS Gothic'],
      macos: ['Hiragino Sans'],
      ios: ['Hiragino Sans'],
      android: CJK('JP'),
      linux: CJK('JP'),
      chromeos: CJK('JP'),
    },
  },
  korean: {
    langs: ['ko'],
    spans: [
      [0x1100, 0x11ff],
      [0xac00, 0xd7af],
    ],
    core: [[0xac00, 0xd7a3]],
    minShare: 0.9,
    fonts: {
      windows: ['Malgun Gothic'],
      macos: ['Apple SD Gothic Neo'],
      ios: ['Apple SD Gothic Neo'],
      android: CJK('KR'),
      linux: CJK('KR'),
      chromeos: CJK('KR'),
    },
  },
  chinese_hans: {
    langs: ['zh-Hans', 'zh-CN', 'zh-SG'],
    spans: HANS_ONLY_SPANS,
    core: HANS_ONLY_SPANS,
    minShare: 0.5,
    fonts: {
      windows: ['Microsoft YaHei', 'SimSun'],
      macos: ['PingFang SC'],
      ios: ['PingFang SC'],
      android: CJK('SC'),
      linux: CJK('SC'),
      chromeos: CJK('SC'),
    },
  },
  chinese_hant: {
    langs: ['zh-Hant', 'zh-TW', 'zh-HK', 'zh-MO'],
    spans: HANT_ONLY_SPANS,
    core: HANT_ONLY_SPANS,
    minShare: 0.5,
    fonts: {
      windows: ['Microsoft JhengHei'],
      macos: ['PingFang TC'],
      ios: ['PingFang TC'],
      android: CJK('TC'),
      linux: CJK('TC'),
      chromeos: CJK('TC'),
    },
  },
};

export const SCRIPT_CORE_SPANS: Record<StackScript, readonly Span[]> = Object.fromEntries(
  STACK_SCRIPTS.map((script) => [script, STACKS[script].core]),
) as Record<StackScript, readonly Span[]>;

const MIN_LETTERS = 20;
const KANA_HEAVY_SHARE = 0.2;

const variantTable = new Uint8Array(0x10000);
for (const [from, to] of HANS_ONLY_SPANS) variantTable.fill(1, from, to + 1);
for (const [from, to] of HANT_ONLY_SPANS) variantTable.fill(2, from, to + 1);

export function uncoveredScripts(codePoints: ArrayLike<number>): StackScript[] {
  const counts = Object.fromEntries(STACK_SCRIPTS.map((script) => [script, 0])) as Record<
    StackScript,
    number
  >;
  let ideographs = 0;
  for (let index = 0; index < codePoints.length; index++) {
    const codePoint = codePoints[index] as number;
    if (codePoint < 0x530) continue;
    if (codePoint >= IDEOGRAPHS[0] && codePoint <= IDEOGRAPHS[1]) {
      ideographs++;
      const variant = variantTable[codePoint];
      if (variant === 1) counts.chinese_hans++;
      else if (variant === 2) counts.chinese_hant++;
      continue;
    }
    if (!/\p{L}/u.test(String.fromCodePoint(codePoint))) continue;
    for (const script of STACK_SCRIPTS) {
      if (STACKS[script].spans.some(([from, to]) => codePoint >= from && codePoint <= to)) {
        counts[script]++;
      }
    }
  }
  const kana = counts.japanese;
  const kanaHeavy = kana >= MIN_LETTERS && kana >= KANA_HEAVY_SHARE * (kana + ideographs);
  const unresolvedChinese =
    ideographs >= MIN_LETTERS &&
    counts.chinese_hans < MIN_LETTERS &&
    counts.chinese_hant < MIN_LETTERS;
  return STACK_SCRIPTS.filter((script) => {
    if (script !== 'chinese_hans' && script !== 'chinese_hant') return counts[script] < MIN_LETTERS;
    if (kanaHeavy) return true;
    return !unresolvedChinese && counts[script] < MIN_LETTERS;
  });
}

export function fontCoversScript(
  font: string,
  script: StackScript,
  os?: OsId,
): boolean | undefined {
  const entry = scriptCoverage(font, os);
  if (!entry) return undefined;
  return scriptShare(entry, script) >= STACKS[script].minShare;
}

export function scriptStackFonts(script: StackScript, systems: readonly OsId[]): string[] {
  const stack = STACKS[script];
  const fonts = systems.flatMap((os) =>
    (stack.fonts[os] ?? []).filter((font) => fontCoversScript(font, script, os) !== false),
  );
  return [...new Set(fonts)];
}

export function scriptStackCandidates(script: StackScript, os?: OsId): string[] {
  const fonts = os ? (STACKS[script].fonts[os] ?? []) : Object.values(STACKS[script].fonts).flat();
  return [...new Set(fonts)];
}

export function scriptStackRules(
  scripts: readonly StackScript[],
  systems: readonly OsId[],
  generic: string,
): string {
  const rules: string[] = [];
  for (const script of STACK_SCRIPTS) {
    if (!scripts.includes(script)) continue;
    const fonts = scriptStackFonts(script, systems);
    if (fonts.length === 0) continue;
    rules.push(
      [
        `${STACKS[script].langs.map((lang) => `:lang(${lang})`).join(', ')} {`,
        `  font-family: ${[...fonts.map((font) => (font === SYSTEM_UI ? font : quoteName(font))), generic].join(', ')};`,
        '}',
      ].join('\n'),
    );
  }
  return rules.join('\n\n');
}

const EMOJI_FONTS: Partial<Record<OsId, readonly string[]>> = {
  windows: ['Segoe UI Emoji'],
  macos: ['Apple Color Emoji'],
  ios: ['Apple Color Emoji'],
  android: ['Noto Color Emoji'],
  linux: ['Noto Color Emoji'],
  chromeos: ['Noto Color Emoji'],
};

const MIN_EMOJI = 20;

export function lacksEmoji(codePoints: ArrayLike<number>): boolean {
  let count = 0;
  for (let index = 0; index < codePoints.length; index++) {
    const codePoint = codePoints[index] as number;
    if (
      (codePoint >= 0x1f000 && codePoint <= 0x1faff) ||
      (codePoint >= 0x2600 && codePoint <= 0x27bf)
    )
      count++;
  }
  return count < MIN_EMOJI;
}

export function emojiFonts(systems: readonly OsId[]): string[] {
  return [...new Set(systems.flatMap((os) => EMOJI_FONTS[os] ?? []))];
}
